"use client";

import { useEffect, useRef } from "react";
import styles from "./react-bits.module.css";

interface DotGridProps {
  dotSize?: number;
  gap?: number;
  baseColor?: string;
  activeColor?: string;
  proximity?: number;
}

/**
 * Lightweight 2D-canvas DotGrid inspired by React Bits DotGrid.
 * Runs inside a positioned hero section only, uses zero WebGL, pauses cleanly
 * under prefers-reduced-motion, and never triggers React re-renders on hover.
 */
export function DotGrid({
  dotSize = 1.6,
  gap = 26,
  baseColor = "rgba(148, 163, 184, 0.22)",
  activeColor = "rgba(34, 197, 94, 0.72)",
  proximity = 128,
}: DotGridProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const pointer = { x: -9999, y: -9999, active: false };
    let rafId: number | null = null;
    let width = 0;
    let height = 0;

    function draw() {
      rafId = null;
      if (!ctx || width === 0 || height === 0) return;
      ctx.clearRect(0, 0, width, height);

      const cols = Math.ceil(width / gap);
      const rows = Math.ceil(height / gap);
      const offsetX = (width - (cols - 1) * gap) / 2;
      const offsetY = (height - (rows - 1) * gap) / 2;

      for (let r = 0; r < rows; r++) {
        const y = offsetY + r * gap;
        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * gap;
          if (!pointer.active || reduceMotion) {
            ctx.fillStyle = baseColor;
            ctx.beginPath();
            ctx.arc(x, y, dotSize, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < proximity) {
            const t = 1 - dist / proximity;
            ctx.fillStyle = activeColor;
            ctx.globalAlpha = 0.25 + t * 0.75;
            ctx.beginPath();
            ctx.arc(x, y, dotSize + t * 1.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = baseColor;
            ctx.beginPath();
            ctx.arc(x, y, dotSize, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    function scheduleDraw() {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(draw);
    }

    function resize() {
      if (!wrap || !canvas || !ctx) return;
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    resize();

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);

    const parent = wrap.parentElement;
    const onMove = (ev: PointerEvent) => {
      if (reduceMotion || ev.pointerType === "touch") return;
      const rect = wrap.getBoundingClientRect();
      pointer.x = ev.clientX - rect.left;
      pointer.y = ev.clientY - rect.top;
      pointer.active = true;
      scheduleDraw();
    };
    const onLeave = () => {
      pointer.active = false;
      scheduleDraw();
    };

    parent?.addEventListener("pointermove", onMove, { passive: true });
    parent?.addEventListener("pointerleave", onLeave);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      parent?.removeEventListener("pointermove", onMove);
      parent?.removeEventListener("pointerleave", onLeave);
    };
  }, [dotSize, gap, baseColor, activeColor, proximity]);

  return (
    <div ref={wrapRef} className={styles.dotGridWrap} aria-hidden="true">
      <canvas ref={canvasRef} className={styles.dotGridCanvas} />
      <div className={styles.dotGridScrim} />
    </div>
  );
}
