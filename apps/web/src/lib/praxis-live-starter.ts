import type { TopicDetailResponse } from "@praxis/contracts";

export interface PraxisLiveLabConfig {
  title: string;
  problemStatement: string;
  constraints: string[];
  examples: Array<{ input: string; output: string; note?: string }>;
  starterCode: string;
  defaultStdin: string;
  defaultPrediction: string;
}

const DEMO_STARTERS: Record<string, PraxisLiveLabConfig> = {
  "binary-search": {
    title: "Binary Search — Trace Midpoint & Bounds",
    problemStatement:
      "Implement iterative binary search on a sorted list of integers and print the matching index (or -1 if missing). Use Trace mode to watch low, mid, and high narrow at every iteration.",
    constraints: [
      "Input array is sorted in ascending order.",
      "Do not mutate the input list.",
      "Target runtime: O(log n) comparisons.",
    ],
    examples: [
      {
        input: "nums = [4, 9, 13, 18, 25, 31, 37, 44], target = 37",
        output: "6",
        note: "37 sits at index 6.",
      },
      {
        input: "nums = [4, 9, 13, 18, 25], target = 20",
        output: "-1",
      },
    ],
    starterCode: `def binary_search(nums, target):
    low = 0
    high = len(nums) - 1
    while low <= high:
        mid = low + (high - low) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1


values = [4, 9, 13, 18, 25, 31, 37, 44]
idx = binary_search(values, 37)
print(idx)
`,
    defaultStdin: "",
    defaultPrediction: "6",
  },
  "linear-search": {
    title: "Linear Search — Compare Sequential Scan",
    problemStatement:
      "Scan an unsorted list from left to right until you find target or exhaust every element. Compare step counts against Binary Search.",
    constraints: [
      "Works on unsorted lists.",
      "Returns the first matching index or -1.",
    ],
    examples: [
      {
        input: "nums = [14, 7, 29, 3, 18, 42], target = 18",
        output: "4",
      },
    ],
    starterCode: `def linear_search(nums, target):
    for i in range(len(nums)):
        if nums[i] == target:
            return i
    return -1


values = [14, 7, 29, 3, 18, 42]
print(linear_search(values, 18))
`,
    defaultStdin: "",
    defaultPrediction: "4",
  },
};

export function resolvePraxisLiveConfig(
  topic: TopicDetailResponse,
): PraxisLiveLabConfig {
  const labBlock = topic.content_blocks.find(
    (b) => b.pillar === "praxis_live" && b.payload_json,
  );
  const payload = labBlock?.payload_json ?? {};
  const fallback = DEMO_STARTERS[topic.slug];

  const starterFromBlock =
    typeof payload.starterCode === "string" && payload.starterCode.trim()
      ? payload.starterCode
      : null;

  if (starterFromBlock) {
    const constraints = Array.isArray(payload.constraints)
      ? payload.constraints.filter((c): c is string => typeof c === "string")
      : (fallback?.constraints ?? []);
    const examples = Array.isArray(payload.examples)
      ? payload.examples.filter(
          (e): e is { input: string; output: string; note?: string } =>
            typeof e === "object" &&
            e !== null &&
            typeof (e as Record<string, unknown>).input === "string" &&
            typeof (e as Record<string, unknown>).output === "string",
        )
      : (fallback?.examples ?? []);

    return {
      title: labBlock?.title ?? topic.title,
      problemStatement:
        labBlock?.body_markdown ??
        fallback?.problemStatement ??
        "Explore and trace Python execution for this topic.",
      constraints,
      examples,
      starterCode: starterFromBlock,
      defaultStdin:
        typeof payload.defaultStdin === "string" ? payload.defaultStdin : "",
      defaultPrediction:
        typeof payload.defaultPrediction === "string"
          ? payload.defaultPrediction
          : "",
    };
  }

  if (fallback) return fallback;

  return {
    title: `${topic.title} — Python Sandbox (Synthetic Demo)`,
    problemStatement:
      topic.summary ??
      "Experiment with Python code and step through variable snapshots and call frames using Trace mode. Note: starter code is synthetic demonstration material.",
    constraints: [
      "Runs in an isolated Python 3.14 worker when execution is enabled.",
      "No network access, host files, or external packages.",
    ],
    examples: [
      {
        input: "No stdin required",
        output: "Demonstrates local variable aliasing & function call frames.",
      },
    ],
    starterCode: `# Synthetic starter example for ${topic.title}
def double_items(nums):
    alias = nums
    for i in range(len(alias)):
        alias[i] = alias[i] * 2
    return len(alias)


data = [2, 4, 6]
count = double_items(data)
print("count:", count, "data:", data)
`,
    defaultStdin: "",
    defaultPrediction: "count: 3 data: [4, 8, 12]",
  };
}
