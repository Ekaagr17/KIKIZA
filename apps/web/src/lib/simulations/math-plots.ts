/**
 * Pure simulation engine for Calculus, ODEs, Probability/Monte Carlo, and Linear Regression.
 */

export type MathPlotMode = "calculus" | "ode" | "probability" | "regression";
export type CalcFuncId = "sin" | "quad" | "gaussian";
export type DistId = "normal" | "binomial" | "poisson";

export interface Point2D {
  x: number;
  y: number;
}

export function evalCalcFunc(fn: CalcFuncId, x: number): number {
  if (fn === "sin") return Math.sin(x);
  if (fn === "quad") return 0.25 * x * x;
  return Math.exp(-0.5 * x * x);
}

export function evalCalcDeriv(fn: CalcFuncId, x: number): number {
  if (fn === "sin") return Math.cos(x);
  if (fn === "quad") return 0.5 * x;
  return -x * Math.exp(-0.5 * x * x);
}

export function computeRiemannIntegral(
  fn: CalcFuncId,
  a: number,
  b: number,
  steps = 40,
): { area: number; rects: Array<{ x: number; w: number; h: number }> } {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const n = Math.max(4, Math.min(120, Math.round(steps)));
  const w = (hi - lo) / n;
  const rects: Array<{ x: number; w: number; h: number }> = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const mid = lo + (i + 0.5) * w;
    const h = evalCalcFunc(fn, mid);
    sum += h * w;
    rects.push({ x: lo + i * w, w, h });
  }
  return { area: Number(sum.toFixed(4)), rects };
}

export function computeEulerOde(
  decayRate: number,
  y0: number,
  xMax = 4,
  steps = 32,
): Point2D[] {
  const pts: Point2D[] = [{ x: 0, y: y0 }];
  const dt = xMax / steps;
  let y = y0;
  for (let i = 1; i <= steps; i++) {
    const x = i * dt;
    const slope = decayRate * (1 - y) - 0.15 * y;
    y = Math.max(-2.5, Math.min(3.5, y + slope * dt));
    pts.push({ x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) });
  }
  return pts;
}

function factorial(n: number): number {
  let acc = 1;
  for (let i = 2; i <= n; i++) acc *= i;
  return acc;
}

export function computeDistributionBars(
  dist: DistId,
  paramA: number,
  paramB: number,
): Array<{ label: string; value: number }> {
  if (dist === "normal") {
    const mu = paramA;
    const sigma = Math.max(0.4, paramB);
    const bars: Array<{ label: string; value: number }> = [];
    for (let i = -4; i <= 4; i += 0.5) {
      const x = mu + i;
      const z = (x - mu) / sigma;
      const pdf = Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
      bars.push({ label: x.toFixed(1), value: Number(pdf.toFixed(4)) });
    }
    return bars;
  }
  if (dist === "binomial") {
    const n = Math.max(2, Math.min(16, Math.round(paramA)));
    const p = Math.max(0.05, Math.min(0.95, paramB));
    const bars: Array<{ label: string; value: number }> = [];
    const fn = factorial(n);
    for (let k = 0; k <= n; k++) {
      const comb = fn / (factorial(k) * factorial(n - k));
      const pmf = comb * p ** k * (1 - p) ** (n - k);
      bars.push({ label: String(k), value: Number(pmf.toFixed(4)) });
    }
    return bars;
  }
  const lambda = Math.max(0.5, Math.min(10, paramA));
  const bars: Array<{ label: string; value: number }> = [];
  for (let k = 0; k <= 14; k++) {
    const pmf = (lambda ** k * Math.exp(-lambda)) / factorial(k);
    bars.push({ label: String(k), value: Number(pmf.toFixed(4)) });
  }
  return bars;
}

export function runMonteCarloPi(
  sampleCount: number,
  seed = 42,
): {
  estimate: number;
  inside: number;
  total: number;
  points: Array<{ x: number; y: number; inCircle: boolean }>;
} {
  const total = Math.max(20, Math.min(600, Math.round(sampleCount)));
  let s = seed >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  let inside = 0;
  const points: Array<{ x: number; y: number; inCircle: boolean }> = [];
  for (let i = 0; i < total; i++) {
    const x = rand() * 2 - 1;
    const y = rand() * 2 - 1;
    const inCircle = x * x + y * y <= 1;
    if (inCircle) inside++;
    points.push({ x, y, inCircle });
  }
  return {
    estimate: Number(((4 * inside) / total).toFixed(4)),
    inside,
    total,
    points,
  };
}

export const REGRESSION_POINTS: readonly Point2D[] = [
  { x: 1, y: 2.1 },
  { x: 2, y: 3.4 },
  { x: 3, y: 4.9 },
  { x: 4, y: 5.5 },
  { x: 5, y: 7.4 },
  { x: 6, y: 8.6 },
  { x: 7, y: 9.8 },
];

export function computeRegressionFit(
  slope: number,
  intercept: number,
  points: readonly Point2D[] = REGRESSION_POINTS,
): { mse: number; nextSlope: number; nextIntercept: number } {
  let sqErr = 0;
  let dM = 0;
  let dB = 0;
  const n = points.length || 1;
  for (const pt of points) {
    const pred = slope * pt.x + intercept;
    const err = pred - pt.y;
    sqErr += err * err;
    dM += (2 / n) * err * pt.x;
    dB += (2 / n) * err;
  }
  const lr = 0.04;
  return {
    mse: Number((sqErr / n).toFixed(4)),
    nextSlope: Number((slope - lr * dM).toFixed(3)),
    nextIntercept: Number((intercept - lr * dB).toFixed(3)),
  };
}
