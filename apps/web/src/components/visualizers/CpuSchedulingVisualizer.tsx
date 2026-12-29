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

const PROC_COLORS = [
  "#7aa2f7",
  "#34d399",
  "#d8a657",
  "#c084fc",
  "#f472b6",
  "#38bdf8",
  "#fb923c",
];

function colorForPid(pid: string): string {
  if (pid === "IDLE") return "#27272a";
  const num = Number.parseInt(pid.replace(/\D/g, ""), 10);
  if (Number.isFinite(num) && num >= 1) {
    return PROC_COLORS[(num - 1) % PROC_COLORS.length]!;
  }
  return PROC_COLORS[0]!;
}

export function CpuSchedulingVisualizer() {
  const [algo, setAlgo] = useState<SchedulingAlgorithm>("rr");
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
        return {
          ...p,
          [field]: Number.isFinite(n) ? n : 0,
        };
      }),
    );
  }

  function addProcess() {
    if (processes.length >= 7) return;
    setStepIdx(0);
    setProcesses((prev) => [
      ...prev,
      {
        id: `P${prev.length + 1}`,
        arrival: prev.length,
        burst: 3,
        priority: 2,
      },
    ]);
  }

  function removeProcess(idx: number) {
    if (processes.length <= 1) return;
    setStepIdx(0);
    setProcesses((prev) => prev.filter((_, i) => i !== idx));
  }

  return (
    <section
      className={styles.shell}
      aria-label="CPU scheduling interactive visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>CPU Scheduling &amp; Gantt Timeline</h3>
          <p className={styles.subtitle}>
            Edit processes, switch scheduling algorithms, and inspect Waiting
            &amp; Turnaround metrics live.
          </p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Scheduler">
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
      </div>

      {algo === "rr" && (
        <div className={styles.row}>
          <label className={styles.sliderWrap} style={{ marginLeft: 0 }}>
            <span>Time quantum: {quantum}</span>
            <input
              type="range"
              min={1}
              max={6}
              value={quantum}
              onChange={(e) => {
                setQuantum(Number(e.target.value));
                setStepIdx(0);
              }}
              className={styles.slider}
            />
          </label>
        </div>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Process</th>
              <th>Arrival</th>
              <th>Burst</th>
              <th>Priority</th>
              <th>CT</th>
              <th>TAT</th>
              <th>WT</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {processes.map((p, idx) => {
              const m = result.metrics.find((x) => x.id === p.id);
              return (
                <tr key={idx}>
                  <td>
                    <input
                      className={styles.cellInput}
                      value={p.id}
                      aria-label={`Process ${idx + 1} ID`}
                      onChange={(e) => updateProc(idx, "id", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      className={styles.cellInput}
                      value={p.arrival}
                      aria-label={`${p.id} arrival time`}
                      onChange={(e) =>
                        updateProc(idx, "arrival", e.target.value)
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      className={styles.cellInput}
                      value={p.burst}
                      aria-label={`${p.id} burst time`}
                      onChange={(e) => updateProc(idx, "burst", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      className={styles.cellInput}
                      value={p.priority}
                      aria-label={`${p.id} priority`}
                      onChange={(e) =>
                        updateProc(idx, "priority", e.target.value)
                      }
                    />
                  </td>
                  <td>{m?.completion ?? "—"}</td>
                  <td>{m?.turnaround ?? "—"}</td>
                  <td>{m?.waiting ?? "—"}</td>
                  <td>
                    <button
                      type="button"
                      className={styles.pill}
                      disabled={processes.length <= 1}
                      onClick={() => removeProcess(idx)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={styles.row}>
        <button
          type="button"
          className="action-button"
          disabled={processes.length >= 7}
          onClick={addProcess}
        >
          + Add process
        </button>
        <div className={styles.metrics} style={{ flex: 1 }}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Avg Waiting</span>
            <span className={`${styles.metricVal} ${styles.accentWarn}`}>
              {result.avgWaiting}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Avg Turnaround</span>
            <span className={`${styles.metricVal} ${styles.accentOk}`}>
              {result.avgTurnaround}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Ready Queue</span>
            <span className={styles.metricVal}>
              {step && step.readyQueue.length > 0
                ? step.readyQueue.join(" → ")
                : "empty"}
            </span>
          </div>
        </div>
      </div>

      <div className={styles.stage}>
        <svg
          viewBox="0 0 680 96"
          className={styles.svg}
          role="img"
          aria-label="CPU Gantt chart timeline"
        >
          {(step ? step.ganttSoFar : result.gantt).map((seg, idx) => {
            const x = 20 + (seg.start / totalTime) * 640;
            const w = Math.max(8, ((seg.end - seg.start) / totalTime) * 640);
            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={20}
                  width={w}
                  height={40}
                  fill={colorForPid(seg.pid)}
                  stroke="#0b0b0f"
                  strokeWidth={2}
                  opacity={seg.pid === "IDLE" ? 0.5 : 0.88}
                  className={styles.svgTransition}
                />
                <text
                  x={x + w / 2}
                  y={45}
                  textAnchor="middle"
                  fill={seg.pid === "IDLE" ? "#a1a1aa" : "#09090b"}
                  fontFamily="var(--font-mono)"
                  fontSize={12}
                  fontWeight={700}
                >
                  {seg.pid}
                </text>
                <text
                  x={x}
                  y={78}
                  fill="#9ca3af"
                  fontFamily="var(--font-mono)"
                  fontSize={10}
                >
                  {seg.start}
                </text>
                {idx ===
                  (step
                    ? step.ganttSoFar.length - 1
                    : result.gantt.length - 1) && (
                  <text
                    x={x + w}
                    y={78}
                    textAnchor="end"
                    fill="#9ca3af"
                    fontFamily="var(--font-mono)"
                    fontSize={10}
                  >
                    {seg.end}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {step && (
        <>
          <div className={styles.playback}>
            <button
              type="button"
              className="action-button"
              disabled={safeIdx === 0}
              onClick={() => setStepIdx(0)}
            >
              Start
            </button>
            <button
              type="button"
              className="action-button"
              disabled={safeIdx === 0}
              onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
            >
              Prev
            </button>
            <button
              type="button"
              className="action-button action-primary"
              disabled={safeIdx >= result.steps.length - 1}
              onClick={() =>
                setStepIdx((p) => Math.min(result.steps.length - 1, p + 1))
              }
            >
              Next
            </button>
            <button
              type="button"
              className="action-button"
              disabled={safeIdx >= result.steps.length - 1}
              onClick={() => setStepIdx(result.steps.length - 1)}
            >
              Show Full Gantt
            </button>
          </div>
          <div className={styles.narration} aria-live="polite">
            <p className={styles.headline}>{step.headline}</p>
            <p className={styles.explanation}>{step.explanation}</p>
          </div>
        </>
      )}
    </section>
  );
}
