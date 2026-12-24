/**
 * Pure trace-replay engine matching the real Python 3.14 PEP 669 trace schema
 * emitted by `apps/worker/sandbox/tracer.py`.
 *
 * Security invariants:
 * - Treats every incoming trace field as untrusted data.
 * - Never executes student code or evaluates arbitrary JS.
 * - Caps maximum rendered steps, frames, container items, and nesting depth.
 * - Strips control/ANSI/BiDi characters from every displayed label and string.
 */

import {
  sanitizeInlineLabel,
  sanitizeUntrustedText,
} from "./sanitize-output.ts";

export type TraceEventKind = "line" | "call" | "return" | "exception";

export type TraceValue =
  | { kind: "none" }
  | { kind: "bool"; value: boolean }
  | { kind: "int"; value: number | string; truncated?: boolean }
  | { kind: "float"; value: number | string }
  | { kind: "str"; value: string; truncated?: boolean }
  | { kind: "bytes"; value: string; length: number; truncated?: boolean }
  | { kind: "truncated"; type_name: string }
  | { kind: "ref"; id: string }
  | { kind: "function"; name: string }
  | { kind: "opaque"; type_name: string };

export type HeapObject =
  | {
      kind: "list" | "tuple" | "set" | "frozenset";
      length: number;
      items: TraceValue[];
      truncated: boolean;
    }
  | {
      kind: "dict";
      length: number;
      entries: Array<[TraceValue, TraceValue]>;
      truncated: boolean;
    };

export interface TraceFrame {
  name: string;
  line: number;
  locals: Record<string, TraceValue>;
}

export interface TraceExceptionInfo {
  type: string;
  message: string;
  line: number;
}

export interface TraceStep {
  index: number;
  event: TraceEventKind;
  line: number;
  depth: number;
  frames: TraceFrame[];
  heap: Record<string, HeapObject>;
  stdout_delta: string;
  return_value?: TraceValue;
  exception?: TraceExceptionInfo;
}

export interface ParsedExecutionTrace {
  schemaVersion: number;
  language: string;
  status: string;
  truncated: boolean;
  truncationReason: string | null;
  stepCount: number;
  steps: TraceStep[];
  error: TraceExceptionInfo | null;
  malformedWarning: string | null;
}

