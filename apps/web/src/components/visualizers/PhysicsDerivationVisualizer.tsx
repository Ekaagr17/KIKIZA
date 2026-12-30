"use client";

import { useMemo, useState } from "react";
import {
  PHYSICS_MODES,
  type PhysicsMode,
} from "@/lib/simulations/physics-derivation";
import styles from "./ConceptVisualizers.module.css";
import { InputDataBar } from "./InputDataBar";

const MODE_ORDER: readonly PhysicsMode[] = [
  "optical-fibre",
  "einstein-laser",
  "em-wave",
  "quantum-well",
  "photoelectric",
  "pn-junction",
];

function PhysicsSvg({ mode, param }: { mode: PhysicsMode; param: number }) {
  if (mode === "optical-fibre") {
    const n2 = 1.48;
    const na = Math.sqrt(Math.max(0, param * param - n2 * n2));
    const critDeg = (Math.asin(Math.min(1, n2 / param)) * 180) / Math.PI;
    const bounceX = 110 + (critDeg - 70) * 6;
    return (
      <svg
        viewBox="0 0 460 220"
        className={styles.svg}
        role="img"
        aria-label="Optical fibre ray diagram"
      >
        <rect
          x="30"
          y="34"
          width="400"
          height="32"
          fill="rgba(255, 255, 255, 0.04)"
          stroke="var(--border-strong)"
        />
        <rect
          x="30"
          y="66"
          width="400"
          height="88"
          fill="rgba(0, 229, 255, 0.08)"
          stroke="var(--border)"
        />
        <rect
          x="30"
          y="154"
          width="400"
          height="32"
          fill="rgba(255, 255, 255, 0.04)"
          stroke="var(--border-strong)"
        />
        <line
          x1="20"
          y1="110"
          x2="440"
          y2="110"
          stroke="var(--border-strong)"
          strokeDasharray="4 4"
        />
        <polyline
          points={`10,126 30,110 ${bounceX},66 ${bounceX + 120},154 ${bounceX + 240},66 430,110`}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.2"
        />
        <text
          x="44"
          y="54"
          fill="var(--text-muted)"
          fontSize="11"
          fontFamily="var(--font-mono)"
        >
          cladding n₂ = {n2.toFixed(2)}
        </text>
        <text
          x="44"
          y="198"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          NA = {na.toFixed(3)} θc = {critDeg.toFixed(1)}°
        </text>
      </svg>
    );
  }

  if (mode === "einstein-laser") {
    const hNu = 1.96; // He-Ne 632.8nm eV
    const kT = 8.617e-5 * param;
    const ratio = Math.exp(Math.min(20, hNu / kT)) - 1;
    return (
      <svg
        viewBox="0 0 460 220"
        className={styles.svg}
        role="img"
        aria-label="Laser energy level diagram"
      >
        <line
          x1="60"
          y1="64"
          x2="400"
          y2="64"
          stroke="var(--accent)"
          strokeWidth="2.2"
        />
        <line
          x1="60"
          y1="158"
          x2="400"
          y2="158"
          stroke="var(--text-secondary)"
          strokeWidth="2.2"
        />
        <text
          x="44"
          y="68"
          textAnchor="end"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          E₂
        </text>
        <text
          x="44"
          y="162"
          textAnchor="end"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          E₁
        </text>
        {/* Absorbed / emitted arrows */}
        <line
          x1="150"
          y1="156"
          x2="150"
          y2="68"
          stroke="var(--accent-info)"
          strokeWidth="2"
        />
        <line
          x1="250"
          y1="66"
          x2="250"
          y2="154"
          stroke="var(--accent-warn)"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <line
          x1="340"
          y1="66"
          x2="340"
          y2="154"
          stroke="var(--accent-ok)"
          strokeWidth="2.2"
        />
        <text
          x="150"
          y="182"
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="11"
        >
          Absorption
        </text>
        <text
          x="250"
          y="182"
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="11"
        >
          Spontaneous
        </text>
        <text
          x="340"
          y="182"
          textAnchor="middle"
          fill="var(--accent-ok)"
          fontSize="11"
        >
          Stimulated
        </text>
        <text
          x="230"
          y="206"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          R_sp/R_st ≈ {ratio > 1e6 ? ratio.toExponential(2) : ratio.toFixed(1)}{" "}
          at {param} K
        </text>
      </svg>
    );
  }

  if (mode === "em-wave") {
    const phase = (param * Math.PI) / 180;
    const ptsE: string[] = [];
    const ptsB: string[] = [];
    for (let x = 40; x <= 420; x += 6) {
      const k = ((x - 40) / 120) * Math.PI * 2 + phase;
      ptsE.push(`${x},${110 - Math.sin(k) * 58}`);
      ptsB.push(`${x},${110 + Math.sin(k) * 28}`);
    }
    return (
      <svg
        viewBox="0 0 460 220"
        className={styles.svg}
        role="img"
        aria-label="Electromagnetic plane wave"
      >
        <line
          x1="30"
          y1="110"
          x2="430"
          y2="110"
          stroke="var(--border-strong)"
        />
        <polyline
          points={ptsE.join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.2"
        />
        <polyline
          points={ptsB.join(" ")}
          fill="none"
          stroke="var(--accent-info)"
          strokeWidth="1.8"
          strokeDasharray="5 3"
        />
        <text
          x="44"
          y="34"
          fill="var(--accent)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          E-field (vertical)
        </text>
        <text
          x="190"
          y="34"
          fill="var(--accent-info)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          B-field (orthogonal)
        </text>
        <text
          x="360"
          y="198"
          fill="var(--text-muted)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          φ = {param}°
        </text>
      </svg>
    );
  }

  if (mode === "quantum-well") {
    const n = Math.round(param);
    const pts: string[] = [];
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      const x = 70 + u * 320;
      const y = 120 - Math.sin(n * Math.PI * u) * 58;
      pts.push(`${x},${y}`);
    }
    return (
      <svg
        viewBox="0 0 460 220"
        className={styles.svg}
        role="img"
        aria-label="1D quantum well wavefunction"
      >
        <path
          d="M 70 30 L 70 176 L 390 176 L 390 30"
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2.5"
        />
        <line
          x1="70"
          y1="120"
          x2="390"
          y2="120"
          stroke="var(--border)"
          strokeDasharray="4 4"
        />
        <polyline
          points={pts.join(" ")}
          fill="none"
          stroke="var(--accent-ok)"
          strokeWidth="2.4"
        />
        <text
          x="230"
          y="204"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          n = {n} Eₙ = {n * n} E₁ nodes = {n - 1}
        </text>
      </svg>
    );
  }

  if (mode === "photoelectric") {
    const phi = 2.3;
    const kMax = Math.max(0, param - phi);
    return (
      <svg
        viewBox="0 0 460 220"
        className={styles.svg}
        role="img"
        aria-label="Photoelectric effect energy balance"
      >
        <rect
          x="70"
          y="130"
          width="120"
          height="50"
          rx="6"
          fill="var(--surface-elevated)"
          stroke="var(--border-strong)"
        />
        <text
          x="130"
          y="160"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          φ = {phi} eV
        </text>
        <line
          x1="20"
          y1="54"
          x2="105"
          y2="128"
          stroke="var(--accent-warn)"
          strokeWidth="2.4"
        />
        <text
          x="24"
          y="46"
          fill="var(--accent-warn)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          hν = {param.toFixed(2)} eV
        </text>
        {kMax > 0 ? (
          <>
            <line
              x1="150"
              y1="128"
              x2="310"
              y2="62"
              stroke="var(--accent-ok)"
              strokeWidth="2.4"
            />
            <text
              x="320"
              y="66"
              fill="var(--accent-ok)"
              fontSize="12"
              fontFamily="var(--font-mono)"
            >
              e⁻ K_max = {kMax.toFixed(2)} eV
            </text>
          </>
        ) : (
          <text
            x="230"
            y="96"
            fill="var(--accent-err)"
            fontSize="12"
            fontFamily="var(--font-mono)"
          >
            Below threshold (no emission)
          </text>
        )}
        <text
          x="230"
          y="204"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="12"
          fontFamily="var(--font-mono)"
        >
          Stopping potential V₀ = {kMax.toFixed(2)} V
        </text>
      </svg>
    );
  }

  // pn-junction
  const wHalf = Math.max(16, Math.min(84, 48 - param * 24));
  return (
    <svg
      viewBox="0 0 460 220"
      className={styles.svg}
      role="img"
      aria-label="PN junction depletion region"
    >
      <rect
        x="40"
        y="64"
        width="190"
        height="86"
        fill="rgba(255, 30, 66, 0.10)"
        stroke="var(--border)"
      />
      <rect
        x="230"
        y="64"
        width="190"
        height="86"
        fill="rgba(0, 229, 255, 0.10)"
        stroke="var(--border)"
      />
      <rect
        x={230 - wHalf}
        y="64"
        width={wHalf * 2}
        height="86"
        fill="rgba(255, 230, 0, 0.16)"
        stroke="var(--accent-warn)"
        strokeWidth="1.8"
      />
      <text
        x="90"
        y="112"
        fill="var(--accent-hover)"
        fontSize="14"
        fontFamily="var(--font-mono)"
      >
        P-type
      </text>
      <text
        x="330"
        y="112"
        fill="var(--accent-info)"
        fontSize="14"
        fontFamily="var(--font-mono)"
      >
        N-type
      </text>
      <text
        x="230"
        y="176"
        textAnchor="middle"
        fill="var(--text-secondary)"
        fontSize="12"
        fontFamily="var(--font-mono)"
      >
        {param > 0.05
          ? "Forward bias (narrowed)"
          : param < -0.05
            ? "Reverse bias (widened)"
            : "Equilibrium"}{" "}
        V = {param.toFixed(1)} V
      </text>
    </svg>
  );
}

