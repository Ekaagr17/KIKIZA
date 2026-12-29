/**
 * Pure step-trace engine for Bubble, Selection, Insertion, Merge, and Quick Sort.
 * Zero React/DOM dependencies for direct unit testing via node:test.
 */

export type SortAlgorithm =
  "bubble" | "selection" | "insertion" | "merge" | "quick";

export interface SortStep {
  index: number;
  array: number[];
  comparing: number[];
  swapping: number[];
  pivot: number | null;
  sorted: number[];
  comparisons: number;
  swaps: number;
  headline: string;
  explanation: string;
}

export interface SortTrace {
  algorithm: SortAlgorithm;
  steps: SortStep[];
}

export function parseSortArrayInput(
  raw: string,
): { ok: true; values: number[] } | { ok: false; error: string } {
  const parts = raw
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return { ok: false, error: "Enter at least 2 integers (max 16)." };
  }
  if (parts.length > 16) {
    return { ok: false, error: "Keep the array to at most 16 integers." };
  }
  const values: number[] = [];
  for (const p of parts) {
    if (!/^-?\d+$/.test(p)) {
      return { ok: false, error: `"${p}" is not a valid integer.` };
    }
    const n = Number.parseInt(p, 10);
    if (n < -99 || n > 999) {
      return { ok: false, error: "Values must be between -99 and 999." };
    }
    values.push(n);
  }
  return { ok: true, values };
}

