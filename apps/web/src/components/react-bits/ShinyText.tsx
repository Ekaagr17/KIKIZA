import styles from "./react-bits.module.css";

export function ShinyText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      className={
        className ? `${styles.shinyText} ${className}` : styles.shinyText
      }
    >
      {text}
    </span>
  );
}
