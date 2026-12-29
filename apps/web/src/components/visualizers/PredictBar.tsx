"use client";

import { useState } from "react";
import styles from "./ConceptVisualizers.module.css";

export interface PredictBarProps {
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

/**
 * Inline predict-before-stepping bar keeping active recall calm and focused.
 */
export function PredictBar({
  prompt,
  options,
  correctIndex,
  explanation,
}: PredictBarProps) {
  const [picked, setPicked] = useState<number | null>(null);

  return (
    <div
      className={styles.predictBar}
      role="region"
      aria-label="Predict next step"
    >
      <p className={styles.predictPrompt}>{prompt}</p>
      <div className={styles.tabRow}>
        {options.map((opt, idx) => {
          const isPicked = picked === idx;
          const toneClass =
            picked === null
              ? styles.pill
              : idx === correctIndex
                ? `${styles.pill} ${styles.predictOk}`
                : isPicked
                  ? `${styles.pill} ${styles.predictErr}`
                  : styles.pill;
          return (
            <button
              key={opt}
              type="button"
              className={toneClass}
              aria-pressed={isPicked}
              onClick={() => setPicked(idx)}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <p
          className={styles.predictFeedback}
          role="status"
          style={{
            color: picked === correctIndex ? "#30d158" : "#ff9f0a",
          }}
        >
          {picked === correctIndex ? "Correct — " : "Not quite — "}
          {explanation}
        </p>
      )}
    </div>
  );
}
