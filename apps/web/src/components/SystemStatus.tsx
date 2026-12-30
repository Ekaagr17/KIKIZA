"use client";

import { useEffect, useState } from "react";
import type { HealthResponse } from "@kikiza/contracts";
import { fetchApiHealth, getApiBaseUrl } from "@/lib/api";

type StatusState =
  | { kind: "loading" }
  | { kind: "ready"; data: HealthResponse }
  | { kind: "error"; message: string };

export function SystemStatus() {
  const [state, setState] = useState<StatusState>({ kind: "loading" });
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchApiHealth(controller.signal)
      .then((data) => {
        setState({ kind: "ready", data });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message =
          err instanceof Error ? err.message : "Unable to reach API";
        setState({ kind: "error", message });
      });
    return () => controller.abort();
  }, [refreshTick]);

  function handleRecheck() {
    setState({ kind: "loading" });
    setRefreshTick((tick) => tick + 1);
  }

  const apiBase = getApiBaseUrl();

  return (
    <section
      className="status-panel"
      aria-labelledby="status-heading"
      aria-live="polite"
    >
      <div className="status-header">
        <div>
          <p className="eyebrow">System Baseline</p>
          <h2 id="status-heading" className="section-title">
            API &amp; Database Connectivity
          </h2>
        </div>
        <button type="button" className="action-button" onClick={handleRecheck}>
          Recheck
        </button>
      </div>

      {state.kind === "loading" && (
        <div className="status-body" role="status">
          <div className="skeleton-line skeleton-wide" />
          <div className="skeleton-line skeleton-narrow" />
          <p className="muted-note">Querying {apiBase}/api/v1/health…</p>
        </div>
      )}

      {state.kind === "ready" && (
        <dl className="status-grid">
          <div className="status-row">
            <dt>API Service</dt>
            <dd>
              <span
                className={
                  state.data.status === "ok"
                    ? "indicator indicator-ok"
                    : "indicator indicator-warn"
                }
              />
              {state.data.service} · v{state.data.version} ({state.data.status})
            </dd>
          </div>
          <div className="status-row">
            <dt>Environment</dt>
            <dd className="mono">{state.data.environment}</dd>
          </div>
          <div className="status-row">
            <dt>PostgreSQL</dt>
            <dd>
              <span
                className={
                  state.data.database.status === "connected"
                    ? "indicator indicator-ok"
                    : "indicator indicator-warn"
                }
              />
              {state.data.database.status}
            </dd>
          </div>
        </dl>
      )}

      {state.kind === "error" && (
        <div className="status-body status-error" role="alert">
          <p className="error-label">API unreachable</p>
          <p className="muted-note">
            Could not read <span className="mono">{apiBase}/api/v1/health</span>{" "}
            ({state.message}). Start the FastAPI backend to verify live
            connectivity.
          </p>
        </div>
      )}
    </section>
  );
}
