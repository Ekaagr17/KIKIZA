import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PROCESSES, simulateCpuScheduling } from "./cpu-scheduling.ts";
import { evaluateCircuit } from "./logic-gates.ts";
import {
  calculateIpv4Subnet,
  generateGoBackNTrace,
  generateTcpTrace,
} from "./networking.ts";
import { evaluateNeuron, stepGradientDescent } from "./neural-net.ts";
import {
  computeDistributionBars,
  computeEulerOde,
  computeRegressionFit,
  computeRiemannIntegral,
  runMonteCarloPi,
} from "./math-plots.ts";
import { executeSqlJoin, traceBTreeLookup } from "./database-relational.ts";
import {
  computeGreedyColoring,
  evalBoolOp,
  runDfaTrace,
} from "./automata-compiler.ts";
import {
  caesarTransform,
  computeDemoRsa,
  computeDiffieHellman,
  fnv1aHex32,
  hashBitDiff,
} from "./crypto-security.ts";
import {
  computeCriticalPathDuration,
  computeLamportTimeline,
  createInitialRaftCluster,
  electNextRaftLeader,
  hashToRingAngle,
  INITIAL_KANBAN,
  resolveRingOwner,
} from "./distributed-systems.ts";
import {
  generateArrayOpsTrace,
  generateArrayReverseTrace,
  generateBinaryPtrTrace,
  generateLinearScanTrace,
  generateTwoSumWindowTrace,
} from "./array-pointer.ts";
import {
  generateDpTrace,
  generateKnapsackDpTrace,
  generateLcsDpTrace,
} from "./dynamic-programming.ts";
import {
  DEFAULT_CONCEPT_FLOW,
  getConceptFlowInputSummary,
} from "./concept-flow.ts";
import {
  generateCacheTrace,
  generatePipelineTrace,
  getArchInputSummary,
} from "./architecture-pipeline.ts";
import {
  generateGraphAlgoTrace,
  getGraphInputSummary,
  GRAPH_DEFAULT_PRESETS,
} from "./graph-algorithms.ts";
import { generateOopRuntimeTrace, getOopInputSummary } from "./oop-runtime.ts";
import {
  generateOsConcurrencyTrace,
  getOsConcurrencyInputSummary,
} from "./os-concurrency.ts";
import { resolveVisualizersForTopic, SIMULATOR_CATALOG } from "./registry.ts";
import {
  ALL_KIKIZA_V6_TOPIC_SLUGS,
  TOPIC_BLUEPRINTS,
} from "./topic-blueprints.ts";
import {
  generateBacktrackingTrace,
  generateBranchAndBoundTrace,
  generateBstBuildTrace,
} from "./tree-backtracking.ts";
import {
  generateSortTrace,
  parseSortArrayInput,
  type SortAlgorithm,
} from "./sorting.ts";

describe("sorting simulation engine", () => {
  it("parses valid arrays and rejects invalid input", () => {
    assert.deepEqual(parseSortArrayInput("5, 1, 9, -2"), {
      ok: true,
      values: [5, 1, 9, -2],
    });
    assert.equal(parseSortArrayInput("onlyone").ok, false);
    assert.equal(parseSortArrayInput("1, abc, 3").ok, false);
  });

  it("sorts identically across all 5 algorithms", () => {
    const algos: SortAlgorithm[] = [
      "bubble",
      "selection",
      "insertion",
      "merge",
      "quick",
    ];
    for (const algo of algos) {
      const trace = generateSortTrace(algo, [14, 3, 27, 9, 1, 14]);
      const finalArr = trace.steps[trace.steps.length - 1]!.array;
      assert.deepEqual(finalArr, [1, 3, 9, 14, 14, 27], algo);
    }
  });
});

