/**
 * Dedicated OOP Runtime simulation engine supporting:
 * - Inheritance & VTable Dynamic Dispatch (object -> vptr -> vtable slot)
 * - Thread Lifecycle States (NEW -> RUNNABLE -> RUNNING -> BLOCKED/WAITING -> TERMINATED)
 * - Exception Unwinding / Call Stack
 */

export type OopRuntimeMode =
  "vtable-dispatch" | "thread-lifecycle" | "exception-unwind";

export interface OopRuntimeStep {
  headline: string;
  phaseLabel: string;
  activeNode: string;
  cards: Array<{
    title: string;
    lines: string[];
    tone?: "cyan" | "green" | "amber" | "red";
  }>;
  stackFrames?: Array<{
    name: string;
    status: "active" | "waiting" | "unwound" | "caught";
  }>;
  activeCodeLine: number;
}

export const OOP_RUNTIME_CODE: Record<OopRuntimeMode, string[]> = {
  "vtable-dispatch": [
    "Shape s = new Circle(5);",
    "// Object header holds vptr -> Circle_vtable",
    "double area = s.area();",
    "// Runtime follows s.vptr[0] -> Circle::area()",
    "return 3.14159 * 5 * 5;  // 78.54",
  ],
  "thread-lifecycle": [
    "Thread t = new Thread(task);  // NEW",
    "t.start();                    // RUNNABLE",
    "scheduler.dispatch(t);        // RUNNING",
    "synchronized(lock) { wait(); }// BLOCKED / WAITING",
    "notify(); task.finish();      // TERMINATED",
  ],
  "exception-unwind": [
    "main() calls parseInput()",
    "parseInput() calls divide(10, 0)",
    "throw new ArithmeticException('/ by zero')",
    "unwind divide() — no matching catch",
    "catch (Exception e) in main() + run finally",
  ],
};

export function getOopInputSummary(
  mode: OopRuntimeMode,
  targetClass: "Circle" | "Rectangle" = "Circle",
): Array<{ label: string; value: string }> {
  if (mode === "vtable-dispatch") {
    return [
      { label: "Reference", value: "Shape s" },
      {
        label: "Runtime Object",
        value:
          targetClass === "Circle" ? "new Circle(5)" : "new Rectangle(4,6)",
      },
      { label: "Call", value: "s.area()" },
    ];
  }
  if (mode === "thread-lifecycle") {
    return [
      { label: "Thread", value: "T1 (Worker)" },
      { label: "Monitor", value: "sharedLock" },
      { label: "States", value: "6 JVM/POSIX states" },
    ];
  }
  return [
    { label: "Call Chain", value: "main() → parse() → divide(10, 0)" },
    { label: "Handler", value: "try/catch in main()" },
  ];
}

