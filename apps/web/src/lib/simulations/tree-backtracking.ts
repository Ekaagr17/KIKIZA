/**
 * Pure step-by-step vertical generative tree simulation engine:
 * 1. bst-build: spawns root then animates comparison path & creates child nodes.
 * 2. backtracking: Subset Sum state-space tree with explicit pruning (x) & backtracks.
 * 3. branch-and-bound: 0/1 Knapsack B&B showing (p, w, ub) and pruning bound <= best.
 */

export type TreeBacktrackMode =
  "bst-build" | "backtracking" | "branch-and-bound";

export type TreeNodeState =
  "normal" | "active" | "pruned" | "solution" | "backtracked";

export interface GenTreeNode {
  id: string;
  parentId: string | null;
  x: number;
  y: number;
  label: string;
  sublabel?: string;
  edgeLabel?: string;
  state: TreeNodeState;
}

export interface TreeGenStep {
  nodes: GenTreeNode[];
  headline: string;
  activeCodeLine: number;
  bestSummary?: string;
}

export const TREE_CODE_LINES: Record<TreeBacktrackMode, readonly string[]> = {
  "bst-build": [
    "function insert(node, key):",
    "  if node == null: return new Node(key)",
    "  if key < node.key:",
    "    node.left = insert(node.left, key)",
    "  else if key > node.key:",
    "    node.right = insert(node.right, key)",
    "  return node",
  ],
  backtracking: [
    "function subsetSum(i, sum, target):",
    "  if sum == target: mark SOLUTION; return",
    "  if i == n or sum > target:",
    "    mark PRUNED (×); return",
    "  subsetSum(i + 1, sum + nums[i], target)",
    "  subsetSum(i + 1, sum, target)",
    "  // backtrack to parent",
  ],
  "branch-and-bound": [
    "function knapsackBB(node, best):",
    "  if node.weight > cap: PRUNE (overweight)",
    "  if node.bound <= best: PRUNE (ub <= best)",
    "  if node.profit > best: best = node.profit",
    "  expand include child (left)",
    "  expand exclude child (right)",
    "  return optimal path",
  ],
};

function clone(nodes: GenTreeNode[]): GenTreeNode[] {
  return nodes.map((n) => ({ ...n }));
}

function setStates(
  nodes: GenTreeNode[],
  updates: Record<string, TreeNodeState>,
): GenTreeNode[] {
  return nodes.map((n) =>
    updates[n.id] ? { ...n, state: updates[n.id]! } : { ...n },
  );
}

