/**
 * Dedicated OS Concurrency simulation engine supporting:
 * - IPC Race Condition (Shared Memory read-modify-write interleaving)
 * - Producer-Consumer (Bounded buffer + empty/full/mutex semaphores)
 * - Banker's Algorithm (Allocation / Need / Available safe-sequence check)
 */

export type OsConcurrencyMode = "ipc-race" | "producer-consumer" | "bankers";

export interface OsConcurrencyStep {
  headline: string;
  activeActor: string;
  counters: Array<{
    label: string;
    value: string;
    tone?: "ok" | "warn" | "err";
  }>;
  buffer?: Array<string | null>;
  timeline: Array<{
    actor: string;
    action: string;
    state: "ok" | "warn" | "err";
  }>;
  bankerRows?: Array<{
    pid: string;
    alloc: number[];
    max: number[];
    need: number[];
    done: boolean;
    active: boolean;
  }>;
  available?: number[];
  safeSeq?: string[];
  activeCodeLine: number;
}

export const OS_CONC_CODE: Record<OsConcurrencyMode, string[]> = {
  "ipc-race": [
    "// Shared counter = 10 (no mutex!)",
    "P1: reg1 = shared_counter",
    "P2: reg2 = shared_counter  // stale read!",
    "P1: reg1 = reg1 + 1; shared_counter = reg1",
    "P2: reg2 = reg2 + 1; shared_counter = reg2  // lost update!",
  ],
  "producer-consumer": [
    "wait(empty); wait(mutex)",
    "buffer[in] = item; in = (in + 1) % N",
    "signal(mutex); signal(full)",
    "wait(full); wait(mutex)",
    "item = buffer[out]; out = (out + 1) % N; signal(mutex); signal(empty)",
  ],
  bankers: [
    "Work = Available; Finish = [False]*n",
    "find i where !Finish[i] and Need[i] <= Work:",
    "    Work += Allocation[i]; Finish[i] = True",
    "    safe_seq.append(Pi)",
    "if all(Finish): SAFE else UNSAFE (deadlock risk)",
  ],
};

export function getOsConcurrencyInputSummary(
  mode: OsConcurrencyMode,
  bufferSize = 4,
): Array<{ label: string; value: string }> {
  if (mode === "ipc-race") {
    return [
      { label: "Shared", value: "counter = 10" },
      { label: "Processes", value: "P1 (+1), P2 (+1)" },
      { label: "Lock", value: "None (unsynchronized)" },
    ];
  }
  if (mode === "producer-consumer") {
    return [
      { label: "Buffer N", value: `${bufferSize} slots` },
      { label: "Semaphores", value: `empty=${bufferSize}, full=0, mutex=1` },
      { label: "Expected", value: "No overflow / no underflow" },
    ];
  }
  return [
    { label: "Resources", value: "A, B, C" },
    { label: "Available", value: "[3, 3, 2]" },
    { label: "Processes", value: "P0..P4" },
  ];
}

