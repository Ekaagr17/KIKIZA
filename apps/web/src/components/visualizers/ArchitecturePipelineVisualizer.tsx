"use client";

import { useMemo, useState } from "react";
import {
  generateCacheTrace,
  generatePipelineTrace,
  getArchInputSummary,
  MEMORY_TIERS,
  type ArchMode,
} from "@/lib/simulations/architecture-pipeline";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

const MODES: ReadonlyArray<{ id: ArchMode; label: string }> = [
  { id: "pipeline-5", label: "5-Stage Pipeline" },
  { id: "cache-mapping", label: "Cache Mapping" },
  { id: "memory-hierarchy", label: "Memory Hierarchy" },
];

function cellClass(stage: string): string {
  if (stage === "IF") return `${styles.pipeCell} ${styles.pipeIF}`;
  if (stage === "ID") return `${styles.pipeCell} ${styles.pipeID}`;
  if (stage === "EX") return `${styles.pipeCell} ${styles.pipeEX}`;
  if (stage === "MEM") return `${styles.pipeCell} ${styles.pipeMEM}`;
  if (stage === "WB") return `${styles.pipeCell} ${styles.pipeWB}`;
  if (stage === "STALL") return `${styles.pipeCell} ${styles.pipeSTALL}`;
  return styles.pipeCell ?? "";
}

export interface ArchitecturePipelineVisualizerProps {
  initialMode?: ArchMode;
  title?: string;
}

