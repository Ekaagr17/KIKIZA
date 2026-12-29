import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  continueToBreakpoint,
  diffChangedLocals,
  diffFrameVarStates,
  formatTraceValueSummary,
  parseExecutionTrace,
  resolvePointerTarget,
  stepBackward,
  stepForward,
  stepInto,
  stepOut,
  stepOver,
} from "./trace-replay.ts";
import { LANGUAGE_STARTERS } from "./praxis-live-starter.ts";

const SAMPLE_TRACE = {
  trace_schema_version: 1,
  language: "python",
  status: "succeeded",
  truncated: false,
  truncation_reason: null,
  step_count: 5,
  error: null,
  steps: [
    {
      index: 0,
      event: "line",
      line: 1,
      depth: 1,
      frames: [{ name: "<module>", line: 1, locals: {} }],
      heap: {},
      stdout_delta: "",
    },
    {
      index: 1,
      event: "call",
      line: 2,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 4,
          locals: { a: { kind: "ref", id: "obj_1" } },
        },
        { name: "helper", line: 2, locals: { x: { kind: "int", value: 3 } } },
      ],
      heap: {
        obj_1: {
          kind: "list",
          length: 2,
          items: [
            { kind: "int", value: 3 },
            { kind: "ref", id: "obj_1" },
          ],
          truncated: false,
        },
      },
      stdout_delta: "",
    },
    {
      index: 2,
      event: "line",
      line: 3,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 4,
          locals: { a: { kind: "ref", id: "obj_1" } },
        },
        { name: "helper", line: 3, locals: { x: { kind: "int", value: 6 } } },
      ],
      heap: {
        obj_1: {
          kind: "list",
          length: 2,
          items: [
            { kind: "int", value: 3 },
            { kind: "ref", id: "obj_1" },
          ],
          truncated: false,
        },
      },
      stdout_delta: "hi\n",
    },
    {
      index: 3,
      event: "return",
      line: 3,
      depth: 2,
      frames: [
        {
          name: "<module>",
          line: 4,
          locals: { a: { kind: "ref", id: "obj_1" } },
        },
        { name: "helper", line: 3, locals: { x: { kind: "int", value: 6 } } },
      ],
      heap: {},
      stdout_delta: "",
      return_value: { kind: "int", value: 6 },
    },
    {
      index: 4,
      event: "line",
      line: 5,
      depth: 1,
      frames: [
        {
          name: "<module>",
          line: 5,
          locals: {
            a: { kind: "ref", id: "obj_1" },
            n: { kind: "int", value: 6 },
          },
        },
      ],
      heap: {},
      stdout_delta: "",
    },
  ],
};

describe("parseExecutionTrace", () => {
  it("parses valid PEP 669 trace and detects cyclic references", () => {
    const parsed = parseExecutionTrace(SAMPLE_TRACE);
    assert.ok(parsed);
    assert.equal(parsed.steps.length, 5);
    assert.equal(parsed.malformedWarning, null);
    const step1 = parsed.steps[1]!;
    const summary = formatTraceValueSummary(
      { kind: "ref", id: "obj_1" },
      step1.heap,
    );
    assert.equal(summary, "[3, [cyclic obj_1]]");
  });

  it("handles empty, unsupported, malformed, and oversized traces safely", () => {
    assert.equal(parseExecutionTrace(null), null);

    const badSchema = parseExecutionTrace({
      trace_schema_version: 99,
      steps: [],
    });
    assert.ok(badSchema?.malformedWarning);
    assert.equal(badSchema?.steps.length, 0);

    const mixed = parseExecutionTrace({
      trace_schema_version: 1,
      status: "succeeded",
      steps: [
        { event: "bogus", line: 1 },
        {
          event: "line",
          line: 2,
          depth: 1,
          frames: [
            { name: "f\x1b[31m", line: 2, locals: { bad: { kind: "nope" } } },
          ],
          heap: { "not-obj": { kind: "list", items: [] } },
          stdout_delta: "ok\x00\u202E!",
        },
      ],
    });
    assert.ok(mixed);
    assert.equal(mixed.steps.length, 1);
    assert.match(mixed.malformedWarning ?? "", /Skipped 1 malformed/i);
    assert.equal(mixed.steps[0]?.frames[0]?.name, "f");
    assert.equal(mixed.steps[0]?.stdout_delta, "ok!");
    assert.deepEqual(mixed.steps[0]?.heap, {});

    const oversized = parseExecutionTrace({
      trace_schema_version: 1,
      status: "succeeded",
      steps: Array.from({ length: 650 }, (_, idx) => ({
        event: "line",
        line: idx + 1,
        depth: 1,
        frames: [],
        heap: {},
        stdout_delta: "",
      })),
    });
    assert.ok(oversized);
    assert.equal(oversized.steps.length, 500);
    assert.equal(oversized.truncated, true);
  });
});

