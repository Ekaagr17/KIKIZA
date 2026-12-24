"use client";

import { formatTraceValueSummary, type TraceStep } from "@/lib/trace-replay";

interface CallStackPanelProps {
  step: TraceStep | null;
}

export function CallStackPanel({ step }: CallStackPanelProps) {
  if (!step || step.frames.length === 0) {
    return (
      <p className="ide-empty">Call frames appear here during trace replay.</p>
    );
  }

  // Show active (topmost) frame first.
  const framesTopDown = [...step.frames].reverse();

  return (
    <div className="stack-panel">
      <ol className="stack-list" aria-label="Call stack frames">
        {framesTopDown.map((frame, idx) => {
          const isActive = idx === 0;
          return (
            <li
              key={`${frame.name}-${frame.line}-${idx}`}
              className={
                isActive ? "stack-frame stack-frame-active" : "stack-frame"
              }
            >
              <div className="stack-frame-main">
                <span className="mono stack-fn">{frame.name}</span>
                {isActive && (
                  <span className="stack-event-tag mono">{step.event}</span>
                )}
              </div>
              <span className="mono stack-line">line {frame.line}</span>
            </li>
          );
        })}
      </ol>

      {step.event === "return" && step.return_value && (
        <div className="stack-note stack-return mono">
          return → {formatTraceValueSummary(step.return_value, step.heap)}
        </div>
      )}

      {step.exception && (
        <div className="stack-note stack-exc mono" role="alert">
          {step.exception.type} (line {step.exception.line}):{" "}
          {step.exception.message}
        </div>
      )}
    </div>
  );
}
