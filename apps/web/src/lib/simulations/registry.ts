/**
 * Pure visualizer catalog & topic-to-simulator resolver across all 29 B.Tech CSE technical subjects
 * (24 interactive simulator engines including 5 dedicated domain engines added in Sprint 9B).
 */

export type SimulatorId =
  | "array-pointer"
  | "tree-backtracking"
  | "dynamic-programming"
  | "greedy-huffman"
  | "physics-derivation"
  | "binary-search"
  | "linear-search"
  | "sorting"
  | "stack"
  | "queue"
  | "bst"
  | "dijkstra"
  | "graph-algorithms"
  | "os-concurrency"
  | "architecture-pipeline"
  | "oop-runtime"
  | "concept-flow"
  | "cpu-scheduling"
  | "networking"
  | "neural-net"
  | "logic-gates"
  | "math-plots"
  | "database-relational"
  | "automata-compiler"
  | "crypto-security"
  | "distributed-systems";

export interface SimulatorCatalogItem {
  id: SimulatorId;
  label: string;
  domain: string;
}

export const SIMULATOR_CATALOG: readonly SimulatorCatalogItem[] = [
  { id: "array-pointer", label: "Array & Pointer Trace", domain: "Core DSA" },
  {
    id: "tree-backtracking",
    label: "Tree, Backtrack & B&B",
    domain: "Algorithms",
  },
  {
    id: "dynamic-programming",
    label: "Dynamic Programming",
    domain: "Algorithms",
  },
  {
    id: "greedy-huffman",
    label: "Huffman & Greedy Heap",
    domain: "Algorithms",
  },
  {
    id: "physics-derivation",
    label: "Physics & Derivations",
    domain: "Physics",
  },
  { id: "binary-search", label: "Binary Search", domain: "Algorithms" },
  { id: "linear-search", label: "Linear Search", domain: "Algorithms" },
  { id: "sorting", label: "Sorting Suite", domain: "Algorithms" },
  { id: "stack", label: "Stack (LIFO)", domain: "Data Structures" },
  { id: "queue", label: "Circular Queue", domain: "Data Structures" },
  { id: "bst", label: "Binary Search Tree", domain: "Data Structures" },
  { id: "dijkstra", label: "Dijkstra Shortest Path", domain: "Graphs" },
  {
    id: "graph-algorithms",
    label: "BFS / DFS / MST / Topo",
    domain: "Graphs",
  },
  {
    id: "os-concurrency",
    label: "IPC, Semaphores & Banker's",
    domain: "OS",
  },
  {
    id: "architecture-pipeline",
    label: "Pipeline, Cache & Memory",
    domain: "Architecture",
  },
  {
    id: "oop-runtime",
    label: "VTable, Threads & Exceptions",
    domain: "OOP / Runtime",
  },
  {
    id: "concept-flow",
    label: "Concept Flow Storyboard",
    domain: "Concept / Systems",
  },
  { id: "cpu-scheduling", label: "CPU Scheduling", domain: "OS" },
  { id: "networking", label: "TCP / GBN / Subnet", domain: "Networks" },
  { id: "neural-net", label: "Neural Perceptron", domain: "AI / ML" },
  { id: "logic-gates", label: "Logic Gates & Adders", domain: "Digital Logic" },
  {
    id: "math-plots",
    label: "Math, Prob & Regression",
    domain: "Math / Stats",
  },
  { id: "database-relational", label: "SQL, 3NF & B+ Tree", domain: "DBMS" },
  {
    id: "automata-compiler",
    label: "DFA, Parser & Logic",
    domain: "Theory / Compilers",
  },
  { id: "crypto-security", label: "Crypto, DH & RSA", domain: "Security" },
  {
    id: "distributed-systems",
    label: "Raft, Hash & Kanban",
    domain: "Distributed / SE",
  },
];

const EXACT_SLUG_MAP: Record<string, SimulatorId[]> = {
  "binary-search": ["binary-search"],
  "linear-search": ["linear-search"],
  "stacks-and-queues": ["stack", "queue"],
  "demo-sem3-concept-slot": ["bst"],
  "shortest-paths-dijkstra": ["dijkstra"],
};

