"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DP_CODE_LINES,
  generateDpTrace,
  type DpMode,
} from "@/lib/simulations/dynamic-programming";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { PredictBar } from "./PredictBar";

const MODE_TITLES: Record<DpMode, string> = {
  "knapsack-01": "0/1 Knapsack Dynamic Programming",
  lcs: "Longest Common Subsequence (LCS)",
};

const PREDICT_BY_MODE: Record<
  DpMode,
  {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }
> = {
  "knapsack-01": {
    prompt:
      "When item i fits (wt[i] ≤ w), which two prior cells does dp[i][w] depend on?",
    options: [
      "Top & top-left (w - wt[i])",
      "Left & bottom",
      "Right & diagonal-down",
    ],
    correctIndex: 0,
    explanation:
      "Compare excluding item i (dp[i-1][w]) vs including it (val[i] + dp[i-1][w-wt[i]]).",
  },
  lcs: {
    prompt:
      "When characters A[i-1] and B[j-1] match, how is dp[i][j] computed?",
    options: ["max(top, left)", "1 + diagonal (dp[i-1][j-1])", "0"],
    correctIndex: 1,
    explanation:
      "Matching characters extend the common subsequence from the top-left diagonal.",
  },
};

export interface DynamicProgrammingVisualizerProps {
  initialMode?: DpMode;
  title?: string;
  onOpenCode?: () => void;
}

export function DynamicProgrammingVisualizer({
  initialMode = "knapsack-01",
  title,
  onOpenCode,
}: DynamicProgrammingVisualizerProps) {
  const [mode, setMode] = useState<DpMode>(initialMode);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showPredict, setShowPredict] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);

  const steps = useMemo(() => generateDpTrace(mode), [mode]);
  const safeIdx = Math.min(stepIdx, Math.max(steps.length - 1, 0));
  const step = steps[safeIdx]!;
  const atEnd = safeIdx >= steps.length - 1;

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => {
        const next = Math.min(safeIdx + 1, steps.length - 1);
        setStepIdx(next);
        if (next >= steps.length - 1) setIsPlaying(false);
      },
      reduced ? 120 : 420,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIdx, steps.length]);

  const pred = PREDICT_BY_MODE[mode];

  return (
    <section
      className={styles.shell}
      aria-label="Interactive dynamic programming table visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>{title ?? MODE_TITLES[mode]}</h3>
        <div className={styles.tabRow}>
          <button
            type="button"
            className={
              showPredict ? `${styles.pill} ${styles.pillActive}` : styles.pill
            }
            aria-pressed={showPredict}
            onClick={() => setShowPredict((v) => !v)}
          >
            Predict
          </button>
          <button
            type="button"
            className={
              showCustomize
                ? `${styles.pill} ${styles.pillActive}`
                : styles.pill
            }
            aria-expanded={showCustomize}
            onClick={() => setShowCustomize((v) => !v)}
          >
            {showCustomize ? "Done" : "Customize"}
          </button>
        </div>
      </div>

      {showCustomize && (
        <div className={styles.customizeDrawer}>
          <div className={styles.tabRow} role="group" aria-label="DP mode">
            {(
              [
                ["knapsack-01", "0/1 Knapsack"],
                ["lcs", "LCS"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                className={
                  mode === id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={mode === id}
                onClick={() => {
                  setMode(id);
                  setStepIdx(0);
                  setIsPlaying(false);
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {showPredict && (
        <PredictBar
          key={mode}
          prompt={pred.prompt}
          options={pred.options}
          correctIndex={pred.correctIndex}
          explanation={pred.explanation}
        />
      )}

      <div className={styles.splitStage}>
        <div className={styles.treeStage}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th />
                  {step.colLabels.map((lbl) => (
                    <th key={lbl} style={{ textAlign: "center" }}>
                      {lbl}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {step.table.map((row, r) => (
                  <tr key={step.rowLabels[r]}>
                    <th style={{ whiteSpace: "nowrap" }}>
                      {step.rowLabels[r]}
                    </th>
                    {row.map((val, c) => {
                      const isActive =
                        step.activeCell?.r === r && step.activeCell?.c === c;
                      const isParent = step.parentCells.some(
                        (p) => p.r === r && p.c === c,
                      );
                      const isTrace = step.tracebackCells.some(
                        (t) => t.r === r && t.c === c,
                      );
                      const bg = isTrace
                        ? "rgba(48, 209, 88, 0.24)"
                        : isActive
                          ? "rgba(10, 132, 255, 0.28)"
                          : isParent
                            ? "rgba(255, 159, 10, 0.24)"
                            : "transparent";
                      const color = isTrace
                        ? "#30d158"
                        : isActive
                          ? "#409cff"
                          : isParent
                            ? "#ff9f0a"
                            : val === null
                              ? "#3f3f46"
                              : "#f5f5f7";
                      return (
                        <td
                          key={c}
                          className={styles.cellMotion}
                          style={{
                            textAlign: "center",
                            background: bg,
                            color,
                            fontWeight:
                              isActive || isTrace || isParent ? 700 : 500,
                            borderRadius: "8px",
                          }}
                        >
                          {val === null ? "·" : val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.captionSub} style={{ marginTop: "0.75rem" }}>
            {step.formula}
          </p>
        </div>

        <CodeSyncPane
          lines={DP_CODE_LINES[mode]}
          activeLine={step.activeCodeLine}
          title={MODE_TITLES[mode]}
        />
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {steps.length}: {step.headline}
      </p>

      <div className={styles.dockRow}>
        <div
          className={styles.dock}
          role="group"
          aria-label="Playback controls"
        >
          <button
            type="button"
            className={styles.dockBtn}
            disabled={safeIdx === 0}
            onClick={() => {
              setIsPlaying(false);
              setStepIdx((i) => Math.max(0, i - 1));
            }}
          >
            ← Back
          </button>
          <button
            type="button"
            className={`${styles.dockBtn} ${styles.dockPrimary}`}
            onClick={() => {
              if (atEnd) {
                setStepIdx(0);
                setIsPlaying(true);
              } else {
                setIsPlaying((p) => !p);
              }
            }}
          >
            {isPlaying && !atEnd ? "Pause" : atEnd ? "Replay" : "Play"}
          </button>
          <button
            type="button"
            className={styles.dockBtn}
            disabled={atEnd}
            onClick={() => {
              setIsPlaying(false);
              setStepIdx((i) => Math.min(steps.length - 1, i + 1));
            }}
          >
            Next →
          </button>
          <button
            type="button"
            className={styles.dockBtn}
            onClick={() => {
              setIsPlaying(false);
              setStepIdx(0);
            }}
          >
            Reset
          </button>
        </div>
        {onOpenCode && (
          <button
            type="button"
            className={styles.codeLinkBtn}
            onClick={onOpenCode}
          >
            Write Code in KIKIZA LIVE →
          </button>
        )}
      </div>
    </section>
  );
}