describe("CPU scheduling simulation engine", () => {
  it("computes valid FCFS, SJF, RR, and Priority schedules", () => {
    const fcfs = simulateCpuScheduling("fcfs", DEFAULT_PROCESSES);
    assert.equal(fcfs.metrics.length, 4);
    assert.ok(fcfs.avgTurnaround >= fcfs.avgWaiting);

    const sjf = simulateCpuScheduling("sjf", DEFAULT_PROCESSES);
    assert.equal(
      sjf.gantt.reduce((s, g) => s + (g.end - g.start), 0),
      16,
    );

    const rr = simulateCpuScheduling("rr", DEFAULT_PROCESSES, 2);
    assert.ok(rr.gantt.length > 4);
    assert.equal(
      rr.metrics.every((m) => m.waiting >= 0),
      true,
    );

    const prio = simulateCpuScheduling("priority", DEFAULT_PROCESSES);
    assert.equal(prio.metrics.length, 4);
  });
});

describe("networking simulation engine", () => {
  it("generates TCP handshake with and without dropped packet", () => {
    const clean = generateTcpTrace(false);
    assert.equal(
      clean.some((s) => s.dropped),
      false,
    );
    const drop = generateTcpTrace(true);
    assert.equal(
      drop.some((s) => s.dropped),
      true,
    );
    assert.equal(
      drop.some((s) => s.retransmit),
      true,
    );
  });

  it("generates Go-Back-N retransmission and valid IPv4 subnetting", () => {
    const gbn = generateGoBackNTrace(3, 1);
    assert.equal(
      gbn.some((s) => s.dropped),
      true,
    );
    assert.equal(
      gbn.some((s) => s.retransmit),
      true,
    );

    const sub = calculateIpv4Subnet("192.168.10.42/24");
    assert.equal(sub.ok, true);
    assert.equal(sub.network, "192.168.10.0");
    assert.equal(sub.broadcast, "192.168.10.255");
    assert.equal(sub.usableHosts, 254);
    assert.equal(calculateIpv4Subnet("bad/cidr").ok, false);
  });
});

describe("neural perceptron engine", () => {
  it("reduces loss after a gradient descent update", () => {
    const initial = {
      x1: 1.0,
      x2: 0.5,
      w1: 0.2,
      w2: -0.3,
      b: 0.0,
      target: 1.0,
      learningRate: 0.5,
      activation: "sigmoid" as const,
    };
    const before = evaluateNeuron(initial);
    const afterState = stepGradientDescent(initial);
    const after = evaluateNeuron(afterState);
    assert.ok(after.loss < before.loss);
  });
});

describe("digital logic circuits engine", () => {
  it("evaluates half adder, full adder, SR flip-flop, and 4:1 MUX", () => {
    assert.deepEqual(evaluateCircuit("half-adder", [1, 1]).outputs, [0, 1]);
    assert.deepEqual(evaluateCircuit("full-adder", [1, 1, 1]).outputs, [1, 1]);
    assert.deepEqual(
      evaluateCircuit("sr-flip-flop", [1, 0], 0).outputs,
      [1, 0],
    );
    assert.deepEqual(evaluateCircuit("sr-flip-flop", [1, 1], 0).outputs, [
      "X",
      "X",
    ]);
    assert.deepEqual(
      evaluateCircuit("mux-4to1", [1, 0, 0, 0, 1, 0]).outputs,
      [1],
    );
  });
});

