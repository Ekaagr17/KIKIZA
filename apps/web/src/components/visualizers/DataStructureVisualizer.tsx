"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DEFAULT_INPUTS,
  generateBstTrace,
  generateDijkstraTrace,
  generateQueueTrace,
  generateStackTrace,
  parseBstInput,
  parseDijkstraInput,
  parseQueueOps,
  parseStackOps,
  type BstStep,
  type BstTrace,
  type DijkstraStep,
  type DijkstraTrace,
  type QueueStep,
  type QueueTrace,
  type StackStep,
  type StackTrace,
  type StepStatus,
  type VisualizerKind,
} from "@/lib/simulations/data-structures";
import styles from "./DataStructureVisualizer.module.css";

export interface DataStructureVisualizerProps {
  kind: VisualizerKind;
  initialInput?: string;
  initialTarget?: string;
}

interface Preset {
  label: string;
  input: string;
  target?: string;
}

const META: Record<
  VisualizerKind,
  {
    title: string;
    subtitle: string;
    inputLabel: string;
    inputPlaceholder: string;
    targetLabel?: string;
    targetPlaceholder?: string;
    presets: Preset[];
  }
> = {
  stack: {
    title: "Stack (LIFO)",
    subtitle: "Step through push, pop, peek, and empty-stack underflow safely.",
    inputLabel: "Operations (comma-separated)",
    inputPlaceholder: "push 10, push 25, pop, push 40, peek",
    presets: [
      { label: "Standard LIFO", input: "push 10, push 25, pop, push 40, peek" },
      {
        label: "Underflow guard",
        input: "pop, peek, push A, push B, pop, pop, pop",
      },
      { label: "Reverse word", input: "push P, push R, push A, pop, pop, pop" },
    ],
  },
  queue: {
    title: "Circular Queue (FIFO)",
    subtitle:
      "Fixed-capacity ring buffer with front/rear pointers modulo capacity.",
    inputLabel: "Operations (comma-separated)",
    inputPlaceholder: "enqueue A, enqueue B, dequeue, enqueue C",
    presets: [
      {
        label: "Wrap-around",
        input:
          "enqueue A, enqueue B, enqueue C, dequeue, enqueue D, enqueue E, dequeue, enqueue F, enqueue G",
      },
      {
        label: "Underflow & drain",
        input: "dequeue, enqueue 1, enqueue 2, peek, dequeue, dequeue, dequeue",
      },
      {
        label: "Overflow cap",
        input:
          "enqueue 1, enqueue 2, enqueue 3, enqueue 4, enqueue 5, enqueue 6, enqueue 7",
      },
    ],
  },
  bst: {
    title: "Binary Search Tree (BST)",
    subtitle:
      "Insert integers, handle duplicates deterministically, and trace search.",
    inputLabel: "Insert sequence",
    inputPlaceholder: "50, 30, 70, 20, 40, 60, 80",
    targetLabel: "Search target",
    targetPlaceholder: "40",
    presets: [
      {
        label: "Balanced + find",
        input: "50, 30, 70, 20, 40, 60, 80",
        target: "40",
      },
      {
        label: "Duplicates + miss",
        input: "50, 30, 50, 70, 30, 60",
        target: "45",
      },
      { label: "Right-skewed", input: "10, 20, 30, 40, 50", target: "50" },
    ],
  },
  dijkstra: {
    title: "Dijkstra's Shortest Path",
    subtitle:
      "Relax non-negative weighted edges with priority queue & safety guards.",
    inputLabel: "Edges (A-B:4 or A->B:4)",
    inputPlaceholder: "A-B:4, A-C:2, C-B:1, B-D:5",
    targetLabel: "Start node",
    targetPlaceholder: "A",
    presets: [
      {
        label: "Unreachable nodes",
        input: "A-B:4, A-C:2, C-B:1, B-D:5, C-D:8, D-E:2, F-G:3",
        target: "A",
      },
      {
        label: "Directed graph",
        input: "A->B:2, A->C:6, B->C:3, B->D:7, C->D:1",
        target: "A",
      },
      {
        label: "Negative-weight guard",
        input: "A-B:4, B-C:-2, A-C:7, C-D:1",
        target: "A",
      },
    ],
  },
};

type AnyTrace = StackTrace | QueueTrace | BstTrace | DijkstraTrace;
type AnyStep = StackStep | QueueStep | BstStep | DijkstraStep;

