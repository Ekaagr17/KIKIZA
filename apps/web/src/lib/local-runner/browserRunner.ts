/**
 * Main-thread Web Worker manager for zero-cost client-side execution & tracing.
 * Enforces a strict 5-second execution timeout (25s while lazy-loading Pyodide CDN)
 * and terminates/recreates the worker cleanly if student code hangs.
 */

import type { WorkbenchLanguage } from "@/lib/kikiza-live-starter";
import type { LocalExecutionResult } from "./c-interpreter";

export type { LocalExecutionResult };

const EXEC_TIMEOUT_MS = 5_000;
const PYTHON_COLD_TIMEOUT_MS = 25_000;

let sharedWorker: Worker | null = null;
let pyodideLoaded = false;
let reqSeq = 1;

function getOrCreateWorker(): Worker {
  if (sharedWorker) return sharedWorker;
  sharedWorker = new Worker(new URL("./runner.worker.ts", import.meta.url), {
    type: "module",
  });
  return sharedWorker;
}

function resetWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  pyodideLoaded = false;
}

export function runInBrowserSandbox(params: {
  language: WorkbenchLanguage;
  mode: "run" | "trace";
  code: string;
  stdin: string;
  onStatus?: (status: string) => void;
}): Promise<LocalExecutionResult> {
  const { language, mode, code, stdin, onStatus } = params;
  const id = reqSeq++;
  const startMs = Date.now();
  const timeoutMs =
    language === "python" && !pyodideLoaded
      ? PYTHON_COLD_TIMEOUT_MS
      : EXEC_TIMEOUT_MS;

  return new Promise<LocalExecutionResult>((resolve) => {
    const worker = getOrCreateWorker();
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resetWorker();
      resolve({
        status: "timed_out",
        stdout: "",
        stderr: `Execution timed out after ${timeoutMs / 1000}s (worker terminated to keep your tab responsive).\n`,
        exitCode: 124,
        durationMs: Date.now() - startMs,
        errorSummary: {
          type: "TimeoutError",
          message: `Exceeded ${timeoutMs / 1000}s safety timeout.`,
        },
        trace: null,
      });
    }, timeoutMs);

    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type: "status" | "result";
        id: number;
        status?: string;
        result?: LocalExecutionResult;
      };
      if (!data || data.id !== id) return;
      if (data.type === "status" && data.status) {
        onStatus?.(data.status);
        return;
      }
      if (data.type === "result" && data.result) {
        if (settled) return;
        settled = true;
        cleanup();
        if (language === "python") pyodideLoaded = true;
        resolve(data.result);
      }
    };

    const onError = (ev: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      resetWorker();
      resolve({
        status: "failed",
        stdout: "",
        stderr: `${ev.message || "Browser worker failed to start."}\n`,
        exitCode: 1,
        durationMs: Date.now() - startMs,
        errorSummary: {
          type: "WorkerError",
          message: ev.message || "Browser worker error",
        },
        trace: null,
      });
    };

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage({ id, language, mode, code, stdin });
  });
}