describe("visualizer registry resolver", () => {
  it("resolves exact slugs, simulation_ref, and domain keywords", () => {
    assert.deepEqual(resolveVisualizersForTopic({ slug: "binary-search" }), [
      "binary-search",
    ]);
    assert.deepEqual(
      resolveVisualizersForTopic({
        slug: "cpu-rr-demo",
        subjectTitle: "Operating Systems",
      }),
      ["cpu-scheduling"],
    );
    assert.deepEqual(
      resolveVisualizersForTopic({
        slug: "tcp-basics",
        unitTitle: "Computer Networks",
      }),
      ["networking"],
    );
    assert.deepEqual(
      resolveVisualizersForTopic({
        slug: "intro-perceptron",
        title: "Perceptron & Gradient Descent",
      }),
      ["neural-net"],
    );
    assert.deepEqual(
      resolveVisualizersForTopic({
        slug: "adders-lab",
        title: "Full Adder & Multiplexer",
      }),
      ["logic-gates"],
    );
    assert.deepEqual(
      resolveVisualizersForTopic({ slug: "v62-interactive-lab" }),
      [],
    );
  });

  it("covers all 22+ technical subjects in kikiza_v6 with >= 1 interactive visualizer", () => {
    assert.equal(SIMULATOR_CATALOG.length, 26);
    const twentyTwoSubjects = [
      ["cseg1027-u1", "Problem Solving"],
      ["cseg1041-u4", "Programming in C"],
      ["math1059-u1", "Advanced Engineering Mathematics - 1"],
      ["cseg1021-u2", "Python Programming"],
      ["cseg1043-u4", "Data Structures and Algorithms"],
      ["math1065-u5", "Advanced Engineering Mathematics - 2"],
      ["cseg1032-u6", "Computer Organization and Architecture"],
      ["cseg2060-u2", "Operating Systems"],
      ["cseg2080-u5", "Data Communication and Networks"],
      ["cseg1044-u2", "Object Oriented Programming"],
      ["cseg2006-u2", "Discrete Mathematical Structures"],
      ["cseg2072-u3", "Database Management Systems"],
      ["cseg3040-u3", "Cryptography and Network Security"],
      ["cseg3055-u1", "Formal Languages and Automata Theory"],
      ["cseg3056-u5", "Probability, Entropy, and MC Simulation"],
      ["cseg2064-u2", "Software Engineering"],
      ["cseg3015-u2", "Compiler Design"],
      ["cseg3057-u4", "Statistics and Data Analysis"],
      ["csds4004p-u3", "Generative Artificial Intelligence"],
      ["cseg4042-u4", "Distributed Systems"],
      ["csmc4009-u3", "Mobile Computing"],
      ["cseg4038-u3", "IT Ethical Practices"],
    ] as const;

    for (const [slug, subjectTitle] of twentyTwoSubjects) {
      const resolved = resolveVisualizersForTopic({ slug, subjectTitle });
      assert.ok(
        resolved.length >= 1,
        `Expected visualizer for ${slug} (${subjectTitle})`,
      );
    }
  });
});

describe("five Sprint 3B simulation engines", () => {
  it("computes calculus integral, ODE curve, distributions, Monte Carlo pi, and regression", () => {
    const r = computeRiemannIntegral("quad", 0, 2, 40);
    assert.ok(Math.abs(r.area - 2 / 3) < 0.05);
    assert.ok(computeEulerOde(0.8, 0.1).length > 10);
    assert.ok(computeDistributionBars("normal", 0, 1).length > 5);
    const mc = runMonteCarloPi(200, 42);
    assert.ok(mc.estimate > 2.5 && mc.estimate < 3.8);
    const fit = computeRegressionFit(0.5, 0.5);
    assert.ok(fit.mse > 0);
  });

  it("executes SQL joins and B+ tree lookup accurately", () => {
    assert.equal(executeSqlJoin("INNER", 0).length, 3);
    assert.equal(executeSqlJoin("LEFT", 0).length, 5);
    assert.equal(executeSqlJoin("RIGHT", 0).length, 4);
    assert.equal(traceBTreeLookup(37).found, true);
    assert.equal(traceBTreeLookup(60).found, false);
  });

  it("traces DFA acceptance, boolean logic, and valid graph coloring", () => {
    const acc = runDfaTrace("ends-01", "1001");
    assert.equal(acc[acc.length - 1]?.accepted, true);
    const rej = runDfaTrace("ends-01", "1010");
    assert.equal(rej[rej.length - 1]?.accepted, false);
    assert.equal(evalBoolOp("IMPLIES", true, false), false);
    assert.equal(computeGreedyColoring(5).length, 5);
  });

  it("runs Caesar, Diffie-Hellman, RSA round-trip, and hash avalanche", () => {
    assert.equal(caesarTransform("ABC", 3), "DEF");
    const dh = computeDiffieHellman(23, 5, 6, 15);
    assert.equal(dh.matched, true);
    const rsa = computeDemoRsa(42);
    assert.equal(rsa.decrypted, 42);
    assert.ok(hashBitDiff(fnv1aHex32("kikiza"), fnv1aHex32("praxit")) > 0);
  });

  it("runs Raft election, Lamport clocks, consistent hashing, and critical path", () => {
    const next = electNextRaftLeader(createInitialRaftCluster());
    assert.equal(next.filter((n) => n.role === "leader").length, 1);
    assert.equal(computeLamportTimeline().length, 6);
    const owner = resolveRingOwner(hashToRingAngle("k1"), [
      { id: "A", angle: 40 },
      { id: "B", angle: 220 },
    ]);
    assert.ok(owner === "A" || owner === "B");
    assert.equal(computeCriticalPathDuration(INITIAL_KANBAN), 9);
  });
});

