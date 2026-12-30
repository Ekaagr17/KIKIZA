"use client";

import { useEffect, useId, useState } from "react";
import {
  DEFAULT_CONCEPT_FLOW,
  getConceptFlowInputSummary,
  type ConceptFlowNode,
  type ConceptFlowSpec,
} from "@/lib/simulations/concept-flow";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

function tonePalette(
  tone: ConceptFlowNode["tone"],
  isActive: boolean,
  isDone: boolean,
): { fill: string; stroke: string; text: string } {
  if (isActive) {
    if (tone === "amber") {
      return {
        fill: "rgba(245, 158, 11, 0.24)",
        stroke: "#f59e0b",
        text: "#f8fafc",
      };
    }
    if (tone === "green") {
      return {
        fill: "rgba(16, 185, 129, 0.24)",
        stroke: "#10b981",
        text: "#f8fafc",
      };
    }
    if (tone === "red") {
      return {
        fill: "rgba(244, 63, 94, 0.22)",
        stroke: "#f43f5e",
        text: "#f8fafc",
      };
    }
    return {
      fill: "rgba(56, 189, 248, 0.22)",
      stroke: "#38bdf8",
      text: "#f8fafc",
    };
  }
  if (isDone) {
    return {
      fill: "rgba(16, 185, 129, 0.12)",
      stroke: "rgba(16, 185, 129, 0.65)",
      text: "#cbd5e1",
    };
  }
  return {
    fill: "#131c2d",
    stroke: "rgba(148, 163, 184, 0.28)",
    text: "#cbd5e1",
  };
}

export interface ConceptFlowVisualizerProps {
  spec?: ConceptFlowSpec;
  onOpenCode?: () => void;
}

export function ConceptFlowVisualizer({
  spec = DEFAULT_CONCEPT_FLOW,
  onOpenCode,
}: ConceptFlowVisualizerProps) {
  const arrowId = `cflow-arr-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const arrowActiveId = `cflow-arr-act-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const safeIdx = Math.min(stepIdx, Math.max(spec.steps.length - 1, 0));
  const step = spec.steps[safeIdx]!;
  const atEnd = safeIdx >= spec.steps.length - 1;

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () => {
        const next = Math.min(safeIdx + 1, spec.steps.length - 1);
        setStepIdx(next);
        if (next >= spec.steps.length - 1) setIsPlaying(false);
      },
      reduced ? 250 : 1000,
    );
    return () => window.clearTimeout(t);
  }, [isPlaying, atEnd, safeIdx, spec.steps.length]);

  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const hasCode = Boolean(spec.codeLines && spec.codeLines.length > 0);
  const inputPills = getConceptFlowInputSummary(spec);

  return (
    <section
      className={styles.shell}
      aria-label={`Interactive step-by-step diagram: ${spec.title}`}
    >
      <div className={styles.header}>
        <h3 className={styles.title}>{spec.title}</h3>
      </div>

      <InputDataBar items={inputPills} />

      <div className={hasCode ? styles.splitStage : undefined}>
        <div className={styles.treeStage}>
          <svg
            viewBox="0 0 640 240"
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
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#475569" />
              </marker>
              <marker
                id={arrowActiveId}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#38bdf8" />
              </marker>
            </defs>

            {spec.edges.map((e, i) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const isAct =
                step.activeEdge?.from === e.from &&
                step.activeEdge?.to === e.to;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy) || 1;
              const pad = 54;
              const x1 = a.x + (dx / dist) * Math.min(pad, dist * 0.35);
              const y1 = a.y + (dy / dist) * Math.min(28, dist * 0.35);
              const x2 = b.x - (dx / dist) * Math.min(pad, dist * 0.35);
              const y2 = b.y - (dy / dist) * Math.min(28, dist * 0.35);
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              return (
                <g key={`${e.from}-${e.to}-${i}`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isAct ? "#38bdf8" : "#475569"}
                    strokeWidth={isAct ? 2.6 : 1.6}
                    markerEnd={`url(#${isAct ? arrowActiveId : arrowId})`}
                    className={styles.svgTransition}
                  />
                  {isAct && step.activeEdge?.token ? (
                    <g>
                      <rect
                        x={mx - 34}
                        y={my - 20}
                        width={68}
                        height={18}
                        rx={9}
                        fill="#38bdf8"
                      />
                      <text
                        x={mx}
                        y={my - 8}
                        textAnchor="middle"
                        fill="#02131f"
                        fontSize={9.5}
                        fontWeight={700}
                        fontFamily="var(--font-mono)"
                      >
                        {step.activeEdge.token.slice(0, 10)}
                      </text>
                    </g>
                  ) : (
                    e.label && (
                      <text
                        x={mx}
                        y={my - 7}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize={9.5}
                        fontFamily="var(--font-mono)"
                      >
                        {e.label}
                      </text>
                    )
                  )}
                </g>
              );
            })}

            {spec.nodes.map((node) => {
              const isAct = step.activeNodes.includes(node.id);
              const isDone = (step.completedNodes ?? []).includes(node.id);
              const pal = tonePalette(node.tone, isAct, isDone);
              const w = 108;
              const h = node.sublabel ? 52 : 42;
              return (
                <g key={node.id}>
                  <rect
                    x={node.x - w / 2}
                    y={node.y - h / 2}
                    width={w}
                    height={h}
                    rx={12}
                    fill={pal.fill}
                    stroke={pal.stroke}
                    strokeWidth={isAct ? 2.4 : 1.6}
                    className={styles.svgTransition}
                  />
                  <text
                    x={node.x}
                    y={node.sublabel ? node.y - 4 : node.y + 4}
                    textAnchor="middle"
                    fill={pal.text}
                    fontSize={11.5}
                    fontWeight={600}
                    fontFamily="var(--font-mono)"
                  >
                    {node.label.slice(0, 14)}
                  </text>
                  {node.sublabel && (
                    <text
                      x={node.x}
                      y={node.y + 13}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize={9.2}
                      fontFamily="var(--font-mono)"
                    >
                      {node.sublabel.slice(0, 16)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {step.metrics && step.metrics.length > 0 && (
            <div className={styles.metrics} style={{ marginTop: "0.75rem" }}>
              {step.metrics.map((m) => (
                <div key={m.label} className={styles.metric}>
                  <span className={styles.metricLabel}>{m.label}</span>
                  <span className={styles.metricVal}>{m.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {hasCode && (
          <CodeSyncPane
            lines={spec.codeLines!}
            activeLine={step.activeCodeLine ?? 1}
            title={spec.codeTitle ?? "Trace"}
          />
        )}
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {spec.steps.length}: {step.headline}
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
              setStepIdx((i) => Math.min(spec.steps.length - 1, i + 1));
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
