/**
 * Client for the existing PRAXIS LIVE execution & SSE endpoints (`ADR-0010`).
 *
 * - Uses same-origin `/api/v1/execution/*` proxy with in-memory CSRF tokens.
 * - Zero HTTP polling: consumes durable SSE via `fetch()` + `ReadableStream`
 *   with automatic `Last-Event-ID` reconnect on transient disconnects.
 */

import type {
  CreateExecutionJobRequest,
  ExecutionJobAccepted,
  ExecutionJobDetail,
  ExecutionStatus,
} from "@praxis/contracts";
import { ApiError, getApiBaseUrl } from "./api";

export const TERMINAL_EXECUTION_STATUSES: ReadonlySet<ExecutionStatus> =
  new Set<ExecutionStatus>([
    "succeeded",
    "failed",
    "timed_out",
    "memory_limit_exceeded",
    "output_truncated",
    "trace_truncated",
    "tracer_error",
    "sandbox_error",
    "worker_unavailable",
    "cancelled",
  ]);

async function parseError(response: Response, path: string): Promise<ApiError> {
  let message = `API returned HTTP ${response.status} for ${path}`;
  let code = `http_${response.status}`;
  try {
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string };
      detail?: string;
    };
    if (payload.error?.message) message = payload.error.message;
    else if (typeof payload.detail === "string") message = payload.detail;
    if (payload.error?.code) code = payload.error.code;
  } catch {
    // Keep fallback message for non-JSON errors.
  }
  return new ApiError(response.status, message, code);
}

export async function submitExecutionJob(
  payload: CreateExecutionJobRequest,
  csrfToken: string,
  signal?: AbortSignal,
): Promise<ExecutionJobAccepted> {
  const path = "/api/v1/execution/jobs";
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw await parseError(response, path);
  }
  return (await response.json()) as ExecutionJobAccepted;
}

export async function fetchExecutionJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<ExecutionJobDetail> {
  const path = `/api/v1/execution/jobs/${encodeURIComponent(jobId)}`;
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw await parseError(response, path);
  }
  return (await response.json()) as ExecutionJobDetail;
}

export async function cancelExecutionJob(
  jobId: string,
  csrfToken: string,
  signal?: AbortSignal,
): Promise<ExecutionJobDetail> {
  const path = `/api/v1/execution/jobs/${encodeURIComponent(jobId)}/cancel`;
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw await parseError(response, path);
  }
  return (await response.json()) as ExecutionJobDetail;
}

export interface ExecutionSseEvent {
  id: number | null;
  event: string;
  data: Record<string, unknown>;
}

export interface SseSubscriptionHandlers {
  onEvent: (event: ExecutionSseEvent) => void;
  onReconnect?: (attempt: number, lastEventId: number) => void;
  onConnectionState?: (
    state: "connecting" | "open" | "reconnecting" | "closed",
  ) => void;
  onAuthExpired?: () => void;
  onError?: (err: ApiError) => void;
}

/**
 * Consume durable SSE stream for `jobId`, tracking `Last-Event-ID` across transient drops.
 * Stops cleanly on terminal event, abort signal, HTTP 401/403/404/429, or max retries.
 */
export async function subscribeExecutionEvents(
  jobId: string,
  handlers: SseSubscriptionHandlers,
  opts: {
    signal: AbortSignal;
    initialLastEventId?: number;
    maxReconnects?: number;
  },
): Promise<void> {
  const path = `/api/v1/execution/jobs/${encodeURIComponent(jobId)}/events`;
  const maxReconnects = opts.maxReconnects ?? 5;
  let lastEventId = opts.initialLastEventId ?? 0;
  let attempt = 0;

  while (!opts.signal.aborted) {
    handlers.onConnectionState?.(attempt === 0 ? "connecting" : "reconnecting");
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
    };
    if (lastEventId > 0) {
      headers["Last-Event-ID"] = String(lastEventId);
    }

    let sawTerminal = false;
    try {
      const response = await fetch(`${getApiBaseUrl()}${path}`, {
        method: "GET",
        headers,
        credentials: "same-origin",
        cache: "no-store",
        signal: opts.signal,
      });

      if (!response.ok) {
        const err = await parseError(response, path);
        if (response.status === 401) {
          handlers.onAuthExpired?.();
        }
        handlers.onError?.(err);
        handlers.onConnectionState?.("closed");
        return;
      }

      if (!response.body) {
        handlers.onConnectionState?.("closed");
        return;
      }

      handlers.onConnectionState?.("open");
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (!opts.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");

        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const rawBlock = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");

          const parsed = parseSseBlock(rawBlock);
          if (!parsed) continue;
          if (parsed.id !== null && parsed.id > lastEventId) {
            lastEventId = parsed.id;
          }
          handlers.onEvent(parsed);
          if (parsed.event === "terminal") {
            sawTerminal = true;
          }
        }
        if (sawTerminal) {
          await reader.cancel().catch(() => {});
          break;
        }
      }

      if (sawTerminal || opts.signal.aborted) {
        handlers.onConnectionState?.("closed");
        return;
      }
    } catch (err) {
      if (opts.signal.aborted) {
        handlers.onConnectionState?.("closed");
        return;
      }
      if (attempt >= maxReconnects) {
        handlers.onError?.(
          new ApiError(
            0,
            err instanceof Error ? err.message : "SSE stream disconnected.",
            "sse_disconnected",
          ),
        );
        handlers.onConnectionState?.("closed");
        return;
      }
    }

    attempt += 1;
    if (attempt > maxReconnects) {
      handlers.onConnectionState?.("closed");
      return;
    }
    handlers.onReconnect?.(attempt, lastEventId);
    const delayMs = Math.min(4000, 500 * 2 ** (attempt - 1));
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, delayMs);
      opts.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }

  handlers.onConnectionState?.("closed");
}

function parseSseBlock(block: string): ExecutionSseEvent | null {
  const lines = block.split("\n");
  let id: number | null = null;
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) continue; // heartbeat comment
    if (line.startsWith("retry:")) continue;
    if (line.startsWith("id:")) {
      const num = Number.parseInt(line.slice(3).trim(), 10);
      if (Number.isSafeInteger(num) && num >= 0) id = num;
    } else if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(dataLines.join("\n"));
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return { id, event, data };
}
