"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_HUFFMAN_INPUT,
  HUFFMAN_CODE_LINES,
  generateHuffmanTrace,
  parseHuffmanInput,
  type HuffmanNode,
} from "@/lib/simulations/greedy-huffman";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

interface PositionedNode {
  id: string;
  x: number;
  y: number;
  node: HuffmanNode;
  edgeLabel?: "0" | "1";
  parentId?: string;
}

function layoutTree(
  rootId: string | undefined,
  nodes: Record<string, HuffmanNode>,
  width: number,
): PositionedNode[] {
  if (!rootId || !nodes[rootId]) return [];
  const leafCount = (id: string): number => {
    const n = nodes[id];
    if (!n || n.isLeaf) return 1;
    return leafCount(n.left ?? "") + leafCount(n.right ?? "");
  };
  const out: PositionedNode[] = [];
  const walk = (
    id: string,
    xMin: number,
    xMax: number,
    depth: number,
    edgeLabel?: "0" | "1",
    parentId?: string,
  ) => {
    const node = nodes[id];
    if (!node) return;
    const x = (xMin + xMax) / 2;
    const y = 36 + depth * 64;
    out.push({ id, x, y, node, edgeLabel, parentId });
    if (!node.isLeaf && node.left && node.right) {
      const lLeaves = leafCount(node.left);
      const rLeaves = leafCount(node.right);
      const mid = xMin + ((xMax - xMin) * lLeaves) / (lLeaves + rLeaves);
      walk(node.left, xMin, mid, depth + 1, "0", id);
      walk(node.right, mid, xMax, depth + 1, "1", id);
    }
  };
  walk(rootId, 28, Math.max(360, width - 28), 0);
  return out;
}