export function generateOopRuntimeTrace(
  mode: OopRuntimeMode,
  targetClass: "Circle" | "Rectangle" = "Circle",
): OopRuntimeStep[] {
  if (mode === "vtable-dispatch") {
    const isCircle = targetClass === "Circle";
    const result = isCircle ? "78.54" : "24.00";
    const impl = isCircle ? "Circle::area()" : "Rectangle::area()";
    return [
      {
        headline: `Allocate ${targetClass} instance on heap; base pointer s has static type Shape`,
        phaseLabel: "Allocation",
        activeNode: "heap",
        cards: [
          {
            title: "Stack: s (Shape*)",
            lines: ["value = 0x55a010", "static type = Shape"],
            tone: "cyan",
          },
          {
            title: `Heap: ${targetClass}`,
            lines: [
              `vptr = &${targetClass}_vtable`,
              isCircle ? "radius = 5" : "w = 4, h = 6",
            ],
            tone: "green",
          },
        ],
        activeCodeLine: 1,
      },
      {
        headline: `Read hidden vptr field inside object header`,
        phaseLabel: "vptr lookup",
        activeNode: "vtable",
        cards: [
          { title: "Stack: s (Shape*)", lines: ["0x55a010 → object header"] },
          {
            title: `${targetClass}_vtable`,
            lines: [`[0] area → ${impl}`, `[1] draw → ${targetClass}::draw()`],
            tone: "amber",
          },
        ],
        activeCodeLine: 2,
      },
      {
        headline: `Dynamic dispatch calls ${impl} via vtable slot [0]`,
        phaseLabel: "Dispatch",
        activeNode: "call",
        cards: [
          {
            title: "Resolved Target",
            lines: [`slot[0] → ${impl}`, "late binding (runtime)"],
            tone: "green",
          },
          { title: "Return Value", lines: [`area = ${result}`], tone: "green" },
        ],
        activeCodeLine: 4,
      },
    ];
  }

  if (mode === "thread-lifecycle") {
    const states: Array<{
      s: string;
      msg: string;
      tone: "cyan" | "green" | "amber" | "red";
      line: number;
    }> = [
      {
        s: "NEW",
        msg: "Thread object allocated; start() not yet called",
        tone: "cyan",
        line: 1,
      },
      {
        s: "RUNNABLE",
        msg: "t.start() registers thread in OS ready queue",
        tone: "green",
        line: 2,
      },
      {
        s: "RUNNING",
        msg: "CPU scheduler dispatches T1 onto a core",
        tone: "green",
        line: 3,
      },
      {
        s: "WAITING",
        msg: "T1 invokes wait() / acquires contended monitor",
        tone: "amber",
        line: 4,
      },
      {
        s: "RUNNABLE",
        msg: "notify() wakes T1 back into the ready queue",
        tone: "green",
        line: 5,
      },
      {
        s: "TERMINATED",
        msg: "run() returns; stack freed, resources reclaimed",
        tone: "red",
        line: 5,
      },
    ];
    return states.map((st, idx) => ({
      headline: `State ${idx + 1}/${states.length} — ${st.s}: ${st.msg}`,
      phaseLabel: st.s,
      activeNode: st.s,
      cards: [
        { title: "Current State", lines: [st.s], tone: st.tone },
        { title: "Transition Cause", lines: [st.msg] },
      ],
      activeCodeLine: st.line,
    }));
  }

  return [
    {
      headline:
        "main() pushes parseInput() and divide(10, 0) onto the call stack",
      phaseLabel: "Call Stack",
      activeNode: "divide",
      cards: [{ title: "Active Call", lines: ["divide(10, 0)"], tone: "cyan" }],
      stackFrames: [
        { name: "main() [try/catch]", status: "waiting" },
        { name: "parseInput()", status: "waiting" },
        { name: "divide(10, 0)", status: "active" },
      ],
      activeCodeLine: 2,
    },
    {
      headline: "Zero divisor triggers ArithmeticException inside divide()",
      phaseLabel: "Throw",
      activeNode: "throw",
      cards: [
        {
          title: "Exception Thrown",
          lines: ["ArithmeticException: / by zero"],
          tone: "red",
        },
      ],
      stackFrames: [
        { name: "main() [try/catch]", status: "waiting" },
        { name: "parseInput()", status: "waiting" },
        { name: "divide(10, 0)", status: "unwound" },
      ],
      activeCodeLine: 3,
    },
    {
      headline: "Unwind parseInput() — no matching catch handler found",
      phaseLabel: "Unwind",
      activeNode: "unwind",
      cards: [
        {
          title: "Unwinding",
          lines: ["Popping frame: parseInput()"],
          tone: "amber",
        },
      ],
      stackFrames: [
        { name: "main() [try/catch]", status: "waiting" },
        { name: "parseInput()", status: "unwound" },
      ],
      activeCodeLine: 4,
    },
    {
      headline:
        "main() catches ArithmeticException, logs error, and executes finally",
      phaseLabel: "Caught",
      activeNode: "catch",
      cards: [
        {
          title: "Handled in main()",
          lines: ["catch executed", "finally cleanup done"],
          tone: "green",
        },
      ],
      stackFrames: [{ name: "main() [catch + finally]", status: "caught" }],
      activeCodeLine: 5,
    },
  ];
}
