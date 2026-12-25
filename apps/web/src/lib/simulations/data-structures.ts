/**
 * Pure, deterministic step-trace engines for Stack, Circular Queue,
 * Binary Search Tree (BST), and Dijkstra's Shortest Path.
 * Zero React/DOM dependencies so all invariants can be unit-tested via node:test.
 */

export type VisualizerKind = "stack" | "queue" | "bst" | "dijkstra";

export type StepStatus = "info" | "active" | "ok" | "warn" | "error";

export type ParseResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

export const DEFAULT_INPUTS: Record<
  VisualizerKind,
  { input: string; target?: string }
> = {
  stack: { input: "push 10, push 25, pop, push 40, peek, pop, pop, pop" },
  queue: {
    input:
      "enqueue A, enqueue B, enqueue C, dequeue, enqueue D, enqueue E, dequeue, enqueue F, enqueue G",
  },
  bst: { input: "50, 30, 70, 20, 40, 60, 80", target: "40" },
  dijkstra: {
    input: "A-B:4, A-C:2, C-B:1, B-D:5, C-D:8, D-E:2, F-G:3",
    target: "A",
  },
};

const MAX_STACK_CAPACITY = 12;
const MAX_STACK_OPS = 24;
const MAX_QUEUE_CAPACITY = 6;
const MAX_QUEUE_OPS = 24;
const MAX_BST_VALUES = 15;
const MAX_GRAPH_NODES = 10;
const MAX_GRAPH_EDGES = 24;