export function ArchitecturePipelineVisualizer({
  initialMode = "pipeline-5",
  title,
}: ArchitecturePipelineVisualizerProps) {
  const [mode, setMode] = useState<ArchMode>(initialMode);
  const [forwarding, setForwarding] = useState(true);
  const [cacheLines, setCacheLines] = useState(4);
  const [stepIdx, setStepIdx] = useState(0);

  const pipeSteps = useMemo(
    () => generatePipelineTrace(forwarding),
    [forwarding],
  );
  const cacheSteps = useMemo(
    () => generateCacheTrace(cacheLines),
    [cacheLines],
  );
  const inputPills = useMemo(
    () => getArchInputSummary(mode, forwarding, cacheLines),
    [mode, forwarding, cacheLines],
  );

  const totalSteps =
    mode === "pipeline-5"
      ? pipeSteps.length
      : mode === "cache-mapping"
        ? cacheSteps.length
        : MEMORY_TIERS.length;
  const safeIdx = Math.min(stepIdx, Math.max(totalSteps - 1, 0));

  const caption =
    mode === "pipeline-5"
      ? pipeSteps[safeIdx]!.headline
      : mode === "cache-mapping"
        ? cacheSteps[safeIdx]!.headline
        : `Tier: ${MEMORY_TIERS[safeIdx]!.tier} — ${MEMORY_TIERS[safeIdx]!.latencyNs} ns latency, ${MEMORY_TIERS[safeIdx]!.hitRatePct}% hit rate`;

  return (
    <section
      className={styles.shell}
      aria-label="Interactive computer architecture pipeline and cache visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          {title ?? `Architecture — ${MODES.find((m) => m.id === mode)?.label}`}
        </h3>
        <div className={styles.tabRow} role="group" aria-label="Arch mode">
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
                setStepIdx(0);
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
            {mode === "pipeline-5" && (
              <button
                type="button"
                className={
                  forwarding
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={forwarding}
                onClick={() => {
                  setForwarding((v) => !v);
                  setStepIdx(0);
                }}
              >
                Forwarding: {forwarding ? "ON" : "OFF"}
              </button>
            )}
            {mode === "cache-mapping" && (
              <label className={styles.field}>
                <span className={styles.label}>Cache Lines (2–8)</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  className={styles.input}
                  value={cacheLines}
                  onChange={(e) => {
                    setCacheLines(
                      Math.max(2, Math.min(8, Number(e.target.value) || 4)),
                    );
                    setStepIdx(0);
                  }}
                />
              </label>
            )}
          </div>
        }
        onReset={() => {
          setForwarding(true);
          setCacheLines(4);
          setStepIdx(0);
        }}
      />

      <div className={styles.stage} style={{ minHeight: "340px" }}>
        {mode === "pipeline-5" &&
          (() => {
            const p = pipeSteps[safeIdx]!;
            const cols = Math.max(p.cycle, 6);
            return (
              <div className={styles.pipeGrid}>
                <div
                  className={styles.pipeRow}
                  style={{
                    gridTemplateColumns: `10rem repeat(${cols}, minmax(3rem, 1fr))`,
                  }}
                >
                  <span className={styles.label}>Instruction</span>
                  {Array.from({ length: cols }, (_, c) => (
                    <span
                      key={c}
                      className="mono"
                      style={{
                        textAlign: "center",
                        fontSize: "0.72rem",
                        color: c + 1 === p.cycle ? "#38bdf8" : "#64748b",
                      }}
                    >
                      C{c + 1}
                    </span>
                  ))}
                </div>
                {p.instructions.map((inst, rIdx) => (
                  <div
                    key={inst}
                    className={styles.pipeRow}
                    style={{
                      gridTemplateColumns: `10rem repeat(${cols}, minmax(3rem, 1fr))`,
                    }}
                  >
                    <span className={styles.pipeInst}>{inst}</span>
                    {Array.from({ length: cols }, (_, c) => {
                      const st = p.grid[rIdx]?.[c] ?? "";
                      return (
                        <div key={c} className={cellClass(st)}>
                          {st || "·"}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })()}

        {mode === "cache-mapping" &&
          (() => {
            const c = cacheSteps[safeIdx]!;
            return (
              <div style={{ display: "grid", gap: "1rem" }}>
                <div className={styles.concCards}>
                  <div className={styles.concCard}>
                    <div className={styles.concCardTitle}>Address</div>
                    <div className={styles.concCardVal}>{c.address}</div>
                  </div>
                  <div className={styles.concCard}>
                    <div className={styles.concCardTitle}>Index / Tag</div>
                    <div className={styles.concCardVal}>
                      L{c.index} / T{c.tag}
                    </div>
                  </div>
                  <div
                    className={`${styles.concCard} ${c.hit ? styles.toneGreen : styles.toneRed}`}
                  >
                    <div className={styles.concCardTitle}>Result</div>
                    <div className={styles.concCardVal}>
                      {c.hit ? "HIT" : "MISS"}
                    </div>
                  </div>
                  <div className={styles.concCard}>
                    <div className={styles.concCardTitle}>Hits / Misses</div>
                    <div className={styles.concCardVal}>
                      {c.hits} / {c.misses}
                    </div>
                  </div>
                </div>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Cache Line</th>
                        <th>Valid</th>
                        <th>Stored Tag</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.lines.map((l) => (
                        <tr
                          key={l.index}
                          className={
                            l.active ? styles.tableRowActive : undefined
                          }
                        >
                          <td>Line {l.index}</td>
                          <td>{l.valid ? "1" : "0"}</td>
                          <td>{l.tag !== null ? l.tag : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

        {mode === "memory-hierarchy" && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Memory Tier</th>
                  <th>Typical Size</th>
                  <th>Latency</th>
                  <th>Hit Rate</th>
                </tr>
              </thead>
              <tbody>
                {MEMORY_TIERS.map((tier, i) => (
                  <tr
                    key={tier.tier}
                    className={
                      i === safeIdx ? styles.tableRowActive : undefined
                    }
                  >
                    <td>{tier.tier}</td>
                    <td>{tier.size}</td>
                    <td>{tier.latencyNs} ns</td>
                    <td>{tier.hitRatePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {totalSteps}: {caption}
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
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            ← Back
          </button>
          <button
            type="button"
            className={`${styles.dockBtn} ${styles.dockPrimary}`}
            disabled={safeIdx >= totalSteps - 1}
            onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
          >
            Next →
          </button>
          <button
            type="button"
            className={styles.dockBtn}
            onClick={() => setStepIdx(0)}
          >
            Reset
          </button>
        </div>
      </div>
    </section>
  );
}
