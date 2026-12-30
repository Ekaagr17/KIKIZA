import styles from "./Pokedex.module.css";

export function PokedexLensStrip({ size = "sm" }: { size?: "sm" | "lg" }) {
  return (
    <span className={styles.lensStrip} aria-hidden="true">
      <span
        className={
          size === "lg"
            ? `${styles.scannerLens} ${styles.scannerLensLg}`
            : styles.scannerLens
        }
      />
      <span className={styles.pipRow}>
        <span className={`${styles.pip} ${styles.pipRed}`} />
        <span className={`${styles.pip} ${styles.pipYellow}`} />
        <span className={`${styles.pip} ${styles.pipGreen}`} />
      </span>
    </span>
  );
}

export function PokeSplitDivider() {
  return (
    <div className={styles.pokeSplit} aria-hidden="true">
      <span className={styles.pokeSplitRail} />
      <span className={styles.pokeSplitCore} />
      <span className={styles.pokeSplitRail} />
    </div>
  );
}

export function ComicIndexTag({
  value,
  tone = "volt",
}: {
  value: number | string;
  tone?: "volt" | "crimson" | "cyan";
}) {
  const cls =
    tone === "crimson"
      ? `${styles.indexTag} ${styles.indexTagCrimson}`
      : tone === "cyan"
        ? `${styles.indexTag} ${styles.indexTagCyan}`
        : styles.indexTag;
  return (
    <span className={cls} data-num="true">
      {value}
    </span>
  );
}

export type ElementalDomain =
  "ALGO" | "SYS" | "NET" | "AI/ML" | "MATH" | "PHYS" | "SEC" | "DATA" | "CODE";

const TYPE_CLASS: Record<ElementalDomain, string> = {
  ALGO: styles.typeAlgo!,
  SYS: styles.typeSys!,
  NET: styles.typeNet!,
  "AI/ML": styles.typeAi!,
  MATH: styles.typeMath!,
  PHYS: styles.typePhys!,
  SEC: styles.typeSec!,
  DATA: styles.typeData!,
  CODE: styles.typeCode!,
};

export function ElementalTypePill({
  type,
  label,
}: {
  type: ElementalDomain;
  label?: string;
}) {
  return (
    <span className={`${styles.typePill} ${TYPE_CLASS[type]}`} data-num="true">
      {label ?? type}
    </span>
  );
}

export function resolveSubjectType(code: string, title = ""): ElementalDomain {
  const c = code.toUpperCase();
  const t = title.toLowerCase();
  if (c.startsWith("PHYS") || t.includes("physics")) return "PHYS";
  if (c.startsWith("MATH") || t.includes("math") || t.includes("algebra")) {
    return "MATH";
  }
  if (
    c.startsWith("CSAI") ||
    c.startsWith("CSDS") ||
    t.includes("machine learning") ||
    t.includes("deep learning") ||
    t.includes("generative") ||
    t.includes("neural") ||
    t.includes("linguistics")
  ) {
    return "AI/ML";
  }
  if (
    c.startsWith("CSSF") ||
    t.includes("security") ||
    t.includes("crypto") ||
    t.includes("hacking")
  ) {
    return "SEC";
  }
  if (
    t.includes("network") ||
    t.includes("communication") ||
    t.includes("cloud") ||
    t.includes("distributed") ||
    t.includes("mobile") ||
    c.startsWith("CSVT")
  ) {
    return "NET";
  }
  if (
    t.includes("database") ||
    t.includes("big data") ||
    t.includes("analytics")
  ) {
    return "DATA";
  }
  if (
    t.includes("algorithm") ||
    t.includes("data structures") ||
    t.includes("automata") ||
    t.includes("compiler") ||
    t.includes("problem solving")
  ) {
    return "ALGO";
  }
  if (
    t.includes("operating") ||
    t.includes("linux") ||
    t.includes("architecture") ||
    t.includes("organization") ||
    t.includes("digital") ||
    c.startsWith("ECEG") ||
    c.startsWith("CSDV")
  ) {
    return "SYS";
  }
  return "CODE";
}

export function PokedexScreenBezel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={
        className ? `${styles.screenBezel} ${className}` : styles.screenBezel
      }
    >
      <span
        className={`${styles.screenCorner} ${styles.cornerTL}`}
        aria-hidden="true"
      />
      <span
        className={`${styles.screenCorner} ${styles.cornerTR}`}
        aria-hidden="true"
      />
      <span
        className={`${styles.screenCorner} ${styles.cornerBL}`}
        aria-hidden="true"
      />
      <span
        className={`${styles.screenCorner} ${styles.cornerBR}`}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}

export function HudMeterBar({ pct, label }: { pct: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div
      className={styles.hudMeter}
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={styles.hudMeterFill}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
      <span className={styles.hudMeterTicks} aria-hidden="true" />
    </div>
  );
}
