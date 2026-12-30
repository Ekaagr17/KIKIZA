"use client";

import { useState } from "react";
import styles from "./HeroTracePreview.module.css";

interface TraceFrame {
  lo: number;
  mid: number;
  hi: number;
  activeLine: number;
  status: string;
  windowLabel: string;
  comparisons: string;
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
    status: "mid = 2, arr[2] = 3 < 9, discard left half",
    windowLabel: "[0, 5]",
    comparisons: "1 / 3",
    found: false,
  },
  {
    lo: 3,
    mid: 4,
    hi: 5,
    activeLine: 3,
    status: "mid = 4, arr[4] = 9 == 9, match found",
    windowLabel: "[3, 5]",
    comparisons: "2 / 3",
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
      className={styles.instrument}
      aria-label="Interactive binary search preview"
    >
      <div className={styles.head}>
        <span className={styles.file}>
          <span className={styles.liveTick} aria-hidden="true" />
          binary_search.py
        </span>
        <span className={styles.target}>target = {TARGET}</span>
      </div>

      <div className={styles.cellsBand} role="img" aria-label={frame.status}>
        {DEMO_ARRAY.map((val, idx) => {
          const isMid = idx === frame.mid;
          const isEliminated = idx < frame.lo || idx > frame.hi;
          const isLo = idx === frame.lo;
          const isHi = idx === frame.hi;
          const cellClass =
            frame.found && isMid
              ? `${styles.cell} ${styles.cellFound}`
              : isMid
                ? `${styles.cell} ${styles.cellMid}`
                : styles.cell;

          const ptrLabel = isMid ? "mid" : isLo ? "lo" : isHi ? "hi" : "\u00A0";

          return (
            <div
              key={val}
              className={styles.slot}
              style={{ opacity: isEliminated ? 0.28 : 1 }}
            >
              <span
                className={
                  frame.found && isMid
                    ? `${styles.ptr} ${styles.ptrFound}`
                    : isMid
                      ? styles.ptr
                      : `${styles.ptr} ${styles.ptrMuted}`
                }
              >
                {ptrLabel}
              </span>
              <div className={cellClass}>{val}</div>
              <span className={styles.idx}>{idx}</span>
            </div>
          );
        })}
      </div>

      <pre className={styles.codeWell}>
        <code>
          {CODE_LINES.map((line, i) => {
            const lineNum = i + 1;
            const active = lineNum === frame.activeLine;
            return (
              <div
                key={lineNum}
                className={
                  active
                    ? `${styles.codeLine} ${styles.codeActive}`
                    : styles.codeLine
                }
              >
                <span className={styles.lineNum}>{lineNum}</span>
                <span>{line}</span>
              </div>
            );
          })}
        </code>
      </pre>

      <div className={styles.foot}>
        <span
          className={
            frame.found
              ? `${styles.status} ${styles.statusFound}`
              : styles.status
          }
        >
          {frame.status}
        </span>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.resetBtn}
            disabled={step === 0}
            onClick={() => setStep(0)}
          >
            Reset
          </button>
          <button
            type="button"
            className={styles.stepBtn}
            disabled={step >= FRAMES.length - 1}
            onClick={() => setStep((s) => Math.min(FRAMES.length - 1, s + 1))}
          >
            Step
          </button>
        </div>
      </div>

      <div className={styles.telemetry}>
        <div className={styles.metricCell}>
          <span className={styles.metricLabel}>Active window</span>
          <span className={styles.metricVal}>{frame.windowLabel}</span>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.metricLabel}>Checks</span>
          <span className={styles.metricVal}>{frame.comparisons}</span>
        </div>
        <div className={styles.metricCell}>
          <span className={styles.metricLabel}>Time bound</span>
          <span className={styles.metricVal}>O(log n)</span>
        </div>
      </div>
    </div>
  );
}