describe("array-pointer simulation engine", () => {
  it("traces array-reverse swaps to exact reversed result", () => {
    const steps = generateArrayReverseTrace([10, 20, 30, 40, 50]);
    assert.deepEqual(steps[steps.length - 1]?.arr, [50, 40, 30, 20, 10]);
  });

  it("traces array-ops insert, delete, and traverse", () => {
    const ins = generateArrayOpsTrace([10, 20, 30], "insert", 1, 99);
    assert.deepEqual(ins[ins.length - 1]?.arr, [10, 99, 20, 30]);
    const del = generateArrayOpsTrace([10, 20, 30], "delete", 1, 0);
    assert.deepEqual(del[del.length - 1]?.arr, [10, 30]);
    const tr = generateArrayOpsTrace([4, 19, 7], "traverse", 0, 0);
    assert.equal(tr[tr.length - 1]?.foundIndex, 1);
  });

  it("traces linear-search, binary-search, and two-sum-window", () => {
    const lin = generateLinearScanTrace([14, 7, 29], 29);
    assert.equal(lin[lin.length - 1]?.foundIndex, 2);
    const bin = generateBinaryPtrTrace([4, 9, 13, 18, 25], 18);
    assert.equal(bin[bin.length - 1]?.foundIndex, 3);
    const ts = generateTwoSumWindowTrace([2, 5, 7, 11], 12);
    assert.ok(ts[ts.length - 1]?.foundIndex !== undefined);
  });
});

describe("273-topic bespoke blueprint & inputSummary coverage", () => {
  it("defines non-empty TopicBlueprints, inputSummary, and valid simulator IDs for all 273 kikiza_v6 root topics", () => {
    const validIds = new Set(SIMULATOR_CATALOG.map((item) => item.id));
    assert.equal(ALL_KIKIZA_V6_TOPIC_SLUGS.length, 273);
    assert.equal(Object.keys(TOPIC_BLUEPRINTS).length, 273);
    for (const slug of ALL_KIKIZA_V6_TOPIC_SLUGS) {
      const entry = TOPIC_BLUEPRINTS[slug];
      assert.ok(entry, `Missing blueprint for ${slug}`);
      assert.ok(validIds.has(entry.simulatorId), `Invalid sim for ${slug}`);
      assert.ok(entry.headline.trim().length > 0, `Empty headline for ${slug}`);
      assert.ok(
        entry.operationSummary.trim().length > 0,
        `Empty operationSummary for ${slug}`,
      );
      assert.ok(
        entry.inputSummary.length > 0,
        `Empty inputSummary for ${slug}`,
      );
      if (entry.simulatorId === "concept-flow") {
        assert.ok(entry.conceptFlow, `Missing conceptFlow spec for ${slug}`);
        assert.ok(
          entry.conceptFlow.steps.length >= 3,
          `Too few conceptFlow steps for ${slug}`,
        );
      }
    }
  });
});