export function generateOsConcurrencyTrace(
  mode: OsConcurrencyMode,
  bufferSize = 4,
): OsConcurrencyStep[] {
  if (mode === "ipc-race") {
    return [
      {
        headline: "Both P1 and P2 share memory address counter = 10",
        activeActor: "System",
        counters: [
          { label: "shared", value: "10", tone: "ok" },
          { label: "reg1 (P1)", value: "—" },
          { label: "reg2 (P2)", value: "—" },
        ],
        timeline: [
          { actor: "MEM", action: "counter initialized to 10", state: "ok" },
        ],
        activeCodeLine: 1,
      },
      {
        headline: "P1 loads counter (10) into its CPU register reg1",
        activeActor: "P1",
        counters: [
          { label: "shared", value: "10" },
          { label: "reg1 (P1)", value: "10", tone: "ok" },
          { label: "reg2 (P2)", value: "—" },
        ],
        timeline: [
          { actor: "P1", action: "LOAD reg1 ← counter (10)", state: "ok" },
        ],
        activeCodeLine: 2,
      },
      {
        headline:
          "Context switch! P2 reads stale counter (10) before P1 writes",
        activeActor: "P2",
        counters: [
          { label: "shared", value: "10" },
          { label: "reg1 (P1)", value: "10" },
          { label: "reg2 (P2)", value: "10", tone: "warn" },
        ],
        timeline: [
          { actor: "P1", action: "LOAD reg1 ← 10", state: "ok" },
          { actor: "P2", action: "LOAD reg2 ← 10 (stale!)", state: "warn" },
        ],
        activeCodeLine: 3,
      },
      {
        headline: "P1 increments reg1 → 11 and writes counter = 11",
        activeActor: "P1",
        counters: [
          { label: "shared", value: "11", tone: "ok" },
          { label: "reg1 (P1)", value: "11", tone: "ok" },
          { label: "reg2 (P2)", value: "10", tone: "warn" },
        ],
        timeline: [
          { actor: "P1", action: "LOAD reg1 ← 10", state: "ok" },
          { actor: "P2", action: "LOAD reg2 ← 10 (stale!)", state: "warn" },
          { actor: "P1", action: "STORE counter ← 11", state: "ok" },
        ],
        activeCodeLine: 4,
      },
      {
        headline:
          "Race condition! P2 overwrites counter with 11 — expected 12 (lost update)",
        activeActor: "P2",
        counters: [
          { label: "shared", value: "11 (expected 12!)", tone: "err" },
          { label: "reg1 (P1)", value: "11" },
          { label: "reg2 (P2)", value: "11", tone: "err" },
        ],
        timeline: [
          { actor: "P1", action: "LOAD reg1 ← 10", state: "ok" },
          { actor: "P2", action: "LOAD reg2 ← 10 (stale!)", state: "warn" },
          { actor: "P1", action: "STORE counter ← 11", state: "ok" },
          {
            actor: "P2",
            action: "STORE counter ← 11 (LOST UPDATE)",
            state: "err",
          },
        ],
        activeCodeLine: 5,
      },
    ];
  }

  if (mode === "producer-consumer") {
    const N = Math.max(2, Math.min(6, bufferSize));
    const buf: Array<string | null> = Array(N).fill(null);
    let empty = N;
    let full = 0;
    let inn = 0;
    let out = 0;
    const steps: OsConcurrencyStep[] = [];
    const log: OsConcurrencyStep["timeline"] = [];
    const snap = (headline: string, activeActor: string, line: number) =>
      steps.push({
        headline,
        activeActor,
        counters: [
          {
            label: "empty",
            value: String(empty),
            tone: empty === 0 ? "warn" : "ok",
          },
          {
            label: "full",
            value: String(full),
            tone: full === 0 ? "warn" : "ok",
          },
          { label: "mutex", value: "1", tone: "ok" },
        ],
        buffer: [...buf],
        timeline: [...log],
        activeCodeLine: line,
      });

    snap(`Initialize bounded buffer (${N} empty slots)`, "System", 1);
    for (let i = 1; i <= Math.min(3, N); i++) {
      empty -= 1;
      buf[inn] = `J${i}`;
      inn = (inn + 1) % N;
      full += 1;
      log.push({ actor: "PROD", action: `produce J${i} → slot`, state: "ok" });
      snap(
        `Producer inserts J${i} (empty=${empty}, full=${full})`,
        "Producer",
        2,
      );
    }
    for (let i = 1; i <= 2; i++) {
      const item = buf[out];
      buf[out] = null;
      out = (out + 1) % N;
      full -= 1;
      empty += 1;
      log.push({ actor: "CONS", action: `consume ${item}`, state: "ok" });
      snap(
        `Consumer removes ${item} (empty=${empty}, full=${full})`,
        "Consumer",
        5,
      );
    }
    return steps;
  }

  // Banker's Algorithm
  const initRows = [
    {
      pid: "P0",
      alloc: [0, 1, 0],
      max: [7, 5, 3],
      need: [7, 4, 3],
      done: false,
      active: false,
    },
    {
      pid: "P1",
      alloc: [2, 0, 0],
      max: [3, 2, 2],
      need: [1, 2, 2],
      done: false,
      active: false,
    },
    {
      pid: "P2",
      alloc: [3, 0, 2],
      max: [9, 0, 2],
      need: [6, 0, 0],
      done: false,
      active: false,
    },
    {
      pid: "P3",
      alloc: [2, 1, 1],
      max: [2, 2, 2],
      need: [0, 1, 1],
      done: false,
      active: false,
    },
    {
      pid: "P4",
      alloc: [0, 0, 2],
      max: [4, 3, 3],
      need: [4, 3, 1],
      done: false,
      active: false,
    },
  ];
  const order = [1, 3, 4, 0, 2];
  const work = [3, 3, 2];
  const seq: string[] = [];
  const rows = initRows.map((r) => ({ ...r }));
  const steps: OsConcurrencyStep[] = [
    {
      headline: "Compute Need = Max - Allocation; start Work = [3, 3, 2]",
      activeActor: "Banker",
      counters: [
        { label: "Work", value: `[${work.join(", ")}]`, tone: "ok" },
        { label: "Safe Seq", value: "[]" },
      ],
      bankerRows: rows.map((r) => ({ ...r })),
      available: [...work],
      safeSeq: [],
      timeline: [{ actor: "SYS", action: "Initial state loaded", state: "ok" }],
      activeCodeLine: 1,
    },
  ];
  const log: OsConcurrencyStep["timeline"] = [];
  for (const idx of order) {
    const r = rows[idx]!;
    work[0] = work[0]! + r.alloc[0]!;
    work[1] = work[1]! + r.alloc[1]!;
    work[2] = work[2]! + r.alloc[2]!;
    r.done = true;
    seq.push(r.pid);
    log.push({
      actor: r.pid,
      action: `Need satisfied → release [${r.alloc.join(",")}]`,
      state: "ok",
    });
    steps.push({
      headline: `${r.pid} runs safely (Need [${r.need.join(",")}] ≤ Work) → new Work = [${work.join(", ")}]`,
      activeActor: r.pid,
      counters: [
        { label: "Work", value: `[${work.join(", ")}]`, tone: "ok" },
        { label: "Safe Seq", value: `<${seq.join(", ")}>`, tone: "ok" },
      ],
      bankerRows: rows.map((x, j) => ({ ...x, active: j === idx })),
      available: [...work],
      safeSeq: [...seq],
      timeline: [...log],
      activeCodeLine: 3,
    });
  }
  return steps;
}
