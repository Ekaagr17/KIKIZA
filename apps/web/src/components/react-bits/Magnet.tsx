"use client";

import { useRef, type ReactNode } from "react";
import styles from "./react-bits.module.css";

interface MagnetProps {
  children: ReactNode;
  maxOffset?: number;
  className?: string;
}

/**
 * Tactile GPU-composited magnetic button wrapper inspired by React Bits Magnet.
 * Fine-pointer only, zero React re-renders, and strictly capped offset (<= 4px).
 */
export function Magnet({ children, maxOffset = 3, className }: MagnetProps) {
  const ref = useRef<HTMLDivElement>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") return;
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const tx = Math.max(-maxOffset, Math.min(maxOffset, dx * maxOffset));
    const ty = Math.max(-maxOffset, Math.min(maxOffset, dy * maxOffset));
    node.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
  }

  function handlePointerLeave() {
    const node = ref.current;
    if (!node) return;
    node.style.transform = "translate3d(0, 0, 0)";
  }

  return (
    <div
      ref={ref}
      className={
        className ? `${styles.magnetWrap} ${className}` : styles.magnetWrap
      }
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {children}
    </div>
  );
}
