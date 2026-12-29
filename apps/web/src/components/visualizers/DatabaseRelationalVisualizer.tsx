"use client";

import { useMemo, useState } from "react";
import {
  BTREE_INTERNAL,
  BTREE_ROOT,
  DEMO_ENROLLMENTS,
  DEMO_STUDENTS,
  executeSqlJoin,
  traceBTreeLookup,
  type DbMode,
  type JoinType,
} from "@/lib/simulations/database-relational";
import styles from "./ConceptVisualizers.module.css";

export function DatabaseRelationalVisualizer({
  initialMode = "sql-join",
}: {
  initialMode?: DbMode;
} = {}) {
  const [mode, setMode] = useState<DbMode>(initialMode);
  const [joinType, setJoinType] = useState<JoinType>("INNER");
  const [minGpa, setMinGpa] = useState(0);
  const [normStep, setNormStep] = useState<1 | 2 | 3>(1);
  const [targetKey, setTargetKey] = useState(37);

  const joined = useMemo(
    () => executeSqlJoin(joinType, minGpa),
    [joinType, minGpa],
  );
  const btree = useMemo(() => traceBTreeLookup(targetKey), [targetKey]);

  return (
    <section
      className={styles.shell}
      aria-label="Interactive database SQL, normalization, and B+ tree visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>
            DBMS Query, Normalization &amp; B+ Tree
          </h3>
          <p className={styles.subtitle}>
            Inspect SQL joins with WHERE filtering, 1NF→3NF decomposition, and
            indexed B+ tree lookup paths.
          </p>
        </div>
        <div
          className={styles.tabRow}
          role="group"
          aria-label="DBMS simulator mode"
        >
          {(
            [
              ["sql-join", "SQL Joins"],
              ["normalization", "1NF → 3NF"],
              ["btree-index", "B+ Tree Index"],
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

      {mode === "sql-join" && (
        <>
          <div className={styles.row}>
            <div className={styles.tabRow}>
              {(["INNER", "LEFT", "RIGHT"] as const).map((jt) => (
                <button
                  key={jt}
                  type="button"
                  className={
                    joinType === jt
                      ? `${styles.pill} ${styles.pillActive}`
                      : styles.pill
                  }
                  aria-pressed={joinType === jt}
                  onClick={() => setJoinType(jt)}
                >
                  {jt} JOIN
                </button>
              ))}
            </div>
            <label className={styles.field}>
              <span className={styles.label}>
                WHERE gpa &gt;= {minGpa.toFixed(1)}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={0}
                max={9.5}
                step={0.5}
                value={minGpa}
                onChange={(e) => setMinGpa(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.formulaBox}>
            SELECT s.id, s.name, s.gpa, e.course FROM Students s {joinType} JOIN
            Enrollments e ON s.id = e.studentId
            {minGpa > 0 ? ` WHERE s.gpa >= ${minGpa.toFixed(1)}` : ""};
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>GPA</th>
                  <th>Course</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {joined.map((r, i) => (
                  <tr
                    key={`${r.studentId}-${r.course}-${i}`}
                    className={r.matched ? styles.tableRowActive : undefined}
                  >
                    <td>{r.studentId ?? "NULL"}</td>
                    <td>{r.name ?? "NULL"}</td>
                    <td>{r.gpa !== null ? r.gpa.toFixed(1) : "NULL"}</td>
                    <td>{r.course ?? "NULL"}</td>
                    <td>{r.matched ? "matched" : "unmatched (NULL padded)"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.hint}>
            Source sizes: {DEMO_STUDENTS.length} Students ×{" "}
            {DEMO_ENROLLMENTS.length} Enrollments → {joined.length} result rows.
          </p>
        </>
      )}

      {mode === "normalization" && (
        <>
          <div className={styles.tabRow}>
            {([1, 2, 3] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={
                  normStep === lvl
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={normStep === lvl}
                onClick={() => setNormStep(lvl)}
              >
                {lvl}NF
              </button>
            ))}
          </div>
          <div className={styles.narration}>
            <p className={styles.headline}>
              {normStep === 1 && "1NF — Atomic Values Only"}
              {normStep === 2 && "2NF — Remove Partial Key Dependencies"}
              {normStep === 3 && "3NF — Remove Transitive Dependencies"}
            </p>
            <p className={styles.explanation}>
              {normStep === 1 &&
                "Flatten repeating course lists into single rows: Enrollment(student_id, course_id, course_name, dept_id, dept_name)."}
              {normStep === 2 &&
                "course_name depends only on course_id (part of composite PK). Split into Enrollments(student_id, course_id) + Courses(course_id, course_name, dept_id, dept_name)."}
              {normStep === 3 &&
                "dept_name depends transitively on dept_id (non-key). Split into Departments(dept_id, dept_name) — zero update anomalies."}
            </p>
          </div>
        </>
      )}

      {mode === "btree-index" && (
        <>
          <div className={styles.row}>
            <label className={styles.field}>
              <span className={styles.label}>Search Key</span>
              <input
                type="number"
                className={styles.input}
                value={targetKey}
                onChange={(e) => setTargetKey(Number(e.target.value) || 0)}
              />
            </label>
            <div className={styles.tabRow}>
              {[12, 37, 42, 72, 60].map((k) => (
                <button
                  key={k}
                  type="button"
                  className={
                    targetKey === k
                      ? `${styles.pill} ${styles.pillActive}`
                      : styles.pill
                  }
                  onClick={() => setTargetKey(k)}
                >
                  Find {k}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.stage}>
            <svg
              viewBox="0 0 640 190"
              className={styles.svg}
              role="img"
              aria-label="B+ tree index search path"
            >
              {/* Edges */}
              {[120, 320, 520].map((cx, i) => {
                const leafId = BTREE_INTERNAL[i]!.id;
                const active = btree.visitedNodes.includes(leafId);
                return (
                  <line
                    key={leafId}
                    x1={320}
                    y1={56}
                    x2={cx}
                    y2={116}
                    stroke={active ? "#34d399" : "#3c3c47"}
                    strokeWidth={active ? 2.8 : 1.5}
                  />
                );
              })}
              {/* Root */}
              <rect
                x={245}
                y={20}
                width={150}
                height={38}
                rx={4}
                fill="#16161f"
                stroke="#d8a657"
                strokeWidth={2}
              />
              <text
                x={320}
                y={44}
                textAnchor="middle"
                fill="#f4f4f5"
                fontFamily="var(--font-mono)"
                fontSize={13}
              >
                [ {BTREE_ROOT.join(" | ")} ]
              </text>
              {/* Leaves */}
              {BTREE_INTERNAL.map((leaf, i) => {
                const cx = 120 + i * 200;
                const active = btree.visitedNodes.includes(leaf.id);
                return (
                  <g key={leaf.id}>
                    <rect
                      x={cx - 82}
                      y={116}
                      width={164}
                      height={44}
                      rx={4}
                      fill={active ? "rgba(52, 211, 153, 0.14)" : "#14141c"}
                      stroke={active ? "#34d399" : "#3c3c47"}
                      strokeWidth={active ? 2 : 1.2}
                    />
                    <text
                      x={cx}
                      y={143}
                      textAnchor="middle"
                      fill="#f4f4f5"
                      fontFamily="var(--font-mono)"
                      fontSize={12}
                    >
                      {leaf.keys.join(" · ")}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className={styles.narration}>
            <p className={styles.headline}>
              Key {targetKey}:{" "}
              {btree.found ? "FOUND in leaf node" : "NOT FOUND (leaf scanned)"}
            </p>
            <p className={styles.explanation}>
              Path: {btree.visitedNodes.join(" → ")} · Leaf keys checked: [
              {btree.leafKeys.join(", ")}]
            </p>
          </div>
        </>
      )}
    </section>
  );
}
