"use client";

import { useEffect, useMemo, useState } from "react";
import {
  generateSortTrace,
  parseSortArrayInput,
  type SortAlgorithm,
} from "@/lib/simulations/sorting";
import styles from "./ConceptVisualizers.module.css";

const ALGOS: ReadonlyArray<{ id: SortAlgorithm; label: string }> = [
  { id: "bubble", label: "Bubble Sort" },
  { id: "selection", label: "Selection Sort" },
  { id: "insertion", label: "Insertion Sort" },
  { id: "merge", label: "Merge Sort" },
  { id: "quick", label: "Quick Sort" },
];

const PRESETS = [
  { label: "Mixed", values: [28, 11, 45, 7, 34, 19, 52, 14] },
  { label: "Nearly sorted", values: [5, 10, 14, 22, 18, 29, 35, 42] },
  { label: "Reversed", values: [48, 40, 32, 26, 20, 14, 8, 3] },
];

export function SortingVisualizer() {
  const [algo, setAlgo] = useState<SortAlgorithm>("bubble");
  const [showCustomize, setShowCustomize] = useState(false);
  const [inputText, setInputText] = useState("28, 11, 45, 7, 34, 19, 52, 14");
  const [values, setValues] = useState<number[]>([
    28, 11, 45, 7, 34, 19, 52, 14,
  ]);
  const [error, setError] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(420);

  const trace = useMemo(() => generateSortTrace(algo, values), [algo, values]);
  const safeIdx = Math.min(stepIdx, Math.max(trace.steps.length - 1, 0));
  const step = trace.steps[safeIdx]!;
  const atStart = safeIdx === 0;
  const atEnd = safeIdx >= trace.steps.length - 1;
  const maxVal = Math.max(1, ...step.array.map((v) => Math.abs(v)));

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => {
        const next = Math.min(safeIdx + 1, trace.steps.length - 1);
        setStepIdx(next);
        if (next >= trace.steps.length - 1) setIsPlaying(false);
      },
      reduced ? 180 : speedMs,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIdx, speedMs, trace.steps.length]);

  function handleApply(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseSortArrayInput(inputText);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    setIsPlaying(false);
    setValues(parsed.values);
    setStepIdx(0);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setIsPlaying(false);
      setStepIdx((p) => Math.min(p + 1, trace.steps.length - 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setIsPlaying(false);
      setStepIdx((p) => Math.max(p - 1, 0));
    } else if (e.key === " ") {
      e.preventDefault();
      if (atEnd) setStepIdx(0);
      setIsPlaying((p) => !p);
    }
  }

  return (
    <section
      className={styles.shell}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Interactive sorting visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          {ALGOS.find((a) => a.id === algo)?.label ?? "Sorting Suite"}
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
                  setIsPlaying(false);
                }}
              >
                {a.label}
              </button>
            ))}
          </div>

          <form className={styles.row} onSubmit={handleApply}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Custom array</span>
              <input
                type="text"
                className={styles.input}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
              />
            </label>
            <button type="submit" className={styles.pill}>
              Apply
            </button>
            <div className={styles.tabRow}>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={styles.pill}
                  onClick={() => {
                    setError(null);
                    setInputText(p.values.join(", "));
                    setValues([...p.values]);
                    setStepIdx(0);
                    setIsPlaying(false);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </form>

          <label className={styles.sliderWrap}>
            <span>Speed</span>
            <input
              type="range"
              className={styles.slider}
              min={120}
              max={900}
              step={40}
              value={1020 - speedMs}
              onChange={(e) => setSpeedMs(1020 - Number(e.target.value))}
            />
          </label>
          {error && <p className={styles.errorBox}>{error}</p>}
        </div>
      )}

      <div className={styles.stage}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            gap: "0.7rem",
            height: "300px",
            padding: "0 0.5rem",
          }}
        >
          {step.array.map((val, idx) => {
            const isSorted = step.sorted.includes(idx);
            const isSwapping = step.swapping.includes(idx);
            const isComparing = step.comparing.includes(idx);
            const isPivot = step.pivot === idx;
            const fill = isSorted
              ? "#10b981"
              : isSwapping || isComparing
                ? "#f59e0b"
                : isPivot
                  ? "#38bdf8"
                  : "#1e293b";
            const pct = Math.max(16, (Math.abs(val) / maxVal) * 100);
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  height: "100%",
                  flex: "1 1 2.2rem",
                  maxWidth: "4rem",
                  gap: "0.4rem",
                }}
              >
                <div
                  className={styles.cellMotion}
                  style={{
                    width: "100%",
                    height: `${pct}%`,
                    borderRadius: "10px 10px 4px 4px",
                    background: fill,
                  }}
                />
                <span
                  className="mono"
                  style={{
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    color: "#f5f5f7",
                  }}
                >
                  {val}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <p className={styles.caption}>
        Step {safeIdx + 1} of {trace.steps.length}: {step.headline}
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
            disabled={atStart}
            onClick={() => {
              setIsPlaying(false);
              setStepIdx((p) => Math.max(0, p - 1));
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
              setStepIdx((p) => Math.min(trace.steps.length - 1, p + 1));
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
      </div>
    </section>
  );
}