export function generateSortTrace(
  algorithm: SortAlgorithm,
  initial: readonly number[],
): SortTrace {
  const arr = [...initial];
  const n = arr.length;
  const steps: SortStep[] = [];
  const sortedSet = new Set<number>();
  let comparisons = 0;
  let swaps = 0;

  const push = (
    headline: string,
    explanation: string,
    opts?: { comparing?: number[]; swapping?: number[]; pivot?: number | null },
  ) => {
    steps.push({
      index: steps.length,
      array: [...arr],
      comparing: opts?.comparing ?? [],
      swapping: opts?.swapping ?? [],
      pivot: opts?.pivot ?? null,
      sorted: Array.from(sortedSet).sort((a, b) => a - b),
      comparisons,
      swaps,
      headline,
      explanation,
    });
  };

  push(
    `Start ${algorithm} sort (${n} items)`,
    "Initial unsorted array ready for step-by-step tracing.",
  );

  if (algorithm === "bubble") {
    for (let i = 0; i < n; i += 1) {
      let swapped = false;
      for (let j = 0; j < n - i - 1; j += 1) {
        comparisons += 1;
        push(
          `Compare arr[${j}]=${arr[j]} and arr[${j + 1}]=${arr[j + 1]}`,
          "If the left value exceeds the right, swap them so the largest bubbles right.",
          { comparing: [j, j + 1] },
        );
        if (arr[j]! > arr[j + 1]!) {
          [arr[j], arr[j + 1]] = [arr[j + 1]!, arr[j]!];
          swaps += 1;
          swapped = true;
          push(
            `Swap indices ${j} and ${j + 1}`,
            `Array now has ${arr[j]} before ${arr[j + 1]}.`,
            { swapping: [j, j + 1] },
          );
        }
      }
      sortedSet.add(n - i - 1);
      if (!swapped) {
        for (let k = 0; k < n - i - 1; k += 1) sortedSet.add(k);
        push("No swaps in pass — early exit", "The array is already sorted.");
        break;
      }
    }
  } else if (algorithm === "selection") {
    for (let i = 0; i < n - 1; i += 1) {
      let minIdx = i;
      for (let j = i + 1; j < n; j += 1) {
        comparisons += 1;
        push(
          `Compare arr[${j}]=${arr[j]} with min arr[${minIdx}]=${arr[minIdx]}`,
          "Track the smallest element in the unsorted suffix.",
          { comparing: [j, minIdx], pivot: minIdx },
        );
        if (arr[j]! < arr[minIdx]!) minIdx = j;
      }
      if (minIdx !== i) {
        [arr[i], arr[minIdx]] = [arr[minIdx]!, arr[i]!];
        swaps += 1;
        push(
          `Swap arr[${i}] and min arr[${minIdx}]`,
          `Placed ${arr[i]} at its final sorted position ${i}.`,
          { swapping: [i, minIdx] },
        );
      }
      sortedSet.add(i);
    }
    if (n > 0) sortedSet.add(n - 1);
  } else if (algorithm === "insertion") {
    if (n > 0) sortedSet.add(0);
    for (let i = 1; i < n; i += 1) {
      const key = arr[i]!;
      let j = i - 1;
      push(
        `Pick key = ${key} at index ${i}`,
        "Insert key into its correct slot inside the sorted left prefix.",
        { pivot: i },
      );
      while (j >= 0) {
        comparisons += 1;
        push(
          `Compare arr[${j}]=${arr[j]} > key (${key})?`,
          arr[j]! > key
            ? "Shift larger element one position right."
            : "Found insertion position.",
          { comparing: [j, j + 1], pivot: i },
        );
        if (arr[j]! > key) {
          arr[j + 1] = arr[j]!;
          arr[j] = key;
          swaps += 1;
          push(
            `Shift ${arr[j + 1]} right to index ${j + 1}`,
            "Continue scanning left while larger elements remain.",
            { swapping: [j, j + 1] },
          );
          j -= 1;
        } else {
          break;
        }
      }
      sortedSet.add(i);
    }
  } else if (algorithm === "merge") {
    const mergeSort = (l: number, r: number) => {
      if (l >= r) return;
      const mid = l + Math.floor((r - l) / 2);
      mergeSort(l, mid);
      mergeSort(mid + 1, r);

      const left = arr.slice(l, mid + 1);
      const right = arr.slice(mid + 1, r + 1);
      let i = 0;
      let j = 0;
      let k = l;
      while (i < left.length && j < right.length) {
        comparisons += 1;
        push(
          `Merge [${l}..${r}]: compare ${left[i]} vs ${right[j]}`,
          "Copy the smaller front value into the merged slice.",
          { comparing: [l + i, mid + 1 + j], pivot: mid },
        );
        if (left[i]! <= right[j]!) {
          arr[k] = left[i]!;
          i += 1;
        } else {
          arr[k] = right[j]!;
          j += 1;
        }
        swaps += 1;
        push(`Write ${arr[k]} at index ${k}`, "Merged element placed.", {
          swapping: [k],
          pivot: mid,
        });
        k += 1;
      }
      while (i < left.length) {
        arr[k] = left[i]!;
        i += 1;
        swaps += 1;
        push(`Copy remaining ${arr[k]} to index ${k}`, "Left half tail.", {
          swapping: [k],
        });
        k += 1;
      }
      while (j < right.length) {
        arr[k] = right[j]!;
        j += 1;
        swaps += 1;
        push(`Copy remaining ${arr[k]} to index ${k}`, "Right half tail.", {
          swapping: [k],
        });
        k += 1;
      }
      if (l === 0 && r === n - 1) {
        for (let idx = 0; idx < n; idx += 1) sortedSet.add(idx);
      }
    };
    mergeSort(0, n - 1);
  } else {
    const quickSort = (l: number, r: number) => {
      if (l > r) return;
      if (l === r) {
        sortedSet.add(l);
        return;
      }
      const pivotVal = arr[r]!;
      let i = l;
      push(
        `Partition [${l}..${r}] with pivot ${pivotVal} (index ${r})`,
        "Elements <= pivot move left; larger elements stay right.",
        { pivot: r },
      );
      for (let j = l; j < r; j += 1) {
        comparisons += 1;
        push(
          `Compare arr[${j}]=${arr[j]} <= pivot (${pivotVal})?`,
          "Advance boundary when element belongs left of pivot.",
          { comparing: [j, r], pivot: r },
        );
        if (arr[j]! <= pivotVal) {
          if (i !== j) {
            [arr[i], arr[j]] = [arr[j]!, arr[i]!];
            swaps += 1;
            push(
              `Swap arr[${i}] and arr[${j}]`,
              "Moved smaller value into the left partition.",
              { swapping: [i, j], pivot: r },
            );
          }
          i += 1;
        }
      }
      if (i !== r) {
        [arr[i], arr[r]] = [arr[r]!, arr[i]!];
        swaps += 1;
      }
      sortedSet.add(i);
      push(
        `Pivot ${pivotVal} settled at index ${i}`,
        "Everything left is <= pivot; everything right is > pivot.",
        { swapping: [i], pivot: i },
      );
      quickSort(l, i - 1);
      quickSort(i + 1, r);
    };
    quickSort(0, n - 1);
  }

  for (let i = 0; i < n; i += 1) sortedSet.add(i);
  push(
    `Sorted complete (${comparisons} comparisons, ${swaps} writes/swaps)`,
    `Final ascending order: [${arr.join(", ")}].`,
  );

  return { algorithm, steps };
}
