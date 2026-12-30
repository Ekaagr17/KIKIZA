"use client";

import { formatTraceValueSummary, type TraceStep } from "@/lib/trace-replay";

interface CallStackPanelProps {
  step: TraceStep | null;
  selectedFrameIndex?: number | null;
  onSelectFrame?: (frameIndex: number) => void;
}

export function CallStackPanel({
  step,
  selectedFrameIndex = null,
  onSelectFrame,
}: CallStackPanelProps) {
  if (!step || step.frames.length === 0) {
    return (
      <p className="ide-empty">Call frames appear here during trace replay.</p>
    );
  }

  const effectiveIdx =
    selectedFrameIndex !== null &&
    selectedFrameIndex >= 0 &&
    selectedFrameIndex < step.frames.length
      ? selectedFrameIndex
      : step.frames.length - 1;

  // Show active (topmost) frame first.
  const framesTopDown = step.frames
    .map((frame, originalIdx) => ({ frame, originalIdx }))
    .reverse();

  return (
    <div className="stack-panel">
      <ol className="stack-list" aria-label="Call stack frames">
        {framesTopDown.map(({ frame, originalIdx }) => {
          const isActive = originalIdx === step.frames.length - 1;
          const isSelected = originalIdx === effectiveIdx;
          const cls = isSelected
            ? "stack-frame stack-frame-active"
            : "stack-frame";
          return (
            <li key={`${frame.name}-${frame.line}-${originalIdx}`}>
              {onSelectFrame ? (
                <button
                  type="button"
                  className={`${cls} stack-frame-clickable`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectFrame(originalIdx)}
                >
                  <div className="stack-frame-main">
                    <span className="mono stack-fn">{frame.name}</span>
                    {isActive && (
                      <span className="stack-event-tag mono">{step.event}</span>
                    )}
                  </div>
                  <span className="mono stack-line">line {frame.line}</span>
                </button>
              ) : (
                <div className={cls}>
                  <div className="stack-frame-main">
                    <span className="mono stack-fn">{frame.name}</span>
                    {isActive && (
                      <span className="stack-event-tag mono">{step.event}</span>
                    )}
                  </div>
                  <span className="mono stack-line">line {frame.line}</span>
                </div>
              )}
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
