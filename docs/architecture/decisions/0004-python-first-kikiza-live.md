# ADR-0004: Python-First KIKIZA LIVE Execution (Extensible to C and C++)

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

Building reliable, secure, step-by-step execution tracing simultaneously for Python, C, and C++ multiplies security surface, tooling complexity, and edge cases (pointers, manual memory, undefined behavior, compiler flags) before the core product loop is even validated.

## Decision

Launch **KIKIZA LIVE** with **Python execution and bounded step-by-step tracing first**. Design the worker job schema, runner interface, and versioned execution-trace protocol to be **language-agnostic** so **C** and **C++** can be added cleanly as separate runner images in a later phase.

## Alternatives Considered

1. **Python + C + C++ simultaneously in MVP:** Rejected — high risk of delaying core delivery and shipping fragile tracers or weakened sandboxes.
2. **C/C++ first:** Rejected — higher complexity for safe memory/pointer tracing and compiler/UB isolation compared to starting with Python's controlled runtime.

## Consequences

- **Positive:** Faster path to a rock-solid, security-tested execution & tracing pipeline; reusable trace schema and UI state machine across future languages.
- **Negative / Risk:** C/C++ courses in the initial curriculum cannot use KIKIZA LIVE until Phase 8.
- **Mitigation:** Keep the trace contract explicit and versioned so C/C++ stack/memory extensions fit naturally without breaking Python traces.
