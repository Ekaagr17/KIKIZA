/**
 * Pure simulation engine for operation-level array and pointer animations:
 * array-reverse, array-ops (insert/delete/traverse), linear-search, binary-search, two-sum-window.
 */

export type ArrayPointerMode =
  | "array-reverse"
  | "array-ops"
  | "linear-search"
  | "binary-search"
  | "two-sum-window";

export type ArrayOpKind = "insert" | "delete" | "traverse";

export interface PointerMarker {
  index: number;
  label: string;
  tone: "blue" | "amber" | "green" | "red";
}

export interface ArrayPointerStep {
  arr: number[];
  pointers: PointerMarker[];
  activeIndices: number[];
  dimmedIndices: number[];
  foundIndex?: number;
  headline: string;
  formula: string;
  variables: Record<string, string>;
}

export function parseIntList(raw: string, fallback: number[]): number[] {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (tokens.length === 0) return [...fallback];
  const out: number[] = [];
  for (const t of tokens.slice(0, 12)) {
    const n = Number.parseInt(t, 10);
    if (!Number.isFinite(n)) return [...fallback];
    out.push(n);
  }
  return out;
}

export function generateArrayReverseTrace(
  input: readonly number[],
): ArrayPointerStep[] {
  const arr = [...input];
  const steps: ArrayPointerStep[] = [];
  let left = 0;
  let right = arr.length - 1;

  steps.push({
    arr: [...arr],
    pointers:
      arr.length > 0
        ? [
            { index: left, label: "left", tone: "blue" },
            { index: right, label: "right", tone: "amber" },
          ]
        : [],
    activeIndices: arr.length > 0 ? [left, right] : [],
    dimmedIndices: [],
    headline: `Initialize left = 0, right = ${right}.`,
    formula:
      "while (left < right) { swap(arr[left], arr[right]); left++; right--; }",
    variables: {
      left: String(left),
      right: String(right),
      arr: `[${arr.join(", ")}]`,
    },
  });

  while (left < right) {
    steps.push({
      arr: [...arr],
      pointers: [
        { index: left, label: "left", tone: "blue" },
        { index: right, label: "right", tone: "amber" },
      ],
      activeIndices: [left, right],
      dimmedIndices: [],
      headline: `Swap arr[${left}] (${arr[left]}) ↔ arr[${right}] (${arr[right]}).`,
      formula: `swap(arr[${left}], arr[${right}]);  // ${arr[left]} ↔ ${arr[right]}`,
      variables: {
        left: String(left),
        right: String(right),
        arr: `[${arr.join(", ")}]`,
      },
    });
    const tmp = arr[left]!;
    arr[left] = arr[right]!;
    arr[right] = tmp;
    left++;
    right--;
    steps.push({
      arr: [...arr],
      pointers:
        left <= right
          ? [
              { index: left, label: "left", tone: "blue" },
              { index: right, label: "right", tone: "amber" },
            ]
          : [],
      activeIndices: left <= right ? [left, right] : [],
      dimmedIndices: [],
      headline: `Swapped. Advance pointers → left = ${left}, right = ${right}.`,
      formula: `left++; right--;  // next: left=${left}, right=${right}`,
      variables: {
        left: String(left),
        right: String(right),
        arr: `[${arr.join(", ")}]`,
      },
    });
  }

  steps.push({
    arr: [...arr],
    pointers: [],
    activeIndices: [],
    dimmedIndices: [],
    headline: `Done (left ≥ right). Reversed array: [${arr.join(", ")}].`,
    formula: `// terminated: ${left} >= ${right}`,
    variables: {
      left: String(left),
      right: String(right),
      arr: `[${arr.join(", ")}]`,
    },
  });
  return steps;
}