function buildTrace(
  kind: VisualizerKind,
  rawInput: string,
  rawTarget: string,
): { trace: AnyTrace | null; error: string | null } {
  if (kind === "stack") {
    const parsed = parseStackOps(rawInput);
    if (!parsed.ok) return { trace: null, error: parsed.error };
    return { trace: generateStackTrace(parsed.value), error: null };
  }
  if (kind === "queue") {
    const parsed = parseQueueOps(rawInput);
    if (!parsed.ok) return { trace: null, error: parsed.error };
    return { trace: generateQueueTrace(parsed.value), error: null };
  }
  if (kind === "bst") {
    const parsed = parseBstInput(rawInput, rawTarget);
    if (!parsed.ok) return { trace: null, error: parsed.error };
    return {
      trace: generateBstTrace(parsed.value.values, parsed.value.target),
      error: null,
    };
  }
  const parsed = parseDijkstraInput(rawInput, rawTarget);
  if (!parsed.ok) return { trace: null, error: parsed.error };
  return { trace: generateDijkstraTrace(parsed.value), error: null };
}

function statusBadgeClass(status: StepStatus): string {
  if (status === "active") return `${styles.badge} ${styles.badge_active}`;
  if (status === "ok") return `${styles.badge} ${styles.badge_ok}`;
  if (status === "warn") return `${styles.badge} ${styles.badge_warn}`;
  if (status === "error") return `${styles.badge} ${styles.badge_error}`;
  return `${styles.badge} ${styles.badge_info}`;
}

export function DataStructureVisualizer({
  kind,
  initialInput,
  initialTarget,
}: DataStructureVisualizerProps) {
  const defaults = DEFAULT_INPUTS[kind];
  const resolvedInput = initialInput ?? defaults.input;
  const resolvedTarget = initialTarget ?? defaults.target ?? "";
  const resetKey = `${kind}|${resolvedInput}|${resolvedTarget}`;

  return (
    <DataStructureVisualizerInner
      key={resetKey}
      kind={kind}
      resolvedInput={resolvedInput}
      resolvedTarget={resolvedTarget}
    />
  );
}

