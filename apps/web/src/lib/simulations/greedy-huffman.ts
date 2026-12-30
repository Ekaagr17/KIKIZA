/**
 * Pure step-by-step Huffman coding & greedy min-heap merge simulator.
 */

export interface HuffmanFreq {
  symbol: string;
  freq: number;
}

export interface HuffmanNode {
  id: string;
  label: string;
  freq: number;
  left?: string;
  right?: string;
  isLeaf: boolean;
}

export interface HuffmanStep {
  queue: HuffmanNode[];
  nodes: Record<string, HuffmanNode>;
  extractedIds: string[];
  mergedId: string | null;
  codes: Record<string, string>;
  headline: string;
  activeCodeLine: number;
  totalBits: number;
  fixedBits: number;
}

export const HUFFMAN_CODE_LINES: readonly string[] = [
  "push all (symbol, freq) into min-heap Q",
  "while Q.size() > 1:",
  "  left = Q.extract_min()",
  "  right = Q.extract_min()",
  "  node = merge(left, right, left.freq + right.freq)",
  "  Q.push(node)",
  "assign '0' to left edges, '1' to right edges",
];

export const DEFAULT_HUFFMAN_INPUT = "A:45, B:13, C:12, D:16, E:9, F:5";

export function parseHuffmanInput(raw: string): HuffmanFreq[] {
  const parts = raw
    .split(/[,\n;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: HuffmanFreq[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const m = /^([a-zA-Z0-9]{1,3})\s*[:=]\s*(\d+(?:\.\d+)?)$/.exec(part);
    if (!m) continue;
    const symbol = m[1]!.toUpperCase();
    const freq = Math.max(1, Math.round(Number(m[2])));
    if (!seen.has(symbol)) {
      seen.add(symbol);
      out.push({ symbol, freq });
    }
    if (out.length >= 8) break;
  }
  return out.length >= 2
    ? out
    : [
        { symbol: "A", freq: 45 },
        { symbol: "B", freq: 13 },
        { symbol: "C", freq: 12 },
        { symbol: "D", freq: 16 },
        { symbol: "E", freq: 9 },
        { symbol: "F", freq: 5 },
      ];
}

function computeCodes(
  rootId: string | null,
  nodes: Record<string, HuffmanNode>,
): Record<string, string> {
  if (!rootId) return {};
  const codes: Record<string, string> = {};
  const walk = (id: string, prefix: string) => {
    const node = nodes[id];
    if (!node) return;
    if (node.isLeaf) {
      codes[node.label] = prefix || "0";
      return;
    }
    if (node.left) walk(node.left, `${prefix}0`);
    if (node.right) walk(node.right, `${prefix}1`);
  };
  walk(rootId, "");
  return codes;
}

export function generateHuffmanTrace(
  input: readonly HuffmanFreq[],
): HuffmanStep[] {
  const nodes: Record<string, HuffmanNode> = {};
  let queue: HuffmanNode[] = input.map((item, idx) => {
    const node: HuffmanNode = {
      id: `L${idx}`,
      label: item.symbol,
      freq: item.freq,
      isLeaf: true,
    };
    nodes[node.id] = node;
    return node;
  });
  queue.sort((a, b) => a.freq - b.freq || a.label.localeCompare(b.label));

  const totalFreq = input.reduce((s, x) => s + x.freq, 0);
  const fixedLen = Math.max(1, Math.ceil(Math.log2(input.length)));
  const fixedBits = totalFreq * fixedLen;

  const steps: HuffmanStep[] = [
    {
      queue: queue.map((n) => ({ ...n })),
      nodes: { ...nodes },
      extractedIds: [],
      mergedId: null,
      codes: {},
      headline: `Initialized min-heap with ${queue.length} symbols (total weight ${totalFreq}).`,
      activeCodeLine: 1,
      totalBits: 0,
      fixedBits,
    },
  ];

  let mergeIdx = 1;
  while (queue.length > 1) {
    const left = queue.shift()!;
    const right = queue.shift()!;
    const mergedId = `M${mergeIdx++}`;
    const merged: HuffmanNode = {
      id: mergedId,
      label: `${left.label}+${right.label}`,
      freq: left.freq + right.freq,
      left: left.id,
      right: right.id,
      isLeaf: false,
    };
    nodes[mergedId] = merged;

    steps.push({
      queue: [left, right, ...queue].map((n) => ({ ...n })),
      nodes: { ...nodes },
      extractedIds: [left.id, right.id],
      mergedId: null,
      codes: {},
      headline: `Extract two minimums: ${left.label} (${left.freq}) and ${right.label} (${right.freq}).`,
      activeCodeLine: 3,
      totalBits: 0,
      fixedBits,
    });

    queue = [...queue, merged].sort(
      (a, b) => a.freq - b.freq || a.id.localeCompare(b.id),
    );
    steps.push({
      queue: queue.map((n) => ({ ...n })),
      nodes: { ...nodes },
      extractedIds: [],
      mergedId,
      codes: {},
      headline: `Merge into internal node (${merged.freq}) and push back into min-heap.`,
      activeCodeLine: 6,
      totalBits: 0,
      fixedBits,
    });
  }

  const rootId = queue[0]?.id ?? null;
  const codes = computeCodes(rootId, nodes);
  const totalBits = input.reduce(
    (sum, item) => sum + item.freq * (codes[item.symbol]?.length ?? 1),
    0,
  );
  steps.push({
    queue: queue.map((n) => ({ ...n })),
    nodes: { ...nodes },
    extractedIds: [],
    mergedId: rootId,
    codes,
    headline: `Prefix codes complete: ${totalBits} bits vs ${fixedBits} fixed (${Math.round((1 - totalBits / Math.max(1, fixedBits)) * 100)}% saved).`,
    activeCodeLine: 7,
    totalBits,
    fixedBits,
  });

  return steps;
}