export function PhysicsDerivationVisualizer({
  initialMode = "optical-fibre",
  title,
}: {
  initialMode?: PhysicsMode;
  title?: string;
}) {
  const [mode, setMode] = useState<PhysicsMode>(initialMode);
  const spec = PHYSICS_MODES[mode];
  const [param, setParam] = useState<number>(spec.defaultParam);
  const [stepIdx, setStepIdx] = useState(0);

  const safeStep = Math.min(stepIdx, spec.steps.length - 1);
  const inputPills = useMemo(
    () => [
      { label: "Simulation", value: spec.label },
      { label: spec.paramLabel, value: `${param}${spec.paramUnit}` },
    ],
    [spec.label, spec.paramLabel, spec.paramUnit, param],
  );

  return (
    <section
      className={styles.shell}
      aria-label="Interactive physics simulation and derivation visualizer"
    >
      <InputDataBar
        items={inputPills}
        onReset={() => {
          setParam(spec.defaultParam);
          setStepIdx(0);
        }}
        editContent={
          <div className={styles.row}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>
                {spec.paramLabel}: {param}
                {spec.paramUnit}
              </span>
              <input
                type="range"
                min={spec.paramMin}
                max={spec.paramMax}
                step={spec.paramStep}
                value={param}
                onChange={(e) => setParam(Number(e.target.value))}
              />
            </label>
          </div>
        }
      />

      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>{title ?? spec.label}</h3>
          <p className={styles.subtitle}>{spec.headline}</p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Physics modes">
          {MODE_ORDER.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={
                mode === m ? `${styles.pill} ${styles.pillActive}` : styles.pill
              }
              onClick={() => {
                setMode(m);
                setParam(PHYSICS_MODES[m].defaultParam);
                setStepIdx(0);
              }}
            >
              {PHYSICS_MODES[m].label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.splitStage}>
        <div className={styles.treeStage}>
          <PhysicsSvg mode={mode} param={param} />
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            padding: "16px",
            borderRadius: "var(--radius-card)",
            background: "var(--bg-recessed)",
            border: "1px solid var(--border)",
          }}
        >
          <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            Synced derivation
          </span>
          {spec.steps.map((line, i) => {
            const active = i === safeStep;
            return (
              <div
                key={line}
                onClick={() => setStepIdx(i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setStepIdx(i);
                }}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12.5px",
                  lineHeight: 1.5,
                  color: active
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                  background: active ? "var(--accent-ui-tint)" : "transparent",
                  borderLeft: active
                    ? "2px solid var(--accent)"
                    : "2px solid transparent",
                }}
              >
                {line}
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.dockRow}>
        <div className={styles.dock} role="group" aria-label="Derivation steps">
          <button
            type="button"
            className={styles.dockBtn}
            disabled={safeStep === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            ← Back
          </button>
          <button
            type="button"
            className={styles.dockBtn}
            disabled={safeStep >= spec.steps.length - 1}
            onClick={() =>
              setStepIdx((i) => Math.min(spec.steps.length - 1, i + 1))
            }
          >
            Next →
          </button>
        </div>
      </div>
    </section>
  );
}
