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
import { resolveVisualizersForTopic } from "./registry.ts";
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
});
