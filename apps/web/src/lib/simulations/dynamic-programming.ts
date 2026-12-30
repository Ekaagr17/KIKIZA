/**
 * Pure step-by-step 2D Dynamic Programming simulation engine:
 * 1. knapsack-01: cell-by-cell fill with parent dependency highlights & optimal traceback.
 * 2. lcs: Longest Common Subsequence 2D table with diagonal match vs top/left max.
 */

export type DpMode = "knapsack-01" | "lcs";

export interface DpCellCoord {
  r: number;
  c: number;
}

export interface DpStep {
  table: Array<Array<number | null>>;
  rowLabels: string[];
  colLabels: string[];
  activeCell: DpCellCoord | null;
  parentCells: DpCellCoord[];
  tracebackCells: DpCellCoord[];
  formula: string;
  headline: string;
  activeCodeLine: number;
}

export const DP_CODE_LINES: Record<DpMode, readonly string[]> = {
  "knapsack-01": [
    "for i = 0..n:",
    "  for w = 0..W:",
    "    if i == 0 or w == 0: dp[i][w] = 0",
    "    else if wt[i] <= w:",
    "      dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w-wt[i]])",
    "    else:",
    "      dp[i][w] = dp[i-1][w]",
  ],
  lcs: [
    "for i = 0..m:",
    "  for j = 0..n:",
    "    if i == 0 or j == 0: dp[i][j] = 0",
    "    else if A[i-1] == B[j-1]:",
    "      dp[i][j] = 1 + dp[i-1][j-1]",
    "    else:",
    "      dp[i][j] = max(dp[i-1][j], dp[i][j-1])",
  ],
};

function cloneTable(
  t: Array<Array<number | null>>,
): Array<Array<number | null>> {
  return t.map((row) => [...row]);
}

export function generateKnapsackDpTrace(): DpStep[] {
  const weights = [2, 3, 4];
  const values = [3, 4, 5];
  const cap = 5;
  const n = weights.length;
  const rowLabels = ["0 items", "I1 (w=2,v=3)", "I2 (w=3,v=4)", "I3 (w=4,v=5)"];
  const colLabels = Array.from({ length: cap + 1 }, (_, w) => `w=${w}`);
  const dp: Array<Array<number | null>> = Array.from({ length: n + 1 }, () =>
    Array<number | null>(cap + 1).fill(null),
  );
  const steps: DpStep[] = [];

  for (let i = 0; i <= n; i++) {
    for (let w = 0; w <= cap; w++) {
      if (i === 0 || w === 0) {
        dp[i]![w] = 0;
        steps.push({
          table: cloneTable(dp),
          rowLabels,
          colLabels,
          activeCell: { r: i, c: w },
          parentCells: [],
          tracebackCells: [],
          formula: `dp[${i}][${w}] = 0`,
          headline: `Base case: dp[${i}][${w}] = 0.`,
          activeCodeLine: 3,
        });
      } else {
        const wt = weights[i - 1]!;
        const val = values[i - 1]!;
        const exclude = dp[i - 1]![w] ?? 0;
        if (wt <= w) {
          const include = val + (dp[i - 1]![w - wt] ?? 0);
          dp[i]![w] = Math.max(exclude, include);
          steps.push({
            table: cloneTable(dp),
            rowLabels,
            colLabels,
            activeCell: { r: i, c: w },
            parentCells: [
              { r: i - 1, c: w },
              { r: i - 1, c: w - wt },
            ],
            tracebackCells: [],
            formula: `max(dp[${i - 1}][${w}]=${exclude}, ${val}+dp[${i - 1}][${w - wt}]=${include}) = ${dp[i]![w]}`,
            headline: `dp[${i}][${w}] = max(${exclude}, ${include}) = ${dp[i]![w]}.`,
            activeCodeLine: 5,
          });
        } else {
          dp[i]![w] = exclude;
          steps.push({
            table: cloneTable(dp),
            rowLabels,
            colLabels,
            activeCell: { r: i, c: w },
            parentCells: [{ r: i - 1, c: w }],
            tracebackCells: [],
            formula: `wt=${wt} > ${w} → copy dp[${i - 1}][${w}] = ${exclude}`,
            headline: `Item ${i} too heavy (${wt} > ${w}) — carry ${exclude} down.`,
            activeCodeLine: 7,
          });
        }
      }
    }
  }

  // Optimal traceback
  const trace: DpCellCoord[] = [];
  let r = n;
  let c = cap;
  while (r > 0 && c >= 0) {
    trace.push({ r, c });
    if (dp[r]![c] !== dp[r - 1]![c]) {
      c -= weights[r - 1]!;
    }
    r--;
  }
  trace.push({ r: 0, c: Math.max(0, c) });

  steps.push({
    table: cloneTable(dp),
    rowLabels,
    colLabels,
    activeCell: null,
    parentCells: [],
    tracebackCells: trace,
    formula: `Optimal profit = ${dp[n]![cap]} (items I1 + I2, total w=5)`,
    headline: `Complete! Optimal knapsack value is ${dp[n]![cap]}.`,
    activeCodeLine: 5,
  });
  return steps;
}