function splitEntries(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

// ---------------------------------------------------------------------------
// 1. Stack (LIFO)
// ---------------------------------------------------------------------------

export type StackOp =
  | { kind: "push"; value: string; label: string }
  | { kind: "pop"; label: string }
  | { kind: "peek"; label: string };

export interface StackStep {
  index: number;
  op: string;
  status: StepStatus;
  items: string[];
  topIndex: number;
  lastOutput: string | null;
  highlightIndex: number | null;
  underflow: boolean;
  overflow: boolean;
  headline: string;
  explanation: string;
  log: string[];
}

export interface StackTrace {
  kind: "stack";
  capacity: number;
  steps: StackStep[];
}

export function parseStackOps(raw: string): ParseResult<StackOp[]> {
  const entries = splitEntries(raw);
  if (entries.length === 0) {
    return {
      ok: false,
      error:
        "Enter at least one stack operation (for example: push 10, pop, peek).",
    };
  }
  if (entries.length > MAX_STACK_OPS) {
    return {
      ok: false,
      error: `Keep the sequence to at most ${MAX_STACK_OPS} operations.`,
    };
  }

  const ops: StackOp[] = [];
  for (const entry of entries) {
    const parts = entry.split(/\s+/);
    const cmd = (parts[0] ?? "").toLowerCase();
    if (cmd === "push") {
      const value = parts.slice(1).join(" ").trim();
      if (!value) {
        return { ok: false, error: `"${entry}" is missing a value to push.` };
      }
      if (value.length > 10) {
        return {
          ok: false,
          error: `Value "${value}" is too long (max 10 characters).`,
        };
      }
      ops.push({ kind: "push", value, label: `push ${value}` });
    } else if (cmd === "pop" && parts.length === 1) {
      ops.push({ kind: "pop", label: "pop" });
    } else if ((cmd === "peek" || cmd === "top") && parts.length === 1) {
      ops.push({ kind: "peek", label: "peek" });
    } else {
      return {
        ok: false,
        error: `Unknown stack operation "${entry}". Use push <value>, pop, or peek.`,
      };
    }
  }
  return { ok: true, value: ops };
}

export function generateStackTrace(
  ops: readonly StackOp[],
  capacity: number = MAX_STACK_CAPACITY,
): StackTrace {
  const safeCapacity = Math.max(
    1,
    Math.min(MAX_STACK_CAPACITY, Math.floor(capacity)),
  );
  const items: string[] = [];
  const log: string[] = ["Initialized empty stack (top = -1)."];
  const steps: StackStep[] = [
    {
      index: 0,
      op: "init",
      status: "info",
      items: [],
      topIndex: -1,
      lastOutput: null,
      highlightIndex: null,
      underflow: false,
      overflow: false,
      headline: `Empty stack ready (capacity ${safeCapacity})`,
      explanation:
        "A stack follows Last-In, First-Out (LIFO). Both push and pop act only on the top index.",
      log: [...log],
    },
  ];

  for (const op of ops) {
    if (op.kind === "push") {
      if (items.length >= safeCapacity) {
        const msg = `Overflow on ${op.label}: stack is full (${safeCapacity}/${safeCapacity}).`;
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          items: [...items],
          topIndex: items.length - 1,
          lastOutput: null,
          highlightIndex: items.length - 1,
          underflow: false,
          overflow: true,
          headline: `Stack overflow — cannot push "${op.value}"`,
          explanation: `Stack already holds ${safeCapacity} items, the maximum capacity.`,
          log: [...log],
        });
        continue;
      }

      items.push(op.value);
      const top = items.length - 1;
      const msg = `push ${op.value} -> top = ${top} (size ${items.length}).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "active",
        items: [...items],
        topIndex: top,
        lastOutput: null,
        highlightIndex: top,
        underflow: false,
        overflow: false,
        headline: `Pushed "${op.value}" onto top (index ${top})`,
        explanation: `Inserted "${op.value}" at the top in O(1) time. Size is now ${items.length}.`,
        log: [...log],
      });
    } else if (op.kind === "pop") {
      if (items.length === 0) {
        const msg = "Underflow on pop: stack is empty (top = -1).";
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          items: [],
          topIndex: -1,
          lastOutput: null,
          highlightIndex: null,
          underflow: true,
          overflow: false,
          headline: "Stack underflow — nothing to pop",
          explanation:
            "Attempting to pop from an empty stack (top = -1) triggers underflow without changing state.",
          log: [...log],
        });
        continue;
      }

      const popped = items.pop() as string;
      const top = items.length - 1;
      const msg = `pop -> returned "${popped}", top = ${top} (size ${items.length}).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "ok",
        items: [...items],
        topIndex: top,
        lastOutput: popped,
        highlightIndex: top >= 0 ? top : null,
        underflow: false,
        overflow: false,
        headline: `Popped "${popped}" from the top`,
        explanation: `Removed the most recently pushed value in O(1) time. New top index is ${top}.`,
        log: [...log],
      });
    } else {
      if (items.length === 0) {
        const msg = "Underflow on peek: stack is empty (top = -1).";
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          items: [],
          topIndex: -1,
          lastOutput: null,
          highlightIndex: null,
          underflow: true,
          overflow: false,
          headline: "Stack underflow — nothing to peek",
          explanation:
            "There is no top element to inspect because the stack is empty.",
          log: [...log],
        });
        continue;
      }

      const top = items.length - 1;
      const peeked = items[top] as string;
      const msg = `peek -> "${peeked}" at index ${top} (unchanged).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "info",
        items: [...items],
        topIndex: top,
        lastOutput: peeked,
        highlightIndex: top,
        underflow: false,
        overflow: false,
        headline: `Peeked "${peeked}" at top (index ${top})`,
        explanation: `Read the top element without removing it. Stack size remains ${items.length}.`,
        log: [...log],
      });
    }
  }

  return { kind: "stack", capacity: safeCapacity, steps };
}

// ---------------------------------------------------------------------------
// 2. Circular Queue (FIFO)
// ---------------------------------------------------------------------------

export type QueueOp =
  | { kind: "enqueue"; value: string; label: string }
  | { kind: "dequeue"; label: string }
  | { kind: "peek"; label: string };

export interface QueueStep {
  index: number;
  op: string;
  status: StepStatus;
  slots: (string | null)[];
  items: string[];
  front: number;
  rear: number;
  size: number;
  capacity: number;
  lastOutput: string | null;
  highlightSlot: number | null;
  underflow: boolean;
  overflow: boolean;
  wrapped: boolean;
  headline: string;
  explanation: string;
  log: string[];
}

export interface QueueTrace {
  kind: "queue";
  capacity: number;
  steps: QueueStep[];
}

export function parseQueueOps(raw: string): ParseResult<QueueOp[]> {
  const entries = splitEntries(raw);
  if (entries.length === 0) {
    return {
      ok: false,
      error:
        "Enter at least one queue operation (for example: enqueue A, dequeue, peek).",
    };
  }
  if (entries.length > MAX_QUEUE_OPS) {
    return {
      ok: false,
      error: `Keep the sequence to at most ${MAX_QUEUE_OPS} operations.`,
    };
  }

  const ops: QueueOp[] = [];
  for (const entry of entries) {
    const parts = entry.split(/\s+/);
    const cmd = (parts[0] ?? "").toLowerCase();
    if (cmd === "enqueue" || cmd === "enq") {
      const value = parts.slice(1).join(" ").trim();
      if (!value) {
        return {
          ok: false,
          error: `"${entry}" is missing a value to enqueue.`,
        };
      }
      if (value.length > 8) {
        return {
          ok: false,
          error: `Value "${value}" is too long (max 8 characters).`,
        };
      }
      ops.push({ kind: "enqueue", value, label: `enqueue ${value}` });
    } else if ((cmd === "dequeue" || cmd === "deq") && parts.length === 1) {
      ops.push({ kind: "dequeue", label: "dequeue" });
    } else if ((cmd === "peek" || cmd === "front") && parts.length === 1) {
      ops.push({ kind: "peek", label: "peek" });
    } else {
      return {
        ok: false,
        error: `Unknown queue operation "${entry}". Use enqueue <value>, dequeue, or peek.`,
      };
    }
  }
  return { ok: true, value: ops };
}

function queueItemsFromCircular(
  slots: readonly (string | null)[],
  front: number,
  size: number,
): string[] {
  if (size === 0 || front < 0) return [];
  const cap = slots.length;
  const out: string[] = [];
  for (let offset = 0; offset < size; offset += 1) {
    const val = slots[(front + offset) % cap];
    if (val !== null && val !== undefined) {
      out.push(val);
    }
  }
  return out;
}

export function generateQueueTrace(
  ops: readonly QueueOp[],
  capacity: number = MAX_QUEUE_CAPACITY,
): QueueTrace {
  const safeCapacity = Math.max(2, Math.min(10, Math.floor(capacity)));
  const slots: (string | null)[] = Array.from(
    { length: safeCapacity },
    () => null,
  );
  let front = -1;
  let rear = -1;
  let size = 0;
  const log: string[] = [
    `Initialized circular queue (capacity ${safeCapacity}, front = -1, rear = -1).`,
  ];
  const steps: QueueStep[] = [
    {
      index: 0,
      op: "init",
      status: "info",
      slots: [...slots],
      items: [],
      front,
      rear,
      size,
      capacity: safeCapacity,
      lastOutput: null,
      highlightSlot: null,
      underflow: false,
      overflow: false,
      wrapped: false,
      headline: `Empty circular queue ready (capacity ${safeCapacity})`,
      explanation:
        "A circular FIFO queue wraps rear and front pointers modulo capacity to reuse freed slots in O(1) time.",
      log: [...log],
    },
  ];

  for (const op of ops) {
    if (op.kind === "enqueue") {
      if (size === safeCapacity) {
        const msg = `Overflow on ${op.label}: queue is full (${size}/${safeCapacity}).`;
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          slots: [...slots],
          items: queueItemsFromCircular(slots, front, size),
          front,
          rear,
          size,
          capacity: safeCapacity,
          lastOutput: null,
          highlightSlot: rear,
          underflow: false,
          overflow: true,
          wrapped: front > rear,
          headline: `Queue overflow — cannot enqueue "${op.value}"`,
          explanation: `All ${safeCapacity} circular buffer slots are occupied.`,
          log: [...log],
        });
        continue;
      }

      const prevRear = rear;
      if (size === 0) {
        front = 0;
        rear = 0;
      } else {
        rear = (rear + 1) % safeCapacity;
      }
      slots[rear] = op.value;
      size += 1;
      const didWrap = prevRear >= 0 && rear < prevRear;
      const wrapped = front > rear;
      const msg = `enqueue ${op.value} -> slot ${rear}${didWrap ? " (wrapped)" : ""}, front=${front}, rear=${rear}, size=${size}.`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "active",
        slots: [...slots],
        items: queueItemsFromCircular(slots, front, size),
        front,
        rear,
        size,
        capacity: safeCapacity,
        lastOutput: null,
        highlightSlot: rear,
        underflow: false,
        overflow: false,
        wrapped,
        headline: didWrap
          ? `Enqueued "${op.value}" at wrapped slot ${rear}`
          : `Enqueued "${op.value}" at slot ${rear}`,
        explanation: didWrap
          ? `Rear wrapped from ${prevRear} to (${prevRear} + 1) mod ${safeCapacity} = ${rear} to reuse freed space.`
          : `Inserted at rear index ${rear} in O(1) time. Queue size is now ${size}.`,
        log: [...log],
      });
    } else if (op.kind === "dequeue") {
      if (size === 0 || front < 0) {
        const msg = "Underflow on dequeue: queue is empty.";
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          slots: [...slots],
          items: [],
          front: -1,
          rear: -1,
          size: 0,
          capacity: safeCapacity,
          lastOutput: null,
          highlightSlot: null,
          underflow: true,
          overflow: false,
          wrapped: false,
          headline: "Queue underflow — nothing to dequeue",
          explanation:
            "Attempting to dequeue from an empty queue triggers underflow cleanly without mutating pointers.",
          log: [...log],
        });
        continue;
      }

      const removedSlot = front;
      const value = slots[front] as string;
      slots[front] = null;
      size -= 1;
      if (size === 0) {
        front = -1;
        rear = -1;
      } else {
        front = (front + 1) % safeCapacity;
      }
      const wrapped = size > 0 && front > rear;
      const msg = `dequeue -> "${value}" from slot ${removedSlot}, front=${front}, rear=${rear}, size=${size}.`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "ok",
        slots: [...slots],
        items: queueItemsFromCircular(slots, front, size),
        front,
        rear,
        size,
        capacity: safeCapacity,
        lastOutput: value,
        highlightSlot: removedSlot,
        underflow: false,
        overflow: false,
        wrapped,
        headline: `Dequeued "${value}" from front slot ${removedSlot}`,
        explanation:
          size === 0
            ? "Queue is now empty, so front and rear reset to -1."
            : `Freed slot ${removedSlot} and advanced front to (${removedSlot} + 1) mod ${safeCapacity} = ${front}.`,
        log: [...log],
      });
    } else {
      if (size === 0 || front < 0) {
        const msg = "Underflow on peek: queue is empty.";
        log.push(msg);
        steps.push({
          index: steps.length,
          op: op.label,
          status: "warn",
          slots: [...slots],
          items: [],
          front: -1,
          rear: -1,
          size: 0,
          capacity: safeCapacity,
          lastOutput: null,
          highlightSlot: null,
          underflow: true,
          overflow: false,
          wrapped: false,
          headline: "Queue underflow — nothing to peek",
          explanation: "The queue is empty, so there is no front element.",
          log: [...log],
        });
        continue;
      }

      const value = slots[front] as string;
      const msg = `peek -> "${value}" at front slot ${front} (unchanged).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        op: op.label,
        status: "info",
        slots: [...slots],
        items: queueItemsFromCircular(slots, front, size),
        front,
        rear,
        size,
        capacity: safeCapacity,
        lastOutput: value,
        highlightSlot: front,
        underflow: false,
        overflow: false,
        wrapped: front > rear,
        headline: `Peeked "${value}" at front slot ${front}`,
        explanation: `Inspected the next FIFO item without removing it. Size remains ${size}.`,
        log: [...log],
      });
    }
  }

  return { kind: "queue", capacity: safeCapacity, steps };
}