export function GreedyHuffmanVisualizer({
  title = "Huffman Coding & Greedy Min-Heap",
  onOpenCode,
}: {
  title?: string;
  onOpenCode?: () => void;
}) {
  const [rawInput, setRawInput] = useState(DEFAULT_HUFFMAN_INPUT);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const freqs = useMemo(() => parseHuffmanInput(rawInput), [rawInput]);
  const steps = useMemo(() => generateHuffmanTrace(freqs), [freqs]);
  const safeIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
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
      reduced ? 180 : 950,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIdx, steps.length]);

  const activeRoot =
    step.mergedId ??
    (step.queue.length === 1 ? step.queue[0]?.id : undefined) ??
    undefined;
  const positioned = useMemo(
    () => layoutTree(activeRoot, step.nodes, 560),
    [activeRoot, step.nodes],
  );
  const posMap = useMemo(() => {
    const m = new Map<string, PositionedNode>();
    for (const p of positioned) m.set(p.id, p);
    return m;
  }, [positioned]);

  const maxDepth = positioned.reduce((d, p) => Math.max(d, p.y), 120);
  const svgH = Math.max(240, maxDepth + 44);
  const savedPct =
    step.totalBits > 0
      ? Math.round((1 - step.totalBits / Math.max(1, step.fixedBits)) * 100)
      : null;

  return (
    <section
      className={styles.shell}
      aria-label="Interactive Huffman coding and greedy min-heap visualizer"
    >
      <InputDataBar
        items={freqs.map((f) => ({ label: f.symbol, value: String(f.freq) }))}
        onReset={() => {
          setRawInput(DEFAULT_HUFFMAN_INPUT);
          setStepIdx(0);
          setIsPlaying(false);
        }}
        editContent={
          <label className={`${styles.field} ${styles.fieldGrow}`}>
            <span className={styles.label}>
              Symbol frequencies (e.g. A:45, B:13, C:12, D:16, E:9, F:5)
            </span>
            <input
              className={styles.input}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setStepIdx(0);
                setIsPlaying(false);
              }}
            />
          </label>
        }
      />

      <div className={styles.header}>
        <h3 className={styles.title}>{title}</h3>
        {savedPct !== null && (
          <span
            className="mono"
            style={{ fontSize: "0.82rem", color: "var(--accent-ok)" }}
          >
            {step.totalBits} bits vs {step.fixedBits} fixed ({savedPct}% saved)
          </span>
        )}
      </div>

      {/* Min-Heap Priority Queue Strip */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          alignItems: "center",
          padding: "12px 16px",
          borderRadius: "var(--radius-inset)",
          background: "var(--bg-recessed)",
          border: "1px solid var(--border)",
        }}
        aria-label="Min-heap queue"
      >
        <span
          style={{
            fontSize: "12px",
            color: "var(--text-muted)",
            marginRight: "4px",
          }}
        >
          Min-heap
        </span>
        {step.queue.map((item) => {
          const isExt = step.extractedIds.includes(item.id);
          const isMerged = step.mergedId === item.id;
          return (
            <span
              key={item.id}
              className="mono"
              style={{
                fontSize: "12px",
                padding: "4px 10px",
                borderRadius: "6px",
                background: isMerged
                  ? "rgba(0, 230, 118, 0.16)"
                  : isExt
                    ? "var(--accent-ui-tint)"
                    : "var(--surface-elevated)",
                border: isMerged
                  ? "1px solid var(--accent-ok)"
                  : isExt
                    ? "1px solid var(--accent)"
                    : "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              {item.isLeaf ? item.label : "node"}: {item.freq}
            </span>
          );
        })}
      </div>

      <div className={styles.splitStage}>
        <div className={styles.treeStage}>
          {positioned.length > 0 ? (
            <svg
              viewBox={`0 0 560 ${svgH}`}
              className={styles.svg}
              role="img"
              aria-label={step.headline}
            >
              {positioned.map((p) => {
                if (!p.parentId) return null;
                const parent = posMap.get(p.parentId);
                if (!parent) return null;
                return (
                  <g key={`e-${p.id}`}>
                    <line
                      x1={parent.x}
                      y1={parent.y + 18}
                      x2={p.x}
                      y2={p.y - 18}
                      stroke="rgba(255, 255, 255, 0.30)"
                      strokeWidth="1.5"
                    />
                    <text
                      x={
                        (parent.x + p.x) / 2 + (p.edgeLabel === "0" ? -10 : 10)
                      }
                      y={(parent.y + p.y) / 2 + 2}
                      textAnchor="middle"
                      fill={
                        p.edgeLabel === "0" ? "var(--accent-warn)" : "#00e5ff"
                      }
                      fontSize="12"
                      fontFamily="var(--font-mono)"
                      fontWeight="600"
                    >
                      {p.edgeLabel}
                    </text>
                  </g>
                );
              })}

              {positioned.map((p) => {
                const isNew = p.id === step.mergedId;
                return (
                  <g key={p.id}>
                    <rect
                      x={p.x - (p.node.isLeaf ? 26 : 24)}
                      y={p.y - 18}
                      width={p.node.isLeaf ? 52 : 48}
                      height={36}
                      rx={8}
                      fill={
                        isNew
                          ? "var(--accent-ui-tint)"
                          : p.node.isLeaf
                            ? "var(--surface)"
                            : "var(--surface-elevated)"
                      }
                      stroke={
                        isNew
                          ? "var(--accent)"
                          : p.node.isLeaf
                            ? "var(--accent-ok)"
                            : "rgba(255, 255, 255, 0.26)"
                      }
                      strokeWidth={isNew ? 2 : 1.25}
                    />
                    <text
                      x={p.x}
                      y={p.y + 4}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontSize="12"
                      fontFamily="var(--font-mono)"
                      fontWeight="500"
                    >
                      {p.node.isLeaf
                        ? `${p.node.label}:${p.node.freq}`
                        : String(p.node.freq)}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <p
              style={{
                color: "var(--text-muted)",
                fontSize: "0.9rem",
                textAlign: "center",
              }}
            >
              Press Next to extract the two lowest-frequency nodes and build the
              first merge tree.
            </p>
          )}

          {Object.keys(step.codes).length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                marginTop: "12px",
              }}
            >
              {Object.entries(step.codes)
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([sym, code]) => (
                  <span
                    key={sym}
                    className="mono"
                    style={{
                      fontSize: "12px",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      background: "rgba(0, 230, 118, 0.14)",
                      border: "1px solid rgba(0, 230, 118, 0.4)",
                      color: "var(--accent-ok)",
                    }}
                  >
                    {sym} = {code}
                  </span>
                ))}
            </div>
          )}
        </div>

        <CodeSyncPane
          lines={HUFFMAN_CODE_LINES}
          activeLine={step.activeCodeLine}
          title="Huffman Merge"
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
