"use client";

import { useId, useMemo, useState } from "react";
import {
  computeGreedyColoring,
  DFA_PRESETS,
  evalBoolOp,
  GRAPH_EDGES,
  runDfaTrace,
  SHIFT_REDUCE_TRACE,
  type AutomataMode,
  type BoolOp,
  type DfaPresetId,
} from "@/lib/simulations/automata-compiler";
import styles from "./ConceptVisualizers.module.css";

const NODE_POS = [
  { x: 110, y: 55 },
  { x: 250, y: 35 },
  { x: 210, y: 125 },
  { x: 390, y: 55 },
  { x: 360, y: 130 },
];
const PALETTE = ["#34d399", "#7aa2f7", "#d8a657", "#f87171"];

export function AutomataCompilerVisualizer({
  initialMode = "dfa",
}: {
  initialMode?: AutomataMode;
} = {}) {
  const arrowId = `aut-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [mode, setMode] = useState<AutomataMode>(initialMode);
  const [preset, setPreset] = useState<DfaPresetId>("ends-01");
  const [inputStr, setInputStr] = useState(DFA_PRESETS["ends-01"].defaultInput);
  const [stepIdx, setStepIdx] = useState(0);

  const [parseIdx, setParseIdx] = useState(0);
  const [boolOp, setBoolOp] = useState<BoolOp>("IMPLIES");

  const dfa = DFA_PRESETS[preset];
  const dfaSteps = useMemo(
    () => runDfaTrace(preset, inputStr),
    [preset, inputStr],
  );
  const safeDfaIdx = Math.min(stepIdx, Math.max(dfaSteps.length - 1, 0));
  const curDfa = dfaSteps[safeDfaIdx]!;
  const colors = useMemo(() => computeGreedyColoring(5), []);
  const curParse =
    SHIFT_REDUCE_TRACE[Math.min(parseIdx, SHIFT_REDUCE_TRACE.length - 1)]!;

  return (
    <section
      className={styles.shell}
      aria-label="Interactive automata, parser, and discrete math visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Automata, Parser &amp; Discrete Math</h3>
          <p className={styles.subtitle}>
            Trace DFA string acceptance, shift-reduce expression parsing, graph
            coloring, and Boolean logic truth tables.
          </p>
        </div>
        <div className={styles.tabRow}>
          {(
            [
              ["dfa", "DFA Recognizer"],
              ["parser", "Shift-Reduce Parser"],
              ["truth-coloring", "Graph Color & Logic"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={
                mode === id
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "dfa" && (
        <>
          <div className={styles.row}>
            <div className={styles.tabRow}>
              {(Object.keys(DFA_PRESETS) as DfaPresetId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={
                    preset === id
                      ? `${styles.pill} ${styles.pillActive}`
                      : styles.pill
                  }
                  onClick={() => {
                    setPreset(id);
                    setInputStr(DFA_PRESETS[id].defaultInput);
                    setStepIdx(0);
                  }}
                >
                  {DFA_PRESETS[id].label}
                </button>
              ))}
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Input Tape ({dfa.alphabet})</span>
              <input
                type="text"
                className={styles.input}
                value={inputStr}
                maxLength={14}
                onChange={(e) => {
                  setInputStr(e.target.value);
                  setStepIdx(0);
                }}
              />
            </label>
          </div>
          <div className={styles.stage}>
            <svg
              viewBox="0 0 600 130"
              className={styles.svg}
              role="img"
              aria-label={`DFA at state ${curDfa.state}`}
            >
              <defs>
                <marker
                  id={arrowId}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#7aa2f7" />
                </marker>
              </defs>
              {dfa.states.map((st, idx) => {
                const cx = 140 + idx * 165;
                const isActive = curDfa.state === st;
                const isAccept = dfa.acceptStates.includes(st);
                return (
                  <g key={st}>
                    {idx < dfa.states.length - 1 && (
                      <line
                        x1={cx + 30}
                        y1={65}
                        x2={cx + 132}
                        y2={65}
                        stroke="#4b5563"
                        strokeWidth={2}
                        markerEnd={`url(#${arrowId})`}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={65}
                      r={28}
                      fill={isActive ? "rgba(216,166,87,0.22)" : "#14141c"}
                      stroke={
                        isActive ? "#d8a657" : isAccept ? "#34d399" : "#52525e"
                      }
                      strokeWidth={isActive ? 2.5 : 1.5}
                    />
                    {isAccept && (
                      <circle
                        cx={cx}
                        cy={65}
                        r={22}
                        fill="none"
                        stroke={isActive ? "#d8a657" : "#34d399"}
                        strokeWidth={1.2}
                      />
                    )}
                    <text
                      x={cx}
                      y={70}
                      textAnchor="middle"
                      fill="#f4f4f5"
                      fontFamily="var(--font-mono)"
                      fontSize={13}
                    >
                      {st}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className={styles.playback}>
            <button
              type="button"
              className="action-button"
              disabled={safeDfaIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="action-button action-primary"
              disabled={safeDfaIdx >= dfaSteps.length - 1}
              onClick={() =>
                setStepIdx((i) => Math.min(dfaSteps.length - 1, i + 1))
              }
            >
              Step →
            </button>
            <button
              type="button"
              className="action-button"
              onClick={() => setStepIdx(0)}
            >
              Reset
            </button>
            <span className={styles.hint}>
              Step {safeDfaIdx + 1}/{dfaSteps.length}
            </span>
          </div>
          <div className={styles.narration}>
            <p className={styles.headline}>{curDfa.note}</p>
          </div>
        </>
      )}

      {mode === "parser" && (
        <>
          <div className={styles.playback}>
            <button
              type="button"
              className="action-button"
              disabled={parseIdx === 0}
              onClick={() => setParseIdx((i) => Math.max(0, i - 1))}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="action-button action-primary"
              disabled={parseIdx >= SHIFT_REDUCE_TRACE.length - 1}
              onClick={() =>
                setParseIdx((i) =>
                  Math.min(SHIFT_REDUCE_TRACE.length - 1, i + 1),
                )
              }
            >
              Step →
            </button>
            <span className={styles.hint}>
              Step {parseIdx + 1}/{SHIFT_REDUCE_TRACE.length} · Grammar:
              E→E+T|T, T→T*F|F, F→id
            </span>
          </div>
          <div className={styles.formulaBox}>
            Stack: <strong>{curParse.stack}</strong> · Remaining Input:{" "}
            <strong>{curParse.input}</strong> · Action:{" "}
            <strong className={styles.accentOk}>{curParse.action}</strong>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Stack</th>
                  <th>Input</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {SHIFT_REDUCE_TRACE.map((row, i) => (
                  <tr
                    key={i}
                    className={
                      i === parseIdx ? styles.tableRowActive : undefined
                    }
                  >
                    <td>{i + 1}</td>
                    <td>{row.stack}</td>
                    <td>{row.input}</td>
                    <td>{row.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {mode === "truth-coloring" && (
        <div
          className={styles.stage}
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)",
            gap: "1rem",
            alignItems: "center",
          }}
        >
          <svg
            viewBox="0 0 480 175"
            className={styles.svg}
            role="img"
            aria-label="Greedy vertex graph coloring"
          >
            {GRAPH_EDGES.map(([a, b]) => (
              <line
                key={`${a}-${b}`}
                x1={NODE_POS[a]!.x}
                y1={NODE_POS[a]!.y}
                x2={NODE_POS[b]!.x}
                y2={NODE_POS[b]!.y}
                stroke="#4b5563"
                strokeWidth={2}
              />
            ))}
            {NODE_POS.map((pos, i) => (
              <g key={i}>
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={20}
                  fill={PALETTE[colors[i]! % PALETTE.length]}
                  opacity={0.9}
                />
                <text
                  x={pos.x}
                  y={pos.y + 5}
                  textAnchor="middle"
                  fill="#09090b"
                  fontFamily="var(--font-mono)"
                  fontWeight={700}
                  fontSize={12}
                >
                  V{i}
                </text>
              </g>
            ))}
          </svg>
          <div>
            <div className={styles.tabRow} style={{ marginBottom: "0.5rem" }}>
              {(["AND", "OR", "XOR", "IMPLIES"] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  className={
                    boolOp === op
                      ? `${styles.pill} ${styles.pillActive}`
                      : styles.pill
                  }
                  onClick={() => setBoolOp(op)}
                >
                  {op}
                </button>
              ))}
            </div>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>P</th>
                  <th>Q</th>
                  <th>P {boolOp} Q</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    [false, false],
                    [false, true],
                    [true, false],
                    [true, true],
                  ] as const
                ).map(([p, q]) => (
                  <tr key={`${p}-${q}`}>
                    <td>{p ? "T" : "F"}</td>
                    <td>{q ? "T" : "F"}</td>
                    <td
                      className={
                        evalBoolOp(boolOp, p, q)
                          ? styles.accentOk
                          : styles.accentErr
                      }
                    >
                      {evalBoolOp(boolOp, p, q) ? "T" : "F"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
