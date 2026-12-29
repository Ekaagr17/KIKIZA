/**
 * Pure simulation engine for SQL Joins, 1NF→3NF Normalization, and B+ Tree Index Lookup.
 */

export type DbMode = "sql-join" | "normalization" | "btree-index";
export type JoinType = "INNER" | "LEFT" | "RIGHT";

export interface StudentRow {
  id: number;
  name: string;
  gpa: number;
}

export interface EnrollmentRow {
  studentId: number;
  course: string;
}

export const DEMO_STUDENTS: readonly StudentRow[] = [
  { id: 101, name: "Aarav", gpa: 8.9 },
  { id: 102, name: "Diya", gpa: 9.3 },
  { id: 103, name: "Kabir", gpa: 7.4 },
  { id: 104, name: "Meera", gpa: 8.2 },
];

export const DEMO_ENROLLMENTS: readonly EnrollmentRow[] = [
  { studentId: 101, course: "DBMS" },
  { studentId: 101, course: "OS" },
  { studentId: 102, course: "DBMS" },
  { studentId: 105, course: "Compiler" },
];

export interface JoinResultRow {
  studentId: number | null;
  name: string | null;
  gpa: number | null;
  course: string | null;
  matched: boolean;
}

export function executeSqlJoin(
  joinType: JoinType,
  minGpa: number,
  students: readonly StudentRow[] = DEMO_STUDENTS,
  enrollments: readonly EnrollmentRow[] = DEMO_ENROLLMENTS,
): JoinResultRow[] {
  const rows: JoinResultRow[] = [];
  const matchedEnrollIds = new Set<number>();

  for (const s of students) {
    const matches = enrollments.filter((e) => e.studentId === s.id);
    if (matches.length > 0) {
      for (const e of matches) {
        matchedEnrollIds.add(e.studentId);
        if (s.gpa >= minGpa) {
          rows.push({
            studentId: s.id,
            name: s.name,
            gpa: s.gpa,
            course: e.course,
            matched: true,
          });
        }
      }
    } else if (joinType === "LEFT" && s.gpa >= minGpa) {
      rows.push({
        studentId: s.id,
        name: s.name,
        gpa: s.gpa,
        course: null,
        matched: false,
      });
    }
  }

  if (joinType === "RIGHT") {
    for (const e of enrollments) {
      if (!matchedEnrollIds.has(e.studentId)) {
        rows.push({
          studentId: e.studentId,
          name: null,
          gpa: null,
          course: e.course,
          matched: false,
        });
      }
    }
  }

  return rows;
}

export interface BTreeLookupResult {
  visitedNodes: string[];
  found: boolean;
  leafKeys: number[];
}

export const BTREE_ROOT = [20, 45] as const;
export const BTREE_INTERNAL: ReadonlyArray<{ id: string; keys: number[] }> = [
  { id: "L0", keys: [5, 12, 18] },
  { id: "L1", keys: [20, 28, 37, 42] },
  { id: "L2", keys: [45, 58, 72, 91] },
];

export function traceBTreeLookup(target: number): BTreeLookupResult {
  const visited = ["ROOT"];
  const leaf =
    target < BTREE_ROOT[0]
      ? BTREE_INTERNAL[0]!
      : target < BTREE_ROOT[1]
        ? BTREE_INTERNAL[1]!
        : BTREE_INTERNAL[2]!;
  visited.push(leaf.id);
  return {
    visitedNodes: visited,
    found: leaf.keys.includes(target),
    leafKeys: [...leaf.keys],
  };
}