const SUBJECT_CODE_DEFAULTS: Record<string, SimulatorId[]> = {
  cseg1027: ["automata-compiler", "sorting"],
  cseg1041: ["array-pointer", "sorting"],
  math1059: ["math-plots"],
  cseg1021: ["array-pointer", "sorting"],
  cseg1043: ["bst", "sorting"],
  math1065: ["math-plots"],
  cseg1032: ["logic-gates"],
  cseg2060: ["cpu-scheduling"],
  cseg2080: ["networking"],
  cseg1044: ["stack", "bst"],
  cseg2006: ["automata-compiler", "dijkstra"],
  cseg2072: ["database-relational"],
  cseg3040: ["crypto-security"],
  cseg3055: ["automata-compiler"],
  cseg3056: ["math-plots"],
  cseg2064: ["distributed-systems"],
  cseg3015: ["automata-compiler"],
  cseg3057: ["math-plots"],
  csds4004p: ["neural-net"],
  cseg4042: ["distributed-systems"],
  csmc4009: ["distributed-systems", "networking"],
  cseg4038: ["crypto-security"],
  cseg3053: ["dynamic-programming", "tree-backtracking", "dijkstra"],
  cseg1126: ["cpu-scheduling", "automata-compiler"],
  phys1036: ["math-plots", "logic-gates"],
  csai2018: ["neural-net", "automata-compiler", "math-plots"],
  eceg1012: ["logic-gates"],
  math2059: ["math-plots"],
  cseg3002: ["distributed-systems", "stack"],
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
    pattern: /\b(bst|binary\s*search\s*trees?|tree\s*traversals?|\btree\b)\b/i,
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
      /\b(tcp|handshake|sliding\s*window|go-back-n|subnets?|subnetting|cidr|ipv4|routing|computer\s*networks?|data\s*communication)\b/i,
    simulators: ["networking"],
  },
  {
    pattern:
      /\b(perceptrons?|neural\s*nets?(?:works?)?|gradient\s*descent|backprop\w*|sigmoid|relu|deep\s*learning|machine\s*learning|generative\s*ai|transformers?|autoencoders?|gans?)\b/i,
    simulators: ["neural-net"],
  },
  {
    pattern:
      /\b(logic\s*gates?|half\s*adders?|full\s*adders?|flip[\s-]?flops?|multiplexers?|mux|digital\s*logic|computer\s*organization|pipelining|memory\s*organization)\b/i,
    simulators: ["logic-gates"],
  },
  {
    pattern:
      /\b(calculus|integral|differential|ode|pde|probability|entropy|monte[\s-]?carlo|statistics|regression|hypothesis|time[\s-]?series|distributions?|transforms?|complex\s*analysis)\b/i,
    simulators: ["math-plots"],
  },
  {
    pattern:
      /\b(sql|joins?|normaliz\w*|relational|b\+?\s*tree|dbms|database|concurrency|indexing)\b/i,
    simulators: ["database-relational"],
  },
  {
    pattern:
      /\b(dfa|nfa|automata|turing|grammar|parser|parsing|compiler|syntax|lexical|discrete\s*math|combinatorics|problem\s*solving|decidability)\b/i,
    simulators: ["automata-compiler"],
  },
  {
    pattern:
      /\b(cryptograph\w*|cipher|rsa|diffie[\s-]?hellman|hash\s*function|network\s*security|cybersecurity|ethical|secure\s*coding|vulnerability)\b/i,
    simulators: ["crypto-security"],
  },
  {
    pattern:
      /\b(raft|paxos|lamport|vector\s*clock|distributed|consistent\s*hash|cap\/pacelc|mobile\s*computing|software\s*engineering|agile|kanban|requirements|software\s*testing)\b/i,
    simulators: ["distributed-systems"],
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

  if (found.length === 0) {
    const codePrefix = input.slug.split("-")[0]?.toLowerCase() ?? "";
    const subjectDefaults = SUBJECT_CODE_DEFAULTS[codePrefix];
    if (subjectDefaults) {
      for (const id of subjectDefaults) add(id);
    }
  }

  return found;
}
