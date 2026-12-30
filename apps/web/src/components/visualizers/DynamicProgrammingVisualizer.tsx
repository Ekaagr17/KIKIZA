"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DP_CODE_LINES,
  generateDpTrace,
  type DpMode,
} from "@/lib/simulations/dynamic-programming";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";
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
      "When item i fits (wt[i] <= w), which two prior cells does dp[i][w] depend on?",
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
  const [s1, setS1] = useState("ABCB");
  const [s2, setS2] = useState("BDCB");
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showPredict, setShowPredict] = useState(false);

  const cleanS1 = (s1.toUpperCase().replace(/[^A-Z0-9]/g, "") || "ABCB").slice(
    0,
    7,
  );
  const cleanS2 = (s2.toUpperCase().replace(/[^A-Z0-9]/g, "") || "BDCB").slice(
    0,
    7,
  );

  const steps = useMemo(
    () => generateDpTrace(mode, cleanS1, cleanS2),
    [mode, cleanS1, cleanS2],
  );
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
  const activeI = step.activeCell ? step.activeCell.r - 1 : -1;
  const activeJ = step.activeCell ? step.activeCell.c - 1 : -1;

  const inputItems =
    mode === "lcs"
      ? [
          { label: "S1", value: cleanS1 },
          { label: "S2", value: cleanS2 },
        ]
      : [
          { label: "Weights", value: "[2, 3, 4]" },
          { label: "Values", value: "[3, 4, 5]" },
          { label: "Capacity", value: "5" },
        ];

  return (
    <section
      className={styles.shell}
      aria-label="Interactive dynamic programming table visualizer"
    >
      <InputDataBar
        items={inputItems}
        onReset={() => {
          setS1("ABCB");
          setS2("BDCB");
          setStepIdx(0);
          setIsPlaying(false);
        }}
        editContent={
          <div className={styles.row} style={{ alignItems: "flex-end" }}>
            <div className={styles.tabRow} role="group" aria-label="DP mode">
              {(
                [
                  ["lcs", "LCS"],
                  ["knapsack-01", "0/1 Knapsack"],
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
            {mode === "lcs" && (
              <>
                <label className={styles.field}>
                  <span className={styles.label}>String S1 (max 7)</span>
                  <input
                    className={styles.input}
                    value={s1}
                    maxLength={7}
                    onChange={(e) => {
                      setS1(e.target.value);
                      setStepIdx(0);
                      setIsPlaying(false);
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>String S2 (max 7)</span>
                  <input
                    className={styles.input}
                    value={s2}
                    maxLength={7}
                    onChange={(e) => {
                      setS2(e.target.value);
                      setStepIdx(0);
                      setIsPlaying(false);
                    }}
                  />
                </label>
              </>
            )}
          </div>
        }
      />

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
        </div>
      </div>

      {/* Always-visible S1 & S2 character pills above the LCS table */}
      {mode === "lcs" && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "16px",
            alignItems: "center",
            padding: "12px 16px",
            borderRadius: "var(--radius-inset)",
            background: "var(--bg-recessed)",
            border: "1px solid var(--border)",
          }}
          aria-label="LCS character sequences"
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              S1
            </span>
            {cleanS1.split("").map((ch, i) => {
              const hot = i === activeI;
              return (
                <span
                  key={`s1-${i}`}
                  className="mono"
                  style={{
                    minWidth: "28px",
                    height: "28px",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 500,
                    background: hot
                      ? "var(--accent-ui-tint)"
                      : "var(--surface-elevated)",
                    border: hot
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border)",
                    color: hot ? "var(--accent-hover)" : "var(--text-primary)",
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              S2
            </span>
            {cleanS2.split("").map((ch, j) => {
              const hot = j === activeJ;
              return (
                <span
                  key={`s2-${j}`}
                  className="mono"
                  style={{
                    minWidth: "28px",
                    height: "28px",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 500,
                    background: hot
                      ? "rgba(255, 230, 0, 0.16)"
                      : "var(--surface-elevated)",
                    border: hot
                      ? "1px solid var(--accent-warn)"
                      : "1px solid var(--border)",
                    color: hot ? "var(--accent-warn)" : "var(--text-primary)",
                  }}
                >
                  {ch}
                </span>
              );
            })}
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
                  <tr key={`${step.rowLabels[r]}-${r}`}>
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
                        ? "rgba(0, 230, 118, 0.18)"
                        : isActive
                          ? "var(--accent-ui-tint)"
                          : isParent
                            ? "rgba(255, 230, 0, 0.16)"
                            : "transparent";
                      const color = isTrace
                        ? "var(--accent-ok)"
                        : isActive
                          ? "var(--accent-hover)"
                          : isParent
                            ? "var(--accent-warn)"
                            : val === null
                              ? "var(--text-muted)"
                              : "var(--text-primary)";
                      return (
                        <td
                          key={c}
                          className={styles.cellMotion}
                          style={{
                            textAlign: "center",
                            background: bg,
                            color,
                            fontWeight:
                              isActive || isTrace || isParent ? 600 : 500,
                            borderRadius: "6px",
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
            Open KIKIZA LIVE
          </button>
        )}
      </div>
    </section>
  );
}