export function generateArrayOpsTrace(
  input: readonly number[],
  op: ArrayOpKind,
  opIndex: number,
  opValue: number,
): ArrayPointerStep[] {
  const arr = [...input];
  const steps: ArrayPointerStep[] = [];
  const safeIdx = Math.max(
    0,
    Math.min(
      op === "insert" ? arr.length : Math.max(0, arr.length - 1),
      opIndex,
    ),
  );

  if (op === "traverse") {
    if (arr.length === 0) {
      return [
        {
          arr: [],
          pointers: [],
          activeIndices: [],
          dimmedIndices: [],
          headline: "Array is empty.",
          formula: "return None;",
          variables: { i: "0", max: "—" },
        },
      ];
    }
    let maxVal = arr[0]!;
    let maxIdx = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i]! > maxVal) {
        maxVal = arr[i]!;
        maxIdx = i;
      }
      steps.push({
        arr: [...arr],
        pointers: [
          { index: i, label: "i", tone: "blue" },
          { index: maxIdx, label: "max", tone: "green" },
        ],
        activeIndices: [i],
        dimmedIndices: [],
        foundIndex: maxIdx,
        headline: `Inspect arr[${i}] = ${arr[i]}. Current max = ${maxVal} (idx ${maxIdx}).`,
        formula: `if (arr[${i}] > max) max = arr[${i}];`,
        variables: {
          i: String(i),
          max: String(maxVal),
          maxIdx: String(maxIdx),
        },
      });
    }
    return steps;
  }

  if (op === "insert") {
    steps.push({
      arr: [...arr],
      pointers:
        safeIdx < arr.length
          ? [{ index: safeIdx, label: "pos", tone: "amber" }]
          : [],
      activeIndices: safeIdx < arr.length ? [safeIdx] : [],
      dimmedIndices: [],
      headline: `Prepare to insert ${opValue} at index ${safeIdx}.`,
      formula: `for (i = ${arr.length}; i > ${safeIdx}; i--) arr[i] = arr[i - 1];`,
      variables: {
        pos: String(safeIdx),
        value: String(opValue),
        len: String(arr.length),
      },
    });
    const work = [...arr, 0];
    for (let i = work.length - 1; i > safeIdx; i--) {
      work[i] = work[i - 1]!;
      steps.push({
        arr: [...work],
        pointers: [{ index: i, label: "i", tone: "blue" }],
        activeIndices: [i, i - 1],
        dimmedIndices: [],
        headline: `Shift arr[${i - 1}] (${work[i]}) right → arr[${i}].`,
        formula: `arr[${i}] = arr[${i - 1}];  // ${work[i]}`,
        variables: {
          i: String(i),
          pos: String(safeIdx),
          len: String(work.length),
        },
      });
    }
    work[safeIdx] = opValue;
    steps.push({
      arr: [...work],
      pointers: [{ index: safeIdx, label: "new", tone: "green" }],
      activeIndices: [safeIdx],
      dimmedIndices: [],
      foundIndex: safeIdx,
      headline: `Inserted ${opValue} at index ${safeIdx}.`,
      formula: `arr[${safeIdx}] = ${opValue};`,
      variables: {
        pos: String(safeIdx),
        value: String(opValue),
        len: String(work.length),
      },
    });
    return steps;
  }

  // Delete at index
  if (arr.length === 0) {
    return [
      {
        arr: [],
        pointers: [],
        activeIndices: [],
        dimmedIndices: [],
        headline: "Cannot delete from an empty array.",
        formula: "if (len == 0) return;",
        variables: { len: "0" },
      },
    ];
  }
  const removed = arr[safeIdx]!;
  steps.push({
    arr: [...arr],
    pointers: [{ index: safeIdx, label: "del", tone: "red" }],
    activeIndices: [safeIdx],
    dimmedIndices: [],
    headline: `Mark arr[${safeIdx}] (${removed}) for deletion.`,
    formula: `removed = arr[${safeIdx}];  // ${removed}`,
    variables: {
      pos: String(safeIdx),
      removed: String(removed),
      len: String(arr.length),
    },
  });
  const work = [...arr];
  for (let i = safeIdx; i < work.length - 1; i++) {
    work[i] = work[i + 1]!;
    steps.push({
      arr: [...work],
      pointers: [{ index: i, label: "i", tone: "blue" }],
      activeIndices: [i, i + 1],
      dimmedIndices: [],
      headline: `Shift arr[${i + 1}] (${work[i]}) left → arr[${i}].`,
      formula: `arr[${i}] = arr[${i + 1}];  // ${work[i]}`,
      variables: {
        i: String(i),
        removed: String(removed),
        len: String(work.length),
      },
    });
  }
  work.pop();
  steps.push({
    arr: [...work],
    pointers: [],
    activeIndices: [],
    dimmedIndices: [],
    headline: `Deletion complete. Removed ${removed}. New length = ${work.length}.`,
    formula: `len--;  // [${work.join(", ")}]`,
    variables: { removed: String(removed), len: String(work.length) },
  });
  return steps;
}

export function generateLinearScanTrace(
  arr: readonly number[],
  target: number,
): ArrayPointerStep[] {
  const steps: ArrayPointerStep[] = [];
  for (let i = 0; i < arr.length; i++) {
    const match = arr[i] === target;
    steps.push({
      arr: [...arr],
      pointers: [{ index: i, label: "i", tone: match ? "green" : "blue" }],
      activeIndices: [i],
      dimmedIndices: Array.from({ length: i }, (_, k) => k),
      foundIndex: match ? i : undefined,
      headline: match
        ? `Match! arr[${i}] === ${target}. Return ${i}.`
        : `Compare arr[${i}] (${arr[i]}) !== ${target}.`,
      formula: `arr[${i}] == ${target}  // ${match ? "true -> return " + i : "false -> i++"}`,
      variables: {
        i: String(i),
        target: String(target),
        comparisons: String(i + 1),
      },
    });
    if (match) return steps;
  }
  steps.push({
    arr: [...arr],
    pointers: [],
    activeIndices: [],
    dimmedIndices: arr.map((_, k) => k),
    headline: `Target ${target} not found after ${arr.length} comparisons. Return -1.`,
    formula: "return -1;",
    variables: { target: String(target), comparisons: String(arr.length) },
  });
  return steps;
}

