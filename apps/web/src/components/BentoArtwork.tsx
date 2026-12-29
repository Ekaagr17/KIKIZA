import styles from "./BentoArtwork.module.css";

export function BentoArtwork({
  kind,
}: {
  kind: "learn" | "visualize" | "practice" | "live";
}) {
  if (kind === "learn") {
    return (
      <div className={styles.frame} aria-hidden="true">
        <div className={styles.formulaLine}>
          <span className={styles.mathMuted}>T(n) = T(n/2) + O(1)</span>
          <span className={styles.mathArrow}>⇒</span>
          <span className={styles.mathAccent}>O(log n)</span>
        </div>
        <div className={styles.noteBars}>
          <span className={`${styles.barLine} ${styles.barShort}`} />
          <span className={`${styles.barLine} ${styles.barLong}`} />
          <span className={`${styles.barLine} ${styles.barMid}`} />
        </div>
      </div>
    );
  }

  if (kind === "visualize") {
    const bars = [
      { v: 36, cls: "" },
      { v: 58, cls: styles.vActive },
      { v: 88, cls: styles.vCompare },
      { v: 46, cls: "" },
      { v: 74, cls: styles.vDone },
    ];
    return (
      <div className={`${styles.frame} ${styles.vizBars}`} aria-hidden="true">
        {bars.map((b, i) => (
          <div key={i} className={styles.vizCol}>
            <div
              className={`${styles.vizBar} ${b.cls}`}
              style={{ height: `${b.v}%` }}
            />
          </div>
        ))}
      </div>
    );
  }

  if (kind === "practice") {
    return (
      <div
        className={`${styles.frame} ${styles.practiceGrid}`}
        aria-hidden="true"
      >
        <div className={styles.statChip}>
          <span className={styles.statVal}>87%</span>
          <span className={styles.statLbl}>accuracy</span>
        </div>
        <div className={styles.statChip}>
          <span className={`${styles.statVal} ${styles.statGreen}`}>14d</span>
          <span className={styles.statLbl}>streak</span>
        </div>
        <div className={styles.optionMini}>
          <span className={styles.checkDot} />
          <span className={styles.optText}>O(n log n) worst-case</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.frame} ${styles.liveMini}`} aria-hidden="true">
      <div className={styles.miniBox}>
        <span className={styles.miniTag}>STACK</span>
        <div className={styles.miniRow}>
          <span className={styles.miniKey}>arr</span>
          <span className={styles.miniPtr}>0x7f1a</span>
        </div>
      </div>
      <svg
        className={styles.miniArrow}
        viewBox="0 0 64 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M2 14 C 24 14, 34 14, 56 14"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M51 9 L59 14 L51 19" fill="#38bdf8" />
      </svg>
      <div className={styles.miniBox}>
        <span className={styles.miniTag}>HEAP</span>
        <div className={styles.miniCells}>
          <span className={styles.miniCell}>4</span>
          <span className={`${styles.miniCell} ${styles.miniCellHot}`}>9</span>
          <span className={styles.miniCell}>13</span>
        </div>
      </div>
    </div>
  );
}