// ---------------------------------------------------------------------------
// 3. Binary Search Tree (BST)
// ---------------------------------------------------------------------------

export interface BstLayoutNode {
  id: string;
  value: number;
  x: number;
  y: number;
  parentId: string | null;
  parentValue: number | null;
  side: "root" | "left" | "right";
  depth: number;
  state: "default" | "visited" | "active" | "found" | "duplicate";
}

export interface BstStep {
  index: number;
  phase:
    | "start"
    | "insert"
    | "duplicate"
    | "search-visit"
    | "search-found"
    | "search-not-found"
    | "summary";
  status: StepStatus;
  nodes: BstLayoutNode[];
  visitedValues: number[];
  activeValue: number | null;
  foundValue: number | null;
  inorder: number[];
  preorder: number[];
  postorder: number[];
  width: number;
  height: number;
  headline: string;
  explanation: string;
  log: string[];
}

export interface BstTrace {
  kind: "bst";
  insertedValues: number[];
  duplicateValues: number[];
  searchTarget: number | null;
  found: boolean | null;
  steps: BstStep[];
}

interface InternalBstNode {
  id: string;
  value: number;
  left: InternalBstNode | null;
  right: InternalBstNode | null;
}

export function parseBstInput(
  rawValues: string,
  rawTarget?: string,
): ParseResult<{ values: number[]; target: number | null }> {
  const tokens = rawValues
    .split(/[\s,;\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return {
      ok: false,
      error:
        "Enter at least one integer to build a BST (for example: 50, 30, 70).",
    };
  }
  if (tokens.length > MAX_BST_VALUES) {
    return {
      ok: false,
      error: `Keep the BST to at most ${MAX_BST_VALUES} values so nodes stay readable.`,
    };
  }

  const values: number[] = [];
  for (const token of tokens) {
    if (!/^-?\d+$/.test(token)) {
      return { ok: false, error: `"${token}" is not a valid integer.` };
    }
    const parsed = Number.parseInt(token, 10);
    if (Math.abs(parsed) > 999) {
      return {
        ok: false,
        error: `Value "${token}" must be between -999 and 999.`,
      };
    }
    values.push(parsed);
  }

  let target: number | null = null;
  const trimmedTarget = (rawTarget ?? "").trim();
  if (trimmedTarget.length > 0) {
    if (!/^-?\d+$/.test(trimmedTarget)) {
      return {
        ok: false,
        error: `Search target "${trimmedTarget}" must be an integer.`,
      };
    }
    const parsedTarget = Number.parseInt(trimmedTarget, 10);
    if (Math.abs(parsedTarget) > 999) {
      return {
        ok: false,
        error: "Search target must be between -999 and 999.",
      };
    }
    target = parsedTarget;
  }

  return { ok: true, value: { values, target } };
}

function bstTraversals(root: InternalBstNode | null): {
  inorder: number[];
  preorder: number[];
  postorder: number[];
} {
  const inorder: number[] = [];
  const preorder: number[] = [];
  const postorder: number[] = [];

  function walk(node: InternalBstNode | null) {
    if (!node) return;
    preorder.push(node.value);
    walk(node.left);
    inorder.push(node.value);
    walk(node.right);
    postorder.push(node.value);
  }

  walk(root);
  return { inorder, preorder, postorder };
}

function layoutBst(
  root: InternalBstNode | null,
  visitedSet: ReadonlySet<number>,
  activeValue: number | null,
  foundValue: number | null,
  duplicateValue: number | null,
): { nodes: BstLayoutNode[]; width: number; height: number } {
  if (!root) {
    return { nodes: [], width: 520, height: 220 };
  }

  const placed: Array<{
    node: InternalBstNode;
    parentId: string | null;
    parentValue: number | null;
    side: "root" | "left" | "right";
    orderIndex: number;
    depth: number;
  }> = [];

  let orderCounter = 0;
  let maxDepth = 0;

  function assign(
    node: InternalBstNode | null,
    parentId: string | null,
    parentValue: number | null,
    side: "root" | "left" | "right",
    depth: number,
  ) {
    if (!node) return;
    maxDepth = Math.max(maxDepth, depth);
    assign(node.left, node.id, node.value, "left", depth + 1);
    placed.push({
      node,
      parentId,
      parentValue,
      side,
      orderIndex: orderCounter,
      depth,
    });
    orderCounter += 1;
    assign(node.right, node.id, node.value, "right", depth + 1);
  }

  assign(root, null, null, "root", 0);

  const xSpacing = 58;
  const ySpacing = 68;
  const padX = 48;
  const padY = 44;
  const width = Math.max(
    520,
    padX * 2 + Math.max(placed.length - 1, 0) * xSpacing,
  );
  const height = Math.max(220, padY * 2 + maxDepth * ySpacing);
  const contentW = Math.max(placed.length - 1, 0) * xSpacing;
  const startX = (width - contentW) / 2;

  const nodes: BstLayoutNode[] = placed.map((entry) => {
    let state: BstLayoutNode["state"] = "default";
    if (foundValue === entry.node.value) state = "found";
    else if (duplicateValue === entry.node.value) state = "duplicate";
    else if (activeValue === entry.node.value) state = "active";
    else if (visitedSet.has(entry.node.value)) state = "visited";

    return {
      id: entry.node.id,
      value: entry.node.value,
      x: startX + entry.orderIndex * xSpacing,
      y: padY + entry.depth * ySpacing,
      parentId: entry.parentId,
      parentValue: entry.parentValue,
      side: entry.side,
      depth: entry.depth,
      state,
    };
  });

  return { nodes, width, height };
}

export function generateBstTrace(
  values: readonly number[],
  searchTarget: number | null = null,
): BstTrace {
  let root: InternalBstNode | null = null;
  const insertedValues: number[] = [];
  const duplicateValues: number[] = [];
  const log: string[] = ["Initialized empty Binary Search Tree."];
  const steps: BstStep[] = [
    {
      index: 0,
      phase: "start",
      status: "info",
      nodes: [],
      visitedValues: [],
      activeValue: null,
      foundValue: null,
      inorder: [],
      preorder: [],
      postorder: [],
      width: 520,
      height: 220,
      headline: "Empty BST ready for insertion",
      explanation:
        "BST invariant: for every node, all keys in its left subtree are smaller and all keys in its right subtree are larger.",
      log: [...log],
    },
  ];

  for (const val of values) {
    if (!root) {
      root = { id: `n-${val}`, value: val, left: null, right: null };
      insertedValues.push(val);
      const trav = bstTraversals(root);
      const layout = layoutBst(root, new Set(), val, null, null);
      const msg = `Inserted ${val} as root.`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "insert",
        status: "active",
        nodes: layout.nodes,
        visitedValues: [],
        activeValue: val,
        foundValue: null,
        inorder: trav.inorder,
        preorder: trav.preorder,
        postorder: trav.postorder,
        width: layout.width,
        height: layout.height,
        headline: `Insert ${val} as root`,
        explanation: `Tree was empty, so ${val} becomes the root node.`,
        log: [...log],
      });
      continue;
    }

    let cursor: InternalBstNode = root;
    const path: number[] = [];
    let inserted = false;
    let isDuplicate = false;

    while (!inserted && !isDuplicate) {
      path.push(cursor.value);
      if (val === cursor.value) {
        isDuplicate = true;
      } else if (val < cursor.value) {
        if (!cursor.left) {
          cursor.left = { id: `n-${val}`, value: val, left: null, right: null };
          inserted = true;
        } else {
          cursor = cursor.left;
        }
      } else {
        if (!cursor.right) {
          cursor.right = {
            id: `n-${val}`,
            value: val,
            left: null,
            right: null,
          };
          inserted = true;
        } else {
          cursor = cursor.right;
        }
      }
    }

    const trav = bstTraversals(root);
    if (isDuplicate) {
      duplicateValues.push(val);
      const layout = layoutBst(root, new Set(path), null, null, val);
      const msg = `Skipped duplicate ${val} (already in BST).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "duplicate",
        status: "warn",
        nodes: layout.nodes,
        visitedValues: [...path],
        activeValue: val,
        foundValue: null,
        inorder: trav.inorder,
        preorder: trav.preorder,
        postorder: trav.postorder,
        width: layout.width,
        height: layout.height,
        headline: `Duplicate ${val} ignored`,
        explanation: `Followed path ${path.join(" -> ")} and found ${val} already exists. Duplicates are skipped deterministically to preserve unique keys.`,
        log: [...log],
      });
    } else {
      insertedValues.push(val);
      const layout = layoutBst(root, new Set(path), val, null, null);
      const parentVal = path[path.length - 1] ?? null;
      const sideLabel =
        parentVal !== null && val < parentVal ? "left" : "right";
      const msg = `Inserted ${val} as ${sideLabel} child of ${parentVal} (path: ${path.join(" -> ")}).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "insert",
        status: "active",
        nodes: layout.nodes,
        visitedValues: [...path],
        activeValue: val,
        foundValue: null,
        inorder: trav.inorder,
        preorder: trav.preorder,
        postorder: trav.postorder,
        width: layout.width,
        height: layout.height,
        headline: `Insert ${val} (${sideLabel} of ${parentVal})`,
        explanation: `Traversed ${path.join(" -> ")} comparing ${val} at each node until attaching to ${parentVal}'s ${sideLabel} pointer.`,
        log: [...log],
      });
    }
  }

  let found: boolean | null = null;
  if (searchTarget !== null && root) {
    let cursor: InternalBstNode | null = root;
    const visited: number[] = [];
    found = false;

    while (cursor) {
      visited.push(cursor.value);
      const trav = bstTraversals(root);
      if (searchTarget === cursor.value) {
        found = true;
        const layout = layoutBst(
          root,
          new Set(visited),
          null,
          cursor.value,
          null,
        );
        const msg = `Search found ${searchTarget} after checking [${visited.join(" -> ")}].`;
        log.push(msg);
        steps.push({
          index: steps.length,
          phase: "search-found",
          status: "ok",
          nodes: layout.nodes,
          visitedValues: [...visited],
          activeValue: cursor.value,
          foundValue: cursor.value,
          inorder: trav.inorder,
          preorder: trav.preorder,
          postorder: trav.postorder,
          width: layout.width,
          height: layout.height,
          headline: `Found target ${searchTarget}`,
          explanation: `Matched ${searchTarget} in ${visited.length} comparison${visited.length === 1 ? "" : "s"} along path ${visited.join(" -> ")}.`,
          log: [...log],
        });
        break;
      }

      const direction = searchTarget < cursor.value ? "left" : "right";
      const layout = layoutBst(
        root,
        new Set(visited),
        cursor.value,
        null,
        null,
      );
      const msg = `Search: visited ${cursor.value}, go ${direction} for ${searchTarget}.`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "search-visit",
        status: "active",
        nodes: layout.nodes,
        visitedValues: [...visited],
        activeValue: cursor.value,
        foundValue: null,
        inorder: trav.inorder,
        preorder: trav.preorder,
        postorder: trav.postorder,
        width: layout.width,
        height: layout.height,
        headline: `Compare ${searchTarget} with ${cursor.value} -> go ${direction}`,
        explanation: `${searchTarget} is ${searchTarget < cursor.value ? "smaller" : "larger"} than ${cursor.value}, so prune the ${direction === "left" ? "right" : "left"} subtree.`,
        log: [...log],
      });

      cursor = searchTarget < cursor.value ? cursor.left : cursor.right;
    }

    if (!found) {
      const trav = bstTraversals(root);
      const layout = layoutBst(root, new Set(visited), null, null, null);
      const msg = `Search missed: ${searchTarget} is not in the BST (path: ${visited.join(" -> ")}).`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "search-not-found",
        status: "warn",
        nodes: layout.nodes,
        visitedValues: [...visited],
        activeValue: null,
        foundValue: null,
        inorder: trav.inorder,
        preorder: trav.preorder,
        postorder: trav.postorder,
        width: layout.width,
        height: layout.height,
        headline: `Target ${searchTarget} not found`,
        explanation: `Reached a null pointer after ${visited.length} comparison${visited.length === 1 ? "" : "s"} (${visited.join(" -> ")}), proving ${searchTarget} is absent.`,
        log: [...log],
      });
    }
  }

  const finalTrav = bstTraversals(root);
  const finalLayout = layoutBst(
    root,
    new Set(),
    null,
    found && searchTarget !== null ? searchTarget : null,
    null,
  );
  const summaryMsg = `Traversals ready — inorder: [${finalTrav.inorder.join(", ")}].`;
  log.push(summaryMsg);
  steps.push({
    index: steps.length,
    phase: "summary",
    status: "ok",
    nodes: finalLayout.nodes,
    visitedValues: [],
    activeValue: null,
    foundValue: found && searchTarget !== null ? searchTarget : null,
    inorder: finalTrav.inorder,
    preorder: finalTrav.preorder,
    postorder: finalTrav.postorder,
    width: finalLayout.width,
    height: finalLayout.height,
    headline: `BST complete (${insertedValues.length} node${insertedValues.length === 1 ? "" : "s"})`,
    explanation: `Inorder traversal always yields ascending keys: [${finalTrav.inorder.join(", ")}].`,
    log: [...log],
  });

  return {
    kind: "bst",
    insertedValues,
    duplicateValues,
    searchTarget,
    found,
    steps,
  };
}

