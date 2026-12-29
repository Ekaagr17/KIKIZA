/**
 * Explicit TopicBlueprint catalog covering all 122 approved topics in praxis_v6
 * (22 technical subjects, excluding EC-6 and PROJ4146).
 */

import type { SimulatorId } from "./registry.ts";

export interface TopicCodeChallenge {
  language: "c" | "python" | "java";
  title: string;
  prompt: string;
  starterCode: string;
}

export interface TopicBlueprint {
  topicSlug: string;
  subjectCode: string;
  headline: string;
  operationSummary: string;
  simulatorId: SimulatorId;
  initialMode?: string;
  codeChallenge?: TopicCodeChallenge;
}

const C_REVERSE_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "Reverse an Array In-Place",
  prompt:
    "Write reverseArray(int arr[], int n) using two pointers (left, right) and print the result.",
  starterCode: `#include <stdio.h>

void reverseArray(int arr[], int n) {
    int left = 0, right = n - 1;
    while (left < right) {
        int tmp = arr[left];
        arr[left] = arr[right];
        arr[right] = tmp;
        left++;
        right--;
    }
}

int main(void) {
    int arr[] = {10, 20, 30, 40, 50};
    int n = 5;
    reverseArray(arr, n);
    for (int i = 0; i < n; i++) printf("%d ", arr[i]);
    printf("\\n");
    return 0;
}
`,
};

const C_PTR_SWAP_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "Swap Values Using Pointers",
  prompt: "Trace pointer dereferencing (*a, *b) while swapping two integers.",
  starterCode: `#include <stdio.h>

void swapPtr(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

int main(void) {
    int x = 12, y = 48;
    swapPtr(&x, &y);
    printf("x=%d y=%d\\n", x, y);
    return 0;
}
`,
};

const C_LOOP_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "Linear Scan Loop in C",
  prompt: "Scan an integer array with a for loop and print the matching index.",
  starterCode: `#include <stdio.h>

int main(void) {
    int arr[] = {14, 7, 29, 3, 18, 42};
    int target = 18;
    int idx = -1;
    for (int i = 0; i < 6; i++) {
        if (arr[i] == target) { idx = i; break; }
    }
    printf("index=%d\\n", idx);
    return 0;
}
`,
};

const C_MALLOC_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "Dynamic Array with malloc / free",
  prompt: "Allocate a heap array, fill squares, print them, and free safely.",
  starterCode: `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n = 4;
    int *arr = (int *)malloc((size_t)n * sizeof(int));
    if (!arr) return 1;
    for (int i = 0; i < n; i++) arr[i] = (i + 1) * (i + 1);
    for (int i = 0; i < n; i++) printf("%d ", arr[i]);
    printf("\\n");
    free(arr);
    arr = NULL;
    return 0;
}
`,
};

const PY_REVERSE_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Reverse List with Two Pointers",
  prompt: "Implement reverse_list(nums) in-place using left and right indices.",
  starterCode: `def reverse_list(nums):
    left, right = 0, len(nums) - 1
    while left < right:
        nums[left], nums[right] = nums[right], nums[left]
        left += 1
        right -= 1
    return nums

data = [10, 20, 30, 40, 50]
print(reverse_list(data))
`,
};

const PY_STACK_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Stack Push / Pop Trace",
  prompt: "Simulate LIFO stack operations and inspect the top element.",
  starterCode: `stack = []
for val in [10, 20, 30]:
    stack.append(val)
print("pop:", stack.pop(), "top:", stack[-1])
`,
};

const PY_BST_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "BST Insert & Inorder Traversal",
  prompt:
    "Insert values into a Binary Search Tree and print sorted inorder output.",
  starterCode: `class Node:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None

def insert(root, val):
    if root is None:
        return Node(val)
    if val < root.val:
        root.left = insert(root.left, val)
    elif val > root.val:
        root.right = insert(root.right, val)
    return root

def inorder(node):
    return inorder(node.left) + [node.val] + inorder(node.right) if node else []

root = None
for v in [50, 30, 70, 20, 40, 60]:
    root = insert(root, v)
print(inorder(root))
`,
};

const PY_SORT_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Bubble / Insertion Sort Trace",
  prompt: "Sort a list step by step and print the final ascending array.",
  starterCode: `def insertion_sort(nums):
    for i in range(1, len(nums)):
        key = nums[i]
        j = i - 1
        while j >= 0 and nums[j] > key:
            nums[j + 1] = nums[j]
            j -= 1
        nums[j + 1] = key
    return nums

print(insertion_sort([29, 10, 14, 37, 13]))
`,
};

