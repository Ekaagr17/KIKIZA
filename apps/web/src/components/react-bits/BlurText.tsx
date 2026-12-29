import styles from "./react-bits.module.css";

interface BlurTextProps {
  text: string;
  delayMs?: number;
  className?: string;
}

/**
 * Pure SSR-safe word stagger reveal inspired by React Bits BlurText.
 * Renders real text immediately on first paint (never hides text from screen
 * readers or Playwright), uses GPU transform+opacity only, and disables motion
 * automatically under prefers-reduced-motion.
 */
export function BlurText({ text, delayMs = 38, className }: BlurTextProps) {
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className={`${styles.blurWord} ${styles.blurWordAnimate}`}
          style={{ animationDelay: `${idx * delayMs}ms` }}
        >
          {word}
          {idx === words.length - 1 ? "" : "\u00A0"}
        </span>
      ))}
    </span>
  );
}