// ---------------------------------------------------------------------------
// 4. Dijkstra's Shortest Path
// ---------------------------------------------------------------------------

export interface GraphEdgeInput {
  id: string;
  from: string;
  to: string;
  weight: number;
  directed: boolean;
  raw: string;
}

export interface GraphNodeLayout {
  id: string;
  x: number;
  y: number;
  distance: number | null;
  previous: string | null;
  visited: boolean;
  active: boolean;
}

export interface GraphEdgeLayout {
  id: string;
  from: string;
  to: string;
  weight: number;
  directed: boolean;
  state: "default" | "relaxed" | "tree" | "ignored-negative";
}

export interface DijkstraQueueEntry {
  node: string;
  distance: number;
}

export interface DijkstraStep {
  index: number;
  phase: "start" | "warning" | "pop" | "relax" | "skip" | "done";
  status: StepStatus;
  activeNode: string | null;
  activeEdgeId: string | null;
  visited: string[];
  distances: Record<string, number | null>;
  previous: Record<string, string | null>;
  priorityQueue: DijkstraQueueEntry[];
  relaxedEdgeIds: string[];
  treeEdgeIds: string[];
  nodes: GraphNodeLayout[];
  edges: GraphEdgeLayout[];
  width: number;
  height: number;
  unreachableNodes: string[];
  headline: string;
  explanation: string;
  log: string[];
}