const PY_MC_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Monte Carlo π Estimator",
  prompt:
    "Estimate π using deterministic pseudo-random samples inside the unit circle.",
  starterCode: `seed = 42
def rand():
    global seed
    seed = (1664525 * seed + 1013904223) & 0xFFFFFFFF
    return seed / 0x100000000

inside = 0
total = 200
for _ in range(total):
    x, y = rand() * 2 - 1, rand() * 2 - 1
    if x * x + y * y <= 1:
        inside += 1
print("pi_est:", round(4 * inside / total, 4))
`,
};

const PY_SQL_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Simulate INNER JOIN in Python",
  prompt: "Match student rows against enrollments on student_id.",
  starterCode: `students = [(101, "Aarav"), (102, "Diya"), (103, "Kabir")]
enrollments = [(101, "DBMS"), (101, "OS"), (102, "DBMS")]
joined = [(sid, name, course) for sid, name in students for esid, course in enrollments if sid == esid]
print(joined)
`,
};

const PY_AI_CHALLENGE: TopicCodeChallenge = {
  language: "python",
  title: "Single-Step Perceptron Update",
  prompt: "Compute sigmoid output and apply one gradient descent update step.",
  starterCode: `import math

x1, x2 = 1.0, 0.6
w1, w2, b = 0.5, -0.4, 0.1
target, lr = 1.0, 0.6

z = x1 * w1 + x2 * w2 + b
y_hat = 1.0 / (1.0 + math.exp(-z))
loss = 0.5 * (y_hat - target) ** 2
grad = (y_hat - target) * y_hat * (1 - y_hat)
w1 -= lr * grad * x1
w2 -= lr * grad * x2
print(round(y_hat, 4), round(loss, 4), round(w1, 4), round(w2, 4))
`,
};

const C_OS_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "FCFS Waiting & Turnaround Time",
  prompt: "Compute waiting time and turnaround time for 3 processes in C.",
  starterCode: `#include <stdio.h>

int main(void) {
    int burst[] = {5, 3, 8};
    int wt = 0;
    for (int i = 0; i < 3; i++) {
        int tat = wt + burst[i];
        printf("P%d WT=%d TAT=%d\\n", i + 1, wt, tat);
        wt += burst[i];
    }
    return 0;
}
`,
};

const C_CRYPTO_CHALLENGE: TopicCodeChallenge = {
  language: "c",
  title: "Caesar Shift Cipher in C",
  prompt: "Encrypt uppercase letters by a fixed shift k modulo 26.",
  starterCode: `#include <stdio.h>

int main(void) {
    char msg[] = "PRAXIS";
    int k = 5;
    for (int i = 0; msg[i] != '\\0'; i++) {
        msg[i] = (char)(((msg[i] - 'A' + k) % 26) + 'A');
    }
    printf("%s\\n", msg);
    return 0;
}
`,
};

const JAVA_OOP_CHALLENGE: TopicCodeChallenge = {
  language: "java",
  title: "Stack Encapsulation in Java",
  prompt: "Trace object fields and method calls across a minimal Java class.",
  starterCode: `public class Main {
    static class Counter {
        int value = 0;
        void inc(int by) { value += by; }
    }

    public static void main(String[] args) {
        Counter c = new Counter();
        c.inc(5);
        c.inc(3);
        System.out.println("value=" + c.value);
    }
}
`,
};

function bp(
  topicSlug: string,
  subjectCode: string,
  headline: string,
  operationSummary: string,
  simulatorId: SimulatorId,
  initialMode?: string,
  codeChallenge?: TopicCodeChallenge,
): TopicBlueprint {
  return {
    topicSlug,
    subjectCode,
    headline,
    operationSummary,
    simulatorId,
    initialMode,
    codeChallenge,
  };
}

