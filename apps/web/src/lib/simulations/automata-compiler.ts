/**
 * Pure simulation engine for DFA string recognition, Shift-Reduce parsing, and Boolean Logic / Graph Coloring.
 */

export type AutomataMode = "dfa" | "parser" | "truth-coloring";
export type DfaPresetId = "ends-01" | "even-zeros" | "contains-ab";

export interface DfaStep {
  index: number;
  char: string | null;
  state: string;
  accepted: boolean | null;
  note: string;
}

export interface DfaDefinition {
  id: DfaPresetId;
  label: string;
  alphabet: string;
  defaultInput: string;
  start: string;
  acceptStates: readonly string[];
  states: readonly string[];
  transition: Record<string, Record<string, string>>;
}

export const DFA_PRESETS: Record<DfaPresetId, DfaDefinition> = {
  "ends-01": {
    id: "ends-01",
    label: 'Ends with "01"',
    alphabet: "0,1",
    defaultInput: "1001",
    start: "q0",
    acceptStates: ["q2"],
    states: ["q0", "q1", "q2"],
    transition: {
      q0: { "0": "q1", "1": "q0" },
      q1: { "0": "q1", "1": "q2" },
      q2: { "0": "q1", "1": "q0" },
    },
  },
  "even-zeros": {
    id: "even-zeros",
    label: "Even # of 0s",
    alphabet: "0,1",
    defaultInput: "010100",
    start: "qE",
    acceptStates: ["qE"],
    states: ["qE", "qO"],
    transition: {
      qE: { "0": "qO", "1": "qE" },
      qO: { "0": "qE", "1": "qO" },
    },
  },
  "contains-ab": {
    id: "contains-ab",
    label: 'Contains "ab"',
    alphabet: "a,b",
    defaultInput: "baab",
    start: "q0",
    acceptStates: ["q2"],
    states: ["q0", "q1", "q2"],
    transition: {
      q0: { a: "q1", b: "q0" },
      q1: { a: "q1", b: "q2" },
      q2: { a: "q2", b: "q2" },
    },
  },
};

export function runDfaTrace(
  presetId: DfaPresetId,
  rawInput: string,
): DfaStep[] {
  const dfa = DFA_PRESETS[presetId];
  const input = rawInput.trim().toLowerCase();
  const steps: DfaStep[] = [
    {
      index: 0,
      char: null,
      state: dfa.start,
      accepted:
        input.length === 0 ? dfa.acceptStates.includes(dfa.start) : null,
      note: `Start at initial state ${dfa.start}.`,
    },
  ];
  let cur = dfa.start;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    const next = dfa.transition[cur]?.[ch];
    if (!next) {
      steps.push({
        index: i + 1,
        char: ch,
        state: cur,
        accepted: false,
        note: `Symbol '${ch}' is outside alphabet {${dfa.alphabet}} — rejected.`,
      });
      return steps;
    }
    const isLast = i === input.length - 1;
    const acc = isLast ? dfa.acceptStates.includes(next) : null;
    steps.push({
      index: i + 1,
      char: ch,
      state: next,
      accepted: acc,
      note: isLast
        ? `δ(${cur}, '${ch}') = ${next} → ${acc ? "ACCEPTED" : "REJECTED"}.`
        : `δ(${cur}, '${ch}') = ${next}.`,
    });
    cur = next;
  }
  return steps;
}

export interface ParseStep {
  stack: string;
  input: string;
  action: string;
}

export const SHIFT_REDUCE_TRACE: readonly ParseStep[] = [
  { stack: "$", input: "id + id * id $", action: "Shift id" },
  { stack: "$ id", input: "+ id * id $", action: "Reduce F → id" },
  { stack: "$ F", input: "+ id * id $", action: "Reduce T → F" },
  { stack: "$ T", input: "+ id * id $", action: "Reduce E → T" },
  { stack: "$ E", input: "+ id * id $", action: "Shift +" },
  { stack: "$ E +", input: "id * id $", action: "Shift id" },
  { stack: "$ E + id", input: "* id $", action: "Reduce F → id" },
  { stack: "$ E + F", input: "* id $", action: "Reduce T → F" },
  { stack: "$ E + T", input: "* id $", action: "Shift *" },
  { stack: "$ E + T *", input: "id $", action: "Shift id" },
  { stack: "$ E + T * id", input: "$", action: "Reduce F → id" },
  { stack: "$ E + T * F", input: "$", action: "Reduce T → T * F" },
  { stack: "$ E + T", input: "$", action: "Reduce E → E + T" },
  { stack: "$ E", input: "$", action: "ACCEPT" },
];

export type BoolOp = "AND" | "OR" | "XOR" | "IMPLIES";

export function evalBoolOp(op: BoolOp, p: boolean, q: boolean): boolean {
  if (op === "AND") return p && q;
  if (op === "OR") return p || q;
  if (op === "XOR") return p !== q;
  return !p || q;
}

export const GRAPH_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 4],
];

export function computeGreedyColoring(nodeCount = 5): number[] {
  const colors = Array<number>(nodeCount).fill(-1);
  for (let u = 0; u < nodeCount; u++) {
    const used = new Set<number>();
    for (const [a, b] of GRAPH_EDGES) {
      if (a === u && colors[b]! >= 0) used.add(colors[b]!);
      if (b === u && colors[a]! >= 0) used.add(colors[a]!);
    }
    let c = 0;
    while (used.has(c)) c++;
    colors[u] = c;
  }
  return colors;
}
