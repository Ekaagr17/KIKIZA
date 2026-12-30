/**
 * Dedicated Computer Architecture simulation engine supporting:
 * - 5-Stage RISC Pipeline (IF / ID / EX / MEM / WB with RAW hazard stalls vs forwarding)
 * - Direct-Mapped Cache Mapping (tag-index-offset hit/miss trace)
 * - Memory Hierarchy Latency & Effective Access Time (EAT)
 */

export type ArchMode = "pipeline-5" | "cache-mapping" | "memory-hierarchy";

export interface PipelineStep {
  headline: string;
  cycle: number;
  instructions: string[];
  grid: string[][];
  hazardNote: string | null;
  stalls: number;
  forwarding: boolean;
}

export interface CacheStep {
  headline: string;
  address: number;
  index: number;
  tag: number;
  hit: boolean;
  lines: Array<{
    index: number;
    valid: boolean;
    tag: number | null;
    active: boolean;
  }>;
  hits: number;
  misses: number;
}

export interface MemoryTierRow {
  tier: string;
  size: string;
  latencyNs: number;
  hitRatePct: number;
  active: boolean;
}

export const DEFAULT_PIPELINE_INSTS = [
  "LW  R1, 0(R2)",
  "ADD R3, R1, R4",
  "SUB R5, R3, R6",
  "OR  R7, R1, R8",
];

export const DEFAULT_CACHE_ADDRESSES = [0, 1, 2, 0, 4, 1, 8, 0];

export function getArchInputSummary(
  mode: ArchMode,
  forwarding = true,
  cacheLines = 4,
): Array<{ label: string; value: string }> {
  if (mode === "pipeline-5") {
    return [
      {
        label: "Instructions",
        value: "LW R1 → ADD R3,R1 → SUB R5,R3 → OR R7,R1",
      },
      {
        label: "Forwarding",
        value: forwarding ? "Enabled" : "Disabled (stalls)",
      },
    ];
  }
  if (mode === "cache-mapping") {
    return [
      { label: "Lines", value: `${cacheLines} (Direct-Mapped)` },
      { label: "Addresses", value: `[${DEFAULT_CACHE_ADDRESSES.join(", ")}]` },
    ];
  }
  return [
    { label: "L1 Hit", value: "95% (1 ns)" },
    { label: "L2 Hit", value: "80% (10 ns)" },
    { label: "RAM", value: "100 ns" },
  ];
}

export function generatePipelineTrace(forwarding = true): PipelineStep[] {
  const insts = DEFAULT_PIPELINE_INSTS;
  const stages = ["IF", "ID", "EX", "MEM", "WB"];
  // Raw load-use hazard after LW R1 -> ADD R3, R1 (1 stall with forwarding, 2 without).
  const starts = forwarding ? [0, 1, 2, 3] : [0, 1, 2, 3];
  const schedules: string[][] = forwarding
    ? [
        ["IF", "ID", "EX", "MEM", "WB", "", "", "", "", ""],
        ["", "IF", "ID", "STALL", "EX", "MEM", "WB", "", "", ""],
        ["", "", "IF", "STALL", "ID", "EX", "MEM", "WB", "", ""],
        ["", "", "", "IF", "ID", "EX", "MEM", "WB", "", ""],
      ]
    : [
        ["IF", "ID", "EX", "MEM", "WB", "", "", "", "", "", ""],
        ["", "IF", "ID", "STALL", "STALL", "EX", "MEM", "WB", "", "", ""],
        ["", "", "IF", "STALL", "STALL", "ID", "EX", "MEM", "WB", "", ""],
        ["", "", "", "IF", "STALL", "ID", "EX", "MEM", "WB", "", ""],
      ];
  void stages;
  void starts;
  const totalCycles = forwarding ? 8 : 9;
  const steps: PipelineStep[] = [];
  for (let c = 1; c <= totalCycles; c++) {
    let stallsSoFar = 0;
    const grid = schedules.map((row) =>
      row.slice(0, c).map((cell) => {
        if (cell === "STALL") stallsSoFar += 1;
        return cell;
      }),
    );
    const hasStallNow = schedules.some((row) => row[c - 1] === "STALL");
    const note = hasStallNow
      ? forwarding
        ? "Load-use RAW hazard on R1: 1 bubble inserted, then MEM→EX forwarding resolves it"
        : "RAW hazard on R1 without forwarding: pipeline stalls until WB commits R1"
      : c === totalCycles
        ? `All 4 instructions retired in ${totalCycles} cycles (${forwarding ? "forwarding ON" : "forwarding OFF"})`
        : null;
    steps.push({
      headline:
        note ?? `Clock cycle C${c}: instructions advance one pipeline stage`,
      cycle: c,
      instructions: insts,
      grid,
      hazardNote: note,
      stalls: stallsSoFar,
      forwarding,
    });
  }
  return steps;
}

export function generateCacheTrace(cacheLines = 4): CacheStep[] {
  const n = Math.max(2, Math.min(8, cacheLines));
  const lines: Array<{ index: number; valid: boolean; tag: number | null }> =
    Array.from({ length: n }, (_, index) => ({
      index,
      valid: false,
      tag: null,
    }));
  let hits = 0;
  let misses = 0;
  return DEFAULT_CACHE_ADDRESSES.map((addr) => {
    const index = addr % n;
    const tag = Math.floor(addr / n);
    const slot = lines[index]!;
    const hit = slot.valid && slot.tag === tag;
    if (hit) hits += 1;
    else {
      misses += 1;
      slot.valid = true;
      slot.tag = tag;
    }
    return {
      headline: hit
        ? `Address ${addr} → Line ${index}, Tag ${tag}: CACHE HIT`
        : `Address ${addr} → Line ${index}, Tag ${tag}: MISS (loaded into line ${index})`,
      address: addr,
      index,
      tag,
      hit,
      lines: lines.map((l) => ({ ...l, active: l.index === index })),
      hits,
      misses,
    };
  });
}

export const MEMORY_TIERS: MemoryTierRow[] = [
  {
    tier: "CPU Registers",
    size: "< 1 KB",
    latencyNs: 0.3,
    hitRatePct: 100,
    active: false,
  },
  {
    tier: "L1 Cache (SRAM)",
    size: "32–64 KB",
    latencyNs: 1,
    hitRatePct: 95,
    active: false,
  },
  {
    tier: "L2 / L3 Cache",
    size: "256 KB–32 MB",
    latencyNs: 10,
    hitRatePct: 80,
    active: false,
  },
  {
    tier: "Main Memory (DRAM)",
    size: "16–64 GB",
    latencyNs: 100,
    hitRatePct: 99,
    active: false,
  },
  {
    tier: "NVMe SSD",
    size: "1 TB",
    latencyNs: 50_000,
    hitRatePct: 100,
    active: false,
  },
];
