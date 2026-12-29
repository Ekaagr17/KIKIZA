"use client";

import { useEffect, useMemo, useState } from "react";
import {
  generateArrayOpsTrace,
  generateArrayReverseTrace,
  generateBinaryPtrTrace,
  generateLinearScanTrace,
  generateTwoSumWindowTrace,
  parseIntList,
  type ArrayOpKind,
  type ArrayPointerMode,
} from "@/lib/simulations/array-pointer";
import styles from "./ConceptVisualizers.module.css";

const MODE_LABELS: ReadonlyArray<{ id: ArrayPointerMode; label: string }> = [
  { id: "array-reverse", label: "Reverse Array" },
  { id: "array-ops", label: "Insert / Delete" },
  { id: "linear-search", label: "Linear Search" },
  { id: "binary-search", label: "Binary Search" },
  { id: "two-sum-window", label: "Two-Pointer Sum" },
];

const DEFAULT_TITLES: Record<ArrayPointerMode, string> = {
  "array-reverse": "Two-Pointer Array Reversal",
  "array-ops": "Array Insert, Delete & Shift",
  "linear-search": "Linear Search Scan",
  "binary-search": "Binary Search Bounds",
  "two-sum-window": "Two-Pointer Pair Sum",
};

const DEFAULT_ARRAYS: Record<ArrayPointerMode, number[]> = {
  "array-reverse": [10, 20, 30, 40, 50],
  "array-ops": [12, 24, 36, 48, 60],
  "linear-search": [14, 7, 29, 3, 18, 42],
  "binary-search": [4, 9, 13, 18, 25, 31, 37, 44],
  "two-sum-window": [2, 5, 7, 11, 15, 20],
};

const TONE_COLOR = {
  blue: "#38bdf8",
  amber: "#f59e0b",
  green: "#10b981",
  red: "#f43f5e",
} as const;

export interface ArrayPointerVisualizerProps {
  initialMode?: ArrayPointerMode;
  title?: string;
  onOpenCode?: () => void;
}

