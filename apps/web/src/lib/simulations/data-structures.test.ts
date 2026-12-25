import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateBstTrace,
  generateDijkstraTrace,
  generateQueueTrace,
  generateStackTrace,
  parseBstInput,
  parseDijkstraInput,
  parseQueueOps,
  parseStackOps,
} from "./data-structures.ts";

describe("Stack engine", () => {
  it("parses and executes push, pop, and peek in LIFO order", () => {
    const parsed = parseStackOps("push 10, push 25, pop, push 40, peek");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateStackTrace(parsed.value);
    assert.equal(trace.kind, "stack");
    assert.equal(trace.steps.length, 6);

    const afterPop = trace.steps[3];
    assert.equal(afterPop?.lastOutput, "25");
    assert.deepEqual(afterPop?.items, ["10"]);
    assert.equal(afterPop?.topIndex, 0);

    const afterPeek = trace.steps[5];
    assert.equal(afterPeek?.lastOutput, "40");
    assert.deepEqual(afterPeek?.items, ["10", "40"]);
    assert.equal(afterPeek?.topIndex, 1);
  });

  it("handles pop and peek underflow cleanly without halting subsequent ops", () => {
    const parsed = parseStackOps("pop, peek, push X, pop");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateStackTrace(parsed.value);
    assert.equal(trace.steps[1]?.underflow, true);
    assert.equal(trace.steps[1]?.status, "warn");
    assert.equal(trace.steps[1]?.lastOutput, null);
    assert.equal(trace.steps[2]?.underflow, true);
    assert.deepEqual(trace.steps[3]?.items, ["X"]);
    assert.equal(trace.steps[4]?.lastOutput, "X");
    assert.equal(trace.steps[4]?.topIndex, -1);
  });

  it("handles overflow cleanly and validates bad input", () => {
    const parsed = parseStackOps("push 1, push 2, push 3");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateStackTrace(parsed.value, 2);
    assert.equal(trace.steps[3]?.overflow, true);
    assert.deepEqual(trace.steps[3]?.items, ["1", "2"]);

    assert.equal(parseStackOps("   ").ok, false);
    assert.equal(parseStackOps("push").ok, false);
    assert.equal(parseStackOps("shift 1").ok, false);
  });
});

