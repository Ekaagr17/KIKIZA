import type { TopicDetailResponse } from "@praxis/contracts";

export type WorkbenchLanguage = "python" | "c" | "java";

export interface LanguageMeta {
  id: WorkbenchLanguage;
  label: string;
  fileName: string;
  editorAriaLabel: string;
  liveExecutionSupported: boolean;
}

export const WORKBENCH_LANGUAGES: readonly LanguageMeta[] = [
  {
    id: "python",
    label: "Python 3.14",
    fileName: "main.py",
    editorAriaLabel: "Python code editor",
    liveExecutionSupported: true,
  },
  {
    id: "c",
    label: "C (GCC)",
    fileName: "main.c",
    editorAriaLabel: "C code editor",
    liveExecutionSupported: false,
  },
  {
    id: "java",
    label: "Java 21",
    fileName: "Main.java",
    editorAriaLabel: "Java code editor",
    liveExecutionSupported: false,
  },
];

export const LANGUAGE_META_BY_ID: Record<WorkbenchLanguage, LanguageMeta> = {
  python: WORKBENCH_LANGUAGES[0]!,
  c: WORKBENCH_LANGUAGES[1]!,
  java: WORKBENCH_LANGUAGES[2]!,
};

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

export interface LanguageStarterPreset {
  code: string;
  defaultPrediction: string;
  demoStdout: string;
  demoTrace: Record<string, unknown>;
}

const PYTHON_ALIASING_CODE = `def append_value(alias, value):
    alias.append(value)
    return len(alias)


data = [10, 20]
ref = data
count = append_value(ref, 30)
print("count:", count, "data:", data)
`;

const C_POINTERS_CODE = `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int a = 10;
    int *p = &a;
    *p = 25;
    int *arr = malloc(3 * sizeof(int));
    arr[0] = 4;
    arr[1] = 8;
    arr[2] = 12;
    printf("%d %d\\n", a, arr[2]);
    free(arr);
    return 0;
}
`;

const JAVA_REFERENCES_CODE = `class Box {
    int value;
    Box(int value) { this.value = value; }
}

public class Main {
    static void update(Box ref, int[] scores) {
        ref.value = 42;
        scores[1] = 99;
    }

    public static void main(String[] args) {
        Box first = new Box(10);
        Box alias = first;
        int[] scores = {90, 95, 100};
        update(alias, scores);
        System.out.println(first.value + " " + scores[1]);
    }
}
`;

export const LANGUAGE_STARTERS: Record<
  WorkbenchLanguage,
  LanguageStarterPreset
