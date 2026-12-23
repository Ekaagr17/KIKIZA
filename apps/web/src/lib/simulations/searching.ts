/**
 * Pure, deterministic step-trace generators for Binary Search and Linear Search.
 * Decoupled from React/DOM so edge cases are unit-tested independently.
 */

export type SearchAlgorithm = "binary-search" | "linear-search";

export type SearchStepKind =
  | "start"
  | "compare"
  | "narrow-right"
  | "narrow-left"
  | "advance"
  | "found"
  | "not-found";

export interface SearchStep {
  index: number;
  kind: SearchStepKind;
  low: number;
  high: number;
  mid: number | null;
  checkedIndices: number[];
  comparisons: number;
  eliminatedLeftEnd: number;
  eliminatedRightStart: number;
  formula: string;
  headline: string;
  explanation: string;
  decisionDirection: "left" | "right" | "found" | "absent" | null;
}

export interface SearchTrace {
  algorithm: SearchAlgorithm;
  array: number[];
  target: number;
  steps: SearchStep[];
  foundIndex: number | null;
  totalComparisons: number;
}

export interface ParsedArrayResult {
  ok: true;
  values: number[];
}

export interface ParsedArrayError {
  ok: false;
  error: string;
}

export const MAX_ARRAY_LENGTH = 16;

export function parseArrayInput(
  raw: string,
): ParsedArrayResult | ParsedArrayError {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return {
      ok: false,
      error: "Enter at least one integer (for example: 4, 9, 13, 18).",
    };
  }
  if (tokens.length > MAX_ARRAY_LENGTH) {
    return {
      ok: false,
      error: `Keep the array to at most ${MAX_ARRAY_LENGTH} elements so every index stays legible.`,
    };
  }

  const values: number[] = [];
  for (const token of tokens) {
    if (!/^-?\d+$/.test(token)) {
      return { ok: false, error: `"${token}" is not a valid integer.` };
    }
    const parsed = Number.parseInt(token, 10);
    if (!Number.isSafeInteger(parsed) || Math.abs(parsed) > 9999) {
      return { ok: false, error: `"${token}" must be between -9999 and 9999.` };
    }
    values.push(parsed);
  }
  return { ok: true, values };
}

export function isSortedAscending(values: readonly number[]): boolean {
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    const curr = values[i];
    if (prev !== undefined && curr !== undefined && curr < prev) {
      return false;
    }
  }
  return true;
}

export function generateBinarySearchTrace(
  array: readonly number[],
  target: number,
): SearchTrace {
  const arr = [...array];
  const steps: SearchStep[] = [];
  const checked: number[] = [];

  if (arr.length === 0) {
    steps.push({
      index: 0,
      kind: "not-found",
      low: 0,
      high: -1,
      mid: null,
      checkedIndices: [],
      comparisons: 0,
      eliminatedLeftEnd: -1,
      eliminatedRightStart: 0,
      formula: "n = 0 -> window is empty",
      headline: "Empty array — target cannot exist",
      explanation:
        "With zero elements, low (0) is already greater than high (-1).",
      decisionDirection: "absent",
    });
    return {
      algorithm: "binary-search",
      array: arr,
      target,
      steps,
      foundIndex: null,
      totalComparisons: 0,
    };
  }

  let low = 0;
  let high = arr.length - 1;
  let comparisons = 0;
  let foundIndex: number | null = null;

  steps.push({
    index: 0,
    kind: "start",
    low,
    high,
    mid: null,
    checkedIndices: [],
    comparisons: 0,
    eliminatedLeftEnd: -1,
    eliminatedRightStart: arr.length,
    formula: `low = ${low}, high = ${high}`,
    headline: `Initialize window [${low}, ${high}]`,
    explanation: `All ${arr.length} sorted elements are still candidates for target ${target}.`,
    decisionDirection: null,
  });

  while (low <= high) {
    const mid = low + Math.floor((high - low) / 2);
    const midValue = arr[mid] as number;
    comparisons += 1;
    checked.push(mid);

    steps.push({
      index: steps.length,
      kind: "compare",
      low,
      high,
      mid,
      checkedIndices: [...checked],
      comparisons,
      eliminatedLeftEnd: low - 1,
      eliminatedRightStart: high + 1,
      formula: `mid = ${low} + floor((${high} - ${low}) / 2) = ${mid}`,
      headline: `Compare arr[${mid}] (${midValue}) with target (${target})`,
      explanation: `Inspecting the midpoint of active window [${low}, ${high}].`,
      decisionDirection: null,
    });

    if (midValue === target) {
      foundIndex = mid;
      steps.push({
        index: steps.length,
        kind: "found",
        low,
        high,
        mid,
        checkedIndices: [...checked],
        comparisons,
        eliminatedLeftEnd: low - 1,
        eliminatedRightStart: high + 1,
        formula: `arr[${mid}] == ${target}`,
        headline: `Target found at index ${mid}`,
        explanation: `Matched ${target} in ${comparisons} comparison${comparisons === 1 ? "" : "s"}.`,
        decisionDirection: "found",
      });
      break;
    }

    if (midValue < target) {
      const nextLow = mid + 1;
      steps.push({
        index: steps.length,
        kind: "narrow-right",
        low: nextLow,
        high,
        mid,
        checkedIndices: [...checked],
        comparisons,
        eliminatedLeftEnd: mid,
        eliminatedRightStart: high + 1,
        formula: `${midValue} < ${target} -> low = ${mid} + 1 = ${nextLow}`,
        headline: `Discard left half [0..${mid}]`,
        explanation: `Because the array is sorted ascending and arr[${mid}] = ${midValue} is smaller than ${target}, no index <= ${mid} can hold ${target}.`,
        decisionDirection: "right",
      });
      low = nextLow;
    } else {
      const nextHigh = mid - 1;
      steps.push({
        index: steps.length,
        kind: "narrow-left",
        low,
        high: nextHigh,
        mid,
        checkedIndices: [...checked],
        comparisons,
        eliminatedLeftEnd: low - 1,
        eliminatedRightStart: mid,
        formula: `${midValue} > ${target} -> high = ${mid} - 1 = ${nextHigh}`,
        headline: `Discard right half [${mid}..${arr.length - 1}]`,
        explanation: `Because the array is sorted ascending and arr[${mid}] = ${midValue} is larger than ${target}, no index >= ${mid} can hold ${target}.`,
        decisionDirection: "left",
      });
      high = nextHigh;
    }
  }

  if (foundIndex === null) {
    steps.push({
      index: steps.length,
      kind: "not-found",
      low,
      high,
      mid: null,
      checkedIndices: [...checked],
      comparisons,
      eliminatedLeftEnd: arr.length - 1,
      eliminatedRightStart: arr.length,
      formula: `low (${low}) > high (${high}) -> stop`,
      headline: `Target ${target} is not in the array`,
      explanation: `The search window is empty after ${comparisons} comparison${comparisons === 1 ? "" : "s"}, proving ${target} is absent.`,
      decisionDirection: "absent",
    });
  }

  return {
    algorithm: "binary-search",
    array: arr,
    target,
    steps,
    foundIndex,
    totalComparisons: comparisons,
  };
}

