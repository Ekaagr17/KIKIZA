"use client";

import { useState, type CSSProperties } from "react";
import {
  Branches,
  Cabinet,
  Exploded,
  Format,
  Hub,
  Padlock,
  Plot,
  Query,
  Rebuild,
  Relay,
  Router,
  Settle,
  Stack,
  Terminal,
} from "@lucasmarkes/hairline/react";
import styles from "./HairlineFrame.module.css";

export type PlateSurface = "bg" | "surface" | "elevated" | "sunken";

function plateVarFor(plate: PlateSurface): string {
  switch (plate) {
    case "bg":
      return "var(--bg)";
    case "elevated":
      return "var(--surface-elevated)";
    case "sunken":
      return "var(--bg-recessed)";
    default:
      return "var(--surface)";
  }
}

function plateStyle(plate: PlateSurface): CSSProperties {
  return {
    "--hairline-plate": plateVarFor(plate),
    "--hairline-hi": "var(--accent)",
    "--hairline-edge": "var(--hairline-edge-token, var(--text-secondary))",
    "--hairline-mid": "var(--border-strong)",
    "--hairline-lo": "var(--border)",
    "--hairline-stroke": "1.05",
  } as CSSProperties;
}

export type CuratedHairlineKind =
  | "terminal"
  | "branches"
  | "settle"
  | "cabinet"
  | "router"
  | "plot"
  | "hub"
  | "stack"
  | "relay"
  | "padlock"
  | "format"
  | "query"
  | "rebuild"
  | "exploded";

export function CuratedHairline({
  kind,
  plate = "surface",
  intensity = 0.55,
  className,
  label,
}: {
  kind: CuratedHairlineKind;
  plate?: PlateSurface;
  intensity?: number;
  className?: string;
  label?: string;
}) {
  const style = plateStyle(plate);
  const shared = {
    theme: "dark" as const,
    intensity,
    style,
    className,
    label,
  };

  switch (kind) {
    case "terminal":
      return <Terminal {...shared} />;
    case "branches":
      return <Branches {...shared} />;
    case "settle":
      return <Settle {...shared} />;
    case "cabinet":
      return <Cabinet {...shared} />;
    case "router":
      return <Router {...shared} />;
    case "plot":
      return <Plot {...shared} />;
    case "hub":
      return <Hub {...shared} />;
    case "stack":
      return <Stack {...shared} />;
    case "relay":
      return <Relay {...shared} />;
    case "padlock":
      return <Padlock {...shared} />;
    case "format":
      return <Format {...shared} />;
    case "query":
      return <Query {...shared} />;
    case "rebuild":
      return <Rebuild {...shared} />;
    case "exploded":
      return <Exploded {...shared} />;
  }
}

/* Lightweight 2:1 isometric projection helpers for our 3 custom /hairline-create figures */
const COS45 = Math.SQRT1_2;
const SIN45 = Math.SQRT1_2;
const K_ISO = 0.5;

function iso(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  s: number,
): [number, number] {
  const xr = (x - y) * COS45;
  const yr = (x + y) * SIN45;
  return [cx + xr * s, cy + (yr * K_ISO - z) * s];
}