const MAX_RENDER_STEPS = 500;
const MAX_RENDER_FRAMES = 32;
const MAX_RENDER_LOCALS = 32;
const MAX_RENDER_HEAP = 128;
const MAX_RENDER_ITEMS = 25;
const VALID_EVENTS = new Set<string>(["line", "call", "return", "exception"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTraceValue(raw: unknown): TraceValue {
  if (!isRecord(raw) || typeof raw.kind !== "string") {
    return { kind: "opaque", type_name: "invalid" };
  }
  switch (raw.kind) {
    case "none":
      return { kind: "none" };
    case "bool":
      return { kind: "bool", value: raw.value === true };
    case "int":
      if (typeof raw.value === "number" && Number.isFinite(raw.value)) {
        return {
          kind: "int",
          value: raw.value,
          truncated: raw.truncated === true,
        };
      }
      if (typeof raw.value === "string") {
        return {
          kind: "int",
          value: sanitizeInlineLabel(raw.value, 64),
          truncated: raw.truncated === true,
        };
      }
      return { kind: "opaque", type_name: "int" };
    case "float":
      if (typeof raw.value === "number" && Number.isFinite(raw.value)) {
        return { kind: "float", value: raw.value };
      }
      if (
        raw.value === "NaN" ||
        raw.value === "Infinity" ||
        raw.value === "-Infinity"
      ) {
        return { kind: "float", value: raw.value };
      }
      return { kind: "opaque", type_name: "float" };
    case "str":
      return {
        kind: "str",
        value: sanitizeUntrustedText(raw.value, {
          preserveNewlines: true,
          maxBytes: 1024,
        }).text,
        truncated: raw.truncated === true,
      };
    case "bytes":
      return {
        kind: "bytes",
        value: sanitizeInlineLabel(raw.value, 96),
        length:
          typeof raw.length === "number" && raw.length >= 0 ? raw.length : 0,
        truncated: raw.truncated === true,
      };
    case "truncated":
      return {
        kind: "truncated",
        type_name: sanitizeInlineLabel(raw.type_name ?? "object", 48),
      };
    case "ref":
      if (typeof raw.id === "string" && /^obj_[0-9]{1,6}$/.test(raw.id)) {
        return { kind: "ref", id: raw.id };
      }
      return { kind: "opaque", type_name: "ref" };
    case "function":
      return {
        kind: "function",
        name: sanitizeInlineLabel(raw.name ?? "function", 64),
      };
    case "opaque":
      return {
        kind: "opaque",
        type_name: sanitizeInlineLabel(raw.type_name ?? "object", 64),
      };
    default:
      return { kind: "opaque", type_name: sanitizeInlineLabel(raw.kind, 32) };
  }
}

function parseHeapObject(raw: unknown): HeapObject | null {
  if (!isRecord(raw) || typeof raw.kind !== "string") return null;
  const length =
    typeof raw.length === "number" && raw.length >= 0 ? raw.length : 0;
  const truncated = raw.truncated === true;

  if (
    raw.kind === "list" ||
    raw.kind === "tuple" ||
    raw.kind === "set" ||
    raw.kind === "frozenset"
  ) {
    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    const items = rawItems
      .slice(0, MAX_RENDER_ITEMS)
      .map((item) => parseTraceValue(item));
    return {
      kind: raw.kind,
      length,
      items,
      truncated: truncated || rawItems.length > MAX_RENDER_ITEMS,
    };
  }

  if (raw.kind === "dict") {
    const rawEntries = Array.isArray(raw.entries) ? raw.entries : [];
    const entries: Array<[TraceValue, TraceValue]> = [];
    for (const pair of rawEntries.slice(0, MAX_RENDER_ITEMS)) {
      if (Array.isArray(pair) && pair.length === 2) {
        entries.push([parseTraceValue(pair[0]), parseTraceValue(pair[1])]);
      }
    }
    return {
      kind: "dict",
      length,
      entries,
      truncated: truncated || rawEntries.length > MAX_RENDER_ITEMS,
    };
  }

  return null;
}

function parseException(raw: unknown): TraceExceptionInfo | null {
  if (!isRecord(raw)) return null;
  const typeName = sanitizeInlineLabel(raw.type ?? "Exception", 64);
  const message = sanitizeUntrustedText(raw.message ?? "", {
    preserveNewlines: true,
    maxBytes: 1024,
  }).text;
  const line =
    typeof raw.line === "number" && Number.isInteger(raw.line) && raw.line >= 1
      ? raw.line
      : 1;
  return { type: typeName, message, line };
}

/**
 * Safely parse an untrusted backend trace object into a strictly bounded structure.
 */
export function parseExecutionTrace(raw: unknown): ParsedExecutionTrace | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) {
    return {
      schemaVersion: 0,
      language: "python",
      status: "tracer_error",
      truncated: true,
      truncationReason: "malformed_trace",
      stepCount: 0,
      steps: [],
      error: null,
      malformedWarning: "Trace payload was not a JSON object.",
    };
  }

  const schemaVersion =
    typeof raw.trace_schema_version === "number" ? raw.trace_schema_version : 0;
  if (schemaVersion !== 1) {
    return {
      schemaVersion,
      language: sanitizeInlineLabel(raw.language ?? "python", 24),
      status: sanitizeInlineLabel(raw.status ?? "tracer_error", 32),
      truncated: true,
      truncationReason: "unsupported_schema",
      stepCount: 0,
      steps: [],
      error: parseException(raw.error),
      malformedWarning: `Unsupported trace schema version (${schemaVersion}).`,
    };
  }

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps: TraceStep[] = [];
  let droppedMalformed = 0;
  let capped = false;

  const limit = Math.min(rawSteps.length, MAX_RENDER_STEPS);
  if (rawSteps.length > MAX_RENDER_STEPS) {
    capped = true;
  }

  for (let i = 0; i < limit; i += 1) {
    const s = rawSteps[i];
    if (
      !isRecord(s) ||
      typeof s.event !== "string" ||
      !VALID_EVENTS.has(s.event)
    ) {
      droppedMalformed += 1;
      continue;
    }
    const line =
      typeof s.line === "number" && Number.isInteger(s.line) && s.line >= 1
        ? s.line
        : 1;
    const rawFrames = Array.isArray(s.frames) ? s.frames : [];
    const frames: TraceFrame[] = [];
    for (const f of rawFrames.slice(0, MAX_RENDER_FRAMES)) {
      if (!isRecord(f)) continue;
      const locals: Record<string, TraceValue> = {};
      if (isRecord(f.locals)) {
        const entries = Object.entries(f.locals).slice(0, MAX_RENDER_LOCALS);
        for (const [key, val] of entries) {
          locals[sanitizeInlineLabel(key, 64)] = parseTraceValue(val);
        }
      }
      frames.push({
        name: sanitizeInlineLabel(f.name ?? "<frame>", 64),
        line:
          typeof f.line === "number" && Number.isInteger(f.line) && f.line >= 1
            ? f.line
            : line,
        locals,
      });
    }

    const heap: Record<string, HeapObject> = {};
    if (isRecord(s.heap)) {
      const heapEntries = Object.entries(s.heap).slice(0, MAX_RENDER_HEAP);
      for (const [oid, hVal] of heapEntries) {
        if (!/^obj_[0-9]{1,6}$/.test(oid)) continue;
        const parsedHeap = parseHeapObject(hVal);
        if (parsedHeap) heap[oid] = parsedHeap;
      }
    }

    const depth =
      typeof s.depth === "number" && Number.isInteger(s.depth) && s.depth >= 0
        ? s.depth
        : frames.length;

    const step: TraceStep = {
      index: steps.length,
      event: s.event as TraceEventKind,
      line,
      depth,
      frames,
      heap,
      stdout_delta: sanitizeUntrustedText(s.stdout_delta ?? "", {
        preserveNewlines: true,
        maxBytes: 2048,
      }).text,
    };
    if (s.return_value !== undefined) {
      step.return_value = parseTraceValue(s.return_value);
    }
    if (s.exception !== undefined && s.exception !== null) {
      const exc = parseException(s.exception);
      if (exc) step.exception = exc;
    }
    steps.push(step);
  }

  const warnings: string[] = [];
  if (droppedMalformed > 0) {
    warnings.push(
      `Skipped ${droppedMalformed} malformed trace event${droppedMalformed === 1 ? "" : "s"}.`,
    );
  }
  if (capped) {
    warnings.push(`Display capped at ${MAX_RENDER_STEPS} recorded steps.`);
  }

  return {
    schemaVersion,
    language: sanitizeInlineLabel(raw.language ?? "python", 24),
    status: sanitizeInlineLabel(raw.status ?? "unknown", 32),
    truncated: raw.truncated === true || capped,
    truncationReason:
      typeof raw.truncation_reason === "string"
        ? sanitizeInlineLabel(raw.truncation_reason, 48)
        : capped
          ? "display_cap"
          : null,
    stepCount: steps.length,
    steps,
    error: parseException(raw.error),
    malformedWarning: warnings.length > 0 ? warnings.join(" ") : null,
  };
}

