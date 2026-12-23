import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateBinarySearchTrace,
  generateLinearSearchTrace,
  isSortedAscending,
  parseArrayInput,
  worstCaseComparisons,
} from "./searching.ts";

describe("parseArrayInput and sorting validation", () => {
  it("parses comma, space, and semicolon separated integers", () => {
    const res = parseArrayInput("4, 9  13; 18, -2");
    assert.deepEqual(res, { ok: true, values: [4, 9, 13, 18, -2] });
  });

  it("rejects empty input, non-integers, and oversized arrays", () => {
    assert.equal(parseArrayInput("   ").ok, false);
    assert.equal(parseArrayInput("1, 2, abc, 4").ok, false);
    assert.equal(
      parseArrayInput("1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17").ok,
      false,
    );
  });

  it("detects ascending order including duplicates", () => {
    assert.equal(isSortedAscending([1, 2, 2, 5, 9]), true);
    assert.equal(isSortedAscending([1, 5, 3, 9]), false);
    assert.equal(isSortedAscending([42]), true);
  });
});

describe("generateBinarySearchTrace", () => {
  it("finds middle target on first comparison", () => {
    const trace = generateBinarySearchTrace([2, 5, 9, 14, 21], 9);
    assert.equal(trace.foundIndex, 2);
    assert.equal(trace.totalComparisons, 1);
    assert.equal(trace.steps.at(-1)?.kind, "found");
  });

  it("finds first and last boundary elements", () => {
    const arr = [4, 9, 13, 18, 25, 31, 37];
    assert.equal(generateBinarySearchTrace(arr, 4).foundIndex, 0);
    assert.equal(generateBinarySearchTrace(arr, 37).foundIndex, 6);
  });

  it("reports missing target when low crosses high", () => {
    const trace = generateBinarySearchTrace([4, 9, 13, 18, 25], 12);
    assert.equal(trace.foundIndex, null);
    assert.equal(trace.steps.at(-1)?.kind, "not-found");
    assert.ok((trace.steps.at(-1)?.low ?? 0) > (trace.steps.at(-1)?.high ?? 0));
  });

  it("handles single-element and empty arrays", () => {
    assert.equal(generateBinarySearchTrace([7], 7).foundIndex, 0);
    assert.equal(generateBinarySearchTrace([7], 8).foundIndex, null);
    assert.equal(generateBinarySearchTrace([], 5).foundIndex, null);
    assert.equal(generateBinarySearchTrace([], 5).totalComparisons, 0);
  });

  it("handles duplicates deterministically and narrows monotonically", () => {
    const trace = generateBinarySearchTrace([5, 5, 5, 5, 5], 5);
    assert.equal(trace.foundIndex, 2);
    assert.equal(trace.totalComparisons, 1);
  });
});

describe("generateLinearSearchTrace and worst-case growth", () => {
  it("scans unsorted arrays and reports missing target after n comparisons", () => {
    const found = generateLinearSearchTrace([14, 7, 29, 3], 29);
    assert.equal(found.foundIndex, 2);
    assert.equal(found.totalComparisons, 3);

    const missing = generateLinearSearchTrace([14, 7, 29, 3], 99);
    assert.equal(missing.foundIndex, null);
    assert.equal(missing.totalComparisons, 4);
  });

  it("computes logarithmic vs linear worst-case counts", () => {
    assert.deepEqual(worstCaseComparisons(8), { linear: 8, binary: 4 });
    assert.deepEqual(worstCaseComparisons(1024), { linear: 1024, binary: 11 });
    assert.deepEqual(worstCaseComparisons(1_000_000), {
      linear: 1_000_000,
      binary: 20,
    });
  });
});
