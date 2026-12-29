"use client";

import { useMemo, useState } from "react";
import {
  computeDistributionBars,
  computeEulerOde,
  computeRegressionFit,
  computeRiemannIntegral,
  evalCalcDeriv,
  evalCalcFunc,
  REGRESSION_POINTS,
  runMonteCarloPi,
  type CalcFuncId,
  type DistId,
  type MathPlotMode,
} from "@/lib/simulations/math-plots";
import styles from "./ConceptVisualizers.module.css";

const MODES: ReadonlyArray<{ id: MathPlotMode; label: string }> = [
  { id: "calculus", label: "Calculus & Integral" },
  { id: "ode", label: "ODE Slope Field" },
  { id: "probability", label: "Distributions & Monte Carlo" },
  { id: "regression", label: "Linear Regression" },
];

export function MathFunctionPlotter({
  initialMode = "calculus",
}: {
  initialMode?: MathPlotMode;
} = {}) {
  const [mode, setMode] = useState<MathPlotMode>(initialMode);
  const [calcFn, setCalcFn] = useState<CalcFuncId>("sin");
  const [x0, setX0] = useState(1.0);
  const [boundB, setBoundB] = useState(2.8);

  const [odeRate, setOdeRate] = useState(0.8);
  const [odeY0, setOdeY0] = useState(0.1);

  const [dist, setDist] = useState<DistId>("normal");
  const [paramA, setParamA] = useState(0);
  const [paramB, setParamB] = useState(1.0);
  const [mcSamples, setMcSamples] = useState(220);

  const [slope, setSlope] = useState(0.9);
  const [intercept, setIntercept] = useState(1.2);

  const riemann = useMemo(
    () => computeRiemannIntegral(calcFn, 0, boundB, 32),
    [calcFn, boundB],
  );
  const odeCurve = useMemo(
    () => computeEulerOde(odeRate, odeY0),
    [odeRate, odeY0],
  );
  const bars = useMemo(
    () => computeDistributionBars(dist, paramA, paramB),
    [dist, paramA, paramB],
  );
  const mc = useMemo(() => runMonteCarloPi(mcSamples, 42), [mcSamples]);
  const reg = useMemo(
    () => computeRegressionFit(slope, intercept),
    [slope, intercept],
  );

  // Shared SVG mapping for calculus & regression
  const mapX = (x: number, lo: number, hi: number) =>
    50 + ((x - lo) / (hi - lo)) * 580;
  const mapY = (y: number, lo: number, hi: number) =>
    205 - ((y - lo) / (hi - lo)) * 175;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const x = -1 + (i / 80) * 5.2;
      const y = evalCalcFunc(calcFn, x);
      pts.push(
        `${i === 0 ? "M" : "L"} ${mapX(x, -1, 4.2).toFixed(1)} ${mapY(y, -1.2, 4.2).toFixed(1)}`,
      );
    }
    return pts.join(" ");
  }, [calcFn]);

  const yAtX0 = evalCalcFunc(calcFn, x0);
  const derivAtX0 = evalCalcDeriv(calcFn, x0);
  const maxBar = Math.max(0.05, ...bars.map((b) => b.value));

  return (
    <section
      className={styles.shell}
      aria-label="Interactive math, probability, and statistics plotter"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Math, Probability &amp; ML Plotter</h3>
          <p className={styles.subtitle}>
            Explore calculus tangents, ODE slope fields, probability
            distributions, Monte Carlo π, and regression gradient updates.
          </p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Plot mode">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={
                mode === m.id
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {mode === "calculus" && (
        <>
          <div className={styles.tabRow}>
            {(
              [
                ["sin", "f(x) = sin(x)"],
                ["quad", "f(x) = x²/4"],
                ["gaussian", "f(x) = e^(-x²/2)"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                className={
                  calcFn === id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={calcFn === id}
                onClick={() => setCalcFn(id)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>Tangent x₀ = {x0.toFixed(2)}</span>
              <input
                type="range"
                className={styles.slider}
                min={-0.5}
                max={3.5}
                step={0.1}
                value={x0}
                onChange={(e) => setX0(Number(e.target.value))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>
                Integral upper b = {boundB.toFixed(2)}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={0.2}
                max={4.0}
                step={0.1}
                value={boundB}
                onChange={(e) => setBoundB(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.stage}>
            <svg
              viewBox="0 0 680 230"
              className={styles.svg}
              role="img"
              aria-label="Calculus curve with tangent and Riemann integral"
            >
              <line
                x1={50}
                y1={mapY(0, -1.2, 4.2)}
                x2={630}
                y2={mapY(0, -1.2, 4.2)}
                stroke="#32323e"
              />
              <line
                x1={mapX(0, -1, 4.2)}
                y1={25}
                x2={mapX(0, -1, 4.2)}
                y2={205}
                stroke="#32323e"
              />
              {riemann.rects.map((r, i) => {
                const y0Line = mapY(0, -1.2, 4.2);
                const yTop = mapY(r.h, -1.2, 4.2);
                return (
                  <rect
                    key={i}
                    x={mapX(r.x, -1, 4.2)}
                    y={Math.min(y0Line, yTop)}
                    width={Math.max(
                      1,
                      mapX(r.x + r.w, -1, 4.2) - mapX(r.x, -1, 4.2),
                    )}
                    height={Math.abs(y0Line - yTop)}
                    fill="rgba(52, 211, 153, 0.22)"
                    stroke="rgba(52, 211, 153, 0.4)"
                    strokeWidth={0.5}
                  />
                );
              })}
              <path
                d={curvePath}
                fill="none"
                stroke="#d8a657"
                strokeWidth={2.5}
              />
              <line
                x1={mapX(x0 - 0.8, -1, 4.2)}
                y1={mapY(yAtX0 - 0.8 * derivAtX0, -1.2, 4.2)}
                x2={mapX(x0 + 0.8, -1, 4.2)}
                y2={mapY(yAtX0 + 0.8 * derivAtX0, -1.2, 4.2)}
                stroke="#7aa2f7"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              <circle
                cx={mapX(x0, -1, 4.2)}
                cy={mapY(yAtX0, -1.2, 4.2)}
                r={5}
                fill="#7aa2f7"
              />
            </svg>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>f(x₀)</span>
              <span className={styles.metricVal}>{yAtX0.toFixed(4)}</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>f&apos;(x₀) slope</span>
              <span className={`${styles.metricVal} ${styles.accentWarn}`}>
                {derivAtX0.toFixed(4)}
              </span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>∫₀ᵇ f(x) dx (Riemann)</span>
              <span className={`${styles.metricVal} ${styles.accentOk}`}>
                {riemann.area.toFixed(4)}
              </span>
            </div>
          </div>
        </>
      )}

      {mode === "ode" && (
        <>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>
                Growth rate k = {odeRate.toFixed(2)}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={0.1}
                max={1.6}
                step={0.1}
                value={odeRate}
                onChange={(e) => setOdeRate(Number(e.target.value))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>
                Initial y(0) = {odeY0.toFixed(2)}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={-0.5}
                max={1.6}
                step={0.1}
                value={odeY0}
                onChange={(e) => setOdeY0(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.stage}>
            <svg
              viewBox="0 0 680 230"
              className={styles.svg}
              role="img"
              aria-label="ODE slope field and Euler curve"
            >
              {Array.from({ length: 13 }).map((_, ix) =>
                Array.from({ length: 7 }).map((__, iy) => {
                  const x = (ix / 12) * 4;
                  const y = -0.5 + (iy / 6) * 2.2;
                  const s = odeRate * (1 - y) - 0.15 * y;
                  const len = 0.14;
                  const norm = Math.sqrt(1 + s * s);
                  const dx = (len / norm) * 0.55;
                  const dy = ((len * s) / norm) * 0.55;
                  return (
                    <line
                      key={`${ix}-${iy}`}
                      x1={mapX(x - dx, 0, 4)}
                      y1={mapY(y - dy, -0.7, 1.9)}
                      x2={mapX(x + dx, 0, 4)}
                      y2={mapY(y + dy, -0.7, 1.9)}
                      stroke="#4b5563"
                      strokeWidth={1.3}
                    />
                  );
                }),
              )}
              <path
                d={odeCurve
                  .map(
                    (p, i) =>
                      `${i === 0 ? "M" : "L"} ${mapX(p.x, 0, 4).toFixed(1)} ${mapY(p.y, -0.7, 1.9).toFixed(1)}`,
                  )
                  .join(" ")}
                fill="none"
                stroke="#34d399"
                strokeWidth={2.8}
              />
            </svg>
          </div>
          <div className={styles.narration}>
            <p className={styles.headline}>
              Euler Integration: y&apos; = {odeRate.toFixed(1)}(1 − y) − 0.15y
            </p>
            <p className={styles.explanation}>
              Steady-state equilibrium approaches y* ={" "}
              {(odeRate / (odeRate + 0.15) || 0).toFixed(3)}. Final y(4) ={" "}
              {odeCurve[odeCurve.length - 1]?.y.toFixed(3)}.
            </p>
          </div>
        </>
      )}

      {mode === "probability" && (
        <>
          <div className={styles.tabRow}>
            {(
              [
                ["normal", "Normal(μ, σ)", 0, 1.0],
                ["binomial", "Binomial(n, p)", 10, 0.5],
                ["poisson", "Poisson(λ)", 3.5, 1.0],
              ] as const
            ).map(([id, lbl, defA, defB]) => (
              <button
                key={id}
                type="button"
                className={
                  dist === id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={dist === id}
                onClick={() => {
                  setDist(id);
                  setParamA(defA);
                  setParamB(defB);
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>
                {dist === "normal"
                  ? `Mean μ = ${paramA.toFixed(1)}`
                  : dist === "binomial"
                    ? `Trials n = ${Math.round(paramA)}`
                    : `Rate λ = ${paramA.toFixed(1)}`}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={dist === "normal" ? -2 : dist === "binomial" ? 2 : 0.5}
                max={dist === "normal" ? 2 : dist === "binomial" ? 16 : 9}
                step={dist === "binomial" ? 1 : 0.5}
                value={paramA}
                onChange={(e) => setParamA(Number(e.target.value))}
              />
            </label>
            {dist !== "poisson" && (
              <label className={styles.field}>
                <span className={styles.label}>
                  {dist === "normal"
                    ? `Std σ = ${paramB.toFixed(2)}`
                    : `Prob p = ${paramB.toFixed(2)}`}
                </span>
                <input
                  type="range"
                  className={styles.slider}
                  min={dist === "normal" ? 0.5 : 0.1}
                  max={dist === "normal" ? 2.5 : 0.9}
                  step={0.05}
                  value={paramB}
                  onChange={(e) => setParamB(Number(e.target.value))}
                />
              </label>
            )}
            <label className={styles.field}>
              <span className={styles.label}>
                Monte Carlo π samples = {mcSamples}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={40}
                max={500}
                step={20}
                value={mcSamples}
                onChange={(e) => setMcSamples(Number(e.target.value))}
              />
            </label>
          </div>
          <div
            className={styles.stage}
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)",
              gap: "1rem",
              alignItems: "center",
            }}
          >
            <svg
              viewBox="0 0 420 190"
              className={styles.svg}
              role="img"
              aria-label="Probability distribution bar chart"
            >
              {bars.map((b, i) => {
                const slot = 380 / bars.length;
                const h = (b.value / maxBar) * 140;
                return (
                  <g key={b.label}>
                    <rect
                      x={20 + i * slot + 2}
                      y={162 - h}
                      width={Math.max(4, slot - 4)}
                      height={h}
                      fill="#7aa2f7"
                      className={styles.svgTransition}
                    />
                    {i % Math.max(1, Math.floor(bars.length / 8)) === 0 && (
                      <text
                        x={20 + i * slot + slot / 2}
                        y={178}
                        textAnchor="middle"
                        fill="#9ca3af"
                        fontSize={9}
                        fontFamily="var(--font-mono)"
                      >
                        {b.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <svg
              viewBox="0 0 180 180"
              className={styles.svg}
              role="img"
              aria-label="Monte Carlo quarter circle π sampler"
            >
              <rect
                x={10}
                y={10}
                width={160}
                height={160}
                fill="#121218"
                stroke="#3c3c47"
              />
              <circle
                cx={90}
                cy={90}
                r={80}
                fill="none"
                stroke="#d8a657"
                strokeWidth={1.2}
              />
              {mc.points.map((pt, i) => (
                <circle
                  key={i}
                  cx={90 + pt.x * 80}
                  cy={90 + pt.y * 80}
                  r={2}
                  fill={pt.inCircle ? "#34d399" : "#f87171"}
                />
              ))}
            </svg>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Monte Carlo π̂</span>
              <span className={`${styles.metricVal} ${styles.accentOk}`}>
                {mc.estimate.toFixed(4)}
              </span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Inside Circle</span>
              <span className={styles.metricVal}>
                {mc.inside} / {mc.total}
              </span>
            </div>
          </div>
        </>
      )}

      {mode === "regression" && (
        <>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>Slope m = {slope.toFixed(3)}</span>
              <input
                type="range"
                className={styles.slider}
                min={-0.5}
                max={2.2}
                step={0.05}
                value={slope}
                onChange={(e) => setSlope(Number(e.target.value))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>
                Intercept b = {intercept.toFixed(3)}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={-1}
                max={4}
                step={0.05}
                value={intercept}
                onChange={(e) => setIntercept(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.playback}>
            <button
              type="button"
              className="action-button action-primary"
              onClick={() => {
                setSlope(reg.nextSlope);
                setIntercept(reg.nextIntercept);
              }}
            >
              Step Gradient Descent →
            </button>
            <span className={styles.hint}>MSE Loss: {reg.mse.toFixed(4)}</span>
          </div>
          <div className={styles.stage}>
            <svg
              viewBox="0 0 680 220"
              className={styles.svg}
              role="img"
              aria-label="Linear regression scatter and fit line"
            >
              {REGRESSION_POINTS.map((pt) => {
                const pred = slope * pt.x + intercept;
                return (
                  <g key={pt.x}>
                    <line
                      x1={mapX(pt.x, 0, 8)}
                      y1={mapY(pt.y, 0, 11)}
                      x2={mapX(pt.x, 0, 8)}
                      y2={mapY(pred, 0, 11)}
                      stroke="rgba(248, 113, 113, 0.65)"
                      strokeDasharray="3 2"
                    />
                    <circle
                      cx={mapX(pt.x, 0, 8)}
                      cy={mapY(pt.y, 0, 11)}
                      r={5}
                      fill="#34d399"
                    />
                  </g>
                );
              })}
              <line
                x1={mapX(0, 0, 8)}
                y1={mapY(intercept, 0, 11)}
                x2={mapX(8, 0, 8)}
                y2={mapY(8 * slope + intercept, 0, 11)}
                stroke="#d8a657"
                strokeWidth={2.5}
              />
            </svg>
          </div>
        </>
      )}
    </section>
  );
}
