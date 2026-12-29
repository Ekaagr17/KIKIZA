"use client";

import { useState } from "react";

interface TraceFrame {
  lo: number;
  mid: number;
  hi: number;
  activeLine: number;
  status: string;
  found: boolean;
}

const DEMO_ARRAY = [-1, 0, 3, 5, 9, 12] as const;
const TARGET = 9;

const FRAMES: readonly TraceFrame[] = [
  {
    lo: 0,
    mid: 2,
    hi: 5,
    activeLine: 2,
    status: "Check mid = 2 → arr[2] = 3 < 9, discard left half",
    found: false,
  },
  {
    lo: 3,
    mid: 4,
    hi: 5,
    activeLine: 3,
    status: "Check mid = 4 → arr[4] = 9 == 9, match found",
    found: true,
  },
];

const CODE_LINES = [
  "while lo <= hi:",
  "    mid = (lo + hi) // 2",
  "    if nums[mid] == 9: return mid",
  "    lo = mid + 1 if nums[mid] < 9 else lo",
] as const;

export function HeroTracePreview() {
  const [step, setStep] = useState(0);
  const frame = FRAMES[step]!;

  return (
    <div
      className="hero-trace-card"
      aria-label="Interactive binary search preview"
    >
      <div className="hero-trace-head">
        <span className="hero-trace-title mono">binary_search.py</span>
        <span className="hero-trace-target mono">target = {TARGET}</span>
      </div>

      <div className="hero-trace-cells" role="img" aria-label={frame.status}>
        {DEMO_ARRAY.map((val, idx) => {
          const isMid = idx === frame.mid;
          const isEliminated = idx < frame.lo || idx > frame.hi;
          const isLo = idx === frame.lo;
          const isHi = idx === frame.hi;
          const cellClass =
            frame.found && isMid
              ? "hero-cell hero-cell-found"
              : isMid
                ? "hero-cell hero-cell-mid"
                : "hero-cell";

          return (
            <div
              key={val}
              className="hero-cell-slot"
              style={{ opacity: isEliminated ? 0.28 : 1 }}
            >
              <span className="hero-ptr mono">
                {isMid ? "mid" : isLo ? "lo" : isHi ? "hi" : "\u00A0"}
              </span>
              <span className="hero-ptr-tri" aria-hidden="true">
                {isMid || isLo || isHi ? "▾" : "\u00A0"}
              </span>
              <div className={cellClass}>
                <span className="mono">{val}</span>
              </div>
              <span className="hero-idx mono">{idx}</span>
            </div>
          );
        })}
      </div>

      <pre className="hero-trace-code">
        <code>
          {CODE_LINES.map((line, i) => {
            const lineNum = i + 1;
            const active = lineNum === frame.activeLine;
            return (
              <div
                key={lineNum}
                className={
                  active
                    ? "hero-code-line hero-code-line-active"
                    : "hero-code-line"
                }
              >
                <span className="hero-code-num">{lineNum}</span>
                <span>{line}</span>
              </div>
            );
          })}
        </code>
      </pre>

      <div className="hero-trace-foot">
        <span className="hero-trace-status">{frame.status}</span>
        <div className="hero-trace-actions">
          <button
            type="button"
            className="hero-mini-btn"
            disabled={step >= FRAMES.length - 1}
            onClick={() => setStep((s) => Math.min(FRAMES.length - 1, s + 1))}
          >
            Step
          </button>
          <button
            type="button"
            className="hero-mini-btn"
            disabled={step === 0}
            onClick={() => setStep(0)}
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
