"use client";

import { useMemo, useState } from "react";
import {
  generateOopRuntimeTrace,
  getOopInputSummary,
  OOP_RUNTIME_CODE,
  type OopRuntimeMode,
} from "@/lib/simulations/oop-runtime";
import { CodeSyncPane } from "./CodeSyncPane";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

const MODES: ReadonlyArray<{ id: OopRuntimeMode; label: string }> = [
  { id: "vtable-dispatch", label: "VTable Dispatch" },
  { id: "thread-lifecycle", label: "Thread Lifecycle" },
  { id: "exception-unwind", label: "Exception Unwind" },
];

export interface OopRuntimeVisualizerProps {
  initialMode?: OopRuntimeMode;
  title?: string;
  onOpenCode?: () => void;
}

export function OopRuntimeVisualizer({
  initialMode = "vtable-dispatch",
  title,
  onOpenCode,
}: OopRuntimeVisualizerProps) {
  const [mode, setMode] = useState<OopRuntimeMode>(initialMode);
  const [targetClass, setTargetClass] = useState<"Circle" | "Rectangle">(
    "Circle",
  );
  const [stepIdx, setStepIdx] = useState(0);

  const steps = useMemo(
    () => generateOopRuntimeTrace(mode, targetClass),
    [mode, targetClass],
  );
  const inputPills = useMemo(
    () => getOopInputSummary(mode, targetClass),
    [mode, targetClass],
  );

  const safeIdx = Math.min(stepIdx, Math.max(steps.length - 1, 0));
  const step = steps[safeIdx]!;
  const atEnd = safeIdx >= steps.length - 1;

  return (
    <section
      className={styles.shell}
      aria-label="Interactive OOP runtime visualizer"
    >
      <div className={styles.header}>
        <h3 className={styles.title}>
          {title ?? `OOP Runtime — ${MODES.find((m) => m.id === mode)?.label}`}
        </h3>
        <div className={styles.tabRow} role="group" aria-label="OOP mode">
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
            {(["Circle", "Rectangle"] as const).map((cls) => (
              <button
                key={cls}
                type="button"
                className={
                  targetClass === cls
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={targetClass === cls}
                onClick={() => {
                  setTargetClass(cls);
                  setStepIdx(0);
                }}
              >
                new {cls}(...)
              </button>
            ))}
          </div>
        }
        onReset={() => {
          setTargetClass("Circle");
          setStepIdx(0);
        }}
      />

      <div className={styles.splitStage}>
        <div
          className={styles.treeStage}
          style={{ justifyContent: "flex-start", gap: "1rem" }}
        >
          <div className={styles.concCards}>
            {step.cards.map((card) => (
              <div
                key={card.title}
                className={`${styles.concCard} ${
                  card.tone === "cyan"
                    ? styles.toneCyan
                    : card.tone === "green"
                      ? styles.toneGreen
                      : card.tone === "amber"
                        ? styles.toneAmber
                        : card.tone === "red"
                          ? styles.toneRed
                          : ""
                }`}
              >
                <div className={styles.concCardTitle}>{card.title}</div>
                {card.lines.map((line) => (
                  <div
                    key={line}
                    className="mono"
                    style={{ fontSize: "0.86rem", color: "#f8fafc" }}
                  >
                    {line}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {step.stackFrames && (
            <div style={{ display: "grid", gap: "0.5rem" }}>
              {[...step.stackFrames].reverse().map((fr) => (
                <div
                  key={fr.name}
                  className={`${styles.concCard} ${
                    fr.status === "caught"
                      ? styles.toneGreen
                      : fr.status === "unwound"
                        ? styles.toneRed
                        : fr.status === "active"
                          ? styles.toneCyan
                          : ""
                  }`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {fr.name}
                  </span>
                  <span className="mono" style={{ fontSize: "0.75rem" }}>
                    {fr.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <CodeSyncPane
          lines={OOP_RUNTIME_CODE[mode]}
          activeLine={step.activeCodeLine}
          title={step.phaseLabel}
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
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            ← Back
          </button>
          <button
            type="button"
            className={`${styles.dockBtn} ${styles.dockPrimary}`}
            disabled={atEnd}
            onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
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