export interface DijkstraTrace {
  kind: "dijkstra";
  startNode: string;
  warnings: string[];
  ignoredEdges: string[];
  unreachableNodes: string[];
  finalDistances: Record<string, number | null>;
  steps: DijkstraStep[];
}

export interface ParsedGraph {
  nodes: string[];
  edges: GraphEdgeInput[];
  startNode: string;
}

export function parseDijkstraInput(
  rawEdges: string,
  rawStart?: string,
): ParseResult<ParsedGraph> {
  const entries = splitEntries(rawEdges);
  if (entries.length === 0) {
    return {
      ok: false,
      error:
        "Enter at least one weighted edge (for example: A-B:4, A-C:2, C-B:1).",
    };
  }
  if (entries.length > MAX_GRAPH_EDGES) {
    return {
      ok: false,
      error: `Keep the graph to at most ${MAX_GRAPH_EDGES} edges for legible rendering.`,
    };
  }

  const nodeSet = new Set<string>();
  const edges: GraphEdgeInput[] = [];
  const edgePattern =
    /^([A-Za-z0-9_]{1,4})\s*(->|-)\s*([A-Za-z0-9_]{1,4})\s*[:=,\s]\s*(-?\d+(?:\.\d+)?)$/;

  entries.forEach((entry, idx) => {
    const match = edgePattern.exec(entry);
    if (!match) {
      return;
    }
    const from = (match[1] ?? "").toUpperCase();
    const arrow = match[2] ?? "-";
    const to = (match[3] ?? "").toUpperCase();
    const weight = Number.parseFloat(match[4] ?? "0");
    if (!Number.isFinite(weight) || Math.abs(weight) > 999) {
      return;
    }
    nodeSet.add(from);
    nodeSet.add(to);
    edges.push({
      id: `e-${idx}-${from}-${to}`,
      from,
      to,
      weight,
      directed: arrow === "->",
      raw: entry,
    });
  });

  if (edges.length !== entries.length) {
    const bad = entries.find((entry) => {
      const match = edgePattern.exec(entry);
      if (!match) return true;
      const w = Number.parseFloat(match[4] ?? "0");
      return !Number.isFinite(w) || Math.abs(w) > 999;
    });
    return {
      ok: false,
      error: `Invalid edge "${bad ?? entries[0]}". Use format A-B:4 (undirected) or A->B:4 (directed) with weight between -999 and 999.`,
    };
  }

  const nodes = Array.from(nodeSet).sort();
  if (nodes.length > MAX_GRAPH_NODES) {
    return {
      ok: false,
      error: `Keep the graph to at most ${MAX_GRAPH_NODES} nodes.`,
    };
  }

  const requestedStart = (rawStart ?? "").trim().toUpperCase();
  const startNode = requestedStart || (nodes[0] as string);
  if (!nodeSet.has(startNode)) {
    return {
      ok: false,
      error: `Start node "${startNode}" does not exist in the graph (${nodes.join(", ")}).`,
    };
  }

  return { ok: true, value: { nodes, edges, startNode } };
}

