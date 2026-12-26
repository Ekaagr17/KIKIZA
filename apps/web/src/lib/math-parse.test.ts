import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitMathSegments } from "./math-parse.ts";

describe("splitMathSegments", () => {
  it("parses inline $...$ and \\(...\\) expressions", () => {
    const segs = splitMathSegments(
      "Limit $\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$ and \\(O(n \\log n)\\).",
    );
    assert.deepEqual(segs, [
      { kind: "text", value: "Limit " },
      { kind: "inline", value: "\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1" },
      { kind: "text", value: " and " },
      { kind: "inline", value: "O(n \\log n)" },
      { kind: "text", value: "." },
    ]);
  });

  it("parses display $$...$$ and \\[...\\] for integrals, sums, and matrices", () => {
    const segs = splitMathSegments(
      "Evaluate $$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$ then \\[\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\\]",
    );
    assert.equal(segs.filter((s) => s.kind === "display").length, 2);
  });

  it("preserves escaped dollar signs, currency, and inline code spans", () => {
    const segs = splitMathSegments(
      "Price is \\$100 and shell var is `$HOME` with $5 or $10.",
    );
    assert.equal(
      segs.every((s) => s.kind === "text"),
      true,
    );
    assert.equal(
      segs[0]?.value,
      "Price is $100 and shell var is `$HOME` with $5 or $10.",
    );
  });
});
