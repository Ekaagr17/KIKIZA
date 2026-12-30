"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  generateTreeTrace,
  TREE_CODE_LINES,
  type TreeBacktrackMode,
  type TreeNodeState,
} from "@/lib/simulations/tree-backtracking";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { PredictBar } from "./PredictBar";

const MODE_LABELS: ReadonlyArray<{ id: TreeBacktrackMode; label: string }> = [
  { id: "bst-build", label: "BST Build" },
  { id: "backtracking", label: "Backtracking" },
  { id: "branch-and-bound", label: "Branch & Bound" },
];

const MODE_TITLES: Record<TreeBacktrackMode, string> = {
  "bst-build": "Binary Search Tree Generation",
  backtracking: "Subset Sum Backtracking",
  "branch-and-bound": "0/1 Knapsack Branch & Bound",
};

const PREDICT_BY_MODE: Record<
  TreeBacktrackMode,
  {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }
> = {
  "bst-build": {
    prompt:
      "When inserting 40 into a BST with root 50 and left child 30, where does it go?",
    options: ["Left of 30", "Right of 30", "Right of 50"],
    correctIndex: 1,
    explanation: "40 < 50 (go left to 30), then 40 > 30 (insert right of 30).",
  },
  backtracking: {
    prompt:
      "With target = 7 and current sum = 3, what happens if we include 5?",
    options: ["Solution found", "Pruned (8 > 7)", "Keep expanding"],
    correctIndex: 1,
    explanation:
      "3 + 5 = 8 exceeds target 7, so the branch is pruned immediately.",
  },
  "branch-and-bound": {
    prompt:
      "If current best profit is 65 and a branch has upper bound 62, what happens?",
    options: ["Prune entire branch", "Expand left child", "Update best = 62"],
    correctIndex: 0,
    explanation:
      "Since upper bound 62 ≤ best 65, it can never beat the best solution.",
  },
};

function nodeColors(state: TreeNodeState): {
  fill: string;
  stroke: string;
  text: string;
} {
  if (state === "active") {
    return {
      fill: "rgba(255, 30, 66, 0.2)",
      stroke: "#ff1e42",
      text: "#f7f8fc",
    };
  }
  if (state === "solution") {
    return {
      fill: "rgba(0, 230, 118, 0.2)",
      stroke: "#00e676",
      text: "#f7f8fc",
    };
  }
  if (state === "pruned") {
    return {
      fill: "rgba(255, 42, 133, 0.18)",
      stroke: "#ff2a85",
      text: "#fda4af",
    };
  }
  if (state === "backtracked") {
    return { fill: "#151722", stroke: "#31344d", text: "#848aa6" };
  }
  return {
    fill: "#1e2130",
    stroke: "rgba(255, 255, 255, 0.20)",
    text: "#f7f8fc",
  };
}

export interface TreeBacktrackingVisualizerProps {
  initialMode?: TreeBacktrackMode;
  title?: string;
  onOpenCode?: () => void;
}

export function TreeBacktrackingVisualizer({
  initialMode = "bst-build",
  title,
  onOpenCode,
}: TreeBacktrackingVisualizerProps) {
  const arrowId = `tree-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [mode, setMode] = useState<TreeBacktrackMode>(initialMode);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showPredict, setShowPredict] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);

  const steps = useMemo(() => generateTreeTrace(mode), [mode]);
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
      reduced ? 250 : 900,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIdx, steps.length]);

  const byId = new Map(step.nodes.map((n) => [n.id, n]));
  const pred = PREDICT_BY_MODE[mode];

  return (
    <section
      className={styles.shell}
      aria-label="Interactive generative tree, backtracking, and branch-and-bound visualizer"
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
          <div className={styles.tabRow} role="group" aria-label="Tree mode">
            {MODE_LABELS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={
                  mode === m.id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={mode === m.id}
                onClick={() => {
                  setMode(m.id);
                  setStepIdx(0);
                  setIsPlaying(false);
                }}
              >
                {m.label}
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
          <svg
            viewBox="0 0 600 330"
            className={styles.svg}
            role="img"
            aria-label={step.headline}
          >
            <defs>
              <marker
                id={arrowId}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#52525b" />
              </marker>
            </defs>

            {step.nodes.length === 0 && (
              <text
                x={300}
                y={165}
                textAnchor="middle"
                fill="#6e6e73"
                fontSize={14}
                fontFamily="var(--font-sans)"
              >
                Press Play or Next to generate nodes top-down
              </text>
            )}

            {/* Edges */}
            {step.nodes.map((node) => {
              if (!node.parentId) return null;
              const parent = byId.get(node.parentId);
              if (!parent) return null;
              const edgeColor =
                node.state === "solution"
                  ? "#00e676"
                  : node.state === "pruned"
                    ? "#ff2a85"
                    : node.state === "active"
                      ? "#ff1e42"
                      : "#31344d";
              return (
                <g key={`e-${node.id}`}>
                  <line
                    x1={parent.x}
                    y1={parent.y + 24}
                    x2={node.x}
                    y2={node.y - 25}
                    stroke={edgeColor}
                    strokeWidth={node.state === "solution" ? 2.6 : 1.8}
                    strokeDasharray={
                      node.state === "pruned" ? "4 3" : undefined
                    }
                    markerEnd={`url(#${arrowId})`}
                    className={styles.svgTransition}
                  />
                  {node.edgeLabel && (
                    <text
                      x={(parent.x + node.x) / 2}
                      y={(parent.y + node.y) / 2 - 2}
                      textAnchor="middle"
                      fill="#8e8e93"
                      fontSize={9}
                      fontFamily="var(--font-mono)"
                    >
                      {node.edgeLabel}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {step.nodes.map((node) => {
              const palette = nodeColors(node.state);
              const w = mode === "bst-build" ? 66 : 112;
              return (
                <g
                  key={node.id}
                  opacity={node.state === "backtracked" ? 0.55 : 1}
                >
                  <rect
                    x={node.x - w / 2}
                    y={node.y - 23}
                    width={w}
                    height={node.sublabel ? 48 : 44}
                    rx={14}
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={2}
                    className={styles.svgTransition}
                  />
                  <text
                    x={node.x}
                    y={node.sublabel ? node.y - 4 : node.y + 4}
                    textAnchor="middle"
                    fill={palette.text}
                    fontSize={12.5}
                    fontWeight={600}
                    fontFamily="var(--font-mono)"
                  >
                    {node.label}
                  </text>
                  {node.sublabel && (
                    <text
                      x={node.x}
                      y={node.y + 14}
                      textAnchor="middle"
                      fill={node.state === "pruned" ? "#fda4af" : "#b4b9d0"}
                      fontSize={9.5}
                      fontFamily="var(--font-mono)"
                    >
                      {node.sublabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <CodeSyncPane
          lines={TREE_CODE_LINES[mode]}
          activeLine={step.activeCodeLine}
          title={MODE_TITLES[mode]}
        />
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {steps.length}: {step.headline}
        {step.bestSummary ? ` · ${step.bestSummary}` : ""}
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