export function stepForward(
  trace: ParsedExecutionTrace,
  currentIndex: number,
): number {
  if (trace.steps.length === 0) return 0;
  return Math.min(Math.max(0, currentIndex) + 1, trace.steps.length - 1);
}

export function stepBackward(
  trace: ParsedExecutionTrace,
  currentIndex: number,
): number {
  if (trace.steps.length === 0) return 0;
  return Math.max(0, currentIndex - 1);
}

export function stepInto(
  trace: ParsedExecutionTrace,
  currentIndex: number,
): number {
  return stepForward(trace, currentIndex);
}

export function stepOver(
  trace: ParsedExecutionTrace,
  currentIndex: number,
): number {
  const len = trace.steps.length;
  if (len === 0) return 0;
  const cur = trace.steps[Math.min(Math.max(0, currentIndex), len - 1)];
  if (!cur) return 0;
  for (let i = currentIndex + 1; i < len; i += 1) {
    if ((trace.steps[i]?.depth ?? cur.depth) <= cur.depth) {
      return i;
    }
  }
  return len - 1;
}

export function stepOut(
  trace: ParsedExecutionTrace,
  currentIndex: number,
): number {
  const len = trace.steps.length;
  if (len === 0) return 0;
  const cur = trace.steps[Math.min(Math.max(0, currentIndex), len - 1)];
  if (!cur || cur.depth <= 1) return len - 1;
  for (let i = currentIndex + 1; i < len; i += 1) {
    if ((trace.steps[i]?.depth ?? cur.depth) < cur.depth) {
      return i;
    }
  }
  return len - 1;
}