describe("debugger navigation & diffs", () => {
  it("supports step forward/back, into, over, out, and breakpoints", () => {
    const parsed = parseExecutionTrace(SAMPLE_TRACE)!;
    assert.equal(stepForward(parsed, 0), 1);
    assert.equal(stepBackward(parsed, 1), 0);
    assert.equal(stepInto(parsed, 0), 1);
    assert.equal(stepOver(parsed, 0), 4); // skips depth 2 call/line/return
    assert.equal(stepOut(parsed, 1), 4); // exits helper back to depth 1
    assert.deepEqual(continueToBreakpoint(parsed, 0, new Set([3])), {
      nextIndex: 2,
      hitBreakpoint: true,
    });
    assert.deepEqual(continueToBreakpoint(parsed, 2, new Set([99])), {
      nextIndex: 4,
      hitBreakpoint: false,
    });
  });

  it("highlights changed locals between consecutive steps", () => {
    const parsed = parseExecutionTrace(SAMPLE_TRACE)!;
    const changed = diffChangedLocals(parsed.steps[1]!, parsed.steps[2]!);
    assert.equal(changed.has("x"), true);
  });

  it("handles recursive calls, nested Step Over/Out, exceptions, empty traces, and repeated-line breakpoints", () => {
    const empty = parseExecutionTrace({
      trace_schema_version: 1,
      language: "python",
      status: "succeeded",
      truncated: false,
      truncation_reason: null,
      step_count: 0,
      steps: [],
      error: null,
    })!;
    assert.equal(empty.steps.length, 0);
    assert.equal(stepForward(empty, 0), 0);
    assert.equal(stepBackward(empty, 0), 0);
    assert.equal(stepOver(empty, 0), 0);
    assert.equal(stepOut(empty, 0), 0);
    assert.deepEqual(continueToBreakpoint(empty, 0, new Set([1])), {
      nextIndex: 0,
      hitBreakpoint: false,
    });

    const recursive = parseExecutionTrace({
      trace_schema_version: 1,
      language: "python",
      status: "failed",
      truncated: false,
      truncation_reason: null,
      step_count: 8,
      error: { type: "ValueError", message: "bad input", line: 4 },
      steps: [
        {
          index: 0,
          event: "line",
          line: 6,
          depth: 1,
          frames: [{ name: "<module>", line: 6, locals: {} }],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 1,
          event: "call",
          line: 1,
          depth: 2,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 1, locals: { n: { kind: "int", value: 2 } } },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 2,
          event: "line",
          line: 3,
          depth: 2,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 2 } } },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 3,
          event: "call",
          line: 1,
          depth: 3,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 2 } } },
            { name: "fact", line: 1, locals: { n: { kind: "int", value: 1 } } },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 4,
          event: "line",
          line: 3,
          depth: 3,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 2 } } },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 1 } } },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 5,
          event: "return",
          line: 3,
          depth: 3,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 2 } } },
            { name: "fact", line: 3, locals: { n: { kind: "int", value: 1 } } },
          ],
          heap: {},
          stdout_delta: "",
          return_value: { kind: "int", value: 1 },
        },
        {
          index: 6,
          event: "exception",
          line: 4,
          depth: 2,
          frames: [
            { name: "<module>", line: 6, locals: {} },
            { name: "fact", line: 4, locals: { n: { kind: "int", value: 2 } } },
          ],
          heap: {},
          stdout_delta: "",
          exception: { type: "ValueError", message: "bad\x1b[31m", line: 4 },
        },
        {
          index: 7,
          event: "return",
          line: 6,
          depth: 1,
          frames: [{ name: "<module>", line: 6, locals: {} }],
          heap: {},
          stdout_delta: "",
        },
      ],
    })!;

    // Step Over from outer recursive line (depth 2) skips inner call (depth 3) to next depth<=2 event.
    assert.equal(stepOver(recursive, 2), 6);
    // Step Into enters inner recursive frame (depth 3).
    assert.equal(stepInto(recursive, 2), 3);
    // Step Out from inner recursive frame (depth 3) lands back at depth 2 exception event.
    assert.equal(stepOut(recursive, 3), 6);
    assert.equal(recursive.steps[6]?.exception?.type, "ValueError");
    assert.equal(recursive.steps[6]?.exception?.message, "bad");
    assert.equal(recursive.steps[5]?.return_value?.kind, "int");

    // Repeated breakpoint on line 3 hits step 2 (outer line), step 4 (inner line),
    // step 5 (inner return on line 3), then finishes at step 7.
    assert.deepEqual(continueToBreakpoint(recursive, 0, new Set([3])), {
      nextIndex: 2,
      hitBreakpoint: true,
    });
    assert.deepEqual(continueToBreakpoint(recursive, 2, new Set([3])), {
      nextIndex: 4,
      hitBreakpoint: true,
    });
    assert.deepEqual(continueToBreakpoint(recursive, 4, new Set([3])), {
      nextIndex: 5,
      hitBreakpoint: true,
    });
    assert.deepEqual(continueToBreakpoint(recursive, 5, new Set([3])), {
      nextIndex: 7,
      hitBreakpoint: false,
    });
  });
});