function buildGraphPositions(
  nodes: readonly string[],
  startNode: string,
): {
  coords: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
} {
  const width = 620;
  const height = 340;
  const cx = width / 2;
  const cy = height / 2;
  const rx = nodes.length <= 2 ? 150 : 210;
  const ry = nodes.length <= 2 ? 0 : 120;

  const ordered = [startNode, ...nodes.filter((n) => n !== startNode)];
  const coords = new Map<string, { x: number; y: number }>();

  ordered.forEach((id, idx) => {
    const angle = Math.PI + (idx * 2 * Math.PI) / ordered.length;
    coords.set(id, {
      x: Math.round(cx + rx * Math.cos(angle)),
      y: Math.round(cy + ry * Math.sin(angle)),
    });
  });

  return { coords, width, height };
}

function snapshotNodes(
  nodes: readonly string[],
  coords: ReadonlyMap<string, { x: number; y: number }>,
  distances: Record<string, number | null>,
  previous: Record<string, string | null>,
  visited: ReadonlySet<string>,
  activeNode: string | null,
): GraphNodeLayout[] {
  return nodes.map((id) => {
    const pos = coords.get(id) ?? { x: 0, y: 0 };
    return {
      id,
      x: pos.x,
      y: pos.y,
      distance: distances[id] ?? null,
      previous: previous[id] ?? null,
      visited: visited.has(id),
      active: activeNode === id,
    };
  });
}

