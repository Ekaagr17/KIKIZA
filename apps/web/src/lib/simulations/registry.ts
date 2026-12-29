/**
 * Pure visualizer catalog & topic-to-simulator resolver across all B.Tech CSE domains.
 */

export type SimulatorId =
  | "binary-search"
  | "linear-search"
  | "stack"
  | "queue"
  | "bst"
  | "dijkstra"
  | "sorting"
  | "cpu-scheduling"
  | "networking"
  | "neural-net"
  | "logic-gates";

export interface SimulatorCatalogItem {
  id: SimulatorId;
  label: string;
  domain: string;
}

export const SIMULATOR_CATALOG: readonly SimulatorCatalogItem[] = [
  { id: "binary-search", label: "Binary Search", domain: "Algorithms" },
  { id: "linear-search", label: "Linear Search", domain: "Algorithms" },
  { id: "sorting", label: "Sorting Suite", domain: "Algorithms" },
  { id: "stack", label: "Stack (LIFO)", domain: "Data Structures" },
  { id: "queue", label: "Circular Queue", domain: "Data Structures" },
  { id: "bst", label: "Binary Search Tree", domain: "Data Structures" },
  { id: "dijkstra", label: "Dijkstra Shortest Path", domain: "Graphs" },
  { id: "cpu-scheduling", label: "CPU Scheduling", domain: "OS" },
  { id: "networking", label: "TCP / GBN / Subnet", domain: "Networks" },
  { id: "neural-net", label: "Neural Perceptron", domain: "AI / ML" },
  { id: "logic-gates", label: "Logic Gates & Adders", domain: "Digital Logic" },
];

const EXACT_SLUG_MAP: Record<string, SimulatorId[]> = {
  "binary-search": ["binary-search"],
  "linear-search": ["linear-search"],
  "stacks-and-queues": ["stack", "queue"],
  "demo-sem3-concept-slot": ["bst"],
  "shortest-paths-dijkstra": ["dijkstra"],
};

const KEYWORD_RULES: ReadonlyArray<{
  pattern: RegExp;
  simulators: SimulatorId[];
}> = [
  { pattern: /\bbinary[\s-]?search\b/i, simulators: ["binary-search"] },
  { pattern: /\blinear[\s-]?search\b/i, simulators: ["linear-search"] },
  {
    pattern:
      /\b(sort|sorting|bubble\s*sort|selection\s*sort|insertion\s*sort|merge\s*sort|quick\s*sort)\b/i,
    simulators: ["sorting"],
  },
  { pattern: /\bstacks?\b|\blifo\b/i, simulators: ["stack"] },
  { pattern: /\bqueues?\b|\bfifo\b/i, simulators: ["queue"] },
  {
    pattern: /\b(bst|binary\s*search\s*trees?|tree\s*traversals?)\b/i,
    simulators: ["bst"],
  },
  {
    pattern: /\b(dijkstra|shortest\s*paths?|graph\s*relax\w*)\b/i,
    simulators: ["dijkstra"],
  },
  {
    pattern:
      /\b(cpu\s*schedul\w*|round\s*robin|fcfs|sjf|gantt|operating\s*systems?|process\s*schedul\w*)\b/i,
    simulators: ["cpu-scheduling"],
  },
  {
    pattern:
      /\b(tcp|handshake|sliding\s*window|go-back-n|subnets?|subnetting|cidr|ipv4|routing|computer\s*networks?)\b/i,
    simulators: ["networking"],
  },
  {
    pattern:
      /\b(perceptrons?|neural\s*nets?(?:works?)?|gradient\s*descent|backprop\w*|sigmoid|relu|deep\s*learning|machine\s*learning)\b/i,
    simulators: ["neural-net"],
  },
  {
    pattern:
      /\b(logic\s*gates?|half\s*adders?|full\s*adders?|flip[\s-]?flops?|multiplexers?|mux|boolean\s*algebra|digital\s*logic)\b/i,
    simulators: ["logic-gates"],
  },
];

export interface ResolveVisualizerInput {
  slug: string;
  title?: string;
  subjectTitle?: string;
  unitTitle?: string;
  simulationRef?: string | null;
}

const VALID_IDS = new Set<string>(SIMULATOR_CATALOG.map((item) => item.id));

export function resolveVisualizersForTopic(
  input: ResolveVisualizerInput,
): SimulatorId[] {
  const found: SimulatorId[] = [];
  const add = (id: SimulatorId) => {
    if (!found.includes(id)) found.push(id);
  };

  if (input.simulationRef && VALID_IDS.has(input.simulationRef)) {
    add(input.simulationRef as SimulatorId);
  }

  const exact = EXACT_SLUG_MAP[input.slug];
  if (exact) {
    for (const id of exact) add(id);
  }

  if (found.length > 0) return found;

  const haystack = [
    input.slug.replace(/-/g, " "),
    input.title ?? "",
    input.unitTitle ?? "",
    input.subjectTitle ?? "",
  ].join(" ");

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(haystack)) {
      for (const id of rule.simulators) add(id);
    }
  }

  return found;
}
