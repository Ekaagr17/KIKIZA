/**
 * Dedicated Graph Algorithms simulation engine supporting:
 * - BFS (queue + level order)
 * - DFS (stack + discovery/finish times)
 * - Dijkstra (live distance table + edge relaxation)
 * - Kruskal MST (sorted edges + Union-Find cycle rejection)
 * - Topological Sort (Kahn's in-degree queue)
 */

export type GraphAlgoMode =
  "bfs" | "dfs" | "dijkstra" | "mst-kruskal" | "toposort";

export interface GraphNodeDef {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface GraphEdgeDef {
  from: string;
  to: string;
  weight?: number;
  directed?: boolean;
}

export interface GraphAlgoStep {
  headline: string;
  activeNode: string | null;
  visitedNodes: string[];
  frontier: string[];
  frontierLabel: string;
  activeEdge: { from: string; to: string } | null;
  acceptedEdges: Array<{ from: string; to: string }>;
  rejectedEdges: Array<{ from: string; to: string }>;
  tableTitle: string;
  tableRows: Array<{ key: string; value: string; highlight?: boolean }>;
  activeCodeLine: number;
}

export interface GraphPreset {
  id: string;
  label: string;
  nodes: GraphNodeDef[];
  edges: GraphEdgeDef[];
  source: string;
}

export const GRAPH_DEFAULT_PRESETS: Record<GraphAlgoMode, GraphPreset> = {
  bfs: {
    id: "bfs-default",
    label: "Undirected Network",
    nodes: [
      { id: "A", label: "A", x: 100, y: 150 },
      { id: "B", label: "B", x: 240, y: 65 },
      { id: "C", label: "C", x: 240, y: 235 },
      { id: "D", label: "D", x: 400, y: 65 },
      { id: "E", label: "E", x: 400, y: 150 },
      { id: "F", label: "F", x: 520, y: 235 },
    ],
    edges: [
      { from: "A", to: "B" },
      { from: "A", to: "C" },
      { from: "B", to: "D" },
      { from: "B", to: "E" },
      { from: "C", to: "E" },
      { from: "C", to: "F" },
      { from: "D", to: "E" },
      { from: "E", to: "F" },
    ],
    source: "A",
  },
  dfs: {
    id: "dfs-default",
    label: "Exploration Graph",
    nodes: [
      { id: "A", label: "A", x: 100, y: 150 },
      { id: "B", label: "B", x: 240, y: 65 },
      { id: "C", label: "C", x: 240, y: 235 },
      { id: "D", label: "D", x: 400, y: 65 },
      { id: "E", label: "E", x: 400, y: 150 },
      { id: "F", label: "F", x: 520, y: 235 },
    ],
    edges: [
      { from: "A", to: "B" },
      { from: "A", to: "C" },
      { from: "B", to: "D" },
      { from: "B", to: "E" },
      { from: "C", to: "F" },
      { from: "D", to: "E" },
      { from: "E", to: "F" },
    ],
    source: "A",
  },
  dijkstra: {
    id: "dijkstra-default",
    label: "Weighted Shortest Path",
    nodes: [
      { id: "A", label: "A", x: 90, y: 150 },
      { id: "B", label: "B", x: 230, y: 65 },
      { id: "C", label: "C", x: 230, y: 235 },
      { id: "D", label: "D", x: 390, y: 65 },
      { id: "E", label: "E", x: 390, y: 235 },
      { id: "F", label: "F", x: 520, y: 150 },
    ],
    edges: [
      { from: "A", to: "B", weight: 4 },
      { from: "A", to: "C", weight: 2 },
      { from: "C", to: "B", weight: 1 },
      { from: "B", to: "D", weight: 5 },
      { from: "C", to: "E", weight: 8 },
      { from: "D", to: "E", weight: 2 },
      { from: "D", to: "F", weight: 6 },
      { from: "E", to: "F", weight: 3 },
    ],
    source: "A",
  },
  "mst-kruskal": {
    id: "kruskal-default",
    label: "Minimum Spanning Tree",
    nodes: [
      { id: "A", label: "A", x: 95, y: 150 },
      { id: "B", label: "B", x: 235, y: 65 },
      { id: "C", label: "C", x: 235, y: 235 },
      { id: "D", label: "D", x: 395, y: 65 },
      { id: "E", label: "E", x: 395, y: 235 },
      { id: "F", label: "F", x: 520, y: 150 },
    ],
    edges: [
      { from: "A", to: "B", weight: 4 },
      { from: "A", to: "C", weight: 2 },
      { from: "B", to: "C", weight: 3 },
      { from: "B", to: "D", weight: 5 },
      { from: "C", to: "D", weight: 7 },
      { from: "C", to: "E", weight: 6 },
      { from: "D", to: "E", weight: 1 },
      { from: "D", to: "F", weight: 4 },
      { from: "E", to: "F", weight: 2 },
    ],
    source: "A",
  },
  toposort: {
    id: "topo-default",
    label: "Task Dependency DAG",
    nodes: [
      { id: "A", label: "A", x: 90, y: 95 },
      { id: "B", label: "B", x: 90, y: 215 },
      { id: "C", label: "C", x: 245, y: 95 },
      { id: "D", label: "D", x: 245, y: 215 },
      { id: "E", label: "E", x: 400, y: 155 },
      { id: "F", label: "F", x: 525, y: 155 },
    ],
    edges: [
      { from: "A", to: "C", directed: true },
      { from: "A", to: "D", directed: true },
      { from: "B", to: "D", directed: true },
      { from: "C", to: "E", directed: true },
      { from: "D", to: "E", directed: true },
      { from: "E", to: "F", directed: true },
    ],
    source: "A",
  },
};

export const GRAPH_CODE_LINES: Record<GraphAlgoMode, string[]> = {
  bfs: [
    "queue = deque([source]); visited = {source}",
    "while queue:",
    "    u = queue.popleft()",
    "    for v in adj[u]:",
    "        if v not in visited:",
    "            visited.add(v); queue.append(v)",
  ],
  dfs: [
    "stack = [source]; time = 0",
    "while stack:",
    "    u = stack.pop()",
    "    if u not in visited: visited.add(u); disc[u] = ++time",
    "    for v in reversed(adj[u]):",
    "        if v not in visited: stack.append(v)",
  ],
  dijkstra: [
    "dist = {v: inf for v in V}; dist[source] = 0",
    "pq = [(0, source)]",
    "while pq:",
    "    d, u = heappop(pq)",
    "    for v, w in adj[u]:",
    "        if d + w < dist[v]: dist[v] = d + w; heappush(pq, (dist[v], v))",
  ],
  "mst-kruskal": [
    "edges.sort(key=lambda e: e.weight)",
    "uf = UnionFind(V); mst = []",
    "for (u, v, w) in edges:",
    "    if uf.find(u) != uf.find(v):",
    "        uf.union(u, v); mst.append((u, v, w))",
    "    else: # reject cycle edge",
  ],
  toposort: [
    "indeg = {v: 0 for v in V}  # count incoming edges",
    "q = deque([v for v in V if indeg[v] == 0])",
    "while q:",
    "    u = q.popleft(); order.append(u)",
    "    for v in adj[u]:",
    "        indeg[v] -= 1; if indeg[v] == 0: q.append(v)",
  ],
};

export function getGraphInputSummary(
  mode: GraphAlgoMode,
  preset: GraphPreset,
  sourceOverride?: string,
): Array<{ label: string; value: string }> {
  const src = sourceOverride ?? preset.source;
  const edgeStr = preset.edges
    .slice(0, 5)
    .map((e) =>
      e.weight !== undefined
        ? `${e.from}→${e.to}(${e.weight})`
        : `${e.from}${e.directed ? "→" : "-"}${e.to}`,
    )
    .join(", ");
  const more =
    preset.edges.length > 5 ? ` +${preset.edges.length - 5} more` : "";
  const items = [
    { label: "Nodes", value: `[${preset.nodes.map((n) => n.id).join(", ")}]` },
    { label: "Edges", value: `${edgeStr}${more}` },
  ];
  if (mode !== "mst-kruskal" && mode !== "toposort") {
    items.push({ label: "Source", value: src });
  }
  return items;
}

export function generateGraphAlgoTrace(
  mode: GraphAlgoMode,
  presetInput?: GraphPreset,
  sourceOverride?: string,
): GraphAlgoStep[] {
  const preset = presetInput ?? GRAPH_DEFAULT_PRESETS[mode];
  const nodeIds = preset.nodes.map((n) => n.id);
  const source =
    sourceOverride && nodeIds.includes(sourceOverride)
      ? sourceOverride
      : preset.source;

  const adj = new Map<string, Array<{ to: string; w: number }>>();
  for (const id of nodeIds) adj.set(id, []);
  for (const e of preset.edges) {
    adj.get(e.from)?.push({ to: e.to, w: e.weight ?? 1 });
    if (!e.directed) adj.get(e.to)?.push({ to: e.from, w: e.weight ?? 1 });
  }

  const steps: GraphAlgoStep[] = [];

  if (mode === "bfs") {
    const queue = [source];
    const visited = new Set([source]);
    const level: Record<string, number> = { [source]: 0 };
    const accepted: Array<{ from: string; to: string }> = [];
    const makeRows = () =>
      nodeIds.map((id) => ({
        key: id,
        value: level[id] !== undefined ? `lvl ${level[id]}` : "unvisited",
        highlight: visited.has(id),
      }));
    steps.push({
      headline: `Initialize BFS queue at source ${source}`,
      activeNode: source,
      visitedNodes: [...visited],
      frontier: [...queue],
      frontierLabel: "Queue",
      activeEdge: null,
      acceptedEdges: [],
      rejectedEdges: [],
      tableTitle: "Discovery Level",
      tableRows: makeRows(),
      activeCodeLine: 1,
    });
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const { to: v } of adj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          level[v] = (level[u] ?? 0) + 1;
          queue.push(v);
          accepted.push({ from: u, to: v });
          steps.push({
            headline: `From ${u}, discover ${v} at level ${level[v]} and enqueue`,
            activeNode: v,
            visitedNodes: [...visited],
            frontier: [...queue],
            frontierLabel: "Queue",
            activeEdge: { from: u, to: v },
            acceptedEdges: [...accepted],
            rejectedEdges: [],
            tableTitle: "Discovery Level",
            tableRows: makeRows(),
            activeCodeLine: 6,
          });
        }
      }
    }
    return steps;
  }

  if (mode === "dfs") {
    const stack = [source];
    const visited = new Set<string>();
    const disc: Record<string, number> = {};
    const parent: Record<string, string> = {};
    const accepted: Array<{ from: string; to: string }> = [];
    let t = 0;
    const makeRows = () =>
      nodeIds.map((id) => ({
        key: id,
        value: disc[id] !== undefined ? `disc ${disc[id]}` : "—",
        highlight: visited.has(id),
      }));
    steps.push({
      headline: `Push source ${source} onto DFS stack`,
      activeNode: source,
      visitedNodes: [],
      frontier: [...stack],
      frontierLabel: "Stack",
      activeEdge: null,
      acceptedEdges: [],
      rejectedEdges: [],
      tableTitle: "Discovery Time",
      tableRows: makeRows(),
      activeCodeLine: 1,
    });
    while (stack.length > 0) {
      const u = stack.pop()!;
      if (visited.has(u)) continue;
      visited.add(u);
      t += 1;
      disc[u] = t;
      const activeEdge = parent[u] ? { from: parent[u]!, to: u } : null;
      if (activeEdge) accepted.push(activeEdge);
      const neighbors = [...(adj.get(u) ?? [])].reverse();
      for (const { to: v } of neighbors) {
        if (!visited.has(v)) {
          if (!parent[v]) parent[v] = u;
          stack.push(v);
        }
      }
      steps.push({
        headline: `Pop and visit ${u} (discovery time ${t})`,
        activeNode: u,
        visitedNodes: [...visited],
        frontier: [...stack],
        frontierLabel: "Stack",
        activeEdge,
        acceptedEdges: [...accepted],
        rejectedEdges: [],
        tableTitle: "Discovery Time",
        tableRows: makeRows(),
        activeCodeLine: 4,
      });
    }
    return steps;
  }

  if (mode === "dijkstra") {
    const dist: Record<string, number> = {};
    const prev: Record<string, string> = {};
    for (const id of nodeIds) dist[id] = Number.POSITIVE_INFINITY;
    dist[source] = 0;
    const settled = new Set<string>();
    const makeRows = (hl?: string) =>
      nodeIds.map((id) => ({
        key: id,
        value: Number.isFinite(dist[id]!) ? String(dist[id]) : "∞",
        highlight: id === hl || settled.has(id),
      }));
    steps.push({
      headline: `Initialize distances; dist[${source}] = 0`,
      activeNode: source,
      visitedNodes: [],
      frontier: [`${source}(0)`],
      frontierLabel: "Min-PQ",
      activeEdge: null,
      acceptedEdges: [],
      rejectedEdges: [],
      tableTitle: "Shortest Distances",
      tableRows: makeRows(source),
      activeCodeLine: 1,
    });
    while (settled.size < nodeIds.length) {
      let best: string | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const id of nodeIds) {
        if (!settled.has(id) && (dist[id] ?? Infinity) < bestD) {
          best = id;
          bestD = dist[id]!;
        }
      }
      if (!best) break;
      settled.add(best);
      const treeEdges = Object.entries(prev).map(([to, from]) => ({
        from,
        to,
      }));
      steps.push({
        headline: `Settle vertex ${best} with shortest distance ${bestD}`,
        activeNode: best,
        visitedNodes: [...settled],
        frontier: nodeIds
          .filter((id) => !settled.has(id) && Number.isFinite(dist[id]!))
          .map((id) => `${id}(${dist[id]})`),
        frontierLabel: "Min-PQ",
        activeEdge: prev[best] ? { from: prev[best]!, to: best } : null,
        acceptedEdges: treeEdges,
        rejectedEdges: [],
        tableTitle: "Shortest Distances",
        tableRows: makeRows(best),
        activeCodeLine: 4,
      });
      for (const { to: v, w } of adj.get(best) ?? []) {
        if (!settled.has(v) && bestD + w < dist[v]!) {
          dist[v] = bestD + w;
          prev[v] = best;
          const updatedTree = Object.entries(prev).map(([to, from]) => ({
            from,
            to,
          }));
          steps.push({
            headline: `Relax ${best}→${v} (w=${w}): dist[${v}] improves to ${dist[v]}`,
            activeNode: v,
            visitedNodes: [...settled],
            frontier: nodeIds
              .filter((id) => !settled.has(id) && Number.isFinite(dist[id]!))
              .map((id) => `${id}(${dist[id]})`),
            frontierLabel: "Min-PQ",
            activeEdge: { from: best, to: v },
            acceptedEdges: updatedTree,
            rejectedEdges: [],
            tableTitle: "Shortest Distances",
            tableRows: makeRows(v),
            activeCodeLine: 6,
          });
        }
      }
    }
    return steps;
  }

  if (mode === "mst-kruskal") {
    const sorted = [...preset.edges].sort(
      (a, b) => (a.weight ?? 1) - (b.weight ?? 1),
    );
    const parent: Record<string, string> = {};
    for (const id of nodeIds) parent[id] = id;
    const find = (x: string): string =>
      parent[x] === x ? x : (parent[x] = find(parent[x]!));
    const accepted: Array<{ from: string; to: string }> = [];
    const rejected: Array<{ from: string; to: string }> = [];
    let totalW = 0;

    steps.push({
      headline: `Sort ${sorted.length} edges ascending by weight for Kruskal's MST`,
      activeNode: null,
      visitedNodes: [],
      frontier: sorted.map((e) => `${e.from}-${e.to}(${e.weight ?? 1})`),
      frontierLabel: "Sorted Edges",
      activeEdge: null,
      acceptedEdges: [],
      rejectedEdges: [],
      tableTitle: "MST Status",
      tableRows: [
        { key: "Edges", value: `0 / ${nodeIds.length - 1}` },
        { key: "Weight", value: "0" },
      ],
      activeCodeLine: 1,
    });

    for (const e of sorted) {
      const ru = find(e.from);
      const rv = find(e.to);
      if (ru !== rv) {
        parent[ru] = rv;
        accepted.push({ from: e.from, to: e.to });
        totalW += e.weight ?? 1;
        steps.push({
          headline: `Accept ${e.from}-${e.to} (w=${e.weight ?? 1}) — joins separate components`,
          activeNode: e.to,
          visitedNodes: [...new Set(accepted.flatMap((x) => [x.from, x.to]))],
          frontier: sorted
            .slice(sorted.indexOf(e) + 1)
            .map((x) => `${x.from}-${x.to}(${x.weight ?? 1})`),
          frontierLabel: "Remaining Edges",
          activeEdge: { from: e.from, to: e.to },
          acceptedEdges: [...accepted],
          rejectedEdges: [...rejected],
          tableTitle: "MST Status",
          tableRows: [
            {
              key: "Edges",
              value: `${accepted.length} / ${nodeIds.length - 1}`,
              highlight: true,
            },
            { key: "Weight", value: String(totalW), highlight: true },
          ],
          activeCodeLine: 5,
        });
      } else {
        rejected.push({ from: e.from, to: e.to });
        steps.push({
          headline: `Reject ${e.from}-${e.to} (w=${e.weight ?? 1}) — would create a cycle`,
          activeNode: null,
          visitedNodes: [...new Set(accepted.flatMap((x) => [x.from, x.to]))],
          frontier: sorted
            .slice(sorted.indexOf(e) + 1)
            .map((x) => `${x.from}-${x.to}(${x.weight ?? 1})`),
          frontierLabel: "Remaining Edges",
          activeEdge: { from: e.from, to: e.to },
          acceptedEdges: [...accepted],
          rejectedEdges: [...rejected],
          tableTitle: "MST Status",
          tableRows: [
            {
              key: "Edges",
              value: `${accepted.length} / ${nodeIds.length - 1}`,
            },
            { key: "Weight", value: String(totalW) },
          ],
          activeCodeLine: 6,
        });
      }
    }
    return steps;
  }

  // Kahn's Topological Sort
  const indeg: Record<string, number> = {};
  for (const id of nodeIds) indeg[id] = 0;
  for (const e of preset.edges) indeg[e.to] = (indeg[e.to] ?? 0) + 1;
  const q = nodeIds.filter((id) => indeg[id] === 0);
  const order: string[] = [];
  const accepted: Array<{ from: string; to: string }> = [];
  const makeRows = () =>
    nodeIds.map((id) => ({
      key: id,
      value: order.includes(id)
        ? `#${order.indexOf(id) + 1}`
        : `in=${indeg[id]}`,
      highlight: order.includes(id),
    }));

  steps.push({
    headline: `Seed in-degree-0 queue: [${q.join(", ")}]`,
    activeNode: q[0] ?? null,
    visitedNodes: [],
    frontier: [...q],
    frontierLabel: "0-InDeg Queue",
    activeEdge: null,
    acceptedEdges: [],
    rejectedEdges: [],
    tableTitle: "In-Degree / Order",
    tableRows: makeRows(),
    activeCodeLine: 2,
  });

  while (q.length > 0) {
    const u = q.shift()!;
    order.push(u);
    for (const { to: v } of adj.get(u) ?? []) {
      indeg[v] = (indeg[v] ?? 1) - 1;
      accepted.push({ from: u, to: v });
      if (indeg[v] === 0) q.push(v);
    }
    steps.push({
      headline: `Emit ${u} → topo order [${order.join(", ")}]`,
      activeNode: u,
      visitedNodes: [...order],
      frontier: [...q],
      frontierLabel: "0-InDeg Queue",
      activeEdge: accepted[accepted.length - 1] ?? null,
      acceptedEdges: [...accepted],
      rejectedEdges: [],
      tableTitle: "In-Degree / Order",
      tableRows: makeRows(),
      activeCodeLine: 4,
    });
  }
  return steps;
}
