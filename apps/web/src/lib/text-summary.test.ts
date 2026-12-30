import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractCleanSummary } from "./text-summary.ts";

describe("extractCleanSummary", () => {
  it("strips markdown tables, pipes, and separator rows cleanly", () => {
    const raw =
      "| Structure | Access | Search |\n|---|---|---|\n| Array | O(1) | O(n) |\nLinear structures arrange elements sequentially in memory.";
    const out = extractCleanSummary(raw);
    assert.equal(out.includes("|"), false);
    assert.equal(out.includes("---"), false);
    assert.equal(
      out,
      "Linear structures arrange elements sequentially in memory.",
    );
  });

  it("strips bullets, bold markers, headings, and LaTeX delimiters", () => {
    const raw =
      "## Asymptotic Notes\n- **Big-O**: bounds upper growth $O(n \\log n)$ for merge sort algorithms cleanly.";
    const out = extractCleanSummary(raw);
    assert.equal(out.includes("##"), false);
    assert.equal(out.includes("**"), false);
    assert.equal(out.includes("$"), false);
    assert.ok(out.length > 10);
  });

  it("trims cleanly at a word boundary without mid-word ellipses", () => {
    const raw =
      "Understanding amortized analysis helps students evaluate dynamic arrays hash tables and union find operations accurately across sequences";
    const out = extractCleanSummary(raw, 72);
    assert.ok(out.length <= 72);
    assert.equal(out.includes("..."), false);
    assert.equal(raw.startsWith(out), true);
  });

  it("returns empty string for table-only garbage", () => {
    assert.equal(extractCleanSummary("| A | B |\n|---|---|\n| 1 | 2 |"), "");
  });
});
