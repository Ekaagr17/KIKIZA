"use client";

import { useRef, type ReactNode } from "react";
import styles from "./react-bits.module.css";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * Zero-rerender pointer spotlight wrapper inspired by React Bits SpotlightCard.
 * Updates CSS custom properties directly on the DOM node via ref for 60 FPS
 * hover feedback without React commits, and stays static on touch/reduced-motion.
 */
export function SpotlightCard({ children, className }: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") return;
    const node = cardRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    node.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
    node.style.setProperty("--spot-opacity", "1");
  }

  function handlePointerLeave() {
    const node = cardRef.current;
    if (!node) return;
    node.style.setProperty("--spot-opacity", "0");
  }

  return (
    <div
      ref={cardRef}
      className={
        className
          ? `${styles.spotlightCard} ${className}`
          : styles.spotlightCard
      }
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className={styles.spotlightInner}>{children}</div>
    </div>
  );
}