export function generateLinearSearchTrace(
  array: readonly number[],
  target: number,
): SearchTrace {
  const arr = [...array];
  const steps: SearchStep[] = [];
  const checked: number[] = [];
  let comparisons = 0;
  let foundIndex: number | null = null;

  steps.push({
    index: 0,
    kind: "start",
    low: 0,
    high: arr.length - 1,
    mid: null,
    checkedIndices: [],
    comparisons: 0,
    eliminatedLeftEnd: -1,
    eliminatedRightStart: arr.length,
    formula: `i = 0, n = ${arr.length}`,
    headline: "Start scanning from index 0",
    explanation: `Linear Search inspects each element left to right looking for ${target}.`,
    decisionDirection: null,
  });

  for (let i = 0; i < arr.length; i += 1) {
    const val = arr[i] as number;
    comparisons += 1;
    checked.push(i);

    steps.push({
      index: steps.length,
      kind: "compare",
      low: i,
      high: arr.length - 1,
      mid: i,
      checkedIndices: [...checked],
      comparisons,
      eliminatedLeftEnd: i - 1,
      eliminatedRightStart: arr.length,
      formula: `compare arr[${i}] (${val}) == ${target}`,
      headline: `Inspect index ${i} (${val})`,
      explanation: `Checking whether arr[${i}] matches target ${target}.`,
      decisionDirection: null,
    });

    if (val === target) {
      foundIndex = i;
      steps.push({
        index: steps.length,
        kind: "found",
        low: i,
        high: arr.length - 1,
        mid: i,
        checkedIndices: [...checked],
        comparisons,
        eliminatedLeftEnd: i - 1,
        eliminatedRightStart: arr.length,
        formula: `arr[${i}] == ${target}`,
        headline: `Target found at index ${i}`,
        explanation: `Matched after ${comparisons} sequential comparison${comparisons === 1 ? "" : "s"}.`,
        decisionDirection: "found",
      });
      break;
    }

    steps.push({
      index: steps.length,
      kind: "advance",
      low: i + 1,
      high: arr.length - 1,
      mid: i,
      checkedIndices: [...checked],
      comparisons,
      eliminatedLeftEnd: i,
      eliminatedRightStart: arr.length,
      formula: `${val} != ${target} -> i = ${i + 1}`,
      headline: `Not a match — advance to index ${i + 1}`,
      explanation: `Eliminated index ${i}; ${Math.max(arr.length - i - 1, 0)} element(s) remain.`,
      decisionDirection: "right",
    });
  }

  if (foundIndex === null) {
    steps.push({
      index: steps.length,
      kind: "not-found",
      low: arr.length,
      high: arr.length - 1,
      mid: null,
      checkedIndices: [...checked],
      comparisons,
      eliminatedLeftEnd: arr.length - 1,
      eliminatedRightStart: arr.length,
      formula: `i (${arr.length}) == n -> exhausted`,
      headline: `Target ${target} is not in the array`,
      explanation: `All ${comparisons} elements were checked without a match.`,
      decisionDirection: "absent",
    });
  }

  return {
    algorithm: "linear-search",
    array: arr,
    target,
    steps,
    foundIndex,
    totalComparisons: comparisons,
  };
}

export function worstCaseComparisons(n: number): {
  linear: number;
  binary: number;
} {
  if (n <= 0) return { linear: 0, binary: 0 };
  return {
    linear: n,
    binary: Math.floor(Math.log2(n)) + 1,
  };
}
