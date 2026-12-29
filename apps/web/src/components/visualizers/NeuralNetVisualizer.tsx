"use client";

import { useMemo, useState } from "react";
import {
  evaluateNeuron,
  stepGradientDescent,
  type NeuronState,
} from "@/lib/simulations/neural-net";
import styles from "./ConceptVisualizers.module.css";

const INITIAL: NeuronState = {
  x1: 1.0,
  x2: 0.6,
  w1: 0.5,
  w2: -0.4,
  b: 0.1,
  target: 1.0,
  learningRate: 0.6,
  activation: "sigmoid",
};

export function NeuralNetVisualizer() {
  const [state, setState] = useState<NeuronState>(INITIAL);
  const [updates, setUpdates] = useState(0);

  const ev = useMemo(() => evaluateNeuron(state), [state]);
  const intensity = Math.min(1, Math.max(0.08, Math.abs(ev.output)));
  const edgeColor = (w: number) => (w >= 0 ? "#34d399" : "#f87171");
  const edgeWidth = (w: number) =>
    Math.max(1.5, Math.min(7, Math.abs(w) * 2.2));

  return (
    <section
      className={styles.shell}
      aria-label="Interactive neural network perceptron visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>
            Interactive Perceptron &amp; Gradient Descent
          </h3>
          <p className={styles.subtitle}>
            Adjust inputs, weights, bias, and activation to watch real-time
            forward math and single-step backpropagation updates.
          </p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Activation">
          {(["sigmoid", "relu", "tanh"] as const).map((fn) => (
            <button
              key={fn}
              type="button"
              className={
                state.activation === fn
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={state.activation === fn}
              onClick={() => setState((s) => ({ ...s, activation: fn }))}
            >
              {fn.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.stage}>
        <svg
          viewBox="0 0 640 210"
          className={styles.svg}
          role="img"
          aria-label={`Perceptron output ${ev.output.toFixed(3)}`}
        >
          {/* Edges */}
          <line
            x1={120}
            y1={60}
            x2={330}
            y2={105}
            stroke={edgeColor(state.w1)}
            strokeWidth={edgeWidth(state.w1)}
            opacity={0.85}
          />
          <line
            x1={120}
            y1={150}
            x2={330}
            y2={105}
            stroke={edgeColor(state.w2)}
            strokeWidth={edgeWidth(state.w2)}
            opacity={0.85}
          />
          <line
            x1={380}
            y1={105}
            x2={530}
            y2={105}
            stroke="#7aa2f7"
            strokeWidth={3}
          />

          {/* Edge labels */}
          <text
            x={215}
            y={68}
            fill="#d4d4d8"
            fontFamily="var(--font-mono)"
            fontSize={12}
          >
            w₁={state.w1.toFixed(2)}
          </text>
          <text
            x={215}
            y={148}
            fill="#d4d4d8"
            fontFamily="var(--font-mono)"
            fontSize={12}
          >
            w₂={state.w2.toFixed(2)}
          </text>

          {/* Inputs */}
          <circle
            cx={100}
            cy={60}
            r={28}
            fill="#18181f"
            stroke="#7aa2f7"
            strokeWidth={2}
          />
          <text x={100} y={56} textAnchor="middle" fill="#9ca3af" fontSize={10}>
            x₁
          </text>
          <text
            x={100}
            y={72}
            textAnchor="middle"
            fill="#f4f4f5"
            fontFamily="var(--font-mono)"
            fontSize={12}
          >
            {state.x1.toFixed(2)}
          </text>

          <circle
            cx={100}
            cy={150}
            r={28}
            fill="#18181f"
            stroke="#7aa2f7"
            strokeWidth={2}
          />
          <text
            x={100}
            y={146}
            textAnchor="middle"
            fill="#9ca3af"
            fontSize={10}
          >
            x₂
          </text>
          <text
            x={100}
            y={162}
            textAnchor="middle"
            fill="#f4f4f5"
            fontFamily="var(--font-mono)"
            fontSize={12}
          >
            {state.x2.toFixed(2)}
          </text>

          {/* Hidden Neuron */}
          <circle
            cx={350}
            cy={105}
            r={40}
            fill={
              ev.output >= 0
                ? `rgba(52, 211, 153, ${intensity * 0.45})`
                : `rgba(248, 113, 113, ${intensity * 0.45})`
            }
            stroke="#d8a657"
            strokeWidth={2.5}
          />
          <text
            x={350}
            y={97}
            textAnchor="middle"
            fill="#d8a657"
            fontFamily="var(--font-mono)"
            fontSize={10}
          >
            Σ + b ({state.b.toFixed(2)})
          </text>
          <text
            x={350}
            y={116}
            textAnchor="middle"
            fill="#f4f4f5"
            fontFamily="var(--font-mono)"
            fontSize={13}
            fontWeight={600}
          >
            z={ev.z.toFixed(2)}
          </text>

          {/* Output */}
          <rect
            x={515}
            y={70}
            width={100}
            height={70}
            rx={8}
            fill="#16161f"
            stroke="#34d399"
            strokeWidth={2}
          />
          <text
            x={565}
            y={94}
            textAnchor="middle"
            fill="#9ca3af"
            fontFamily="var(--font-mono)"
            fontSize={10}
          >
            {state.activation}(z)
          </text>
          <text
            x={565}
            y={118}
            textAnchor="middle"
            fill="#6ee7b7"
            fontFamily="var(--font-mono)"
            fontSize={16}
            fontWeight={700}
          >
            {ev.output.toFixed(3)}
          </text>
        </svg>
      </div>

      <div className={styles.formulaBox}>
        z = ({state.w1.toFixed(2)} × {state.x1.toFixed(2)}) + (
        {state.w2.toFixed(2)} × {state.x2.toFixed(2)}) + ({state.b.toFixed(2)})
        = <strong>{ev.z.toFixed(3)}</strong> → ŷ ={" "}
        <strong>{ev.output.toFixed(4)}</strong> | target=
        {state.target.toFixed(2)} | loss = <strong>{ev.loss.toFixed(4)}</strong>
      </div>

      <div className={styles.sliderGrid}>
        {(
          [
            ["x1", "Input x₁", -2, 2],
            ["x2", "Input x₂", -2, 2],
            ["w1", "Weight w₁", -3, 3],
            ["w2", "Weight w₂", -3, 3],
            ["b", "Bias b", -3, 3],
            ["target", "Target y", -1, 1],
          ] as const
        ).map(([key, label, min, max]) => (
          <label key={key} className={styles.field}>
            <span className={styles.label}>
              {label}: {state[key].toFixed(2)}
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={0.05}
              value={state[key]}
              onChange={(e) =>
                setState((s) => ({ ...s, [key]: Number(e.target.value) }))
              }
              className={styles.slider}
            />
          </label>
        ))}
      </div>

      <div className={styles.playback}>
        <button
          type="button"
          className="action-button action-primary"
          onClick={() => {
            setState((s) => stepGradientDescent(s));
            setUpdates((u) => u + 1);
          }}
        >
          Step Gradient Descent (η={state.learningRate})
        </button>
        <button
          type="button"
          className="action-button"
          onClick={() => {
            setState(INITIAL);
            setUpdates(0);
          }}
        >
          Reset
        </button>
        <span className={styles.hint}>Updates applied: {updates}</span>
      </div>
    </section>
  );
}