export function generateLcsDpTrace(strA = "ABCB", strB = "BDCB"): DpStep[] {
  const m = strA.length;
  const n = strB.length;
  const rowLabels = ["ε", ...strA.split("")];
  const colLabels = ["ε", ...strB.split("")];
  const dp: Array<Array<number | null>> = Array.from({ length: m + 1 }, () =>
    Array<number | null>(n + 1).fill(null),
  );
  const steps: DpStep[] = [];

  for (let i = 0; i <= m; i++) {
    for (let j = 0; j <= n; j++) {
      if (i === 0 || j === 0) {
        dp[i]![j] = 0;
        steps.push({
          table: cloneTable(dp),
          rowLabels,
          colLabels,
          activeCell: { r: i, c: j },
          parentCells: [],
          tracebackCells: [],
          formula: `dp[${i}][${j}] = 0`,
          headline: `Base case: dp[${i}][${j}] = 0.`,
          activeCodeLine: 3,
        });
      } else if (strA[i - 1] === strB[j - 1]) {
        const diag = dp[i - 1]![j - 1] ?? 0;
        dp[i]![j] = diag + 1;
        steps.push({
          table: cloneTable(dp),
          rowLabels,
          colLabels,
          activeCell: { r: i, c: j },
          parentCells: [{ r: i - 1, c: j - 1 }],
          tracebackCells: [],
          formula: `'${strA[i - 1]}' == '${strB[j - 1]}' → 1 + dp[${i - 1}][${j - 1}] = ${dp[i]![j]}`,
          headline: `Match '${strA[i - 1]}'! Diagonal + 1 → ${dp[i]![j]}.`,
          activeCodeLine: 5,
        });
      } else {
        const top = dp[i - 1]![j] ?? 0;
        const left = dp[i]![j - 1] ?? 0;
        dp[i]![j] = Math.max(top, left);
        steps.push({
          table: cloneTable(dp),
          rowLabels,
          colLabels,
          activeCell: { r: i, c: j },
          parentCells: [
            { r: i - 1, c: j },
            { r: i, c: j - 1 },
          ],
          tracebackCells: [],
          formula: `max(top=${top}, left=${left}) = ${dp[i]![j]}`,
          headline: `'${strA[i - 1]}' ≠ '${strB[j - 1]}' — take max(${top}, ${left}) = ${dp[i]![j]}.`,
          activeCodeLine: 7,
        });
      }
    }
  }

  const trace: DpCellCoord[] = [];
  const matched: string[] = [];
  let r = m;
  let c = n;
  while (r > 0 && c > 0) {
    trace.push({ r, c });
    if (strA[r - 1] === strB[c - 1]) {
      matched.push(strA[r - 1]!);
      r--;
      c--;
    } else if ((dp[r - 1]![c] ?? 0) >= (dp[r]![c - 1] ?? 0)) {
      r--;
    } else {
      c--;
    }
  }
  const lcsStr = matched.reverse().join("");
  steps.push({
    table: cloneTable(dp),
    rowLabels,
    colLabels,
    activeCell: null,
    parentCells: [],
    tracebackCells: trace,
    formula: `LCS length = ${dp[m]![n]} ("${lcsStr}")`,
    headline: `Complete! Longest Common Subsequence length is ${dp[m]![n]}.`,
    activeCodeLine: 5,
  });
  return steps;
}

export function generateDpTrace(
  mode: DpMode,
  lcsA = "ABCB",
  lcsB = "BDCB",
): DpStep[] {
  return mode === "lcs"
    ? generateLcsDpTrace(lcsA, lcsB)
    : generateKnapsackDpTrace();
}