export function continueToBreakpoint(
  trace: ParsedExecutionTrace,
  currentIndex: number,
  breakpoints: ReadonlySet<number>,
): { nextIndex: number; hitBreakpoint: boolean } {
  const len = trace.steps.length;
  if (len === 0) return { nextIndex: 0, hitBreakpoint: false };
  if (breakpoints.size === 0) {
    return { nextIndex: len - 1, hitBreakpoint: false };
  }
  for (let i = currentIndex + 1; i < len; i += 1) {
    const step = trace.steps[i];
    if (step && breakpoints.has(step.line)) {
      return { nextIndex: i, hitBreakpoint: true };
    }
  }
  return { nextIndex: len - 1, hitBreakpoint: false };
}

export function valueTypeLabel(
  value: TraceValue,
  heap: Record<string, HeapObject>,
): string {
  if (value.kind === "ref") {
    return heap[value.id]?.kind ?? "ref";
  }
  if (value.kind === "opaque" || value.kind === "truncated") {
    return value.type_name;
  }
  return value.kind;
}

export function formatTraceValueSummary(
  value: TraceValue,
  heap: Record<string, HeapObject>,
  seen: Set<string> = new Set(),
  depth = 0,
): string {
  if (depth > 4) return "…";
  switch (value.kind) {
    case "none":
      return "None";
    case "bool":
      return value.value ? "True" : "False";
    case "int":
    case "float":
      return String(value.value);
    case "str":
      return JSON.stringify(value.value) + (value.truncated ? "…" : "");
    case "bytes":
      return `bytes(${value.length}) 0x${value.value}${value.truncated ? "…" : ""}`;
    case "function":
      return `<function ${value.name}>`;
    case "opaque":
      return `<${value.type_name} (opaque)>`;
    case "truncated":
      return `<${value.type_name} (depth cap)>`;
    case "ref": {
      if (seen.has(value.id)) {
        return `[cyclic ${value.id}]`;
      }
      const obj = heap[value.id];
      if (!obj) return `[${value.id}]`;
      const nextSeen = new Set(seen);
      nextSeen.add(value.id);
      if (obj.kind === "dict") {
        const body = obj.entries
          .slice(0, 5)
          .map(
            ([k, v]) =>
              `${formatTraceValueSummary(k, heap, nextSeen, depth + 1)}: ${formatTraceValueSummary(v, heap, nextSeen, depth + 1)}`,
          )
          .join(", ");
        return `{${body}${obj.truncated || obj.entries.length > 5 ? ", …" : ""}}`;
      }
      const [open, close] =
        obj.kind === "list"
          ? ["[", "]"]
          : obj.kind === "tuple"
            ? ["(", ")"]
            : ["{", "}"];
      const body = obj.items
        .slice(0, 6)
        .map((item) => formatTraceValueSummary(item, heap, nextSeen, depth + 1))
        .join(", ");
      return `${open}${body}${obj.truncated || obj.items.length > 6 ? ", …" : ""}${close}`;
    }
  }
}

export function diffChangedLocals(
  prevStep: TraceStep | null,
  currStep: TraceStep | null,
): Set<string> {
  const changed = new Set<string>();
  if (!currStep) return changed;
  const currFrame = currStep.frames[currStep.frames.length - 1];
  if (!currFrame) return changed;
  const prevFrame = prevStep?.frames[prevStep.frames.length - 1] ?? null;

  for (const [name, val] of Object.entries(currFrame.locals)) {
    const currSummary = formatTraceValueSummary(val, currStep.heap);
    const prevVal = prevFrame?.locals[name];
    if (!prevVal) {
      changed.add(name);
      continue;
    }
    const prevSummary = formatTraceValueSummary(prevVal, prevStep?.heap ?? {});
    if (prevSummary !== currSummary || val.kind !== prevVal.kind) {
      changed.add(name);
    }
  }
  return changed;
}