export function generateBstBuildTrace(
  keys: readonly number[] = [50, 30, 70, 20, 40, 60, 80],
): TreeGenStep[] {
  const steps: TreeGenStep[] = [
    {
      nodes: [],
      headline: "Empty canvas. Ready to insert keys one by one.",
      activeCodeLine: 1,
    },
  ];

  interface Placed {
    id: string;
    key: number;
    left?: Placed;
    right?: Placed;
    x: number;
    y: number;
    parentId: string | null;
    edgeLabel?: string;
  }

  let root: Placed | undefined;
  const placed: GenTreeNode[] = [];

  for (const key of keys.slice(0, 7)) {
    if (!root) {
      root = { id: `n-${key}`, key, x: 300, y: 42, parentId: null };
      placed.push({
        id: root.id,
        parentId: null,
        x: root.x,
        y: root.y,
        label: String(key),
        state: "active",
      });
      steps.push({
        nodes: clone(placed),
        headline: `Tree is empty — spawn root node ${key}.`,
        activeCodeLine: 2,
      });
      placed[placed.length - 1]!.state = "normal";
      continue;
    }

    let cur: Placed = root;
    let dx = 135;
    while (true) {
      const idx = placed.findIndex((n) => n.id === cur.id);
      if (idx >= 0) {
        const snap = setStates(placed, { [cur.id]: "active" });
        steps.push({
          nodes: snap,
          headline:
            key < cur.key
              ? `Compare ${key} < ${cur.key} → move left.`
              : `Compare ${key} > ${cur.key} → move right.`,
          activeCodeLine: key < cur.key ? 3 : 5,
        });
      }

      if (key < cur.key) {
        if (!cur.left) {
          const child: Placed = {
            id: `n-${key}`,
            key,
            x: cur.x - dx,
            y: cur.y + 78,
            parentId: cur.id,
            edgeLabel: "L",
          };
          cur.left = child;
          placed.push({
            id: child.id,
            parentId: child.parentId,
            x: child.x,
            y: child.y,
            label: String(key),
            edgeLabel: "L",
            state: "solution",
          });
          steps.push({
            nodes: clone(placed),
            headline: `Spawn left child ${key} under ${cur.key}.`,
            activeCodeLine: 4,
          });
          placed[placed.length - 1]!.state = "normal";
          break;
        }
        cur = cur.left;
        dx = Math.max(58, Math.round(dx * 0.52));
      } else if (key > cur.key) {
        if (!cur.right) {
          const child: Placed = {
            id: `n-${key}`,
            key,
            x: cur.x + dx,
            y: cur.y + 78,
            parentId: cur.id,
            edgeLabel: "R",
          };
          cur.right = child;
          placed.push({
            id: child.id,
            parentId: child.parentId,
            x: child.x,
            y: child.y,
            label: String(key),
            edgeLabel: "R",
            state: "solution",
          });
          steps.push({
            nodes: clone(placed),
            headline: `Spawn right child ${key} under ${cur.key}.`,
            activeCodeLine: 6,
          });
          placed[placed.length - 1]!.state = "normal";
          break;
        }
        cur = cur.right;
        dx = Math.max(58, Math.round(dx * 0.52));
      } else {
        break;
      }
    }
  }

  steps.push({
    nodes: setStates(
      placed,
      Object.fromEntries(
        placed.map((n) => [n.id, "solution" as TreeNodeState]),
      ),
    ),
    headline: `BST complete with ${placed.length} nodes.`,
    activeCodeLine: 7,
  });
  return steps;
}

export function generateBacktrackingTrace(): TreeGenStep[] {
  // Subset Sum: nums = [3, 5, 4], target = 7
  const nodes: GenTreeNode[] = [];
  const steps: TreeGenStep[] = [];
  const push = (
    node: GenTreeNode,
    headline: string,
    line: number,
    prevOverrides?: Record<string, TreeNodeState>,
  ) => {
    nodes.push(node);
    const view = prevOverrides ? setStates(nodes, prevOverrides) : clone(nodes);
    steps.push({ nodes: view, headline, activeCodeLine: line });
  };

  push(
    {
      id: "r",
      parentId: null,
      x: 300,
      y: 38,
      label: "sum=0",
      sublabel: "i=0",
      state: "active",
    },
    "Start at root: subset sum = 0, target = 7, nums = [3, 5, 4].",
    1,
  );
  push(
    {
      id: "l",
      parentId: "r",
      x: 165,
      y: 118,
      label: "sum=3",
      sublabel: "+3",
      edgeLabel: "take 3",
      state: "active",
    },
    "Include 3 → sum = 3. Continue deeper.",
    5,
    { r: "normal" },
  );
  push(
    {
      id: "ll",
      parentId: "l",
      x: 85,
      y: 204,
      label: "sum=8",
      sublabel: "> 7 ×",
      edgeLabel: "take 5",
      state: "pruned",
    },
    "Include 5 → sum = 8 > target (7). Pruned × — backtrack!",
    4,
    { l: "active" },
  );
  push(
    {
      id: "lr",
      parentId: "l",
      x: 235,
      y: 204,
      label: "sum=3",
      sublabel: "skip 5",
      edgeLabel: "skip 5",
      state: "active",
    },
    "Backtrack to sum=3, skip 5 → sum = 3.",
    6,
    { l: "normal" },
  );
  push(
    {
      id: "lrl",
      parentId: "lr",
      x: 235,
      y: 286,
      label: "sum=7",
      sublabel: "MATCH",
      edgeLabel: "take 4",
      state: "solution",
    },
    "Include 4 → sum = 7 == target! Solution found: {3, 4}.",
    2,
    { r: "solution", l: "solution", lr: "solution" },
  );
  push(
    {
      id: "ri",
      parentId: "r",
      x: 435,
      y: 118,
      label: "sum=0",
      sublabel: "skip 3",
      edgeLabel: "skip 3",
      state: "active",
    },
    "Backtrack to root, explore excluding 3.",
    6,
    { r: "normal", l: "backtracked", lr: "backtracked", lrl: "solution" },
  );
  push(
    {
      id: "ril",
      parentId: "ri",
      x: 375,
      y: 204,
      label: "sum=5",
      sublabel: "take 5",
      edgeLabel: "take 5",
      state: "active",
    },
    "Include 5 → sum = 5.",
    5,
    { ri: "normal" },
  );
  push(
    {
      id: "rill",
      parentId: "ril",
      x: 375,
      y: 286,
      label: "sum=9",
      sublabel: "> 7 ×",
      edgeLabel: "take 4",
      state: "pruned",
    },
    "Include 4 → sum = 9 > 7. Pruned ×.",
    4,
    { ril: "backtracked" },
  );
  push(
    {
      id: "rir",
      parentId: "ri",
      x: 510,
      y: 204,
      label: "sum=0",
      sublabel: "end ×",
      edgeLabel: "skip 5",
      state: "pruned",
    },
    "Skip 5 → remaining sum cannot reach 7. Pruned ×. Best solution: {3, 4}.",
    4,
    { ri: "backtracked" },
  );

  return steps;
}

