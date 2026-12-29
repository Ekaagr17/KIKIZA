"use client";

import { useMemo, useState } from "react";
import {
  computeCriticalPathDuration,
  computeLamportTimeline,
  createInitialRaftCluster,
  electNextRaftLeader,
  hashToRingAngle,
  INITIAL_KANBAN,
  resolveRingOwner,
  type DistMode,
  type KanbanTask,
  type RaftNode,
} from "@/lib/simulations/distributed-systems";
import styles from "./ConceptVisualizers.module.css";

const RING_NODES = [
  { id: "Node-A", angle: 40 },
  { id: "Node-B", angle: 165 },
  { id: "Node-C", angle: 285 },
];

export function DistributedSystemVisualizer({
  initialMode = "raft",
}: {
  initialMode?: DistMode;
} = {}) {
  const [mode, setMode] = useState<DistMode>(initialMode);
  const [nodes, setNodes] = useState<RaftNode[]>(() =>
    createInitialRaftCluster(),
  );
  const [ringKey, setRingKey] = useState("session:42");
  const [tasks, setTasks] = useState<KanbanTask[]>(() => [...INITIAL_KANBAN]);

  const timeline = useMemo(() => computeLamportTimeline(), []);
  const keyAngle = useMemo(() => hashToRingAngle(ringKey), [ringKey]);
  const owner = useMemo(
    () => resolveRingOwner(keyAngle, RING_NODES),
    [keyAngle],
  );
  const cpmDays = useMemo(() => computeCriticalPathDuration(tasks), [tasks]);

  function toggleNodeDown(id: string) {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === id
          ? { ...n, role: n.role === "down" ? "follower" : "down" }
          : n,
      ),
    );
  }

  function advanceTask(id: string) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next =
          t.column === "todo"
            ? "doing"
            : t.column === "doing"
              ? "done"
              : "todo";
        return { ...t, column: next };
      }),
    );
  }

  return (
    <section
      className={styles.shell}
      aria-label="Interactive distributed systems and software engineering visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>
            Distributed Systems &amp; Agile Studio
          </h3>
          <p className={styles.subtitle}>
            Simulate Raft leader election, Lamport logical clocks, consistent
            hashing rings, and Kanban / critical-path tracking.
          </p>
        </div>
        <div className={styles.tabRow}>
          {(
            [
              ["raft", "Raft Election"],
              ["lamport", "Lamport Clocks"],
              ["consistent-hash", "Consistent Hash"],
              ["kanban", "Kanban / CPM"],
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

      {mode === "raft" && (
        <>
          <div className={styles.playback}>
            <button
              type="button"
              className="action-button action-primary"
              onClick={() => setNodes((prev) => electNextRaftLeader(prev))}
            >
              Trigger Election
            </button>
            <button
              type="button"
              className="action-button"
              onClick={() => setNodes(createInitialRaftCluster())}
            >
              Reset Cluster
            </button>
            <span className={styles.hint}>
              Click any node to crash/recover it.
            </span>
          </div>
          <div className={styles.tabRow}>
            {nodes.map((n) => (
              <button
                key={n.id}
                type="button"
                className={
                  n.role === "leader"
                    ? `${styles.bitBtn} ${styles.bitBtnOn}`
                    : styles.bitBtn
                }
                style={{
                  borderColor: n.role === "down" ? "#f87171" : undefined,
                  opacity: n.role === "down" ? 0.55 : 1,
                }}
                onClick={() => toggleNodeDown(n.id)}
              >
                {n.id} · {n.role} (T{n.term})
              </button>
            ))}
          </div>
        </>
      )}

      {mode === "lamport" && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Event</th>
                <th>Process</th>
                <th>Action</th>
                <th>Lamport Clock L(e)</th>
              </tr>
            </thead>
            <tbody>
              {timeline.map((ev) => (
                <tr key={ev.id}>
                  <td>{ev.id}</td>
                  <td>P{ev.proc}</td>
                  <td>{ev.label}</td>
                  <td className={styles.accentOk}>{ev.clock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === "consistent-hash" && (
        <>
          <div className={styles.row}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Lookup Key</span>
              <input
                type="text"
                className={styles.input}
                value={ringKey}
                onChange={(e) => setRingKey(e.target.value)}
              />
            </label>
          </div>
          <div
            className={styles.stage}
            style={{
              display: "flex",
              gap: "1.5rem",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <svg
              viewBox="0 0 220 220"
              width={200}
              height={200}
              role="img"
              aria-label="Consistent hashing ring"
            >
              <circle
                cx={110}
                cy={110}
                r={80}
                fill="none"
                stroke="#3c3c47"
                strokeWidth={2}
              />
              {RING_NODES.map((n) => {
                const rad = ((n.angle - 90) * Math.PI) / 180;
                const active = n.id === owner;
                return (
                  <g key={n.id}>
                    <circle
                      cx={110 + Math.cos(rad) * 80}
                      cy={110 + Math.sin(rad) * 80}
                      r={9}
                      fill={active ? "#34d399" : "#7aa2f7"}
                    />
                    <text
                      x={110 + Math.cos(rad) * 98}
                      y={110 + Math.sin(rad) * 98 + 4}
                      textAnchor="middle"
                      fill="#f4f4f5"
                      fontSize={9}
                      fontFamily="var(--font-mono)"
                    >
                      {n.id}
                    </text>
                  </g>
                );
              })}
              {(() => {
                const rad = ((keyAngle - 90) * Math.PI) / 180;
                return (
                  <circle
                    cx={110 + Math.cos(rad) * 80}
                    cy={110 + Math.sin(rad) * 80}
                    r={6}
                    fill="#d8a657"
                  />
                );
              })()}
            </svg>
            <div className={styles.narration} style={{ flex: "1 1 12rem" }}>
              <p className={styles.headline}>
                Key &ldquo;{ringKey}&rdquo; → {keyAngle}° → Owner: {owner}
              </p>
              <p className={styles.explanation}>
                Keys walk clockwise along the 0°–359° ring until hitting the
                first virtual server node.
              </p>
            </div>
          </div>
        </>
      )}

      {mode === "kanban" && (
        <>
          <p className={styles.hint}>
            Critical path duration: <strong>{cpmDays} days</strong> (click any
            card to cycle status).
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(11rem, 1fr))",
              gap: "0.6rem",
            }}
          >
            {(["todo", "doing", "done"] as const).map((col) => (
              <div key={col} className={styles.narration}>
                <span className={styles.label}>{col.toUpperCase()}</span>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.4rem",
                    marginTop: "0.4rem",
                  }}
                >
                  {tasks
                    .filter((t) => t.column === col)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={styles.pill}
                        style={{ textAlign: "left" }}
                        onClick={() => advanceTask(t.id)}
                      >
                        {t.id}: {t.title} ({t.duration}d)
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
