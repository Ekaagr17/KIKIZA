/**
 * Pure simulation engine for Raft Leader Election, Lamport Clocks, Consistent Hashing, and Agile Kanban/CPM.
 */

export type DistMode = "raft" | "lamport" | "consistent-hash" | "kanban";

export type RaftRole = "follower" | "candidate" | "leader" | "down";

export interface RaftNode {
  id: string;
  role: RaftRole;
  term: number;
}

export function createInitialRaftCluster(): RaftNode[] {
  return [
    { id: "N1", role: "leader", term: 1 },
    { id: "N2", role: "follower", term: 1 },
    { id: "N3", role: "follower", term: 1 },
    { id: "N4", role: "follower", term: 1 },
    { id: "N5", role: "follower", term: 1 },
  ];
}

export function electNextRaftLeader(nodes: readonly RaftNode[]): RaftNode[] {
  const maxTerm = nodes.reduce((m, n) => Math.max(m, n.term), 0);
  const alive = nodes.filter((n) => n.role !== "down");
  if (alive.length < Math.floor(nodes.length / 2) + 1) {
    return nodes.map((n) =>
      n.role === "down" ? n : { ...n, role: "candidate", term: maxTerm + 1 },
    );
  }
  const nextLeader = alive[0]!.id;
  return nodes.map((n) => {
    if (n.role === "down") return n;
    return {
      ...n,
      role: n.id === nextLeader ? "leader" : "follower",
      term: maxTerm + 1,
    };
  });
}

export interface LamportEvent {
  id: string;
  proc: 0 | 1 | 2;
  seq: number;
  label: string;
  clock: number;
  fromClock?: number;
}

export function computeLamportTimeline(): LamportEvent[] {
  // Deterministic 3-process send/receive ordering: L(r) = max(local, msg) + 1.
  const e1 = 1; // P0 send m1
  const e2 = Math.max(0, e1) + 1; // P1 receive m1 -> 2
  const e3 = e2 + 1; // P1 send m2 -> 3
  const e4 = Math.max(0, e3) + 1; // P2 receive m2 -> 4
  const e5 = e1 + 1; // P0 internal -> 2
  const e6 = Math.max(e5, e4) + 1; // P0 receive m3 from P2 -> 5
  return [
    { id: "P0-1", proc: 0, seq: 1, label: "send m1", clock: e1 },
    { id: "P1-1", proc: 1, seq: 1, label: "recv m1", clock: e2, fromClock: e1 },
    { id: "P1-2", proc: 1, seq: 2, label: "send m2", clock: e3 },
    { id: "P2-1", proc: 2, seq: 1, label: "recv m2", clock: e4, fromClock: e3 },
    { id: "P0-2", proc: 0, seq: 2, label: "compute", clock: e5 },
    { id: "P0-3", proc: 0, seq: 3, label: "recv m3", clock: e6, fromClock: e4 },
  ];
}

export function hashToRingAngle(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0) % 360;
}

export function resolveRingOwner(
  keyAngle: number,
  nodes: ReadonlyArray<{ id: string; angle: number }>,
): string | null {
  if (nodes.length === 0) return null;
  const sorted = [...nodes].sort((a, b) => a.angle - b.angle);
  const found = sorted.find((n) => n.angle >= keyAngle);
  return (found ?? sorted[0]!).id;
}

export interface KanbanTask {
  id: string;
  title: string;
  duration: number;
  column: "todo" | "doing" | "done";
  deps: readonly string[];
}

export const INITIAL_KANBAN: readonly KanbanTask[] = [
  { id: "T1", title: "Requirements", duration: 2, column: "done", deps: [] },
  {
    id: "T2",
    title: "Schema Design",
    duration: 3,
    column: "doing",
    deps: ["T1"],
  },
  { id: "T3", title: "UI Mockups", duration: 2, column: "doing", deps: ["T1"] },
  {
    id: "T4",
    title: "API & Tests",
    duration: 4,
    column: "todo",
    deps: ["T2", "T3"],
  },
];

export function computeCriticalPathDuration(
  tasks: readonly KanbanTask[],
): number {
  const map = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map<string, number>();
  const longest = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    const t = map.get(id);
    if (!t) return 0;
    const pre = t.deps.reduce((m, d) => Math.max(m, longest(d)), 0);
    const val = pre + t.duration;
    memo.set(id, val);
    return val;
  };
  return tasks.reduce((m, t) => Math.max(m, longest(t.id)), 0);
}