describe("Sprint 9B dedicated domain engines", () => {
  it("steps graph-algorithms across BFS, DFS, Dijkstra, Kruskal MST, and Topo Sort with input pills", () => {
    for (const mode of [
      "bfs",
      "dfs",
      "dijkstra",
      "mst-kruskal",
      "toposort",
    ] as const) {
      const steps = generateGraphAlgoTrace(mode);
      assert.ok(steps.length >= 3, `Expected steps for ${mode}`);
      const pills = getGraphInputSummary(mode, GRAPH_DEFAULT_PRESETS[mode]);
      assert.ok(pills.length >= 2, `Expected input pills for ${mode}`);
    }
  });

  it("steps os-concurrency across IPC race, producer-consumer, and Banker's algorithm", () => {
    for (const mode of ["ipc-race", "producer-consumer", "bankers"] as const) {
      const steps = generateOsConcurrencyTrace(mode, 4);
      assert.ok(steps.length >= 4, `Expected steps for ${mode}`);
      assert.ok(getOsConcurrencyInputSummary(mode, 4).length >= 2);
    }
  });

  it("steps architecture-pipeline across pipeline stalls, cache mapping, and memory hierarchy", () => {
    const fwd = generatePipelineTrace(true);
    const noFwd = generatePipelineTrace(false);
    assert.ok(noFwd.length >= fwd.length);
    const cache = generateCacheTrace(4);
    assert.ok(cache.some((s) => s.hit) && cache.some((s) => !s.hit));
    assert.ok(getArchInputSummary("pipeline-5", true).length >= 2);
    assert.ok(getArchInputSummary("cache-mapping", true, 4).length >= 2);
  });

  it("steps oop-runtime and concept-flow with non-empty inputSummary", () => {
    for (const mode of [
      "vtable-dispatch",
      "thread-lifecycle",
      "exception-unwind",
    ] as const) {
      assert.ok(generateOopRuntimeTrace(mode).length >= 3);
      assert.ok(getOopInputSummary(mode).length >= 2);
    }
    assert.ok(DEFAULT_CONCEPT_FLOW.steps.length >= 3);
    assert.ok(getConceptFlowInputSummary(DEFAULT_CONCEPT_FLOW).length >= 2);
  });
});

describe("generative tree, backtracking, branch-and-bound, and DP engines", () => {
  it("generates BST nodes top-down with activeCodeLine", () => {
    const steps = generateBstBuildTrace([50, 30, 70]);
    assert.equal(steps[0]?.nodes.length, 0);
    assert.ok(steps[steps.length - 1]!.nodes.length === 3);
    assert.ok(steps.every((s) => s.activeCodeLine >= 1));
  });

  it("prunes dead-end branches in backtracking and branch-and-bound", () => {
    const bt = generateBacktrackingTrace();
    assert.ok(bt.some((s) => s.nodes.some((n) => n.state === "pruned")));
    assert.ok(bt.some((s) => s.nodes.some((n) => n.state === "solution")));
    const bb = generateBranchAndBoundTrace();
    assert.ok(bb.some((s) => s.nodes.some((n) => n.state === "pruned")));
    assert.ok(bb.every((s) => Boolean(s.bestSummary)));
  });

  it("fills 2D DP tables cell-by-cell with parent dependency highlights", () => {
    const ks = generateKnapsackDpTrace();
    assert.ok(ks.some((s) => s.parentCells.length === 2));
    assert.ok(ks[ks.length - 1]!.tracebackCells.length > 0);
    const lcs = generateLcsDpTrace();
    assert.ok(lcs.some((s) => s.parentCells.length >= 1));
    assert.equal(generateDpTrace("lcs").length, lcs.length);
  });
});
