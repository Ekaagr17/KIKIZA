"use client";

import styles from "./ConceptVisualizers.module.css";

export interface CodeSyncPaneProps {
  lines: readonly string[];
  activeLine: number;
  title?: string;
}

/**
 * Right-hand synchronized code viewer highlighting the exact active line
 * executing for each visualizer step.
 */
export function CodeSyncPane({
  lines,
  activeLine,
  title = "Algorithm",
}: CodeSyncPaneProps) {
  return (
    <aside className={styles.codeSyncPane} aria-label={`${title} code trace`}>
      <div className={styles.codeSyncHead}>{title}</div>
      <pre className={styles.codeSyncPre}>
        <code>
          {lines.map((line, idx) => {
            const lineNum = idx + 1;
            const isActive = lineNum === activeLine;
            return (
              <div
                key={lineNum}
                className={
                  isActive
                    ? `${styles.codeSyncLine} ${styles.codeSyncLineActive}`
                    : styles.codeSyncLine
                }
                aria-current={isActive ? "step" : undefined}
              >
                <span className={styles.codeSyncNum}>{lineNum}</span>
                <span>{line || " "}</span>
              </div>
            );
          })}
        </code>
      </pre>
    </aside>
  );
}