describe("Circular Queue engine", () => {
  it("wraps rear pointer around capacity and preserves FIFO order", () => {
    const parsed = parseQueueOps(
      "enqueue A, enqueue B, enqueue C, dequeue, enqueue D, enqueue E",
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateQueueTrace(parsed.value, 4);
    const stepAfterD = trace.steps[5];
    assert.equal(stepAfterD?.rear, 3);
    assert.equal(stepAfterD?.front, 1);
    assert.equal(stepAfterD?.wrapped, false);

    const stepAfterE = trace.steps[6];
    assert.equal(stepAfterE?.rear, 0);
    assert.equal(stepAfterE?.front, 1);
    assert.equal(stepAfterE?.wrapped, true);
    assert.deepEqual(stepAfterE?.items, ["B", "C", "D", "E"]);
    assert.equal(stepAfterE?.size, 4);
  });

  it("handles underflow, overflow, and full drain reset cleanly", () => {
    const parsed = parseQueueOps(
      "dequeue, peek, enqueue 1, enqueue 2, enqueue 3, dequeue, dequeue",
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateQueueTrace(parsed.value, 2);
    assert.equal(trace.steps[1]?.underflow, true);
    assert.equal(trace.steps[2]?.underflow, true);
    assert.equal(trace.steps[5]?.overflow, true);
    assert.equal(trace.steps[6]?.lastOutput, "1");
    assert.equal(trace.steps[7]?.lastOutput, "2");
    assert.equal(trace.steps[7]?.front, -1);
    assert.equal(trace.steps[7]?.rear, -1);
    assert.equal(trace.steps[7]?.size, 0);

    assert.equal(parseQueueOps("").ok, false);
    assert.equal(parseQueueOps("enqueue").ok, false);
    assert.equal(parseQueueOps("drop").ok, false);
  });
});

describe("Binary Search Tree engine", () => {
  it("builds layout snapshots, traversals, and finds target", () => {
    const parsed = parseBstInput("50, 30, 70, 20, 40, 60, 80", "40");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateBstTrace(parsed.value.values, parsed.value.target);
    assert.equal(trace.found, true);
    const finalStep = trace.steps.at(-1);
    assert.ok(finalStep);
    assert.deepEqual(finalStep.inorder, [20, 30, 40, 50, 60, 70, 80]);
    assert.deepEqual(finalStep.preorder, [50, 30, 20, 40, 70, 60, 80]);
    assert.deepEqual(finalStep.postorder, [20, 40, 30, 60, 80, 70, 50]);

    // Every placed node has distinct X coordinates from inorder spacing.
    const xs = new Set(finalStep.nodes.map((n) => n.x));
    assert.equal(xs.size, 7);
    const node40 = finalStep.nodes.find((n) => n.value === 40);
    assert.equal(node40?.parentValue, 30);
    assert.equal(node40?.state, "found");
  });

  it("handles missing search target and deterministic duplicate skipping", () => {
    const parsed = parseBstInput("50, 30, 50, 70, 30", "99");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateBstTrace(parsed.value.values, parsed.value.target);
    assert.equal(trace.found, false);
    assert.deepEqual(trace.insertedValues, [50, 30, 70]);
    assert.deepEqual(trace.duplicateValues, [50, 30]);
    assert.equal(
      trace.steps.some((step) => step.phase === "duplicate"),
      true,
    );
    assert.equal(
      trace.steps.some((step) => step.phase === "search-not-found"),
      true,
    );

    assert.equal(parseBstInput("   ").ok, false);
    assert.equal(parseBstInput("10, abc").ok, false);
    assert.equal(parseBstInput("10, 20", "xyz").ok, false);
  });
});

describe("Dijkstra shortest-path engine", () => {
  it("computes shortest distances and reports unreachable components", () => {
    const parsed = parseDijkstraInput(
      "A-B:4, A-C:2, C-B:1, B-D:5, C-D:8, D-E:2, F-G:3",
      "A",
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateDijkstraTrace(parsed.value);
    assert.equal(trace.warnings.length, 0);
    assert.deepEqual(trace.finalDistances, {
      A: 0,
      B: 3,
      C: 2,
      D: 8,
      E: 10,
      F: null,
      G: null,
    });
    assert.deepEqual(trace.unreachableNodes, ["F", "G"]);
    assert.equal(trace.steps.at(-1)?.phase, "done");
  });

  it("supports directed edges accurately", () => {
    const parsed = parseDijkstraInput("A->B:2, B->C:3, C->A:1", "B");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateDijkstraTrace(parsed.value);
    assert.deepEqual(trace.finalDistances, {
      A: 4,
      B: 0,
      C: 3,
    });
  });

  it("safely ignores negative weights and emits an explicit warning", () => {
    const parsed = parseDijkstraInput("A-B:4, B-C:-2, A-C:7", "A");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const trace = generateDijkstraTrace(parsed.value);
    assert.equal(trace.warnings.length, 1);
    assert.deepEqual(trace.ignoredEdges, ["B-C:-2"]);
    assert.equal(
      trace.steps.some((step) => step.phase === "warning"),
      true,
    );
    // Negative edge B-C:-2 is ignored, so shortest path A->C uses A-C:7.
    assert.deepEqual(trace.finalDistances, { A: 0, B: 4, C: 7 });

    const allNeg = parseDijkstraInput("A-B:-5", "A");
    assert.equal(allNeg.ok, true);
    if (!allNeg.ok) return;
    const allNegTrace = generateDijkstraTrace(allNeg.value);
    assert.equal(allNegTrace.finalDistances.B, null);
    assert.deepEqual(allNegTrace.unreachableNodes, ["B"]);
  });

  it("validates malformed edges and unknown start nodes", () => {
    assert.equal(parseDijkstraInput("").ok, false);
    assert.equal(parseDijkstraInput("A B C").ok, false);
    assert.equal(parseDijkstraInput("A-B:4", "Z").ok, false);
  });
});