function DataStructureVisualizerInner({
  kind,
  resolvedInput,
  resolvedTarget,
}: {
  kind: VisualizerKind;
  resolvedInput: string;
  resolvedTarget: string;
}) {
  const meta = META[kind];
  const [inputText, setInputText] = useState(resolvedInput);
  const [targetText, setTargetText] = useState(resolvedTarget);
  const [appliedInput, setAppliedInput] = useState(resolvedInput);
  const [appliedTarget, setAppliedTarget] = useState(resolvedTarget);
  const [inputError, setInputError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const logActiveRef = useRef<HTMLButtonElement | null>(null);

  const built = useMemo(
    () => buildTrace(kind, appliedInput, appliedTarget),
    [kind, appliedInput, appliedTarget],
  );

  const trace = built.trace;
  const steps: readonly AnyStep[] = trace ? trace.steps : [];
  const safeIndex = Math.min(stepIndex, Math.max(steps.length - 1, 0));
  const currentStep = steps[safeIndex] ?? null;
  const atStart = safeIndex === 0;
  const atEnd = steps.length <= 1 || safeIndex >= steps.length - 1;

  useEffect(() => {
    if (!isPlaying || atEnd) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduced ? 320 : 950;
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => {
        const next = Math.min(prev + 1, steps.length - 1);
        if (next >= steps.length - 1) setIsPlaying(false);
        return next;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPlaying, atEnd, safeIndex, steps.length]);

  useEffect(() => {
    if (logActiveRef.current) {
      logActiveRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [safeIndex]);

  function applyValues(nextInput: string, nextTarget: string) {
    setIsPlaying(false);
    const check = buildTrace(kind, nextInput, nextTarget);
    if (!check.trace) {
      setInputError(check.error ?? "Invalid input.");
      return;
    }
    setInputError(null);
    setAppliedInput(nextInput);
    setAppliedTarget(nextTarget);
    setStepIndex(0);
  }

  function handlePreset(preset: Preset) {
    const nextTarget = preset.target ?? "";
    setInputText(preset.input);
    setTargetText(nextTarget);
    applyValues(preset.input, nextTarget);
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
    const el = event.target as HTMLElement | null;
    if (el) {
      const tag = el.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      ) {
        return;
      }
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setIsPlaying(false);
      setStepIndex((prev) => Math.min(prev + 1, Math.max(steps.length - 1, 0)));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setIsPlaying(false);
      setStepIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === " ") {
      event.preventDefault();
      handleTogglePlay();
    }
  }

  const displayError = inputError ?? built.error;
  const dijkstraWarnings =
    trace && trace.kind === "dijkstra" ? trace.warnings : [];

  return (
    <section
      className={styles.shell}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`${meta.title} interactive visualizer`}
    >
      <div className={styles.controlsBar}>
        <div className={styles.headerRow}>
          <div>
            <h3 className={styles.title}>{meta.title}</h3>
            <p className={styles.subtitle}>{meta.subtitle}</p>
          </div>
        </div>

        <form
          className={styles.inputForm}
          onSubmit={(e) => {
            e.preventDefault();
            applyValues(inputText, targetText);
          }}
        >
          <label className={`${styles.field} ${styles.fieldGrow}`}>
            <span className={styles.label}>{meta.inputLabel}</span>
            <input
              type="text"
              className={styles.input}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={meta.inputPlaceholder}
              aria-describedby={displayError ? `ds-error-${kind}` : undefined}
            />
          </label>
          {meta.targetLabel && (
            <label className={`${styles.field} ${styles.fieldTarget}`}>
              <span className={styles.label}>{meta.targetLabel}</span>
              <input
                type="text"
                className={styles.input}
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                placeholder={meta.targetPlaceholder}
              />
            </label>
          )}
          <button type="submit" className="action-button action-primary">
            Apply
          </button>
        </form>

        <div
          className={styles.presets}
          role="group"
          aria-label="Preset examples"
        >
          {meta.presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={styles.presetBtn}
              onClick={() => handlePreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {displayError && (
          <div id={`ds-error-${kind}`} className={styles.errorBox} role="alert">
            {displayError}
          </div>
        )}

        {dijkstraWarnings.length > 0 && (
          <div className={styles.warnBanner} role="status">
            {dijkstraWarnings.join(" ")}
          </div>
        )}
      </div>

      {trace && currentStep && (
        <div className={styles.stage}>
          <MetricsStrip
            trace={trace}
            step={currentStep}
            stepIndex={safeIndex}
            totalSteps={steps.length}
          />

          <div className={styles.canvasWrap}>
            {trace.kind === "stack" && (
              <StackSvg
                step={currentStep as StackStep}
                capacity={trace.capacity}
              />
            )}
            {trace.kind === "queue" && (
              <QueueSvg step={currentStep as QueueStep} />
            )}
            {trace.kind === "bst" && <BstSvg step={currentStep as BstStep} />}
            {trace.kind === "dijkstra" && (
              <DijkstraSvg step={currentStep as DijkstraStep} />
            )}
          </div>

          {trace.kind === "queue" && (
            <div className={styles.auxBox}>
              <p className={styles.auxTitle}>
                Logical FIFO Order (front → rear)
              </p>
              <div className={styles.auxCode}>
                {(currentStep as QueueStep).items.length > 0
                  ? (currentStep as QueueStep).items.join("  →  ")
                  : "(empty queue)"}
              </div>
            </div>
          )}

          {trace.kind === "bst" && (
            <div className={styles.auxGrid}>
              <div className={styles.auxBox}>
                <p className={styles.auxTitle}>Inorder (sorted)</p>
                <div className={styles.auxCode}>
                  {(currentStep as BstStep).inorder.length > 0
                    ? (currentStep as BstStep).inorder.join(", ")
                    : "—"}
                </div>
              </div>
              <div className={styles.auxBox}>
                <p className={styles.auxTitle}>Preorder</p>
                <div className={styles.auxCode}>
                  {(currentStep as BstStep).preorder.length > 0
                    ? (currentStep as BstStep).preorder.join(", ")
                    : "—"}
                </div>
              </div>
              <div className={styles.auxBox}>
                <p className={styles.auxTitle}>Postorder</p>
                <div className={styles.auxCode}>
                  {(currentStep as BstStep).postorder.length > 0
                    ? (currentStep as BstStep).postorder.join(", ")
                    : "—"}
                </div>
              </div>
            </div>
          )}

          {trace.kind === "dijkstra" && (
            <DijkstraAuxPanels step={currentStep as DijkstraStep} />
          )}

          <div
            className={styles.playback}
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
              Prev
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
                setStepIndex((prev) => Math.min(prev + 1, steps.length - 1));
              }}
              disabled={atEnd}
            >
              Next
            </button>
            <label className={styles.scrubberWrap}>
              <span className="sr-only">Jump to step</span>
              <input
                type="range"
                min={0}
                max={Math.max(steps.length - 1, 0)}
                value={safeIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setStepIndex(Number.parseInt(e.target.value, 10));
                }}
                className={styles.scrubber}
              />
            </label>
          </div>

          <div className={styles.bottomGrid}>
            <div className={styles.narration} aria-live="polite">
              <div className={styles.narrationTop}>
                <span className={statusBadgeClass(currentStep.status)}>
                  {badgeLabel(currentStep)}
                </span>
                <span className="mono muted-inline">
                  Step {safeIndex + 1} of {steps.length}
                </span>
              </div>
              <p className={styles.headline}>{currentStep.headline}</p>
              <p className={styles.explanation}>{currentStep.explanation}</p>
            </div>

            <div className={styles.logPanel}>
              <p className={styles.logHeader}>
                Execution Log ({steps.length} steps)
              </p>
              <ol className={styles.logList}>
                {steps.map((step) => {
                  const active = step.index === safeIndex;
                  return (
                    <li key={step.index}>
                      <button
                        ref={active ? logActiveRef : null}
                        type="button"
                        className={
                          active
                            ? `${styles.logBtn} ${styles.logBtnActive}`
                            : styles.logBtn
                        }
                        onClick={() => {
                          setIsPlaying(false);
                          setStepIndex(step.index);
                        }}
                      >
                        <span className={styles.logIdx}>{step.index + 1}.</span>
                        <span>{step.headline}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          <p className={styles.hint}>
            Keyboard: focus this panel and use <kbd>←</kbd> / <kbd>→</kbd> to
            step or <kbd>Space</kbd> to play/pause.
          </p>
        </div>
      )}
    </section>
  );
}

function badgeLabel(step: AnyStep): string {
  if ("op" in step) return step.op;
  return step.phase.replaceAll("-", " ");
}

function MetricsStrip({
  trace,
  step,
  stepIndex,
  totalSteps,
}: {
  trace: AnyTrace;
  step: AnyStep;
  stepIndex: number;
  totalSteps: number;
}) {
  if (trace.kind === "stack") {
    const s = step as StackStep;
    return (
      <div className={styles.metrics}>
        <Metric label="Step" value={`${stepIndex + 1} / ${totalSteps}`} />
        <Metric
          label="top"
          value={String(s.topIndex)}
          tone={s.topIndex >= 0 ? "warn" : undefined}
        />
        <Metric label="Size" value={`${s.items.length} / ${trace.capacity}`} />
        <Metric
          label="Last output"
          value={s.lastOutput ?? "—"}
          tone={s.underflow ? "err" : s.lastOutput ? "ok" : undefined}
        />
      </div>
    );
  }
  if (trace.kind === "queue") {
    const q = step as QueueStep;
    return (
      <div className={styles.metrics}>
        <Metric label="Step" value={`${stepIndex + 1} / ${totalSteps}`} />
        <Metric label="front" value={String(q.front)} tone="ok" />
        <Metric label="rear" value={String(q.rear)} tone="warn" />
        <Metric label="Size" value={`${q.size} / ${q.capacity}`} />
        <Metric
          label="Last output"
          value={q.lastOutput ?? "—"}
          tone={
            q.underflow || q.overflow ? "err" : q.lastOutput ? "ok" : undefined
          }
        />
      </div>
    );
  }
  if (trace.kind === "bst") {
    const b = step as BstStep;
    return (
      <div className={styles.metrics}>
        <Metric label="Step" value={`${stepIndex + 1} / ${totalSteps}`} />
        <Metric label="Nodes" value={String(b.nodes.length)} />
        <Metric
          label="Active"
          value={b.activeValue === null ? "—" : String(b.activeValue)}
          tone="warn"
        />
        <Metric
          label="Search target"
          value={
            trace.searchTarget === null ? "none" : String(trace.searchTarget)
          }
          tone={b.foundValue !== null ? "ok" : undefined}
        />
      </div>
    );
  }
  const d = step as DijkstraStep;
  return (
    <div className={styles.metrics}>
      <Metric label="Step" value={`${stepIndex + 1} / ${totalSteps}`} />
      <Metric label="Start" value={trace.startNode} />
      <Metric
        label="Active"
        value={d.activeNode ?? "—"}
        tone={d.activeNode ? "warn" : undefined}
      />
      <Metric
        label="Visited"
        value={`${d.visited.length} / ${d.nodes.length}`}
        tone="ok"
      />
      <Metric
        label="Unreachable"
        value={String(d.unreachableNodes.length)}
        tone={d.unreachableNodes.length > 0 ? "warn" : undefined}
      />
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "ok" | "warn" | "err";
}) {
  const cls =
    tone === "ok"
      ? `${styles.metricValue} ${styles.accentOk}`
      : tone === "warn"
        ? `${styles.metricValue} ${styles.accentWarn}`
        : tone === "err"
          ? `${styles.metricValue} ${styles.accentErr}`
          : styles.metricValue;
  return (
    <div className={styles.metric}>
      <span className={styles.metricLabel}>{label}</span>
      <span className={cls}>{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SVG Renderers
// ---------------------------------------------------------------------------

function StackSvg({ step, capacity }: { step: StackStep; capacity: number }) {
  const slotCount = Math.max(Math.min(capacity, 8), step.items.length, 4);
  const slotW = 148;
  const slotH = 34;
  const gap = 6;
  const width = 460;
  const topPad = 24;
  const bottomPad = 26;
  const height = topPad + slotCount * slotH + (slotCount - 1) * gap + bottomPad;
  const boxX = 156;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={styles.svg}
      role="img"
      aria-label={`Stack state: ${step.headline}`}
    >
      {/* Container rails */}
      <line
        x1={boxX - 10}
        y1={topPad - 6}
        x2={boxX - 10}
        y2={height - bottomPad + 6}
        stroke={step.underflow || step.overflow ? "#e06c6c" : "#3c3c47"}
        strokeWidth={2}
        strokeDasharray={step.underflow || step.overflow ? "6 4" : undefined}
      />
      <line
        x1={boxX + slotW + 10}
        y1={topPad - 6}
        x2={boxX + slotW + 10}
        y2={height - bottomPad + 6}
        stroke={step.underflow || step.overflow ? "#e06c6c" : "#3c3c47"}
        strokeWidth={2}
        strokeDasharray={step.underflow || step.overflow ? "6 4" : undefined}
      />
      <line
        x1={boxX - 10}
        y1={height - bottomPad + 6}
        x2={boxX + slotW + 10}
        y2={height - bottomPad + 6}
        stroke={step.underflow || step.overflow ? "#e06c6c" : "#52525e"}
        strokeWidth={2.5}
      />

      {Array.from({ length: slotCount }, (_, idx) => {
        const y = height - bottomPad - (idx + 1) * slotH - idx * gap;
        const val = step.items[idx];
        const isTop = idx === step.topIndex;
        const isHighlight = idx === step.highlightIndex;
        const filled = val !== undefined;

        const fill = !filled
          ? "#111115"
          : isTop && step.status === "ok"
            ? "rgba(82, 196, 140, 0.16)"
            : isHighlight
              ? "rgba(216, 166, 87, 0.18)"
              : "#18181f";
        const stroke = !filled ? "#25252c" : isTop ? "#d8a657" : "#52525e";

        return (
          <g key={idx}>
            <text
              x={boxX - 24}
              y={y + slotH / 2 + 4}
              textAnchor="end"
              fill="#7b7b86"
              fontFamily="var(--font-mono)"
              fontSize={11}
            >
              [{idx}]
            </text>
            <rect
              x={boxX}
              y={y}
              width={slotW}
              height={slotH}
              rx={3}
              fill={fill}
              stroke={stroke}
              strokeWidth={isTop ? 2 : 1.1}
              className={styles.svgTransition}
            />
            {filled && (
              <text
                x={boxX + slotW / 2}
                y={y + slotH / 2 + 5}
                textAnchor="middle"
                fill="#f4f4f5"
                fontFamily="var(--font-mono)"
                fontSize={14}
                fontWeight={500}
              >
                {val}
              </text>
            )}
            {isTop && (
              <g>
                <line
                  x1={boxX + slotW + 20}
                  y1={y + slotH / 2}
                  x2={boxX + slotW + 52}
                  y2={y + slotH / 2}
                  stroke="#d8a657"
                  strokeWidth={1.6}
                />
                <polygon
                  points={`${boxX + slotW + 18},${y + slotH / 2} ${boxX + slotW + 26},${y + slotH / 2 - 4} ${boxX + slotW + 26},${y + slotH / 2 + 4}`}
                  fill="#d8a657"
                />
                <text
                  x={boxX + slotW + 58}
                  y={y + slotH / 2 + 4}
                  fill="#d8a657"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                  fontWeight={600}
                >
                  TOP
                </text>
              </g>
            )}
          </g>
        );
      })}

      {step.items.length === 0 && (
        <text
          x={boxX + slotW / 2}
          y={height - bottomPad - slotH / 2 + 4}
          textAnchor="middle"
          fill="#7b7b86"
          fontFamily="var(--font-mono)"
          fontSize={12}
        >
          empty (top = -1)
        </text>
      )}
    </svg>
  );
}

function QueueSvg({ step }: { step: QueueStep }) {
  const cap = step.capacity;
  const slotW = 72;
  const slotH = 56;
  const gap = 12;
  const sidePad = 36;
  const width = Math.max(460, sidePad * 2 + cap * slotW + (cap - 1) * gap);
  const height = 214;
  const boxY = 66;
  const startX = (width - (cap * slotW + (cap - 1) * gap)) / 2;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={styles.svg}
      role="img"
      aria-label={`Circular queue state: ${step.headline}`}
    >
      {/* Wrap-around indicator arc */}
      <path
        d={`M ${startX + (cap - 1) * (slotW + gap) + slotW / 2} ${boxY + slotH + 42} Q ${width / 2} ${height - 2} ${startX + slotW / 2} ${boxY + slotH + 42}`}
        fill="none"
        stroke={step.wrapped ? "#d8a657" : "#2e2e36"}
        strokeWidth={step.wrapped ? 1.8 : 1.2}
        strokeDasharray="5 4"
      />
      <text
        x={width / 2}
        y={height - 10}
        textAnchor="middle"
        fill={step.wrapped ? "#d8a657" : "#7b7b86"}
        fontFamily="var(--font-mono)"
        fontSize={10}
      >
        {step.wrapped
          ? "wrapped: rear < front (mod capacity)"
          : "mod capacity wrap-around"}
      </text>

      {step.slots.map((val, idx) => {
        const x = startX + idx * (slotW + gap);
        const isFront = step.front === idx;
        const isRear = step.rear === idx;
        const isHighlight = step.highlightSlot === idx;
        const filled = val !== null;

        const fill = !filled
          ? "#111115"
          : isHighlight && step.status === "active"
            ? "rgba(216, 166, 87, 0.18)"
            : isFront
              ? "rgba(82, 196, 140, 0.16)"
              : "#18181f";
        const stroke =
          step.underflow || step.overflow
            ? isHighlight || (!filled && idx === 0 && step.underflow)
              ? "#e06c6c"
              : "#3c3c47"
            : isFront && isRear
              ? "#d8a657"
              : isFront
                ? "#52c48c"
                : isRear
                  ? "#d8a657"
                  : filled
                    ? "#52525e"
                    : "#25252c";

        return (
          <g key={idx}>
            {isFront && (
              <g>
                <text
                  x={x + slotW / 2}
                  y={24}
                  textAnchor="middle"
                  fill="#52c48c"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                  fontWeight={600}
                >
                  FRONT
                </text>
                <line
                  x1={x + slotW / 2}
                  y1={30}
                  x2={x + slotW / 2}
                  y2={boxY - 6}
                  stroke="#52c48c"
                  strokeWidth={1.5}
                />
              </g>
            )}
            <rect
              x={x}
              y={boxY}
              width={slotW}
              height={slotH}
              rx={4}
              fill={fill}
              stroke={stroke}
              strokeWidth={isFront || isRear ? 2 : 1.1}
              className={styles.svgTransition}
            />
            <text
              x={x + slotW / 2}
              y={boxY + slotH / 2 + 5}
              textAnchor="middle"
              fill={filled ? "#f4f4f5" : "#4b4b55"}
              fontFamily="var(--font-mono)"
              fontSize={14}
              fontWeight={500}
            >
              {filled ? val : "—"}
            </text>
            <text
              x={x + slotW / 2}
              y={boxY + slotH + 18}
              textAnchor="middle"
              fill="#7b7b86"
              fontFamily="var(--font-mono)"
              fontSize={11}
            >
              {idx}
            </text>
            {isRear && (
              <text
                x={x + slotW / 2}
                y={boxY + slotH + 34}
                textAnchor="middle"
                fill="#d8a657"
                fontFamily="var(--font-mono)"
                fontSize={11}
                fontWeight={600}
              >
                REAR
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function BstSvg({ step }: { step: BstStep }) {
  const byId = new Map(step.nodes.map((node) => [node.id, node]));
  const radius = 21;

  return (
    <svg
      viewBox={`0 0 ${step.width} ${step.height}`}
      width={step.width}
      height={step.height}
      className={styles.svg}
      role="img"
      aria-label={`Binary Search Tree state: ${step.headline}`}
    >
      {step.nodes.length === 0 && (
        <text
          x={step.width / 2}
          y={step.height / 2}
          textAnchor="middle"
          fill="#7b7b86"
          fontFamily="var(--font-mono)"
          fontSize={13}
        >
          Empty BST (root = null)
        </text>
      )}

      {/* Edges */}
      {step.nodes.map((node) => {
        if (!node.parentId) return null;
        const parent = byId.get(node.parentId);
        if (!parent) return null;
        const onPath = node.state !== "default" && parent.state !== "default";
        return (
          <line
            key={`${parent.id}-${node.id}`}
            x1={parent.x}
            y1={parent.y}
            x2={node.x}
            y2={node.y}
            stroke={
              node.state === "found"
                ? "#52c48c"
                : onPath
                  ? "#d8a657"
                  : "#3c3c47"
            }
            strokeWidth={onPath || node.state === "found" ? 2.2 : 1.4}
            className={styles.svgTransition}
          />
        );
      })}

      {/* Nodes */}
      {step.nodes.map((node) => {
        const fill =
          node.state === "found"
            ? "rgba(82, 196, 140, 0.22)"
            : node.state === "duplicate"
              ? "rgba(224, 108, 108, 0.16)"
              : node.state === "active"
                ? "rgba(216, 166, 87, 0.22)"
                : node.state === "visited"
                  ? "#23232c"
                  : "#18181f";
        const stroke =
          node.state === "found"
            ? "#52c48c"
            : node.state === "duplicate"
              ? "#e06c6c"
              : node.state === "active"
                ? "#d8a657"
                : node.state === "visited"
                  ? "#a8a8b3"
                  : "#52525e";

        return (
          <g key={node.id}>
            <circle
              cx={node.x}
              cy={node.y}
              r={radius}
              fill={fill}
              stroke={stroke}
              strokeWidth={node.state === "default" ? 1.4 : 2.2}
              strokeDasharray={node.state === "duplicate" ? "4 3" : undefined}
              className={styles.svgTransition}
            />
            <text
              x={node.x}
              y={node.y + 5}
              textAnchor="middle"
              fill="#f4f4f5"
              fontFamily="var(--font-mono)"
              fontSize={13}
              fontWeight={500}
            >
              {node.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function DijkstraSvg({ step }: { step: DijkstraStep }) {
  const uid = useId();
  const arrowDefaultId = `${uid}-arrow-default`;
  const arrowTreeId = `${uid}-arrow-tree`;
  const arrowRelaxedId = `${uid}-arrow-relaxed`;
  const byId = new Map(step.nodes.map((node) => [node.id, node]));
  const radius = 22;

  return (
    <svg
      viewBox={`0 0 ${step.width} ${step.height}`}
      width={step.width}
      height={step.height}
      className={styles.svg}
      role="img"
      aria-label={`Dijkstra graph state: ${step.headline}`}
    >
      <defs>
        <marker
          id={arrowDefaultId}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#636370" />
        </marker>
        <marker
          id={arrowTreeId}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#52c48c" />
        </marker>
        <marker
          id={arrowRelaxedId}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#d8a657" />
        </marker>
      </defs>

      {/* Edges */}
      {step.edges.map((edge) => {
        const from = byId.get(edge.from);
        const to = byId.get(edge.to);
        if (!from || !to) return null;

        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        const x1 = from.x + ux * radius;
        const y1 = from.y + uy * radius;
        const x2 = to.x - ux * (radius + (edge.directed ? 5 : 0));
        const y2 = to.y - uy * (radius + (edge.directed ? 5 : 0));

        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const nx = -uy * 12;
        const ny = ux * 12;

        const stroke =
          edge.state === "ignored-negative"
            ? "#e06c6c"
            : edge.state === "relaxed"
              ? "#d8a657"
              : edge.state === "tree"
                ? "#52c48c"
                : "#3c3c47";
        const markerEnd = edge.directed
          ? edge.state === "relaxed"
            ? `url(#${arrowRelaxedId})`
            : edge.state === "tree"
              ? `url(#${arrowTreeId})`
              : `url(#${arrowDefaultId})`
          : undefined;

        return (
          <g key={edge.id}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth={
                edge.state === "relaxed" || edge.state === "tree" ? 2.4 : 1.5
              }
              strokeDasharray={
                edge.state === "ignored-negative" ? "5 4" : undefined
              }
              markerEnd={markerEnd}
              className={styles.svgTransition}
            />
            <rect
              x={mx + nx - 14}
              y={my + ny - 9}
              width={28}
              height={17}
              rx={3}
              fill="#0d0d10"
              stroke={edge.state === "ignored-negative" ? "#e06c6c" : "none"}
              strokeWidth={0.9}
            />
            <text
              x={mx + nx}
              y={my + ny + 4}
              textAnchor="middle"
              fill={
                edge.state === "ignored-negative"
                  ? "#e06c6c"
                  : edge.state === "relaxed"
                    ? "#d8a657"
                    : edge.state === "tree"
                      ? "#52c48c"
                      : "#a8a8b3"
              }
              fontFamily="var(--font-mono)"
              fontSize={11}
            >
              {edge.weight}
            </text>
          </g>
        );
      })}

      {/* Nodes */}
      {step.nodes.map((node) => {
        const fill = node.active
          ? "rgba(216, 166, 87, 0.22)"
          : node.visited
            ? "rgba(82, 196, 140, 0.16)"
            : "#18181f";
        const stroke = node.active
          ? "#d8a657"
          : node.visited
            ? "#52c48c"
            : "#52525e";
        const distLabel = node.distance === null ? "∞" : String(node.distance);

        return (
          <g key={node.id}>
            <circle
              cx={node.x}
              cy={node.y}
              r={radius}
              fill={fill}
              stroke={stroke}
              strokeWidth={node.active || node.visited ? 2.2 : 1.4}
              className={styles.svgTransition}
            />
            <text
              x={node.x}
              y={node.y + 4}
              textAnchor="middle"
              fill="#f4f4f5"
              fontFamily="var(--font-mono)"
              fontSize={13}
              fontWeight={600}
            >
              {node.id}
            </text>
            <text
              x={node.x}
              y={node.y + radius + 15}
              textAnchor="middle"
              fill={node.distance === null ? "#7b7b86" : "#a8a8b3"}
              fontFamily="var(--font-mono)"
              fontSize={10.5}
            >
              d={distLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function DijkstraAuxPanels({ step }: { step: DijkstraStep }) {
  return (
    <div className={styles.auxGrid}>
      <div className={styles.auxBox}>
        <p className={styles.auxTitle}>Distances Map</p>
        <table className={styles.distTable}>
          <thead>
            <tr>
              <th>Node</th>
              <th>Dist</th>
              <th>Prev</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {step.nodes.map((node) => (
              <tr key={node.id}>
                <td>{node.id}</td>
                <td>{node.distance === null ? "∞" : node.distance}</td>
                <td>{node.previous ?? "—"}</td>
                <td>
                  {node.active
                    ? "active"
                    : node.visited
                      ? "settled"
                      : node.distance === null
                        ? "unseen"
                        : "queued"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.auxBox}>
        <p className={styles.auxTitle}>Min-Priority Queue</p>
        <div className={styles.auxCode}>
          {step.priorityQueue.length > 0
            ? step.priorityQueue
                .map((entry) => `(${entry.node}, ${entry.distance})`)
                .join("  →  ")
            : "(empty)"}
        </div>
        <p className={styles.auxTitle} style={{ marginTop: "0.9rem" }}>
          Visited Set
        </p>
        <div className={styles.auxCode}>
          {step.visited.length > 0 ? `{ ${step.visited.join(", ")} }` : "{ }"}
        </div>
      </div>
    </div>
  );
}