export function generateBinaryPtrTrace(
  input: readonly number[],
  target: number,
): ArrayPointerStep[] {
  const arr = [...input].sort((a, b) => a - b);
  const steps: ArrayPointerStep[] = [];
  let low = 0;
  let high = arr.length - 1;
  let comps = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const dimmed = arr.map((_, k) => k).filter((k) => k < low || k > high);
    comps++;
    const val = arr[mid]!;
    if (val === target) {
      steps.push({
        arr: [...arr],
        pointers: [
          { index: low, label: "low", tone: "blue" },
          { index: mid, label: "mid", tone: "green" },
          { index: high, label: "high", tone: "amber" },
        ],
        activeIndices: [mid],
        dimmedIndices: dimmed,
        foundIndex: mid,
        headline: `Found ${target} at index ${mid} (${comps} comparison${comps === 1 ? "" : "s"}).`,
        formula: `mid = floor((${low} + ${high}) / 2) = ${mid}; arr[${mid}] == ${target}`,
        variables: {
          low: String(low),
          mid: String(mid),
          high: String(high),
          comparisons: String(comps),
        },
      });
      return steps;
    }
    const goRight = val < target;
    steps.push({
      arr: [...arr],
      pointers: [
        { index: low, label: "low", tone: "blue" },
        { index: mid, label: "mid", tone: "amber" },
        { index: high, label: "high", tone: "blue" },
      ],
      activeIndices: [mid],
      dimmedIndices: dimmed,
      headline: goRight
        ? `arr[${mid}] (${val}) < ${target} → discard left half, low = ${mid + 1}.`
        : `arr[${mid}] (${val}) > ${target} → discard right half, high = ${mid - 1}.`,
      formula: goRight
        ? `mid = floor((${low} + ${high}) / 2) = ${mid}; low = ${mid} + 1`
        : `mid = floor((${low} + ${high}) / 2) = ${mid}; high = ${mid} - 1`,
      variables: {
        low: String(low),
        mid: String(mid),
        high: String(high),
        comparisons: String(comps),
      },
    });
    if (goRight) low = mid + 1;
    else high = mid - 1;
  }

  steps.push({
    arr: [...arr],
    pointers: [],
    activeIndices: [],
    dimmedIndices: arr.map((_, k) => k),
    headline: `Target ${target} not found (low > high). Return -1.`,
    formula: `// ${low} > ${high} -> return -1`,
    variables: {
      low: String(low),
      high: String(high),
      comparisons: String(comps),
    },
  });
  return steps;
}

export function generateTwoSumWindowTrace(
  input: readonly number[],
  targetSum: number,
): ArrayPointerStep[] {
  const arr = [...input].sort((a, b) => a - b);
  const steps: ArrayPointerStep[] = [];
  let left = 0;
  let right = arr.length - 1;

  while (left < right) {
    const sum = arr[left]! + arr[right]!;
    if (sum === targetSum) {
      steps.push({
        arr: [...arr],
        pointers: [
          { index: left, label: "left", tone: "green" },
          { index: right, label: "right", tone: "green" },
        ],
        activeIndices: [left, right],
        dimmedIndices: arr
          .map((_, k) => k)
          .filter((k) => k < left || k > right),
        foundIndex: left,
        headline: `Found pair: arr[${left}] (${arr[left]}) + arr[${right}] (${arr[right]}) = ${targetSum}.`,
        formula: `${arr[left]} + ${arr[right]} == ${targetSum}  // return [${left}, ${right}]`,
        variables: {
          left: String(left),
          right: String(right),
          sum: String(sum),
          target: String(targetSum),
        },
      });
      return steps;
    }
    const tooSmall = sum < targetSum;
    steps.push({
      arr: [...arr],
      pointers: [
        { index: left, label: "left", tone: "blue" },
        { index: right, label: "right", tone: "amber" },
      ],
      activeIndices: [left, right],
      dimmedIndices: arr.map((_, k) => k).filter((k) => k < left || k > right),
      headline: tooSmall
        ? `Sum ${sum} < ${targetSum} → move left++ (${left} → ${left + 1}).`
        : `Sum ${sum} > ${targetSum} → move right-- (${right} → ${right - 1}).`,
      formula: `${arr[left]} + ${arr[right]} = ${sum} ${tooSmall ? "<" : ">"} ${targetSum}; ${tooSmall ? "left++" : "right--"}`,
      variables: {
        left: String(left),
        right: String(right),
        sum: String(sum),
        target: String(targetSum),
      },
    });
    if (tooSmall) left++;
    else right--;
  }

  steps.push({
    arr: [...arr],
    pointers: [],
    activeIndices: [],
    dimmedIndices: arr.map((_, k) => k),
    headline: `No pair sums to ${targetSum}.`,
    formula: "return null;",
    variables: {
      left: String(left),
      right: String(right),
      target: String(targetSum),
    },
  });
  return steps;
}
