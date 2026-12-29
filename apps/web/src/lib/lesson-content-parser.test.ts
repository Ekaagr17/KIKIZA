import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  containsRawStructuredLeak,
  humanizeBlockTitle,
  parseLessonBlockContent,
} from "./lesson-content-parser.ts";

describe("lesson-content-parser", () => {
  it("parses praxis_v6 JSON explanation dicts cleanly with zero raw JSON leaks", () => {
    const raw = JSON.stringify({
      learning_objectives: ["Compare mutexes and semaphores."],
      prerequisites: ["Processes and threads from Unit 2."],
      core_concepts: ["Critical section", "Mutual exclusion", "Semaphore"],
      intuition_and_mental_model:
        "A mutex is a single bathroom key passed between threads.",
      technical_explanation:
        "## Synchronization\\n\\n1. Entry section\\n2. Critical section\\n\\nAvoid busy waiting with `futex`.",
      worked_examples: [
        {
          title: "Bounded Buffer",
          problem: "Protect a ring buffer of size N.",
          solution: "Use empty=N, full=0, and mutex=1 semaphores.",
        },
      ],
      common_misconceptions: [
        "Confusing binary semaphores with mutex ownership.",
      ],
      exam_perspective: "Always check Peterson's conditions.",
      revision_summary: ["Mutual exclusion", "Progress", "Bounded waiting"],
      diagram_mermaid: "flowchart LR\n  A[Wait] --> B[CS] --> C[Signal]",
    });

    const parsed = parseLessonBlockContent(raw);
    assert.equal(parsed.kind, "explanation");
    if (parsed.kind !== "explanation") return;

    assert.equal(
      parsed.intuition,
      "A mutex is a single bathroom key passed between threads.",
    );
    assert.ok(parsed.technicalExplanation?.includes("## Synchronization\n\n"));
    assert.equal(
      containsRawStructuredLeak(parsed.technicalExplanation ?? ""),
      false,
    );
    assert.deepEqual(parsed.coreConcepts, [
      "Critical section",
      "Mutual exclusion",
      "Semaphore",
    ]);
    assert.equal(parsed.workedExamples.length, 1);
    assert.equal(parsed.workedExamples[0]?.title, "Bounded Buffer");
    assert.equal(parsed.commonMistakes.length, 1);
    assert.equal(parsed.learningObjectives.length, 1);
    assert.equal(parsed.prerequisites.length, 1);
    assert.equal(parsed.keyTakeaways.length, 3);
    assert.ok(parsed.diagramMermaid?.startsWith("flowchart LR"));

    const combinedVisible = [
      parsed.intuition,
      parsed.technicalExplanation,
      ...parsed.coreConcepts,
      ...parsed.commonMistakes,
      parsed.examPerspective,
      ...parsed.keyTakeaways,
      ...parsed.learningObjectives,
      ...parsed.prerequisites,
    ].join(" ");
    assert.equal(containsRawStructuredLeak(combinedVisible), false);
  });

  it("parses JSON worked example blocks with steps, answer, and code", () => {
    const raw = JSON.stringify({
      title: "Fast Modular Exponentiation",
      problem: "Evaluate 7^125 mod 11.",
      steps: ["Apply Fermat's Little Theorem.", "Reduce exponent mod 10."],
      answer: "6",
      code: "print(pow(7, 125, 11))",
      language: "python",
      output: "6",
    });

    const parsed = parseLessonBlockContent(raw);
    assert.equal(parsed.kind, "example");
    if (parsed.kind !== "example") return;
    assert.equal(parsed.example.title, "Fast Modular Exponentiation");
    assert.equal(parsed.example.steps?.length, 2);
    assert.equal(parsed.example.answer, "6");
    assert.equal(parsed.example.language, "python");
    assert.equal(parsed.example.output, "6");
  });

  it("parses Python repr lists for prerequisites and worked_examples safely", () => {
    const prereqRaw =
      "['Binary addition, bit shifts, and positional notation']";
    const parsedPrereq = parseLessonBlockContent(prereqRaw, {
      title: "prerequisites",
    });
    assert.equal(parsedPrereq.kind, "list");
    if (parsedPrereq.kind === "list") {
      assert.equal(parsedPrereq.variant, "prerequisites");
      assert.deepEqual(parsedPrereq.items, [
        "Binary addition, bit shifts, and positional notation",
      ]);
    }

    const exRaw =
      "[{'title': 'Exact CRC Check', 'problem': 'Divide M by G.', 'solution': \"Append 4 zeros and XOR.\"}]";
    const parsedEx = parseLessonBlockContent(exRaw, {
      title: "worked_examples",
    });
    assert.equal(parsedEx.kind, "examples_list");
    if (parsedEx.kind === "examples_list") {
      assert.equal(parsedEx.examples.length, 1);
      assert.equal(parsedEx.examples[0]?.title, "Exact CRC Check");
      assert.equal(parsedEx.examples[0]?.solution, "Append 4 zeros and XOR.");
    }
  });

  it("humanizes snake_case block titles cleanly", () => {
    assert.equal(humanizeBlockTitle("prerequisites"), "Prerequisites");
    assert.equal(humanizeBlockTitle("worked_examples"), "Worked Examples");
    assert.equal(humanizeBlockTitle("Core Explanation"), "Core Explanation");
  });

  it("flags raw JSON leakage accurately", () => {
    assert.equal(
      containsRawStructuredLeak('{"learning_objectives": ["x"]}'),
      true,
    );
    assert.equal(
      containsRawStructuredLeak('"technical_explanation": "foo"'),
      true,
    );
    assert.equal(containsRawStructuredLeak("line1\\nline2"), true);
    assert.equal(containsRawStructuredLeak("Clean prose\nSecond line"), false);
  });
});
