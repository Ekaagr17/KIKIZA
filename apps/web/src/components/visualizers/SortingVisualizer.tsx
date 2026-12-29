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

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => {
        setStepIdx((p) => {
          const next = Math.min(p + 1, trace.steps.length - 1);
          if (next >= trace.steps.length - 1) setIsPlaying(false);
          return next;
        });
      },
      reduced ? 180 : speedMs,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, speedMs, trace.steps.length, safeIdx]);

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
    const tag = (e.target as HTMLElement).tagName;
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

  const maxAbs = Math.max(1, ...step.array.map((v) => Math.abs(v)));
  const svgW = 680;
  const svgH = 220;
  const n = step.array.length;
  const gap = 8;
  const barW = Math.max(18, (svgW - 40 - gap * (n - 1)) / n);

  return (
    <section
      className={styles.shell}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="Sorting algorithm interactive visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Sorting Algorithms Suite</h3>
          <p className={styles.subtitle}>
            Compare active comparisons, swaps/writes, and pivots step by step.
          </p>
        </div>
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
                setIsPlaying(false);
                setStepIdx(0);
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <form className={styles.row} onSubmit={handleApply}>
        <label className={`${styles.field} ${styles.fieldGrow}`}>
          <span className={styles.label}>Array values (comma-separated)</span>
          <input
            type="text"
            className={styles.input}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
        </label>
        <button type="submit" className="action-button action-primary">
          Apply
        </button>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={styles.pill}
            onClick={() => {
              setIsPlaying(false);
              setError(null);
              setValues(p.values);
              setInputText(p.values.join(", "));
              setStepIdx(0);
            }}
          >
            {p.label}
          </button>
        ))}
      </form>

      {error && (
        <div className={styles.errorBox} role="alert">
          {error}
        </div>
      )}

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Step</span>
          <span className={styles.metricVal}>
            {safeIdx + 1} / {trace.steps.length}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Comparisons</span>
          <span className={`${styles.metricVal} ${styles.accentWarn}`}>
            {step.comparisons}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Swaps / Writes</span>
          <span className={`${styles.metricVal} ${styles.accentErr}`}>
            {step.swaps}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Sorted</span>
          <span className={`${styles.metricVal} ${styles.accentOk}`}>
            {step.sorted.length} / {n}
          </span>
        </div>
      </div>

      <div className={styles.stage}>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={styles.svg}
          role="img"
          aria-label={`Sorting array state: ${step.array.join(", ")}`}
        >
          {step.array.map((val, idx) => {
            const h = Math.max(18, (Math.abs(val) / maxAbs) * 150);
            const x = 20 + idx * (barW + gap);
            const y = svgH - 36 - h;
            const isSwap = step.swapping.includes(idx);
            const isCmp = step.comparing.includes(idx);
            const isPivot = step.pivot === idx;
            const isSorted = step.sorted.includes(idx);

            const fill = isSwap
              ? "#f87171"
              : isCmp
                ? "#d8a657"
                : isPivot
                  ? "#c084fc"
                  : isSorted
                    ? "#34d399"
                    : "#3b82f6";

            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={3}
                  fill={fill}
                  opacity={isSorted || isSwap || isCmp || isPivot ? 0.92 : 0.72}
                  className={styles.svgTransition}
                />
                <text
                  x={x + barW / 2}
                  y={y - 6}
                  textAnchor="middle"
                  fill="#f4f4f5"
                  fontFamily="var(--font-mono)"
                  fontSize={12}
                >
                  {val}
                </text>
                <text
                  x={x + barW / 2}
                  y={svgH - 16}
                  textAnchor="middle"
                  fill="#7b7b86"
                  fontFamily="var(--font-mono)"
                  fontSize={10}
                >
                  {idx}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.playback}>
        <button
          type="button"
          className="action-button"
          disabled={atStart}
          onClick={() => {
            setIsPlaying(false);
            setStepIdx(0);
          }}
        >
          Reset
        </button>
        <button
          type="button"
          className="action-button"
          disabled={atStart}
          onClick={() => {
            setIsPlaying(false);
            setStepIdx((p) => Math.max(0, p - 1));
          }}
        >
          Step Back
        </button>
        <button
          type="button"
          className="action-button action-primary"
          onClick={() => {
            if (atEnd) setStepIdx(0);
            setIsPlaying((p) => !p);
          }}
        >
          {isPlaying ? "Pause" : atEnd ? "Replay" : "Play"}
        </button>
        <button
          type="button"
          className="action-button"
          disabled={atEnd}
          onClick={() => {
            setIsPlaying(false);
            setStepIdx((p) => Math.min(trace.steps.length - 1, p + 1));
          }}
        >
          Step Forward
        </button>
        <label className={styles.sliderWrap}>
          <span>Speed</span>
          <input
            type="range"
            min={100}
            max={1000}
            step={50}
            value={1100 - speedMs}
            onChange={(e) => setSpeedMs(1100 - Number(e.target.value))}
            className={styles.slider}
          />
        </label>
      </div>

      <div className={styles.narration} aria-live="polite">
        <p className={styles.headline}>{step.headline}</p>
        <p className={styles.explanation}>{step.explanation}</p>
      </div>
      <p className={styles.hint}>
        Keys: <kbd>←</kbd> / <kbd>→</kbd> step · <kbd>Space</kbd> play/pause.
        Colors: amber = compare, red = swap/write, violet = pivot, emerald =
        sorted.
      </p>
    </section>
  );
}
