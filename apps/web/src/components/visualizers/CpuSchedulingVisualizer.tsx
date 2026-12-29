"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_PROCESSES,
  simulateCpuScheduling,
  type ProcessInput,
  type SchedulingAlgorithm,
} from "@/lib/simulations/cpu-scheduling";
import styles from "./ConceptVisualizers.module.css";

const ALGOS: ReadonlyArray<{ id: SchedulingAlgorithm; label: string }> = [
  { id: "fcfs", label: "FCFS" },
  { id: "sjf", label: "SJF" },
  { id: "rr", label: "Round Robin" },
  { id: "priority", label: "Priority" },
];

function colorForPid(pid: string): string {
  if (pid === "IDLE") return "#2c2c34";
  const palette = ["#0a84ff", "#30d158", "#ff9f0a", "#409cff"];
  const num = Number.parseInt(pid.replace(/\D/g, ""), 10);
  if (Number.isFinite(num) && num >= 1) {
    return palette[(num - 1) % palette.length]!;
  }
  return palette[0]!;
}

export function CpuSchedulingVisualizer() {
  const [algo, setAlgo] = useState<SchedulingAlgorithm>("rr");
  const [showCustomize, setShowCustomize] = useState(false);
  const [quantum, setQuantum] = useState(2);
  const [processes, setProcesses] = useState<ProcessInput[]>([
    ...DEFAULT_PROCESSES,
  ]);
  const [stepIdx, setStepIdx] = useState(0);

  const result = useMemo(
    () => simulateCpuScheduling(algo, processes, quantum),
    [algo, processes, quantum],
  );
  const safeIdx = Math.min(stepIdx, Math.max(result.steps.length - 1, 0));
  const step = result.steps[safeIdx] ?? null;
  const totalTime = Math.max(
    1,
    result.gantt[result.gantt.length - 1]?.end ?? 1,
  );

  function updateProc(index: number, field: keyof ProcessInput, raw: string) {
    setStepIdx(0);
    setProcesses((prev) =>
      prev.map((p, i) => {
        if (i !== index) return p;
        if (field === "id") return { ...p, id: raw.slice(0, 6) };
        const n = Number.parseInt(raw, 10);
        return { ...p, [field]: Number.isFinite(n) ? n : 0 };
      }),
    );
  }

  return (
    <section
      className={styles.shell}
      aria-label="Interactive CPU scheduling visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          CPU Scheduling · {ALGOS.find((a) => a.id === algo)?.label}
        </h3>
        <button
          type="button"
          className={
            showCustomize ? `${styles.pill} ${styles.pillActive}` : styles.pill
          }
          aria-expanded={showCustomize}
          onClick={() => setShowCustomize((open) => !open)}
        >
          {showCustomize ? "Done" : "Customize"}
        </button>
      </div>

      {showCustomize && (
        <div className={styles.customizeDrawer}>
          <div className={styles.tabRow} role="group" aria-label="Algorithm">
            {ALGOS.map((a) => (
              <button
                key={a.id}
                type="button"
                className={
                  algo === a.id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={algo === a.id}
                onClick={() => {
                  setAlgo(a.id);
                  setStepIdx(0);
                }}
              >
                {a.label}
              </button>
            ))}
          </div>

          {algo === "rr" && (
            <label className={styles.sliderWrap}>
              <span>Time Quantum: {quantum}</span>
              <input
                type="range"
                className={styles.slider}
                min={1}
                max={6}
                value={quantum}
                onChange={(e) => {
                  setQuantum(Number(e.target.value));
                  setStepIdx(0);
                }}
              />
            </label>
          )}

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Process</th>
                  <th>Arrival</th>
                  <th>Burst</th>
                  <th>Priority</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((p, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        className={styles.cellInput}
                        value={p.id}
                        aria-label={`Process ${i + 1} ID`}
                        onChange={(e) => updateProc(i, "id", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className={styles.cellInput}
                        min={0}
                        value={p.arrival}
                        aria-label={`${p.id} arrival`}
                        onChange={(e) =>
                          updateProc(i, "arrival", e.target.value)
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className={styles.cellInput}
                        min={1}
                        value={p.burst}
                        aria-label={`${p.id} burst`}
                        onChange={(e) => updateProc(i, "burst", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className={styles.cellInput}
                        min={1}
                        value={p.priority}
                        aria-label={`${p.id} priority`}
                        onChange={(e) =>
                          updateProc(i, "priority", e.target.value)
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className={styles.stage}>
        <div
          style={{
            display: "flex",
            width: "100%",
            height: "64px",
            borderRadius: "14px",
            overflow: "hidden",
            gap: "3px",
          }}
          role="img"
          aria-label="CPU Gantt chart"
        >
          {result.gantt.map((seg, i) => {
            const widthPct = ((seg.end - seg.start) / totalTime) * 100;
            const isCurrent =
              step !== null && step.time >= seg.start && step.time < seg.end;
            const isFuture = step !== null && seg.start > step.time;
            return (
              <div
                key={`${seg.pid}-${seg.start}-${i}`}
                className={`${styles.cellMotion} mono`}
                style={{
                  width: `${widthPct}%`,
                  minWidth: "2rem",
                  background: colorForPid(seg.pid),
                  opacity: isFuture ? 0.25 : 1,
                  transform: isCurrent ? "scaleY(1.06)" : "none",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: seg.pid === "IDLE" ? "#a1a1aa" : "#09090b",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                }}
              >
                <span>{seg.pid}</span>
                <span style={{ fontSize: "0.66rem", opacity: 0.75 }}>
                  {seg.start}–{seg.end}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {Math.max(result.steps.length, 1)}:{" "}
        {step
          ? `${step.headline} · Avg Wait ${result.avgWaiting.toFixed(1)} · Avg Turnaround ${result.avgTurnaround.toFixed(1)}`
          : `Avg Wait ${result.avgWaiting.toFixed(1)} · Avg Turnaround ${result.avgTurnaround.toFixed(1)}`}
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
            disabled={safeIdx >= result.steps.length - 1}
            onClick={() =>
              setStepIdx((i) => Math.min(result.steps.length - 1, i + 1))
            }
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