export function generateBranchAndBoundTrace(): TreeGenStep[] {
  // 0/1 Knapsack B&B (cap=10): items (w=4,p=40), (w=7,p=42), (w=5,p=25)
  const nodes: GenTreeNode[] = [];
  const steps: TreeGenStep[] = [];
  const add = (
    node: GenTreeNode,
    headline: string,
    line: number,
    bestSummary: string,
    overrides?: Record<string, TreeNodeState>,
  ) => {
    nodes.push(node);
    const snap = overrides ? setStates(nodes, overrides) : clone(nodes);
    steps.push({ nodes: snap, headline, activeCodeLine: line, bestSummary });
  };

  add(
    {
      id: "r",
      parentId: null,
      x: 300,
      y: 38,
      label: "p=0, w=0",
      sublabel: "ub=76",
      state: "active",
    },
    "Root node: profit 0, weight 0, upper bound 76 (capacity 10).",
    1,
    "best = 0",
  );
  add(
    {
      id: "in1",
      parentId: "r",
      x: 165,
      y: 120,
      label: "p=40, w=4",
      sublabel: "ub=76",
      edgeLabel: "+I1",
      state: "solution",
    },
    "Take Item 1 (w=4, p=40). Update best = 40.",
    4,
    "best = 40",
    { r: "normal" },
  );
  add(
    {
      id: "in12",
      parentId: "in1",
      x: 85,
      y: 210,
      label: "w=11 > 10",
      sublabel: "Pruned ×",
      edgeLabel: "+I2",
      state: "pruned",
    },
    "Take Item 2 → weight 11 > capacity 10. Pruned ×.",
    2,
    "best = 40",
  );
  add(
    {
      id: "ex12",
      parentId: "in1",
      x: 240,
      y: 210,
      label: "p=40, w=4",
      sublabel: "ub=65",
      edgeLabel: "-I2",
      state: "active",
    },
    "Skip Item 2 → upper bound 65 > best (40). Expand!",
    6,
    "best = 40",
  );
  add(
    {
      id: "opt",
      parentId: "ex12",
      x: 240,
      y: 292,
      label: "p=65, w=9",
      sublabel: "BEST",
      edgeLabel: "+I3",
      state: "solution",
    },
    "Take Item 3 → profit 65, weight 9 ≤ 10! New best = 65.",
    4,
    "best = 65",
    { r: "solution", in1: "solution", ex12: "solution" },
  );
  add(
    {
      id: "ex1",
      parentId: "r",
      x: 445,
      y: 120,
      label: "p=0, w=0",
      sublabel: "ub=62 ≤ 65 ×",
      edgeLabel: "-I1",
      state: "pruned",
    },
    "Exclude Item 1 → upper bound 62 ≤ best (65). Entire subtree pruned ×!",
    3,
    "best = 65 (optimal)",
  );

  return steps;
}

export function generateTreeTrace(mode: TreeBacktrackMode): TreeGenStep[] {
  if (mode === "backtracking") return generateBacktrackingTrace();
  if (mode === "branch-and-bound") return generateBranchAndBoundTrace();
  return generateBstBuildTrace();
}