export function ArrayPointerVisualizer({
  initialMode = "array-reverse",
  title,
  onOpenCode,
}: ArrayPointerVisualizerProps) {
  const [mode, setMode] = useState<ArrayPointerMode>(initialMode);
  const [showCustomize, setShowCustomize] = useState(false);
  const [arrayText, setArrayText] = useState(() =>
    DEFAULT_ARRAYS[initialMode].join(", "),
  );
  const [targetVal, setTargetVal] = useState(
    initialMode === "two-sum-window" ? 18 : 25,
  );
  const [opKind, setOpKind] = useState<ArrayOpKind>("insert");
  const [opIndex, setOpIndex] = useState(2);
  const [opValue, setOpValue] = useState(99);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(750);

  const values = useMemo(
    () => parseIntList(arrayText, DEFAULT_ARRAYS[mode]),
    [arrayText, mode],
  );

  const steps = useMemo(() => {
    if (mode === "array-reverse") return generateArrayReverseTrace(values);
    if (mode === "array-ops") {
      return generateArrayOpsTrace(values, opKind, opIndex, opValue);
    }
    if (mode === "linear-search") {
      return generateLinearScanTrace(values, targetVal);
    }
    if (mode === "binary-search") {
      return generateBinaryPtrTrace(values, targetVal);
    }
    return generateTwoSumWindowTrace(values, targetVal);
  }, [mode, values, opKind, opIndex, opValue, targetVal]);

  const safeIdx = Math.min(stepIdx, Math.max(steps.length - 1, 0));
  const step = steps[safeIdx]!;
  const atEnd = safeIdx >= steps.length - 1;
  const isSwapPair = step.activeIndices.length === 2;

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduced ? 280 : speedMs;
    const timer = window.setTimeout(() => {
      const next = Math.min(safeIdx + 1, steps.length - 1);
      setStepIdx(next);
      if (next >= steps.length - 1) setIsPlaying(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIdx, speedMs, steps.length]);

  function switchMode(next: ArrayPointerMode) {
    setMode(next);
    setArrayText(DEFAULT_ARRAYS[next].join(", "));
    setTargetVal(
      next === "two-sum-window" ? 18 : next === "linear-search" ? 18 : 25,
    );
    setStepIdx(0);
    setIsPlaying(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setIsPlaying(false);
      setStepIdx((i) => Math.min(steps.length - 1, i + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setIsPlaying(false);
      setStepIdx((i) => Math.max(0, i - 1));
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
      aria-label="Interactive array and pointer visualizer"
    >
      {/* 1. Calm 1-Line Header */}
      <div className={styles.header}>
        <h3 className={styles.title}>{title ?? DEFAULT_TITLES[mode]}</h3>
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

      {/* Collapsible Customize Drawer */}
      {showCustomize && (
        <div className={styles.customizeDrawer}>
          <div className={styles.tabRow} role="group" aria-label="Pointer mode">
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
                onClick={() => switchMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className={styles.row}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Array values</span>
              <input
                type="text"
                className={styles.input}
                value={arrayText}
                onChange={(e) => {
                  setArrayText(e.target.value);
                  setStepIdx(0);
                  setIsPlaying(false);
                }}
              />
            </label>

            {mode === "array-ops" && (
              <>
                <div className={styles.field}>
                  <span className={styles.label}>Operation</span>
                  <div className={styles.tabRow}>
                    {(["insert", "delete", "traverse"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={
                          opKind === k
                            ? `${styles.pill} ${styles.pillActive}`
                            : styles.pill
                        }
                        onClick={() => {
                          setOpKind(k);
                          setStepIdx(0);
                          setIsPlaying(false);
                        }}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </div>
                {opKind !== "traverse" && (
                  <label className={styles.field}>
                    <span className={styles.label}>Index</span>
                    <input
                      type="number"
                      className={styles.input}
                      style={{ width: "4.5rem" }}
                      min={0}
                      max={values.length}
                      value={opIndex}
                      onChange={(e) => {
                        setOpIndex(Number(e.target.value) || 0);
                        setStepIdx(0);
                      }}
                    />
                  </label>
                )}
                {opKind === "insert" && (
                  <label className={styles.field}>
                    <span className={styles.label}>Value</span>
                    <input
                      type="number"
                      className={styles.input}
                      style={{ width: "5rem" }}
                      value={opValue}
                      onChange={(e) => {
                        setOpValue(Number(e.target.value) || 0);
                        setStepIdx(0);
                      }}
                    />
                  </label>
                )}
              </>
            )}

            {(mode === "linear-search" ||
              mode === "binary-search" ||
              mode === "two-sum-window") && (
              <label className={styles.field}>
                <span className={styles.label}>
                  {mode === "two-sum-window" ? "Target sum" : "Target"}
                </span>
                <input
                  type="number"
                  className={styles.input}
                  style={{ width: "5.5rem" }}
                  value={targetVal}
                  onChange={(e) => {
                    setTargetVal(Number(e.target.value) || 0);
                    setStepIdx(0);
                    setIsPlaying(false);
                  }}
                />
              </label>
            )}

            <label className={styles.sliderWrap}>
              <span>Speed</span>
              <input
                type="range"
                className={styles.slider}
                min={250}
                max={1400}
                step={50}
                value={1650 - speedMs}
                onChange={(e) => setSpeedMs(1650 - Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      )}

      {/* 2. Hero Visual Stage */}
      <div className={styles.stage}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.95rem",
            justifyContent: "center",
            alignItems: "flex-end",
          }}
        >
          {step.arr.map((val, idx) => {
            const ptrs = step.pointers.filter((p) => p.index === idx);
            const isActive = step.activeIndices.includes(idx);
            const isDim = step.dimmedIndices.includes(idx);
            const isFound = step.foundIndex === idx;
            const bg = isFound
              ? "#10b981"
              : isActive
                ? isSwapPair
                  ? "#f59e0b"
                  : "#38bdf8"
                : "#131c2d";
            const fg = isFound || isActive ? "#02131f" : "#f8fafc";
            return (
              <div
                key={`${idx}-${val}`}
                className={styles.cellMotion}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "0.45rem",
                  opacity: isDim ? 0.25 : 1,
                  transform: isActive || isFound ? "translateY(-4px)" : "none",
                }}
              >
                <div
                  style={{
                    minHeight: "1.4rem",
                    display: "flex",
                    gap: "0.25rem",
                    alignItems: "center",
                  }}
                >
                  {ptrs.map((p) => (
                    <span
                      key={p.label}
                      className="mono"
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 600,
                        color: TONE_COLOR[p.tone],
                      }}
                    >
                      {p.label}
                    </span>
                  ))}
                </div>
                <div
                  className={`${styles.cellMotion} mono`}
                  style={{
                    minWidth: "4.5rem",
                    height: "4.5rem",
                    padding: "0 0.85rem",
                    borderRadius: "16px",
                    border:
                      isFound || isActive
                        ? "none"
                        : "1px solid rgba(148, 163, 184, 0.16)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "1.35rem",
                    fontWeight: 600,
                    background: bg,
                    color: fg,
                  }}
                >
                  {val}
                </div>
                <span
                  className="mono"
                  style={{ fontSize: "0.74rem", color: "#6e6e73" }}
                >
                  {idx}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Single Plain-English Caption */}
      <p className={styles.caption}>
        Step {safeIdx + 1} of {steps.length}: {step.headline}
      </p>

      {/* 4. Minimal Apple-Style Playback Dock */}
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
            Write Code in PRAXIS LIVE →
          </button>
        )}
      </div>
    </section>
  );
}
