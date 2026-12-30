"use client";

import { useEffect, useMemo, useState } from "react";
import {
  generateOsConcurrencyTrace,
  getOsConcurrencyInputSummary,
  OS_CONC_CODE,
  type OsConcurrencyMode,
} from "@/lib/simulations/os-concurrency";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

const MODES: ReadonlyArray<{ id: OsConcurrencyMode; label: string }> = [
  { id: "ipc-race", label: "IPC Race Condition" },
  { id: "producer-consumer", label: "Producer-Consumer" },
  { id: "bankers", label: "Banker's Algorithm" },
];

export interface OsConcurrencyVisualizerProps {
  initialMode?: OsConcurrencyMode;
  title?: string;
  onOpenCode?: () => void;
}

export function OsConcurrencyVisualizer({
  initialMode = "ipc-race",
  title,
  onOpenCode,
}: OsConcurrencyVisualizerProps) {
  const [mode, setMode] = useState<OsConcurrencyMode>(initialMode);
  const [bufferSize, setBufferSize] = useState(4);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const steps = useMemo(
    () => generateOsConcurrencyTrace(mode, bufferSize),
    [mode, bufferSize],
  );
  const inputPills = useMemo(
    () => getOsConcurrencyInputSummary(mode, bufferSize),
    [mode, bufferSize],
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
      reduced ? 250 : 950,
    );
    return () => window.clearTimeout(t);
  }, [isPlaying, atEnd, safeIdx, steps.length]);

  return (
    <section
      className={styles.shell}
      aria-label="Interactive OS concurrency visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          {title ??
            `OS Concurrency — ${MODES.find((m) => m.id === mode)?.label}`}
        </h3>
        <div className={styles.tabRow} role="group" aria-label="OS mode">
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
              <span className={styles.label}>Bounded Buffer Size (2–6)</span>
              <input
                type="number"
                min={2}
                max={6}
                className={styles.input}
                value={bufferSize}
                onChange={(e) => {
                  setBufferSize(
                    Math.max(2, Math.min(6, Number(e.target.value) || 4)),
                  );
                  setStepIdx(0);
                }}
              />
            </label>
          </div>
        }
        onReset={() => {
          setBufferSize(4);
          setStepIdx(0);
          setIsPlaying(false);
        }}
      />

      <div className={styles.splitStage}>
        <div
          className={styles.treeStage}
          style={{ justifyContent: "flex-start", gap: "1rem" }}
        >
          <div className={styles.concCards}>
            {step.counters.map((c) => (
              <div
                key={c.label}
                className={`${styles.concCard} ${
                  c.tone === "ok"
                    ? styles.toneGreen
                    : c.tone === "warn"
                      ? styles.toneAmber
                      : c.tone === "err"
                        ? styles.toneRed
                        : ""
                }`}
              >
                <div className={styles.concCardTitle}>{c.label}</div>
                <div className={styles.concCardVal}>{c.value}</div>
              </div>
            ))}
          </div>

          {step.buffer && (
            <div className={styles.bufferRow} aria-label="Bounded buffer">
              {step.buffer.map((val, i) => (
                <div
                  key={i}
                  className={
                    val
                      ? `${styles.bufferSlot} ${styles.bufferSlotFull}`
                      : styles.bufferSlot
                  }
                >
                  <span style={{ fontSize: "0.65rem", opacity: 0.6 }}>
                    [{i}]
                  </span>
                  <span>{val ?? "—"}</span>
                </div>
              ))}
            </div>
          )}

          {step.bankerRows && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>PID</th>
                    <th>Alloc</th>
                    <th>Max</th>
                    <th>Need</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {step.bankerRows.map((r) => (
                    <tr
                      key={r.pid}
                      className={r.active ? styles.tableRowActive : undefined}
                    >
                      <td>{r.pid}</td>
                      <td>[{r.alloc.join(", ")}]</td>
                      <td>[{r.max.join(", ")}]</td>
                      <td>[{r.need.join(", ")}]</td>
                      <td>{r.done ? "Finished" : "Waiting"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <ol className={styles.logList}>
            {step.timeline.map((ev, i) => (
              <li
                key={i}
                className={
                  ev.state === "err"
                    ? styles.accentErr
                    : ev.state === "warn"
                      ? styles.accentWarn
                      : styles.accentOk
                }
              >
                <strong>[{ev.actor}]</strong> {ev.action}
              </li>
            ))}
          </ol>
        </div>

        <CodeSyncPane
          lines={OS_CONC_CODE[mode]}
          activeLine={step.activeCodeLine}
          title={MODES.find((m) => m.id === mode)?.label ?? mode}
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
