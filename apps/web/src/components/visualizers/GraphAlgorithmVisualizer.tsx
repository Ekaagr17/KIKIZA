"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  generateGraphAlgoTrace,
  getGraphInputSummary,
  GRAPH_CODE_LINES,
  GRAPH_DEFAULT_PRESETS,
  type GraphAlgoMode,
  type GraphPreset,
} from "@/lib/simulations/graph-algorithms";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

const MODES: ReadonlyArray<{ id: GraphAlgoMode; label: string }> = [
  { id: "bfs", label: "BFS" },
  { id: "dfs", label: "DFS" },
  { id: "dijkstra", label: "Dijkstra" },
  { id: "mst-kruskal", label: "Kruskal MST" },
  { id: "toposort", label: "Topo Sort" },
];

export interface GraphAlgorithmVisualizerProps {
  initialMode?: GraphAlgoMode;
  title?: string;
  customPreset?: GraphPreset;
  onOpenCode?: () => void;
}

export function GraphAlgorithmVisualizer({
  initialMode = "bfs",
  title,
  customPreset,
  onOpenCode,
}: GraphAlgorithmVisualizerProps) {
  const arrowId = `graph-arr-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [mode, setMode] = useState<GraphAlgoMode>(initialMode);
  const preset = customPreset ?? GRAPH_DEFAULT_PRESETS[mode];
  const [source, setSource] = useState<string>(preset.source);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const effectiveSource = preset.nodes.some((n) => n.id === source)
    ? source
    : preset.source;

  const steps = useMemo(
    () => generateGraphAlgoTrace(mode, preset, effectiveSource),
    [mode, preset, effectiveSource],
  );
  const inputPills = useMemo(
    () => getGraphInputSummary(mode, preset, effectiveSource),
    [mode, preset, effectiveSource],
  );

  const safeIdx = Math.min(stepIdx, Math.max(steps.length - 1, 0));
  const step = steps[safeIdx]!;
  const atEnd = safeIdx >= steps.length - 1;

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () => {
        const next = Math.min(safeIdx + 1, steps.length - 1);
        setStepIdx(next);
        if (next >= steps.length - 1) setIsPlaying(false);
      },
      reduced ? 250 : 850,
    );
    return () => window.clearTimeout(t);
  }, [isPlaying, atEnd, safeIdx, steps.length]);

  const byId = new Map(preset.nodes.map((n) => [n.id, n]));
  const matchEdge = (
    list: Array<{ from: string; to: string }>,
    u: string,
    v: string,
  ) =>
    list.some(
      (e) => (e.from === u && e.to === v) || (e.from === v && e.to === u),
    );

  return (
    <section
      className={styles.shell}
      aria-label="Interactive graph algorithms visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          {title ??
            `Graph Algorithms — ${MODES.find((m) => m.id === mode)?.label}`}
        </h3>
        <div className={styles.tabRow} role="group" aria-label="Graph mode">
          {MODES.map((m) => (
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
                setSource((customPreset ?? GRAPH_DEFAULT_PRESETS[m.id]).source);
                setStepIdx(0);
                setIsPlaying(false);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <InputDataBar
        items={inputPills}
        editContent={
          <div className={styles.row}>
            <label className={styles.field}>
              <span className={styles.label}>Source Vertex</span>
              <select
                className={styles.input}
                value={effectiveSource}
                onChange={(e) => {
                  setSource(e.target.value);
                  setStepIdx(0);
                  setIsPlaying(false);
                }}
              >
                {preset.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
        onReset={() => {
          setSource(preset.source);
          setStepIdx(0);
          setIsPlaying(false);
        }}
      />

      <div className={styles.splitStage}>
        <div className={styles.treeStage}>
          <svg
            viewBox="0 0 600 300"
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
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#64748b" />
              </marker>
            </defs>

            {preset.edges.map((edge, idx) => {
              const a = byId.get(edge.from);
              const b = byId.get(edge.to);
              if (!a || !b) return null;
              const isAct =
                step.activeEdge !== null &&
                matchEdge([step.activeEdge], edge.from, edge.to);
              const isAcc = matchEdge(step.acceptedEdges, edge.from, edge.to);
              const isRej = matchEdge(step.rejectedEdges, edge.from, edge.to);
              const stroke = isAct
                ? "#f59e0b"
                : isRej
                  ? "#f43f5e"
                  : isAcc
                    ? "#10b981"
                    : "#334155";
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              return (
                <g key={`${edge.from}-${edge.to}-${idx}`}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={stroke}
                    strokeWidth={isAct || isAcc ? 3 : 1.8}
                    strokeDasharray={isRej ? "5 4" : undefined}
                    markerEnd={edge.directed ? `url(#${arrowId})` : undefined}
                    className={styles.svgTransition}
                  />
                  {edge.weight !== undefined && (
                    <g>
                      <circle cx={mx} cy={my} r={11} fill="#090e18" />
                      <text
                        x={mx}
                        y={my + 4}
                        textAnchor="middle"
                        fill={isAct ? "#fcd34d" : "#cbd5e1"}
                        fontSize={11}
                        fontWeight={600}
                        fontFamily="var(--font-mono)"
                      >
                        {edge.weight}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {preset.nodes.map((node) => {
              const isAct = step.activeNode === node.id;
              const isVis = step.visitedNodes.includes(node.id);
              const fill = isAct
                ? "#38bdf8"
                : isVis
                  ? "rgba(16, 185, 129, 0.25)"
                  : "#131c2d";
              const stroke = isAct
                ? "#7dd3fc"
                : isVis
                  ? "#10b981"
                  : "rgba(148,163,184,0.35)";
              return (
                <g key={node.id}>
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={24}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={2.2}
                    className={styles.svgTransition}
                  />
                  <text
                    x={node.x}
                    y={node.y + 5}
                    textAnchor="middle"
                    fill={isAct ? "#02131f" : "#f8fafc"}
                    fontSize={14}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className={styles.metrics} style={{ marginTop: "0.75rem" }}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>{step.frontierLabel}</span>
              <span className={styles.metricVal}>
                [{step.frontier.join(", ") || "empty"}]
              </span>
            </div>
            {step.tableRows.map((row) => (
              <div key={row.key} className={styles.metric}>
                <span className={styles.metricLabel}>{row.key}</span>
                <span
                  className={
                    row.highlight
                      ? `${styles.metricVal} ${styles.accentOk}`
                      : styles.metricVal
                  }
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <CodeSyncPane
          lines={GRAPH_CODE_LINES[mode]}
          activeLine={step.activeCodeLine}
          title={`${step.tableTitle}`}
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
              } else setIsPlaying((p) => !p);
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