function isoPoly(
  pts: ReadonlyArray<readonly [number, number, number]>,
  cx: number,
  cy: number,
  s: number,
): string {
  return (
    pts
      .map(([x, y, z], i) => {
        const [px, py] = iso(x, y, z, cx, cy, s);
        return `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}

function isoBoxFaces(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  cx: number,
  cy: number,
  s: number,
) {
  const top = isoPoly(
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    cx,
    cy,
    s,
  );
  const right = isoPoly(
    [
      [x1, y0, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x1, y0, z0],
    ],
    cx,
    cy,
    s,
  );
  const left = isoPoly(
    [
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x0, y1, z0],
    ],
    cx,
    cy,
    s,
  );
  const crease = isoPoly(
    [
      [x0 + 1.4, y0 + 1.4, z1],
      [x1 - 1.4, y0 + 1.4, z1],
      [x1 - 1.4, y1 - 1.4, z1],
      [x0 + 1.4, y1 - 1.4, z1],
    ],
    cx,
    cy,
    s,
  );
  return { top, right, left, crease };
}

/**
 * Custom /hairline-create figure #1: Stack-to-Heap Memory Bridge
 */
export function MemoryBridgeFigure({
  plate = "surface",
  className,
}: {
  plate?: PlateSurface;
  className?: string;
}) {
  const [active, setActive] = useState<number>(1);
  const links = [1, 2, 0] as const;
  const stackY = [8, 42, 76] as const;
  const heapY = [6, 42, 78] as const;
  const cx = 196;
  const cy = 112;
  const s = 1.62;

  const base = isoBoxFaces(-6, -4, 132, 110, -7, 0, cx, cy, s);
  const [gA0x, gA0y] = iso(53, -2, 0.2, cx, cy, s);
  const [gA1x, gA1y] = iso(53, 108, 0.2, cx, cy, s);
  const [gB0x, gB0y] = iso(75, -2, 0.2, cx, cy, s);
  const [gB1x, gB1y] = iso(75, 108, 0.2, cx, cy, s);

  return (
    <div
      className={`${styles.frame} ${className ?? ""}`}
      style={plateStyle(plate)}
      role="img"
      aria-label="Stack to heap memory bridge schematic"
      onPointerLeave={() => setActive(1)}
    >
      <svg viewBox="0 0 400 320" className={styles.frameSvg}>
        {/* Base plinth */}
        <path d={base.left} className="lo" />
        <path d={base.right} className="lo" />
        <path d={base.top} className="sil" />
        <path d={base.crease} className="nf lo" />
        <line x1={gA0x} y1={gA0y} x2={gA1x} y2={gA1y} className="nf lo dash" />
        <line x1={gB0x} y1={gB0y} x2={gB1x} y2={gB1y} className="nf lo dash" />

        {/* Pointer arcs */}
        {stackY.map((sy, i) => {
          const hy = heapY[links[i]!]!;
          const sz = (active === i ? 18 : 11) + 1;
          const hz = 12 + (links[i] === 2 ? 9 : links[i] === 1 ? 6 : 3);
          const [p0x, p0y] = iso(46, sy + 12, sz, cx, cy, s);
          const [p1x, p1y] = iso(82, hy + 11, hz, cx, cy, s);
          const [pmx, pmy] = iso(
            64,
            (sy + hy) * 0.5 + 11,
            Math.max(sz, hz) + 20,
            cx,
            cy,
            s,
          );
          const on = active === i;
          return (
            <path
              key={`arc-${i}`}
              d={`M${p0x.toFixed(1)},${p0y.toFixed(1)} Q${pmx.toFixed(1)},${pmy.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)}`}
              className={on ? "nf hi" : "nf lo dash"}
            />
          );
        })}

        {/* Stack frame slabs */}
        {stackY.map((sy, i) => {
          const on = active === i;
          const z0 = on ? 8 : 2;
          const box = isoBoxFaces(4, sy, 46, sy + 24, z0, z0 + 10, cx, cy, s);
          const [dx, dy] = iso(18, sy + 12, z0 + 10, cx, cy, s);
          return (
            <g key={`stk-${i}`} onPointerEnter={() => setActive(i)}>
              <path d={box.left} />
              <path d={box.right} />
              <path d={box.top} className={on ? "hi" : "sil"} />
              <path d={box.crease} className="nf lo" />
              <circle
                cx={dx}
                cy={dy}
                r={2.4}
                className={on ? styles.dot : styles.dotM}
              />
            </g>
          );
        })}

        {/* Heap blocks */}
        {heapY.map((hy, i) => {
          const linked = links[active] === i;
          const hTop = 10 + (i === 2 ? 9 : i === 1 ? 6 : 3) + (linked ? 8 : 0);
          const box = isoBoxFaces(82, hy, 122, hy + 22, 0, hTop, cx, cy, s);
          const [dx, dy] = iso(92, hy + 11, hTop, cx, cy, s);
          return (
            <g key={`heap-${i}`}>
              <path d={box.left} />
              <path d={box.right} />
              <path d={box.top} className={linked ? "hi" : "sil"} />
              <path d={box.crease} className="nf lo" />
              <circle
                cx={dx}
                cy={dy}
                r={2.2}
                className={linked ? styles.dot : styles.dotOff}
              />
            </g>
          );
        })}
      </svg>
      <span className={styles.readout}>
        ptr {active + 1} · h{links[active]! + 1}
      </span>
    </div>
  );
}

/**
 * Custom /hairline-create figure #2: 5-Stage CPU Pipeline schematic
 */
export function CpuPipelineFigure({
  plate = "surface",
  className,
}: {
  plate?: PlateSurface;
  className?: string;
}) {
  const [active, setActive] = useState<number>(2);
  const cx = 186;
  const cy = 128;
  const s = 1.65;
  const base = isoBoxFaces(-6, -8, 124, 42, -6, 0, cx, cy, s);
  const restH = [14, 20, 26, 18, 14] as const;

  return (
    <div
      className={`${styles.frame} ${className ?? ""}`}
      style={plateStyle(plate)}
      role="img"
      aria-label="Five stage CPU pipeline schematic"
      onPointerLeave={() => setActive(2)}
    >
      <svg viewBox="0 0 400 320" className={styles.frameSvg}>
        <path d={base.left} className="lo" />
        <path d={base.right} className="lo" />
        <path d={base.top} className="sil" />
        <path d={base.crease} className="nf lo" />

        {restH.map((baseH, i) => {
          const x0 = i * 24 + 2;
          const on = active === i;
          const h = baseH + (on ? 14 : 0);
          const box = isoBoxFaces(x0, 0, x0 + 18, 34, 0, h, cx, cy, s);
          const [b0x, b0y] = iso(x0 + 18, 17, h * 0.55, cx, cy, s);
          const [b1x, b1y] = iso(x0 + 24, 17, h * 0.55, cx, cy, s);
          return (
            <g key={`stg-${i}`} onPointerEnter={() => setActive(i)}>
              {i < 4 && (
                <line
                  x1={b0x}
                  y1={b0y}
                  x2={b1x}
                  y2={b1y}
                  className={on || active === i + 1 ? "nf hi" : "nf lo"}
                />
              )}
              <path d={box.left} />
              <path d={box.right} />
              <path d={box.top} className={on ? "hi" : "sil"} />
              <path d={box.crease} className="nf lo" />
              {Array.from({ length: i + 1 }).map((_, k) => {
                const span = i * 4;
                const [dx, dy] = iso(
                  x0 + 9,
                  17 - span * 0.5 + k * 4,
                  h,
                  cx,
                  cy,
                  s,
                );
                return (
                  <circle
                    key={k}
                    cx={dx}
                    cy={dy}
                    r={1.9}
                    className={on ? styles.dot : styles.dotM}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
      <span className={styles.readout}>stage {active + 1}</span>
    </div>
  );
}

/**
 * Custom /hairline-create figure #3: Live Binary / Huffman Tree Merge schematic
 */
export function TreeMergeFigure({
  plate = "surface",
  className,
}: {
  plate?: PlateSurface;
  className?: string;
}) {
  const [active, setActive] = useState<number>(4);
  const cx = 198;
  const cy = 114;
  const s = 1.66;
  const nodes = [
    { id: 0, x: 54, y: 12, parent: -1, h: 24, w: 20 },
    { id: 1, x: 28, y: 46, parent: 0, h: 17, w: 17 },
    { id: 2, x: 80, y: 46, parent: 0, h: 14, w: 17 },
    { id: 3, x: 14, y: 80, parent: 1, h: 10, w: 14 },
    { id: 4, x: 42, y: 80, parent: 1, h: 13, w: 14 },
    { id: 5, x: 66, y: 80, parent: 2, h: 9, w: 14 },
    { id: 6, x: 94, y: 80, parent: 2, h: 11, w: 14 },
  ] as const;

  const activePath = new Set<number>();
  let cur = active;
  while (cur >= 0) {
    activePath.add(cur);
    cur = nodes[cur]?.parent ?? -1;
  }

  const base = isoBoxFaces(-2, -2, 110, 102, -6, 0, cx, cy, s);

  return (
    <div
      className={`${styles.frame} ${className ?? ""}`}
      style={plateStyle(plate)}
      role="img"
      aria-label="Binary and Huffman merge tree schematic"
      onPointerLeave={() => setActive(4)}
    >
      <svg viewBox="0 0 400 320" className={styles.frameSvg}>
        <path d={base.left} className="lo" />
        <path d={base.right} className="lo" />
        <path d={base.top} className="sil" />
        <path d={base.crease} className="nf lo" />

        {nodes.map((n) => {
          if (n.parent < 0) return null;
          const p = nodes[n.parent as number];
          if (!p) return null;
          const [x0, y0] = iso(p.x, p.y, 0.3, cx, cy, s);
          const [x1, y1] = iso(n.x, n.y, 0.3, cx, cy, s);
          const on = activePath.has(n.id) && activePath.has(p.id);
          return (
            <line
              key={`e-${n.id}`}
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              className={on ? "nf hi" : "nf lo dash"}
            />
          );
        })}

        {nodes.map((n) => {
          const on = activePath.has(n.id);
          const h = n.h + (on ? 10 : 0);
          const hs = n.w * 0.5;
          const box = isoBoxFaces(
            n.x - hs,
            n.y - hs,
            n.x + hs,
            n.y + hs,
            0,
            h,
            cx,
            cy,
            s,
          );
          const [dx, dy] = iso(n.x, n.y, h, cx, cy, s);
          return (
            <g key={`n-${n.id}`} onPointerEnter={() => setActive(n.id)}>
              <path d={box.left} />
              <path d={box.right} />
              <path d={box.top} className={on ? "hi" : "sil"} />
              <path d={box.crease} className="nf lo" />
              <circle
                cx={dx}
                cy={dy}
                r={2.3}
                className={n.id === active ? styles.dot : styles.dotM}
              />
            </g>
          );
        })}
      </svg>
      <span className={styles.readout}>node {active + 1}</span>
    </div>
  );
}