function snapshotEdges(
  edges: readonly GraphEdgeInput[],
  ignoredIds: ReadonlySet<string>,
  treeEdgeIds: ReadonlySet<string>,
  relaxedEdgeIds: ReadonlySet<string>,
): GraphEdgeLayout[] {
  return edges.map((edge) => {
    let state: GraphEdgeLayout["state"] = "default";
    if (ignoredIds.has(edge.id)) state = "ignored-negative";
    else if (relaxedEdgeIds.has(edge.id)) state = "relaxed";
    else if (treeEdgeIds.has(edge.id)) state = "tree";

    return {
      id: edge.id,
      from: edge.from,
      to: edge.to,
      weight: edge.weight,
      directed: edge.directed,
      state,
    };
  });
}

function computeTreeEdges(
  edges: readonly GraphEdgeInput[],
  ignoredIds: ReadonlySet<string>,
  previous: Record<string, string | null>,
  distances: Record<string, number | null>,
): Set<string> {
  const tree = new Set<string>();
  for (const [node, prev] of Object.entries(previous)) {
    if (!prev) continue;
    const nodeDist = distances[node];
    const prevDist = distances[prev];
    if (
      nodeDist === null ||
      nodeDist === undefined ||
      prevDist === null ||
      prevDist === undefined
    ) {
      continue;
    }
    const matching = edges.find((edge) => {
      if (ignoredIds.has(edge.id)) return false;
      const forward = edge.from === prev && edge.to === node;
      const reverse = !edge.directed && edge.to === prev && edge.from === node;
      return (
        (forward || reverse) &&
        Math.abs(prevDist + edge.weight - nodeDist) < 1e-9
      );
    });
    if (matching) tree.add(matching.id);
  }
  return tree;
}

function sortQueue(entries: DijkstraQueueEntry[]): DijkstraQueueEntry[] {
  return [...entries].sort((a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    return a.node.localeCompare(b.node);
  });
}

