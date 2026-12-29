"use client";

import { useMemo, useState } from "react";
import {
  evaluateCircuit,
  type Bit,
  type CircuitKind,
} from "@/lib/simulations/logic-gates";
import styles from "./ConceptVisualizers.module.css";

const CIRCUITS: ReadonlyArray<{
  id: CircuitKind;
  label: string;
  count: number;
}> = [
  { id: "basic-gates", label: "Basic Gates", count: 2 },
  { id: "half-adder", label: "Half Adder", count: 2 },
  { id: "full-adder", label: "Full Adder", count: 3 },
  { id: "sr-flip-flop", label: "SR Flip-Flop", count: 2 },
  { id: "mux-4to1", label: "4:1 MUX", count: 6 },
];

export function LogicGateVisualizer({
  initialMode = "half-adder",
}: {
  initialMode?: CircuitKind;
} = {}) {
  const [kind, setKind] = useState<CircuitKind>(initialMode);
  const [inputs, setInputs] = useState<Bit[]>([1, 0, 0, 0, 1, 0]);
  const [prevQ, setPrevQ] = useState<Bit>(0);

  const meta = CIRCUITS.find((c) => c.id === kind)!;
  const activeInputs = inputs.slice(0, meta.count);
  const evalRes = useMemo(
    () => evaluateCircuit(kind, inputs.slice(0, meta.count), prevQ),
    [kind, inputs, meta.count, prevQ],
  );

  function toggleInput(idx: number) {
    const next = [...inputs];
    next[idx] = next[idx] === 1 ? 0 : 1;
    setInputs(next);
    if (kind === "sr-flip-flop") {
      const s = next[0] ?? 0;
      const r = next[1] ?? 0;
      if (s === 1 && r === 0) setPrevQ(1);
      else if (s === 0 && r === 1) setPrevQ(0);
    }
  }

  return (
    <section
      className={styles.shell}
      aria-label="Digital logic gates interactive circuit visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Digital Logic Circuit Lab</h3>
          <p className={styles.subtitle}>
            Toggle 0/1 inputs to see live wire glow and synchronized Truth Table
            highlighting.
          </p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Circuit">
          {CIRCUITS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={
                kind === c.id
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={kind === c.id}
              onClick={() => setKind(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.row}>
        {evalRes.inputLabels.map((lbl, idx) => {
          const val = activeInputs[idx] ?? 0;
          return (
            <button
              key={lbl}
              type="button"
              className={
                val === 1
                  ? `${styles.bitBtn} ${styles.bitBtnOn}`
                  : styles.bitBtn
              }
              aria-pressed={val === 1}
              onClick={() => toggleInput(idx)}
            >
              {lbl} = {val}
            </button>
          );
        })}
      </div>

      <div className={styles.stage}>
        <svg
          viewBox="0 0 640 180"
          className={styles.svg}
          role="img"
          aria-label={`Logic circuit: ${evalRes.summary}`}
        >
          {/* Input wires */}
          {evalRes.inputLabels.map((lbl, idx) => {
            const val = activeInputs[idx] ?? 0;
            const y =
              30 +
              (idx * 120) / Math.max(1, evalRes.inputLabels.length - 1 || 1);
            return (
              <g key={lbl}>
                <line
                  x1={70}
                  y1={y}
                  x2={245}
                  y2={y}
                  stroke={val === 1 ? "#34d399" : "#4b5563"}
                  strokeWidth={val === 1 ? 3.5 : 2}
                />
                <circle
                  cx={66}
                  cy={y}
                  r={14}
                  fill={val === 1 ? "#065f46" : "#18181f"}
                  stroke={val === 1 ? "#34d399" : "#52525e"}
                  strokeWidth={2}
                />
                <text
                  x={66}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#f4f4f5"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                >
                  {val}
                </text>
                <text
                  x={32}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#9ca3af"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                >
                  {lbl}
                </text>
              </g>
            );
          })}

          {/* Gate/IC Box */}
          <rect
            x={245}
            y={24}
            width={150}
            height={132}
            rx={8}
            fill="#14141d"
            stroke="#d8a657"
            strokeWidth={2}
          />
          <text
            x={320}
            y={86}
            textAnchor="middle"
            fill="#f4f4f5"
            fontFamily="var(--font-mono)"
            fontSize={13}
            fontWeight={700}
          >
            {meta.label.toUpperCase()}
          </text>
          <text
            x={320}
            y={108}
            textAnchor="middle"
            fill="#9ca3af"
            fontFamily="var(--font-mono)"
            fontSize={10}
          >
            {evalRes.inputLabels.length} in → {evalRes.outputLabels.length} out
          </text>

          {/* Output wires */}
          {evalRes.outputLabels.map((lbl, idx) => {
            const val = evalRes.outputs[idx] ?? 0;
            const y =
              38 +
              (idx * 104) / Math.max(1, evalRes.outputLabels.length - 1 || 1);
            const isHigh = val === 1;
            const isInvalid = val === "X";
            const stroke = isInvalid
              ? "#f87171"
              : isHigh
                ? "#22d3ee"
                : "#4b5563";
            return (
              <g key={lbl}>
                <line
                  x1={395}
                  y1={y}
                  x2={550}
                  y2={y}
                  stroke={stroke}
                  strokeWidth={isHigh || isInvalid ? 3.5 : 2}
                />
                <circle
                  cx={562}
                  cy={y}
                  r={15}
                  fill={isInvalid ? "#7f1d1d" : isHigh ? "#164e63" : "#18181f"}
                  stroke={stroke}
                  strokeWidth={2}
                />
                <text
                  x={562}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#f4f4f5"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                  fontWeight={700}
                >
                  {val}
                </text>
                <text
                  x={604}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#d4d4d8"
                  fontFamily="var(--font-mono)"
                  fontSize={11}
                >
                  {lbl}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.formulaBox}>{evalRes.summary}</div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              {(kind === "mux-4to1" ? ["S1", "S0"] : evalRes.inputLabels).map(
                (lbl) => (
                  <th key={lbl}>{lbl}</th>
                ),
              )}
              {evalRes.outputLabels.map((lbl) => (
                <th key={lbl}>{lbl}</th>
              ))}
              {kind === "sr-flip-flop" || kind === "mux-4to1" ? (
                <th>Note</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {evalRes.truthTable.map((row, idx) => (
              <tr
                key={idx}
                className={
                  idx === evalRes.activeRowIndex
                    ? styles.tableRowActive
                    : undefined
                }
              >
                {row.inputs.map((v, iIdx) => (
                  <td key={iIdx}>{v}</td>
                ))}
                {row.outputs.map((v, oIdx) => (
                  <td key={oIdx}>{v}</td>
                ))}
                {row.note ? <td>{row.note}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