const ENTRIES: TopicBlueprint[] = [
  // CSDS4004P — Generative AI (4)
  bp(
    "csds4004p-u1",
    "CSDS4004P",
    "Encoder–Decoder Perceptron Forward Pass",
    "Tune weights, bias, and activation to inspect latent reconstruction loss.",
    "neural-net",
    undefined,
    PY_AI_CHALLENGE,
  ),
  bp(
    "csds4004p-u2",
    "CSDS4004P",
    "Gradient Flow in Generative Models",
    "Adjust activations and apply gradient steps mirroring GAN/RNN updates.",
    "neural-net",
    undefined,
    PY_AI_CHALLENGE,
  ),
  bp(
    "csds4004p-u3",
    "CSDS4004P",
    "Attention & Neuron Optimization",
    "Step through loss minimization with Sigmoid, ReLU, and Tanh responses.",
    "neural-net",
    undefined,
    PY_AI_CHALLENGE,
  ),
  bp(
    "csds4004p-u4",
    "CSDS4004P",
    "Bias, Thresholding & Model Audits",
    "Test decision sensitivity under small input perturbations.",
    "neural-net",
    undefined,
    PY_AI_CHALLENGE,
  ),

  // CSEG1021 — Python Programming (6)
  bp(
    "cseg1021-u1",
    "CSEG1021",
    "Loop Index & Sequential Scan",
    "Trace index variable i iterating across a Python list.",
    "array-pointer",
    "linear-search",
    PY_REVERSE_CHALLENGE,
  ),
  bp(
    "cseg1021-u2",
    "CSEG1021",
    "In-Place List Reversal",
    "Watch left and right pointers swap Python list elements in place.",
    "array-pointer",
    "array-reverse",
    PY_REVERSE_CHALLENGE,
  ),
  bp(
    "cseg1021-u3",
    "CSEG1021",
    "Stack Frames & Exception Unwinding",
    "Visualize LIFO push/pop frames matching Python call/unwind behavior.",
    "stack",
    undefined,
    PY_STACK_CHALLENGE,
  ),
  bp(
    "cseg1021-u4",
    "CSEG1021",
    "SQL Query Binding & Result Joins",
    "Inspect relational rows joined and filtered from Python apps.",
    "database-relational",
    "sql-join",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg1021-u5",
    "CSEG1021",
    "Object Stack & Heap Operations",
    "Track LIFO operations alongside object references in memory.",
    "stack",
    undefined,
    PY_STACK_CHALLENGE,
  ),
  bp(
    "cseg1021-u6",
    "CSEG1021",
    "Regression Line & MSE Fitting",
    "Fit a trend line and run a single gradient descent update.",
    "math-plots",
    "regression",
    PY_MC_CHALLENGE,
  ),

  // CSEG1027 — Problem Solving (4)
  bp(
    "cseg1027-u1",
    "CSEG1027",
    "Backtracking State-Space Search",
    "Watch candidate branches expand, prune on constraint failure, and backtrack.",
    "tree-backtracking",
    "backtracking",
  ),
  bp(
    "cseg1027-u2",
    "CSEG1027",
    "Branch & Bound Optimization",
    "Prune subtrees whose upper bound cannot beat the current best profit.",
    "tree-backtracking",
    "branch-and-bound",
  ),
  bp(
    "cseg1027-u3",
    "CSEG1027",
    "Dynamic Programming — 0/1 Knapsack",
    "Fill dp[i][w] cell by cell with live parent dependency highlights.",
    "dynamic-programming",
    "knapsack-01",
  ),
  bp(
    "cseg1027-u4",
    "CSEG1027",
    "LCS Dynamic Programming",
    "Compare diagonal match (+1) vs top/left max transitions.",
    "dynamic-programming",
    "lcs",
    PY_SORT_CHALLENGE,
  ),

  // CSEG1032 — Computer Organization & Architecture (6)
  bp(
    "cseg1032-u1",
    "CSEG1032",
    "Basic Logic Gates & Truth Table",
    "Toggle binary inputs to inspect live AND/OR/XOR/NAND outputs.",
    "logic-gates",
    "basic-gates",
  ),
  bp(
    "cseg1032-u2",
    "CSEG1032",
    "Half Adder Arithmetic Circuit",
    "Trace sum (A ⊕ B) and carry (A · B) bit propagation.",
    "logic-gates",
    "half-adder",
  ),
  bp(
    "cseg1032-u3",
    "CSEG1032",
    "SR Flip-Flop Control Latch",
    "Step set/reset inputs to observe sequential state memory.",
    "logic-gates",
    "sr-flip-flop",
  ),
  bp(
    "cseg1032-u4",
    "CSEG1032",
    "Memory Indexing & Binary Search",
    "Halve sorted address ranges using low, mid, and high bounds.",
    "array-pointer",
    "binary-search",
  ),
  bp(
    "cseg1032-u5",
    "CSEG1032",
    "4:1 Multiplexer I/O Routing",
    "Select data lines dynamically with 2-bit selector inputs.",
    "logic-gates",
    "mux-4to1",
  ),
  bp(
    "cseg1032-u6",
    "CSEG1032",
    "Full Adder & Pipeline Stage Flow",
    "Observe ripple-carry and bit selection across staged circuits.",
    "logic-gates",
    "full-adder",
  ),

  // CSEG1041 — Programming in C (6)
  bp(
    "cseg1041-u1",
    "CSEG1041",
    "Sequential Step & Decision Flow",
    "Walk through state transitions before writing C control flow.",
    "automata-compiler",
    "dfa",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg1041-u2",
    "CSEG1041",
    "Loop Counter & Linear Scan",
    "Watch index i advance through array elements comparing target.",
    "array-pointer",
    "linear-search",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg1041-u3",
    "CSEG1041",
    "Reverse Array with Two Pointers",
    "Swap arr[left] and arr[right] step by step inside a C function.",
    "array-pointer",
    "array-reverse",
    C_REVERSE_CHALLENGE,
  ),
  bp(
    "cseg1041-u4",
    "CSEG1041",
    "Insert, Delete & Pointer Shifts",
    "Trace index shifts and pointer-based element updates.",
    "array-pointer",
    "array-ops",
    C_PTR_SWAP_CHALLENGE,
  ),
  bp(
    "cseg1041-u5",
    "CSEG1041",
    "Stack vs Dynamic Heap Lifetime",
    "Track allocations, push/pop lifetimes, and safe cleanup.",
    "stack",
    undefined,
    C_MALLOC_CHALLENGE,
  ),
  bp(
    "cseg1041-u6",
    "CSEG1041",
    "Compilation Pipeline & Parsing",
    "Step through shift-reduce parsing of C expressions.",
    "automata-compiler",
    "parser",
    C_PTR_SWAP_CHALLENGE,
  ),

  // CSEG1043 — Data Structures & Algorithms (6)
  bp(
    "cseg1043-u1",
    "CSEG1043",
    "Array Insert, Delete & Shifts",
    "Observe O(n) shifting cost during contiguous array updates.",
    "array-pointer",
    "array-ops",
    PY_REVERSE_CHALLENGE,
  ),
  bp(
    "cseg1043-u2",
    "CSEG1043",
    "Two-Pointer In-Place Reversal",
    "Trace left/right pointer swaps cleanly without extra memory.",
    "array-pointer",
    "array-reverse",
    PY_REVERSE_CHALLENGE,
  ),
  bp(
    "cseg1043-u3",
    "CSEG1043",
    "Stack (LIFO) Top Pointer Trace",
    "Push, pop, and peek with live top-index and underflow guards.",
    "stack",
    undefined,
    PY_STACK_CHALLENGE,
  ),
  bp(
    "cseg1043-u4",
    "CSEG1043",
    "BST Node-by-Node Generation",
    "Start empty, spawn the root, and grow child nodes vertically.",
    "tree-backtracking",
    "bst-build",
    PY_BST_CHALLENGE,
  ),
  bp(
    "cseg1043-u5",
    "CSEG1043",
    "Dijkstra Shortest-Path Relaxation",
    "Relax weighted graph edges greedily with distance table updates.",
    "dijkstra",
    undefined,
    PY_BST_CHALLENGE,
  ),
  bp(
    "cseg1043-u6",
    "CSEG1043",
    "Sorting Suite & Comparisons",
    "Compare Bubble, Selection, Insertion, Merge, and Quick Sort.",
    "sorting",
    undefined,
    PY_SORT_CHALLENGE,
  ),

  // CSEG1044 — Object Oriented Programming (6)
  bp(
    "cseg1044-u1",
    "CSEG1044",
    "Object Stack Frame Lifecycle",
    "Push and pop method frames matching Java encapsulation.",
    "stack",
    undefined,
    JAVA_OOP_CHALLENGE,
  ),
  bp(
    "cseg1044-u2",
    "CSEG1044",
    "Class Hierarchy & Tree Structure",
    "Explore hierarchical parent-child node traversal.",
    "bst",
    undefined,
    JAVA_OOP_CHALLENGE,
  ),
  bp(
    "cseg1044-u3",
    "CSEG1044",
    "FIFO Queue & Thread Buffering",
    "Trace circular queue wrap-around with front/rear pointers.",
    "queue",
    undefined,
    JAVA_OOP_CHALLENGE,
  ),
  bp(
    "cseg1044-u4",
    "CSEG1044",
    "JDBC Joins & Relational Queries",
    "Inspect SQL JOIN results returned to Java applications.",
    "database-relational",
    "sql-join",
    JAVA_OOP_CHALLENGE,
  ),
  bp(
    "cseg1044-u5",
    "CSEG1044",
    "Collections Sorting & Ordering",
    "Step through comparison-based ordering across element arrays.",
    "sorting",
    undefined,
    JAVA_OOP_CHALLENGE,
  ),
  bp(
    "cseg1044-u6",
    "CSEG1044",
    "Capstone Sprint & Critical Path",
    "Manage tasks and compute critical-path delivery duration.",
    "distributed-systems",
    "kanban",
    JAVA_OOP_CHALLENGE,
  ),

  // CSEG2006 — Discrete Mathematical Structures (7)
  bp(
    "cseg2006-u1",
    "CSEG2006",
    "Boolean Equivalence & Foundations",
    "Evaluate AND, OR, XOR, and implication truth tables live.",
    "automata-compiler",
    "truth-coloring",
  ),
  bp(
    "cseg2006-u2",
    "CSEG2006",
    "Propositional Logic Truth Table",
    "Toggle Boolean operators to test tautologies and implications.",
    "automata-compiler",
    "truth-coloring",
  ),
  bp(
    "cseg2006-u3",
    "CSEG2006",
    "Relational Tables & Join Closure",
    "Inspect relational mappings across paired sets.",
    "database-relational",
    "sql-join",
  ),
  bp(
    "cseg2006-u4",
    "CSEG2006",
    "Modular Arithmetic & RSA",
    "Compute modular exponentiation and round-trip encryption.",
    "crypto-security",
    "rsa-hash",
  ),
  bp(
    "cseg2006-u5",
    "CSEG2006",
    "Induction & Recursive Tree Growth",
    "Trace base-case spawning and inductive subtree branching.",
    "tree-backtracking",
    "bst-build",
  ),
  bp(
    "cseg2006-u6",
    "CSEG2006",
    "Graph Coloring & Shortest Paths",
    "Inspect greedy chromatic assignments on connected graphs.",
    "automata-compiler",
    "truth-coloring",
  ),
  bp(
    "cseg2006-u7",
    "CSEG2006",
    "Weighted Network Relaxation",
    "Trace shortest paths across multi-node network graphs.",
    "dijkstra",
  ),

  // CSEG2060 — Operating Systems (6)
  bp(
    "cseg2060-u1",
    "CSEG2060",
    "CPU Execution & Process Timeline",
    "Compare how an OS dispatches ready jobs on a single core.",
    "cpu-scheduling",
    undefined,
    C_OS_CHALLENGE,
  ),
  bp(
    "cseg2060-u2",
    "CSEG2060",
    "CPU Scheduling & Gantt Chart",
    "Switch FCFS, SJF, Round Robin, and Priority with live quantum.",
    "cpu-scheduling",
    undefined,
    C_OS_CHALLENGE,
  ),
  bp(
    "cseg2060-u3",
    "CSEG2060",
    "Event Ordering & Synchronization",
    "Trace happens-before ordering across concurrent processes.",
    "distributed-systems",
    "lamport",
    C_OS_CHALLENGE,
  ),
  bp(
    "cseg2060-u4",
    "CSEG2060",
    "Quorum, Failure & Recovery",
    "Toggle downed nodes and trigger cluster recovery decisions.",
    "distributed-systems",
    "raft",
    C_OS_CHALLENGE,
  ),
  bp(
    "cseg2060-u5",
    "CSEG2060",
    "Page Frame Insertion & Eviction",
    "Trace slot insertion, replacement, and shifting in fixed frames.",
    "array-pointer",
    "array-ops",
    C_OS_CHALLENGE,
  ),
  bp(
    "cseg2060-u6",
    "CSEG2060",
    "Disk Queue & Request Scheduling",
    "Inspect burst order and average waiting time across requests.",
    "cpu-scheduling",
    undefined,
    C_OS_CHALLENGE,
  ),

  // CSEG2064 — Software Engineering (5)
  bp(
    "cseg2064-u1",
    "CSEG2064",
    "Agile Sprint Board & CPM",
    "Move cards across To Do, Doing, and Done with critical path.",
    "distributed-systems",
    "kanban",
  ),
  bp(
    "cseg2064-u2",
    "CSEG2064",
    "Requirements & Task Dependencies",
    "Track dependency duration along the project critical path.",
    "distributed-systems",
    "kanban",
  ),
  bp(
    "cseg2064-u3",
    "CSEG2064",
    "Reliability & Node Failover",
    "Simulate node failure and observe quorum survival.",
    "distributed-systems",
    "raft",
  ),
  bp(
    "cseg2064-u4",
    "CSEG2064",
    "Quality Metrics & Regression Fit",
    "Inspect residual error and linear trend fit on test metrics.",
    "math-plots",
    "regression",
  ),
  bp(
    "cseg2064-u5",
    "CSEG2064",
    "Risk Buffer & Critical Path",
    "Rebalance task states to monitor delivery bottlenecks.",
    "distributed-systems",
    "kanban",
  ),

  // CSEG2072 — Database Management Systems (6)
  bp(
    "cseg2072-u1",
    "CSEG2072",
    "Relational Tables & SQL Joins",
    "Execute INNER, LEFT, and RIGHT joins with live WHERE filters.",
    "database-relational",
    "sql-join",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg2072-u2",
    "CSEG2072",
    "Entity Relations & Join Cardinality",
    "Compare matched and NULL-padded rows across entities.",
    "database-relational",
    "sql-join",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg2072-u3",
    "CSEG2072",
    "Normalization 1NF → 2NF → 3NF",
    "Step through functional dependency splits eliminating anomalies.",
    "database-relational",
    "normalization",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg2072-u4",
    "CSEG2072",
    "Query Filter & Join Pipeline",
    "Tune GPA predicates and inspect result row counts.",
    "database-relational",
    "sql-join",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg2072-u5",
    "CSEG2072",
    "B+ Tree Index Lookup Path",
    "Trace root-to-leaf key comparisons inside a balanced index.",
    "database-relational",
    "btree-index",
    PY_SQL_CHALLENGE,
  ),
  bp(
    "cseg2072-u6",
    "CSEG2072",
    "Transaction Ordering & Clocks",
    "Observe causal ordering across concurrent transaction events.",
    "distributed-systems",
    "lamport",
    PY_SQL_CHALLENGE,
  ),

  // CSEG2080 — Data Communication & Networks (5)
  bp(
    "cseg2080-u1",
    "CSEG2080",
    "Client–Router–Server Packet Flow",
    "Step through packet transmission and router forwarding.",
    "networking",
    "tcp-handshake",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg2080-u2",
    "CSEG2080",
    "Go-Back-N Sliding Window",
    "Drop a frame mid-flight and trace window retransmission.",
    "networking",
    "go-back-n",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg2080-u3",
    "CSEG2080",
    "Reliable Link Retransmission",
    "Experiment with window size and packet loss recovery.",
    "networking",
    "go-back-n",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg2080-u4",
    "CSEG2080",
    "IPv4 CIDR & Subnet Calculator",
    "Split network prefix, mask, host range, and broadcast address.",
    "networking",
    "subnetting",
    C_LOOP_CHALLENGE,
  ),
  bp(
    "cseg2080-u5",
    "CSEG2080",
    "TCP 3-Way Handshake Trace",
    "Observe SYN, SYN-ACK, ACK state transitions and packet drops.",
    "networking",
    "tcp-handshake",
    C_LOOP_CHALLENGE,
  ),

  // CSEG3015 — Compiler Design (5)
  bp(
    "cseg3015-u1",
    "CSEG3015",
    "Lexical Scanner & DFA Tape",
    "Feed characters through a finite automaton recognizing tokens.",
    "automata-compiler",
    "dfa",
  ),
  bp(
    "cseg3015-u2",
    "CSEG3015",
    "Shift-Reduce Expression Parser",
    "Step stack, input buffer, and shift/reduce actions.",
    "automata-compiler",
    "parser",
  ),
  bp(
    "cseg3015-u3",
    "CSEG3015",
    "Syntax-Directed Reductions",
    "Follow grammar rule reductions from leaves to root E.",
    "automata-compiler",
    "parser",
  ),
  bp(
    "cseg3015-u4",
    "CSEG3015",
    "Symbol Table Lookup Search",
    "Compare binary vs linear identifier lookup strategies.",
    "array-pointer",
    "binary-search",
  ),
  bp(
    "cseg3015-u5",
    "CSEG3015",
    "Register Allocation via Coloring",
    "Inspect greedy graph coloring assigning conflict-free registers.",
    "automata-compiler",
    "truth-coloring",
  ),

  // CSEG3040 — Cryptography & Network Security (5)
  bp(
    "cseg3040-u1",
    "CSEG3040",
    "Classical Shift Cipher",
    "Shift plaintext letters modulo 26 and inspect ciphertext.",
    "crypto-security",
    "caesar",
    C_CRYPTO_CHALLENGE,
  ),
  bp(
    "cseg3040-u2",
    "CSEG3040",
    "Symmetric Substitution & Shift",
    "Explore character substitution transforms and key shifts.",
    "crypto-security",
    "caesar",
    C_CRYPTO_CHALLENGE,
  ),
  bp(
    "cseg3040-u3",
    "CSEG3040",
    "Diffie-Hellman & RSA Key Exchange",
    "Verify shared secret derivation and RSA encrypt/decrypt.",
    "crypto-security",
    "diffie-hellman",
    C_CRYPTO_CHALLENGE,
  ),
  bp(
    "cseg3040-u4",
    "CSEG3040",
    "Hash Avalanche & Bit Flips",
    "Flip a single character and count flipped digest bits.",
    "crypto-security",
    "rsa-hash",
    C_CRYPTO_CHALLENGE,
  ),
  bp(
    "cseg3040-u5",
    "CSEG3040",
    "Secure Transport & Handshake",
    "Trace handshake integrity and dropped-packet behavior.",
    "networking",
    "tcp-handshake",
    C_CRYPTO_CHALLENGE,
  ),

  // CSEG3055 — Formal Languages & Automata Theory (4)
  bp(
    "cseg3055-u1",
    "CSEG3055",
    "DFA String Recognizer",
    "Step input symbols through transitions to accept or reject.",
    "automata-compiler",
    "dfa",
  ),
  bp(
    "cseg3055-u2",
    "CSEG3055",
    "Grammar Parsing & Stack Actions",
    "Observe shift-reduce derivations on arithmetic expressions.",
    "automata-compiler",
    "parser",
  ),
  bp(
    "cseg3055-u3",
    "CSEG3055",
    "Tape-Head State Progression",
    "Trace deterministic head movement across input symbols.",
    "automata-compiler",
    "dfa",
  ),
  bp(
    "cseg3055-u4",
    "CSEG3055",
    "Boolean Satisfiability & Coloring",
    "Inspect truth tables and chromatic constraints.",
    "automata-compiler",
    "truth-coloring",
  ),

  // CSEG3056 — Probability, Entropy & MC Simulation (7)
  bp(
    "cseg3056-u0",
    "CSEG3056",
    "Distributions & Sampling Intuition",
    "Tune distribution parameters and watch shape changes.",
    "math-plots",
    "probability",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u1",
    "CSEG3056",
    "Discrete Event Probabilities",
    "Inspect probability mass bars across trials and rates.",
    "math-plots",
    "probability",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u2",
    "CSEG3056",
    "Binomial & Poisson Distributions",
    "Compare PMF spread across n, p, and arrival rate λ.",
    "math-plots",
    "probability",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u3",
    "CSEG3056",
    "Continuous Normal Density",
    "Vary mean μ and standard deviation σ dynamically.",
    "math-plots",
    "probability",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u4",
    "CSEG3056",
    "Joint Scatter & Regression Fit",
    "Fit a linear relationship between paired variables.",
    "math-plots",
    "regression",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u5",
    "CSEG3056",
    "Monte Carlo π Estimator",
    "Increase random dart samples to tighten the estimate of π.",
    "math-plots",
    "probability",
    PY_MC_CHALLENGE,
  ),
  bp(
    "cseg3056-u6",
    "CSEG3056",
    "Hash Bits & Entropy Avalanche",
    "Observe information spread across digest bit positions.",
    "crypto-security",
    "rsa-hash",
    PY_MC_CHALLENGE,
  ),

  // CSEG3057 — Statistics & Data Analysis (6)
  bp(
    "cseg3057-u1",
    "CSEG3057",
    "Distribution Shape & Sampling",
    "Inspect spread across synthetic datasets visually.",
    "math-plots",
    "probability",
  ),
  bp(
    "cseg3057-u2",
    "CSEG3057",
    "Mean, Variance & Bell Curve",
    "Adjust μ and σ to observe dispersion changes.",
    "math-plots",
    "probability",
  ),
  bp(
    "cseg3057-u3",
    "CSEG3057",
    "Hypothesis Test Tail Regions",
    "Compare observed samples against normal/Poisson tails.",
    "math-plots",
    "probability",
  ),
  bp(
    "cseg3057-u4",
    "CSEG3057",
    "Linear Regression & Gradient Fit",
    "Tune slope m and intercept b to minimize MSE loss.",
    "math-plots",
    "regression",
  ),
  bp(
    "cseg3057-u5",
    "CSEG3057",
    "Feature Weight Optimization",
    "Explore weighted linear combinations and activation loss.",
    "neural-net",
  ),
  bp(
    "cseg3057-u6",
    "CSEG3057",
    "Trend Curve & Residual Fit",
    "Evaluate slope and residual errors across ordered points.",
    "math-plots",
    "regression",
  ),

  // CSEG4038 — IT Ethical Practices (6)
  bp(
    "cseg4038-u1",
    "CSEG4038",
    "Security & Integrity Foundations",
    "Explore how cryptographic digests verify data authenticity.",
    "crypto-security",
    "rsa-hash",
  ),
  bp(
    "cseg4038-u2",
    "CSEG4038",
    "AI Sensitivity & Fairness Audit",
    "Perturb inputs to observe decision threshold shifts.",
    "neural-net",
  ),
  bp(
    "cseg4038-u3",
    "CSEG4038",
    "Disclosure & Hash Verification",
    "Test single-bit integrity checks used in vulnerability reports.",
    "crypto-security",
    "rsa-hash",
  ),
  bp(
    "cseg4038-u4",
    "CSEG4038",
    "Secure Coding & Key Exchange",
    "Verify safe Diffie-Hellman key agreement fundamentals.",
    "crypto-security",
    "diffie-hellman",
  ),
  bp(
    "cseg4038-u5",
    "CSEG4038",
    "Hash Fingerprinting & Provenance",
    "Compare content digests for artifact integrity checks.",
    "crypto-security",
    "rsa-hash",
  ),
  bp(
    "cseg4038-u6",
    "CSEG4038",
    "Identity Keys & Privacy",
    "Inspect public/private key encryption protecting identity.",
    "crypto-security",
    "rsa-hash",
  ),

  // CSEG4042 — Distributed Systems (5)
  bp(
    "cseg4042-u1",
    "CSEG4042",
    "Cluster Nodes & Failure Model",
    "Crash and restore cluster members under quorum rules.",
    "distributed-systems",
    "raft",
  ),
  bp(
    "cseg4042-u2",
    "CSEG4042",
    "Lamport Logical Clocks",
    "Trace causal ordering L(e) = max(local, msg) + 1.",
    "distributed-systems",
    "lamport",
  ),
  bp(
    "cseg4042-u3",
    "CSEG4042",
    "Mutual Exclusion & Ordering",
    "Verify event serialization across 3 communicating processes.",
    "distributed-systems",
    "lamport",
  ),
  bp(
    "cseg4042-u4",
    "CSEG4042",
    "Raft Leader Election & Terms",
    "Crash the leader and elect a new quorum-backed leader.",
    "distributed-systems",
    "raft",
  ),
  bp(
    "cseg4042-u5",
    "CSEG4042",
    "Consistent Hashing Ring",
    "Hash keys clockwise onto virtual server nodes.",
    "distributed-systems",
    "consistent-hash",
  ),

  // CSMC4009 — Mobile Computing (5)
  bp(
    "csmc4009-u1",
    "CSMC4009",
    "Wireless Packet Transmission",
    "Trace framing and packet forwarding across hops.",
    "networking",
    "tcp-handshake",
  ),
  bp(
    "csmc4009-u2",
    "CSMC4009",
    "Cellular Handover & Key Lookup",
    "Map mobile client keys to base-station nodes on a ring.",
    "distributed-systems",
    "consistent-hash",
  ),
  bp(
    "csmc4009-u3",
    "CSMC4009",
    "Mobile IP & Subnet Routing",
    "Inspect IPv4 CIDR blocks and network boundaries.",
    "networking",
    "subnetting",
  ),
  bp(
    "csmc4009-u4",
    "CSMC4009",
    "Mobile TCP & Loss Recovery",
    "Trigger packet drop and observe retransmission recovery.",
    "networking",
    "go-back-n",
  ),
  bp(
    "csmc4009-u5",
    "CSMC4009",
    "Offline Sync & Causal Ordering",
    "Resolve concurrent mobile updates with logical clocks.",
    "distributed-systems",
    "lamport",
  ),

  // MATH1059 — Advanced Engineering Mathematics 1 (6)
  bp(
    "math1059-u0",
    "MATH1059",
    "Function Curve & Tangent Intuition",
    "Slide x₀ to watch function value and slope change live.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1059-u1",
    "MATH1059",
    "Differential Calculus & Slope",
    "Inspect tangent line steepness f'(x₀) across functions.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1059-u2",
    "MATH1059",
    "Riemann Integral Area",
    "Adjust upper bound b and verify accumulated area.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1059-u3",
    "MATH1059",
    "Directional Slope & Gradient",
    "Explore tangent slope and gradient updates interactively.",
    "math-plots",
    "regression",
  ),
  bp(
    "math1059-u4",
    "MATH1059",
    "Linear ODE Slope Field",
    "Tune growth rate k and y(0) to plot Euler trajectories.",
    "math-plots",
    "ode",
  ),
  bp(
    "math1059-u5",
    "MATH1059",
    "Non-Linear ODE Dynamics",
    "Observe equilibrium convergence along the slope field.",
    "math-plots",
    "ode",
  ),

  // MATH1065 — Advanced Engineering Mathematics 2 (6)
  bp(
    "math1065-u0",
    "MATH1065",
    "Approximation & Error Intuition",
    "Compare discrete sums and slope trajectories visually.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1065-u1",
    "MATH1065",
    "Optimization & Gradient Descent",
    "Step gradient descent toward the MSE minimum.",
    "math-plots",
    "regression",
  ),
  bp(
    "math1065-u2",
    "MATH1065",
    "Series & Riemann Convergence",
    "Adjust integration bounds to compare accumulated sums.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1065-u3",
    "MATH1065",
    "Gaussian & Special Density Curves",
    "Inspect exponential bell curves and parameter shifts.",
    "math-plots",
    "probability",
  ),
  bp(
    "math1065-u4",
    "MATH1065",
    "Integral Area & Transform Intuition",
    "Integrate smooth kernels across bounded intervals.",
    "math-plots",
    "calculus",
  ),
  bp(
    "math1065-u5",
    "MATH1065",
    "PDE / ODE Field Trajectories",
    "Vary initial conditions and rates on the direction field.",
    "math-plots",
    "ode",
  ),
];

export const TOPIC_BLUEPRINTS: Record<string, TopicBlueprint> =
  Object.fromEntries(ENTRIES.map((entry) => [entry.topicSlug, entry]));

export const ALL_PRAXIS_V6_TOPIC_SLUGS: readonly string[] = ENTRIES.map(
  (entry) => entry.topicSlug,
);

export function getTopicBlueprint(topicSlug: string): TopicBlueprint | null {
  return TOPIC_BLUEPRINTS[topicSlug] ?? null;
}