export function generateDijkstraTrace(graph: ParsedGraph): DijkstraTrace {
  const { nodes, edges, startNode } = graph;
  const { coords, width, height } = buildGraphPositions(nodes, startNode);

  const distances: Record<string, number | null> = {};
  const previous: Record<string, string | null> = {};
  for (const node of nodes) {
    distances[node] = node === startNode ? 0 : null;
    previous[node] = null;
  }

  const ignoredIds = new Set<string>();
  const ignoredEdges: string[] = [];
  const warnings: string[] = [];
  const adjacency = new Map<
    string,
    Array<{ to: string; weight: number; edgeId: string }>
  >();
  for (const node of nodes) adjacency.set(node, []);

  for (const edge of edges) {
    if (edge.weight < 0) {
      ignoredIds.add(edge.id);
      ignoredEdges.push(edge.raw);
      continue;
    }
    adjacency.get(edge.from)?.push({
      to: edge.to,
      weight: edge.weight,
      edgeId: edge.id,
    });
    if (!edge.directed && edge.from !== edge.to) {
      adjacency.get(edge.to)?.push({
        to: edge.from,
        weight: edge.weight,
        edgeId: edge.id,
      });
    }
  }

  const visited = new Set<string>();
  let pq: DijkstraQueueEntry[] = [{ node: startNode, distance: 0 }];
  const log: string[] = [
    `Initialized distances from start node ${startNode} (d[${startNode}] = 0, others = ∞).`,
  ];

  const steps: DijkstraStep[] = [
    {
      index: 0,
      phase: "start",
      status: "info",
      activeNode: startNode,
      activeEdgeId: null,
      visited: [],
      distances: { ...distances },
      previous: { ...previous },
      priorityQueue: [...pq],
      relaxedEdgeIds: [],
      treeEdgeIds: [],
      nodes: snapshotNodes(
        nodes,
        coords,
        distances,
        previous,
        visited,
        startNode,
      ),
      edges: snapshotEdges(edges, ignoredIds, new Set(), new Set()),
      width,
      height,
      unreachableNodes: nodes.filter((n) => n !== startNode),
      headline: `Start Dijkstra from ${startNode}`,
      explanation: `Set d[${startNode}] = 0 and all other distances to ∞. Priority queue begins with [(${startNode}, 0)].`,
      log: [...log],
    },
  ];

  if (ignoredEdges.length > 0) {
    const warning = `Ignored negative-weight edge${ignoredEdges.length === 1 ? "" : "s"} (${ignoredEdges.join(", ")}) because Dijkstra requires non-negative weights. Use Bellman-Ford for negative edges.`;
    warnings.push(warning);
    log.push(`Warning: ${warning}`);
    steps.push({
      index: steps.length,
      phase: "warning",
      status: "warn",
      activeNode: null,
      activeEdgeId: null,
      visited: [],
      distances: { ...distances },
      previous: { ...previous },
      priorityQueue: [...pq],
      relaxedEdgeIds: [],
      treeEdgeIds: [],
      nodes: snapshotNodes(nodes, coords, distances, previous, visited, null),
      edges: snapshotEdges(edges, ignoredIds, new Set(), new Set()),
      width,
      height,
      unreachableNodes: nodes.filter((n) => n !== startNode),
      headline: `Negative-weight edge${ignoredEdges.length === 1 ? "" : "s"} safely ignored`,
      explanation: warning,
      log: [...log],
    });
  }

  while (pq.length > 0) {
    pq = sortQueue(pq);
    const current = pq.shift() as DijkstraQueueEntry;
    const treeSet = computeTreeEdges(edges, ignoredIds, previous, distances);

    if (visited.has(current.node)) {
      const msg = `Skipped stale queue entry (${current.node}, ${current.distance}); already finalized.`;
      log.push(msg);
      steps.push({
        index: steps.length,
        phase: "skip",
        status: "info",
        activeNode: current.node,
        activeEdgeId: null,
        visited: Array.from(visited),
        distances: { ...distances },
        previous: { ...previous },
        priorityQueue: [...pq],
        relaxedEdgeIds: [],
        treeEdgeIds: Array.from(treeSet),
        nodes: snapshotNodes(
          nodes,
          coords,
          distances,
          previous,
          visited,
          current.node,
        ),
        edges: snapshotEdges(edges, ignoredIds, treeSet, new Set()),
        width,
        height,
        unreachableNodes: nodes.filter((n) => distances[n] === null),
        headline: `Skip stale entry (${current.node}, ${current.distance})`,
        explanation: `Node ${current.node} was already settled with shorter distance ${distances[current.node]}.`,
        log: [...log],
      });
      continue;
    }

    visited.add(current.node);
    const popMsg = `Popped min node ${current.node} with finalized distance ${current.distance}.`;
    log.push(popMsg);
    steps.push({
      index: steps.length,
      phase: "pop",
      status: "active",
      activeNode: current.node,
      activeEdgeId: null,
      visited: Array.from(visited),
      distances: { ...distances },
      previous: { ...previous },
      priorityQueue: [...pq],
      relaxedEdgeIds: [],
      treeEdgeIds: Array.from(treeSet),
      nodes: snapshotNodes(
        nodes,
        coords,
        distances,
        previous,
        visited,
        current.node,
      ),
      edges: snapshotEdges(edges, ignoredIds, treeSet, new Set()),
      width,
      height,
      unreachableNodes: nodes.filter((n) => distances[n] === null),
      headline: `Finalize ${current.node} at distance ${current.distance}`,
      explanation: `Extracted (${current.node}, ${current.distance}) from the min-priority queue; with non-negative weights, no future path can beat ${current.distance}.`,
      log: [...log],
    });

    const neighbors = adjacency.get(current.node) ?? [];
    for (const neighbor of neighbors) {
      if (visited.has(neighbor.to)) continue;
      const candidate = Number((current.distance + neighbor.weight).toFixed(4));
      const existing = distances[neighbor.to] ?? null;

      if (existing === null || candidate < existing) {
        const oldLabel = existing === null ? "∞" : String(existing);
        distances[neighbor.to] = candidate;
        previous[neighbor.to] = current.node;
        pq.push({ node: neighbor.to, distance: candidate });
        pq = sortQueue(pq);
        const relaxedSet = new Set([neighbor.edgeId]);
        const updatedTree = computeTreeEdges(
          edges,
          ignoredIds,
          previous,
          distances,
        );
        const msg = `Relaxed ${current.node} -> ${neighbor.to} (w=${neighbor.weight}): ${oldLabel} -> ${candidate}.`;
        log.push(msg);
        steps.push({
          index: steps.length,
          phase: "relax",
          status: "ok",
          activeNode: current.node,
          activeEdgeId: neighbor.edgeId,
          visited: Array.from(visited),
          distances: { ...distances },
          previous: { ...previous },
          priorityQueue: [...pq],
          relaxedEdgeIds: [neighbor.edgeId],
          treeEdgeIds: Array.from(updatedTree),
          nodes: snapshotNodes(
            nodes,
            coords,
            distances,
            previous,
            visited,
            current.node,
          ),
          edges: snapshotEdges(edges, ignoredIds, updatedTree, relaxedSet),
          width,
          height,
          unreachableNodes: nodes.filter((n) => distances[n] === null),
          headline: `Relax edge ${current.node}-${neighbor.to}: ${oldLabel} → ${candidate}`,
          explanation: `d[${current.node}] (${current.distance}) + ${neighbor.weight} = ${candidate} improves on ${oldLabel}. Pushed (${neighbor.to}, ${candidate}) into priority queue.`,
          log: [...log],
        });
      }
    }
  }

  const unreachableNodes = nodes.filter((n) => distances[n] === null);
  const finalTree = computeTreeEdges(edges, ignoredIds, previous, distances);
  const doneMsg =
    unreachableNodes.length > 0
      ? `Complete. Unreachable node(s): ${unreachableNodes.join(", ")}.`
      : `Complete. All ${nodes.length} nodes reached from ${startNode}.`;
  log.push(doneMsg);

  steps.push({
    index: steps.length,
    phase: "done",
    status: unreachableNodes.length > 0 || warnings.length > 0 ? "warn" : "ok",
    activeNode: null,
    activeEdgeId: null,
    visited: Array.from(visited),
    distances: { ...distances },
    previous: { ...previous },
    priorityQueue: [],
    relaxedEdgeIds: [],
    treeEdgeIds: Array.from(finalTree),
    nodes: snapshotNodes(nodes, coords, distances, previous, visited, null),
    edges: snapshotEdges(edges, ignoredIds, finalTree, new Set()),
    width,
    height,
    unreachableNodes,
    headline:
      unreachableNodes.length > 0
        ? `Done — ${unreachableNodes.length} unreachable node${unreachableNodes.length === 1 ? "" : "s"}`
        : "Shortest paths finalized",
    explanation:
      unreachableNodes.length > 0
        ? `Queue exhausted. Unreachable from ${startNode}: ${unreachableNodes.join(", ")} (distance remains ∞).`
        : `Queue exhausted. Every shortest distance from ${startNode} is settled.`,
    log: [...log],
  });

  return {
    kind: "dijkstra",
    startNode,
    warnings,
    ignoredEdges,
    unreachableNodes,
    finalDistances: { ...distances },
    steps,
  };
}