> = {
  python: {
    code: PYTHON_ALIASING_CODE,
    defaultPrediction: "count: 3 data: [10, 20, 30]",
    demoStdout: "count: 3 data: [10, 20, 30]\n",
    demoTrace: {
      trace_schema_version: 1,
      language: "python",
      status: "succeeded",
      truncated: false,
      truncation_reason: null,
      step_count: 6,
      error: null,
      steps: [
        {
          index: 0,
          event: "line",
          line: 6,
          depth: 1,
          frames: [
            {
              name: "<module>",
              line: 6,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 2,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 1,
          event: "line",
          line: 7,
          depth: 1,
          frames: [
            {
              name: "<module>",
              line: 7,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 2,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 2,
          event: "call",
          line: 1,
          depth: 2,
          frames: [
            {
              name: "<module>",
              line: 8,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
              },
            },
            {
              name: "append_value",
              line: 1,
              locals: {
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                value: { kind: "int", value: 30, declared_type: "int" },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 2,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 3,
          event: "line",
          line: 2,
          depth: 2,
          frames: [
            {
              name: "<module>",
              line: 8,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
              },
            },
            {
              name: "append_value",
              line: 2,
              locals: {
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                value: { kind: "int", value: 30, declared_type: "int" },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 3,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
                { kind: "int", value: 30 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 4,
          event: "return",
          line: 3,
          depth: 2,
          frames: [
            {
              name: "<module>",
              line: 8,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
              },
            },
            {
              name: "append_value",
              line: 3,
              locals: {
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                value: { kind: "int", value: 30, declared_type: "int" },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 3,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
                { kind: "int", value: 30 },
              ],
              truncated: false,
            },
          },
          return_value: { kind: "int", value: 3 },
          stdout_delta: "",
        },
        {
          index: 5,
          event: "line",
          line: 9,
          depth: 1,
          frames: [
            {
              name: "<module>",
              line: 9,
              locals: {
                data: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "list[int]",
                  points_to: "obj_1",
                },
                count: { kind: "int", value: 3, declared_type: "int" },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "list",
              declared_type: "list",
              length: 3,
              items: [
                { kind: "int", value: 10 },
                { kind: "int", value: 20 },
                { kind: "int", value: 30 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "count: 3 data: [10, 20, 30]\n",
        },
      ],
    },
  },
  c: {
    code: C_POINTERS_CODE,
    defaultPrediction: "25 12",
    demoStdout: "25 12\n",
    demoTrace: {
      trace_schema_version: 1,
      language: "c",
      status: "succeeded",
      truncated: false,
      truncation_reason: null,
      step_count: 6,
      error: null,
      steps: [
        {
          index: 0,
          event: "line",
          line: 5,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 5,
              locals: {
                a: {
                  kind: "int",
                  value: 10,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
              },
            },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 1,
          event: "line",
          line: 6,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 6,
              locals: {
                a: {
                  kind: "int",
                  value: 10,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  declared_type: "int *",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                },
              },
            },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 2,
          event: "line",
          line: 7,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 7,
              locals: {
                a: {
                  kind: "int",
                  value: 25,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  declared_type: "int *",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                },
              },
            },
          ],
          heap: {},
          stdout_delta: "",
        },
        {
          index: 3,
          event: "line",
          line: 8,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 8,
              locals: {
                a: {
                  kind: "int",
                  value: 25,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  declared_type: "int *",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                },
                arr: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "int *",
                  address: "0x7ffe20",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "array",
              declared_type: "int[3]",
              address: "0x55a010",
              length: 3,
              items: [
                { kind: "int", value: 0 },
                { kind: "int", value: 0 },
                { kind: "int", value: 0 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 4,
          event: "line",
          line: 12,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 12,
              locals: {
                a: {
                  kind: "int",
                  value: 25,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  declared_type: "int *",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                },
                arr: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "int *",
                  address: "0x7ffe20",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "array",
              declared_type: "int[3]",
              address: "0x55a010",
              length: 3,
              items: [
                { kind: "int", value: 4 },
                { kind: "int", value: 8 },
                { kind: "int", value: 12 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "25 12\n",
        },
        {
          index: 5,
          event: "line",
          line: 13,
          depth: 1,
          frames: [
            {
              name: "main",
              line: 13,
              locals: {
                a: {
                  kind: "int",
                  value: 25,
                  declared_type: "int",
                  address: "0x7ffe10",
                },
                p: {
                  kind: "str",
                  value: "0x7ffe10",
                  declared_type: "int *",
                  address: "0x7ffe18",
                  points_to: "0x7ffe10",
                },
                arr: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "int *",
                  address: "0x7ffe20",
                  points_to: "obj_1",
                  freed: true,
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "array",
              declared_type: "int[3]",
              address: "0x55a010",
              length: 3,
              freed: true,
              items: [
                { kind: "int", value: 4 },
                { kind: "int", value: 8 },
                { kind: "int", value: 12 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
      ],
    },
  },
  java: {
    code: JAVA_REFERENCES_CODE,
    defaultPrediction: "42 99",
    demoStdout: "42 99\n",
    demoTrace: {
      trace_schema_version: 1,
      language: "java",
      status: "succeeded",
      truncated: false,
      truncation_reason: null,
      step_count: 6,
      error: null,
      steps: [
        {
          index: 0,
          event: "line",
          line: 13,
          depth: 1,
          frames: [
            {
              name: "Main.main",
              line: 13,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 10, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 1,
          event: "line",
          line: 14,
          depth: 1,
          frames: [
            {
              name: "Main.main",
              line: 14,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a02",
                  points_to: "obj_1",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 10, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 2,
          event: "line",
          line: 15,
          depth: 1,
          frames: [
            {
              name: "Main.main",
              line: 15,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a02",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1a03",
                  points_to: "obj_2",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 10, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
            obj_2: {
              kind: "array",
              declared_type: "int[3]",
              address: "0xcafe20",
              length: 3,
              items: [
                { kind: "int", value: 90 },
                { kind: "int", value: 95 },
                { kind: "int", value: 100 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 3,
          event: "call",
          line: 7,
          depth: 2,
          frames: [
            {
              name: "Main.main",
              line: 16,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a02",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1a03",
                  points_to: "obj_2",
                },
              },
            },
            {
              name: "Main.update",
              line: 7,
              locals: {
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1b01",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1b02",
                  points_to: "obj_2",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 10, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
            obj_2: {
              kind: "array",
              declared_type: "int[3]",
              address: "0xcafe20",
              length: 3,
              items: [
                { kind: "int", value: 90 },
                { kind: "int", value: 95 },
                { kind: "int", value: 100 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 4,
          event: "line",
          line: 9,
          depth: 2,
          frames: [
            {
              name: "Main.main",
              line: 16,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a02",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1a03",
                  points_to: "obj_2",
                },
              },
            },
            {
              name: "Main.update",
              line: 9,
              locals: {
                ref: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1b01",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1b02",
                  points_to: "obj_2",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 42, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
            obj_2: {
              kind: "array",
              declared_type: "int[3]",
              address: "0xcafe20",
              length: 3,
              items: [
                { kind: "int", value: 90 },
                { kind: "int", value: 99 },
                { kind: "int", value: 100 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "",
        },
        {
          index: 5,
          event: "line",
          line: 17,
          depth: 1,
          frames: [
            {
              name: "Main.main",
              line: 17,
              locals: {
                first: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a01",
                  points_to: "obj_1",
                },
                alias: {
                  kind: "ref",
                  id: "obj_1",
                  declared_type: "Box",
                  address: "0x1a02",
                  points_to: "obj_1",
                },
                scores: {
                  kind: "ref",
                  id: "obj_2",
                  declared_type: "int[]",
                  address: "0x1a03",
                  points_to: "obj_2",
                },
              },
            },
          ],
          heap: {
            obj_1: {
              kind: "object",
              label: "Box",
              declared_type: "Box",
              address: "0xcafe01",
              length: 1,
              entries: [
                [
                  { kind: "str", value: "value" },
                  { kind: "int", value: 42, declared_type: "int" },
                ],
              ],
              truncated: false,
            },
            obj_2: {
              kind: "array",
              declared_type: "int[3]",
              address: "0xcafe20",
              length: 3,
              items: [
                { kind: "int", value: 90 },
                { kind: "int", value: 99 },
                { kind: "int", value: 100 },
              ],
              truncated: false,
            },
          },
          stdout_delta: "42 99\n",
        },
      ],
    },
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
        "Explore and trace code execution for this topic.",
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
    title: `${topic.title} — Code & Memory Lab (Synthetic Demo)`,
    problemStatement:
      topic.summary ??
      "Experiment with code and step through Stack frames, Heap objects, and pointer arrows using Demo Trace or live Python Trace mode.",
    constraints: [
      "Live sandbox runs Python 3.14 in an isolated worker when enabled.",
      "C (GCC) and Java 21 provide interactive client-side Demo Traces.",
    ],
    examples: [
      {
        input: "No stdin required",
        output: "Demonstrates variable aliasing, pointers, and call frames.",
      },
    ],
    starterCode: PYTHON_ALIASING_CODE,
    defaultStdin: "",
    defaultPrediction: "count: 3 data: [10, 20, 30]",
  };
}