describe("visual memory metadata & multi-language demo traces", () => {
  it("parses optional address, points_to, freed, and declared_type safely and rejects unsafe targets", () => {
    const parsed = parseExecutionTrace({
      trace_schema_version: 1,
      language: "c",
      status: "succeeded",
      steps: [
        {
          event: "line",
          line: 1,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 1,
              locals: {
                a: {
                  kind: "int",
                  value: 10,
                  address: "0x7ffe10",
                  declared_type: "int",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                  declared_type: "int *",
                },
                bad: {
                  kind: "int",
                  value: 1,
                  address: "javascript:alert(1)",
                  points_to: "evil-id",
                },
              },
            },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          event: "line",
          line: 2,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 2,
              locals: {
                a: {
                  kind: "int",
                  value: 25,
                  address: "0x7ffe10",
                  declared_type: "int",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                  declared_type: "int *",
                },
                arr: {
                  kind: "ref",
                  id: "obj_1",
                  points_to: "obj_1",
                  freed: true,
                  declared_type: "int *",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "array",
              address: "0x55a010",
              declared_type: "int[2]",
              freed: true,
              length: 2,
              items: [
                { kind: "int", value: 4 },
                { kind: "int", value: 8 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
      ],
    })!;

    const s0 = parsed.steps[0]!;
    const s1 = parsed.steps[1]!;
    assert.equal(s0.frames[0]?.locals.a?.address, "0x7ffe10");
    assert.equal(s0.frames[0]?.locals.p?.points_to, "0x7ffe10");
    assert.equal(resolvePointerTarget(s0.frames[0]!.locals.p!), "0x7ffe10");
    assert.equal(s0.frames[0]?.locals.bad?.address, undefined);
    assert.equal(s0.frames[0]?.locals.bad?.points_to, undefined);
    assert.equal(s1.heap.obj_1?.freed, true);
    assert.equal(
      formatTraceValueSummary(s1.frames[0]!.locals.arr!, s1.heap),
      "[dangling obj_1]",
    );

    const states = diffFrameVarStates(s0, s1, 0);
    assert.equal(states.get("a"), "mutated");
    assert.equal(states.get("arr"), "new");
    assert.equal(states.has("p"), false);
  });

  it("parses all built-in Python, C, and Java starter demo traces cleanly", () => {
    const py = parseExecutionTrace(LANGUAGE_STARTERS.python.demoTrace)!;
    assert.equal(py.malformedWarning, null);
    assert.equal(py.steps.length, 6);
    assert.equal(py.language, "python");

    const c = parseExecutionTrace(LANGUAGE_STARTERS.c.demoTrace)!;
    assert.equal(c.malformedWarning, null);
    assert.equal(c.steps.length, 6);
    assert.equal(c.steps[5]?.heap.obj_1?.freed, true);
    assert.equal(c.steps[5]?.frames[0]?.locals.arr?.freed, true);

    const java = parseExecutionTrace(LANGUAGE_STARTERS.java.demoTrace)!;
    assert.equal(java.malformedWarning, null);
    assert.equal(java.steps.length, 6);
    assert.equal(java.steps[0]?.heap.obj_1?.kind, "object");
    assert.equal(java.steps[2]?.heap.obj_2?.kind, "array");
  });
});
