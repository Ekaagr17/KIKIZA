"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  generateBinarySearchTrace,
  generateLinearSearchTrace,
  isSortedAscending,
  parseArrayInput,
  type SearchAlgorithm,
} from "@/lib/simulations/searching";

interface Preset {
  label: string;
  array: number[];
  target: number;
}

const BINARY_PRESETS: Preset[] = [
  {
    label: "Standard (37)",
    array: [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
    target: 37,
  },
  {
    label: "First element",
    array: [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
    target: 4,
  },
  {
    label: "Last element",
    array: [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
    target: 60,
  },
  {
    label: "Missing target",
    array: [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
    target: 29,
  },
  { label: "Single element", array: [18], target: 18 },
];

const LINEAR_PRESETS: Preset[] = [
  { label: "Standard (18)", array: [14, 7, 29, 3, 18, 42, 11], target: 18 },
  { label: "Missing target", array: [14, 7, 29, 3, 18, 42, 11], target: 50 },
  { label: "First element", array: [14, 7, 29, 3, 18, 42, 11], target: 14 },
];

interface SearchVisualizerProps {
  algorithm: SearchAlgorithm;
  defaultArray: number[];
  defaultTarget: number;
}

export function SearchVisualizer({
  algorithm,
  defaultArray,
  defaultTarget,
}: SearchVisualizerProps) {
  const isBinary = algorithm === "binary-search";
  const presets = isBinary ? BINARY_PRESETS : LINEAR_PRESETS;

  const [values, setValues] = useState<number[]>(() => [...defaultArray]);
  const [target, setTarget] = useState<number>(defaultTarget);
  const [arrayInput, setArrayInput] = useState<string>(defaultArray.join(", "));
  const [targetInput, setTargetInput] = useState<string>(String(defaultTarget));
  const [inputError, setInputError] = useState<string | null>(null);
  const [unsortedValues, setUnsortedValues] = useState<number[] | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const trace = useMemo(
    () =>
      isBinary
        ? generateBinarySearchTrace(values, target)
        : generateLinearSearchTrace(values, target),
    [isBinary, values, target],
  );

  const safeStepIndex = Math.min(stepIndex, trace.steps.length - 1);
  const currentStep = trace.steps[safeStepIndex] ?? trace.steps[0]!;
  const atStart = safeStepIndex === 0;
  const atEnd = safeStepIndex >= trace.steps.length - 1;

  useEffect(() => {
    if (!isPlaying) return;
    if (atEnd) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduced ? 350 : 950;
    const timer = window.setTimeout(() => {
      const next = Math.min(safeStepIndex + 1, trace.steps.length - 1);
      setStepIndex(next);
      if (next >= trace.steps.length - 1) {
        setIsPlaying(false);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeStepIndex, trace.steps.length]);

  function applyInputs(rawArray: string, rawTarget: string) {
    setIsPlaying(false);
    const parsedArr = parseArrayInput(rawArray);
    if (!parsedArr.ok) {
      setInputError(parsedArr.error);
      setUnsortedValues(null);
      return;
    }
    const trimmedTarget = rawTarget.trim();
    if (!/^-?\d+$/.test(trimmedTarget)) {
      setInputError("Target must be a valid integer.");
      setUnsortedValues(null);
      return;
    }
    const parsedTarget = Number.parseInt(trimmedTarget, 10);
    if (Math.abs(parsedTarget) > 9999) {
      setInputError("Target must be between -9999 and 9999.");
      setUnsortedValues(null);
      return;
    }
    if (isBinary && !isSortedAscending(parsedArr.values)) {
      setInputError("Binary Search requires an ascending sorted array.");
      setUnsortedValues(parsedArr.values);
      return;
    }

    setInputError(null);
    setUnsortedValues(null);
    setValues(parsedArr.values);
    setTarget(parsedTarget);
    setStepIndex(0);
  }

  function handleSortAndApply() {
    if (!unsortedValues) return;
    const sorted = [...unsortedValues].sort((a, b) => a - b);
    const formatted = sorted.join(", ");
    setArrayInput(formatted);
    setInputError(null);
    setUnsortedValues(null);
    setValues(sorted);
    const parsedTarget = Number.parseInt(targetInput.trim(), 10);
    if (Number.isInteger(parsedTarget)) {
      setTarget(parsedTarget);
    }
    setStepIndex(0);
  }

  function loadPreset(preset: Preset) {
    setIsPlaying(false);
    setInputError(null);
    setUnsortedValues(null);
    setValues([...preset.array]);
    setTarget(preset.target);
    setArrayInput(preset.array.join(", "));
    setTargetInput(String(preset.target));
    setStepIndex(0);
  }

  function handleTogglePlay() {
    if (atEnd) {
      setStepIndex(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const tag = (event.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setIsPlaying(false);
      setStepIndex((prev) => Math.min(prev + 1, trace.steps.length - 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setIsPlaying(false);
      setStepIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === " ") {
      event.preventDefault();
      handleTogglePlay();
    }
  }

  const cellWidth = 68;
  const cellGap = 10;
  const sidePad = 24;
  const svgWidth = Math.max(
    420,
    sidePad * 2 +
      values.length * cellWidth +
      Math.max(values.length - 1, 0) * cellGap,
  );
  const svgHeight = 196;
  const boxY = 66;
  const boxH = 58;
  const windowEmpty = currentStep.low > currentStep.high;
  const activeCount = windowEmpty ? 0 : currentStep.high - currentStep.low + 1;

  return (
    <div
      ref={containerRef}
      className="viz-shell"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`${isBinary ? "Binary Search" : "Linear Search"} interactive visualizer`}
    >
      <div className="viz-controls-bar">
        <form
          className="viz-input-form"
          onSubmit={(e) => {
            e.preventDefault();
            applyInputs(arrayInput, targetInput);
          }}
        >
          <label className="viz-field viz-field-grow">
            <span className="viz-label">
              {isBinary ? "Sorted array (ascending)" : "Array values"}
            </span>
            <input
              type="text"
              className="viz-input mono"
              value={arrayInput}
              onChange={(e) => setArrayInput(e.target.value)}
              placeholder="4, 9, 13, 18, 25"
              aria-describedby={inputError ? "viz-input-error" : undefined}
            />
          </label>
          <label className="viz-field viz-field-target">
            <span className="viz-label">Target</span>
            <input
              type="text"
              inputMode="numeric"
              className="viz-input mono"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="37"
            />
          </label>
          <button type="submit" className="action-button action-primary">
            Apply
          </button>
        </form>

        <div className="viz-presets" role="group" aria-label="Preset examples">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="preset-button"
              onClick={() => loadPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {inputError && (
          <div id="viz-input-error" className="viz-error" role="alert">
            <span>{inputError}</span>
            {unsortedValues && (
              <button
                type="button"
                className="preset-button"
                onClick={handleSortAndApply}
              >
                Sort ascending &amp; apply
              </button>
            )}
          </div>
        )}
      </div>

      <div className="viz-stage">
        <div className="viz-metrics" aria-label="Search state metrics">
          <div className="viz-metric">
            <span className="viz-metric-label">Step</span>
            <span className="viz-metric-value mono">
              {safeStepIndex + 1} / {trace.steps.length}
            </span>
          </div>
          <div className="viz-metric">
            <span className="viz-metric-label">{isBinary ? "low" : "i"}</span>
            <span className="viz-metric-value mono">{currentStep.low}</span>
          </div>
          {isBinary && (
            <>
              <div className="viz-metric">
                <span className="viz-metric-label">mid</span>
                <span className="viz-metric-value mono viz-accent-mid">
                  {currentStep.mid === null ? "—" : currentStep.mid}
                </span>
              </div>
              <div className="viz-metric">
                <span className="viz-metric-label">high</span>
                <span className="viz-metric-value mono">
                  {currentStep.high}
                </span>
              </div>
            </>
          )}
          <div className="viz-metric">
            <span className="viz-metric-label">Window</span>
            <span className="viz-metric-value mono">{activeCount}</span>
          </div>
          <div className="viz-metric">
            <span className="viz-metric-label">Comparisons</span>
            <span className="viz-metric-value mono">
              {currentStep.comparisons}
            </span>
          </div>
        </div>

        <div className="viz-svg-scroll">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            width={svgWidth}
            height={svgHeight}
            className="viz-svg"
            role="img"
            aria-label={`Array state at step ${safeStepIndex + 1}: ${currentStep.headline}`}
          >
            {/* Active search window backdrop */}
            {!windowEmpty && values.length > 0 && (
              <rect
                x={sidePad + currentStep.low * (cellWidth + cellGap) - 6}
                y={boxY - 12}
                width={
                  (currentStep.high - currentStep.low + 1) * cellWidth +
                  (currentStep.high - currentStep.low) * cellGap +
                  12
                }
                height={boxH + 24}
                rx={4}
                className="svg-window"
              />
            )}

            {values.map((val, idx) => {
              const x = sidePad + idx * (cellWidth + cellGap);
              const isEliminated =
                idx <= currentStep.eliminatedLeftEnd ||
                idx >= currentStep.eliminatedRightStart;
              const isMid = currentStep.mid === idx;
              const isFound =
                currentStep.kind === "found" && currentStep.mid === idx;
              const isChecked = currentStep.checkedIndices.includes(idx);

              let cellClass = "svg-cell-active";
              if (isFound) cellClass = "svg-cell-found";
              else if (isMid) cellClass = "svg-cell-mid";
              else if (isEliminated) cellClass = "svg-cell-eliminated";

              return (
                <g key={idx} className="svg-cell-group">
                  {/* Top pointer label: mid / i */}
                  {isMid && (
                    <g>
                      <text
                        x={x + cellWidth / 2}
                        y={28}
                        textAnchor="middle"
                        className={isFound ? "svg-ptr-found" : "svg-ptr-mid"}
                      >
                        {isFound ? "FOUND" : isBinary ? "mid" : "i"}
                      </text>
                      <line
                        x1={x + cellWidth / 2}
                        y1={36}
                        x2={x + cellWidth / 2}
                        y2={boxY - 6}
                        className={isFound ? "svg-line-found" : "svg-line-mid"}
                      />
                    </g>
                  )}

                  {/* Array cell */}
                  <rect
                    x={x}
                    y={boxY}
                    width={cellWidth}
                    height={boxH}
                    rx={3}
                    className={cellClass}
                  />
                  <text
                    x={x + cellWidth / 2}
                    y={boxY + boxH / 2 + 6}
                    textAnchor="middle"
                    className={
                      isEliminated && !isMid && !isFound
                        ? "svg-val-dim"
                        : "svg-val"
                    }
                  >
                    {val}
                  </text>

                  {/* Index label */}
                  <text
                    x={x + cellWidth / 2}
                    y={boxY + boxH + 22}
                    textAnchor="middle"
                    className="svg-idx"
                  >
                    {idx}
                  </text>

                  {/* Checked dot */}
                  {isChecked && !isFound && !isMid && (
                    <circle
                      cx={x + cellWidth - 10}
                      cy={boxY + 10}
                      r={2.5}
                      className="svg-checked-dot"
                    />
                  )}

                  {/* Bottom boundary labels: low / high */}
                  {isBinary &&
                    currentStep.low === idx &&
                    currentStep.high === idx &&
                    !windowEmpty && (
                      <text
                        x={x + cellWidth / 2}
                        y={boxY + boxH + 46}
                        textAnchor="middle"
                        className="svg-ptr-bound"
                      >
                        low / high
                      </text>
                    )}
                  {isBinary &&
                    currentStep.low === idx &&
                    currentStep.high !== idx &&
                    !windowEmpty && (
                      <text
                        x={x + cellWidth / 2}
                        y={boxY + boxH + 46}
                        textAnchor="middle"
                        className="svg-ptr-bound"
                      >
                        low
                      </text>
                    )}
                  {isBinary &&
                    currentStep.high === idx &&
                    currentStep.low !== idx &&
                    !windowEmpty && (
                      <text
                        x={x + cellWidth / 2}
                        y={boxY + boxH + 46}
                        textAnchor="middle"
                        className="svg-ptr-bound"
                      >
                        high
                      </text>
                    )}
                </g>
              );
            })}
          </svg>
        </div>

        <div
          className="viz-playback"
          role="group"
          aria-label="Step playback controls"
        >
          <button
            type="button"
            className="action-button"
            onClick={() => {
              setIsPlaying(false);
              setStepIndex(0);
            }}
            disabled={atStart}
          >
            Reset
          </button>
          <button
            type="button"
            className="action-button"
            onClick={() => {
              setIsPlaying(false);
              setStepIndex((prev) => Math.max(prev - 1, 0));
            }}
            disabled={atStart}
          >
            Step Back
          </button>
          <button
            type="button"
            className="action-button action-primary"
            onClick={handleTogglePlay}
          >
            {isPlaying ? "Pause" : atEnd ? "Replay" : "Play"}
          </button>
          <button
            type="button"
            className="action-button"
            onClick={() => {
              setIsPlaying(false);
              setStepIndex((prev) =>
                Math.min(prev + 1, trace.steps.length - 1),
              );
            }}
            disabled={atEnd}
          >
            Step Forward
          </button>

          <label className="viz-scrubber-wrap">
            <span className="sr-only">Jump to step</span>
            <input
              type="range"
              min={0}
              max={Math.max(trace.steps.length - 1, 0)}
              value={safeStepIndex}
              onChange={(e) => {
                setIsPlaying(false);
                setStepIndex(Number.parseInt(e.target.value, 10));
              }}
              className="viz-scrubber"
            />
          </label>
        </div>

        <div className="viz-narration" aria-live="polite">
          <div className="viz-narration-top">
            <span className={`step-badge step-badge-${currentStep.kind}`}>
              {currentStep.kind.replace("-", " ")}
            </span>
            <code className="viz-formula mono">{currentStep.formula}</code>
          </div>
          <p className="viz-headline">{currentStep.headline}</p>
          <p className="viz-explanation">{currentStep.explanation}</p>
        </div>
      </div>

      <details className="viz-history">
        <summary>Execution log ({trace.steps.length} steps)</summary>
        <ol className="viz-history-list">
          {trace.steps.map((step) => (
            <li
              key={step.index}
              className={
                step.index === safeStepIndex
                  ? "viz-history-item viz-history-active"
                  : "viz-history-item"
              }
            >
              <button
                type="button"
                className="viz-history-btn"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(step.index);
                }}
              >
                <span className="mono viz-history-num">{step.index + 1}.</span>
                <span>{step.headline}</span>
                <span className="mono viz-history-formula">{step.formula}</span>
              </button>
            </li>
          ))}
        </ol>
      </details>

      <p className="viz-hint">
        Keyboard tip: focus this panel and use <kbd>←</kbd> / <kbd>→</kbd> to
        step or <kbd>Space</kbd> to play/pause.
      </p>
    </div>
  );
}
