/**
 * Pure trace-replay engine matching the real Python 3.14 PEP 669 trace schema
 * emitted by `apps/worker/sandbox/tracer.py`, extended backward-compatibly with
 * optional visual memory metadata for C/Java/Python pointer & heap diagrams.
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

export interface TraceMemoryMeta {
  /** Synthetic or formatted memory address (e.g. "0x7ffe01"). */
  address?: string;
  /** Target variable address ("0x7ffe01") or heap object ID ("obj_1"). */
  points_to?: string;
  /** Marks heap allocations or pointers invalidated by free() (dangling). */
  freed?: boolean;
  /** Source-language declared type (e.g. "int", "int *", "String", "int[]"). */
  declared_type?: string;
}

export type TraceValueBody =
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

export type TraceValue = TraceValueBody & TraceMemoryMeta;

export interface SequenceHeapObject extends TraceMemoryMeta {
  kind: "list" | "tuple" | "set" | "frozenset" | "array";
  length: number;
  items: TraceValue[];
  truncated: boolean;
}

export interface MappingHeapObject extends TraceMemoryMeta {
  kind: "dict" | "object" | "struct";
  length: number;
  entries: Array<[TraceValue, TraceValue]>;
  truncated: boolean;
  label?: string;
}

export type HeapObject = SequenceHeapObject | MappingHeapObject;

export function isMappingHeapObject(obj: HeapObject): obj is MappingHeapObject {
  return obj.kind === "dict" || obj.kind === "object" || obj.kind === "struct";
}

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
const SAFE_ADDR_RE = /^0x[0-9a-fA-F]{1,16}$/;
const SAFE_OBJ_ID_RE = /^obj_[0-9]{1,6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMemoryMeta(raw: Record<string, unknown>): TraceMemoryMeta {
  const meta: TraceMemoryMeta = {};
  if (typeof raw.address === "string" && SAFE_ADDR_RE.test(raw.address)) {
    meta.address = raw.address;
  }
  if (
    typeof raw.points_to === "string" &&
    (SAFE_OBJ_ID_RE.test(raw.points_to) || SAFE_ADDR_RE.test(raw.points_to))
  ) {
    meta.points_to = raw.points_to;
  }
  if (raw.freed === true) {
    meta.freed = true;
  } else if (raw.freed === false) {
    meta.freed = false;
  }
  if (typeof raw.declared_type === "string" && raw.declared_type.trim()) {
    meta.declared_type = sanitizeInlineLabel(raw.declared_type, 48);
  }
  return meta;
}

function parseTraceValue(raw: unknown): TraceValue {
  if (!isRecord(raw) || typeof raw.kind !== "string") {
    return { kind: "opaque", type_name: "invalid" };
  }
  const meta = parseMemoryMeta(raw);

  switch (raw.kind) {
    case "none":
      return { kind: "none", ...meta };
    case "bool":
      return { kind: "bool", value: raw.value === true, ...meta };
    case "int":
      if (typeof raw.value === "number" && Number.isFinite(raw.value)) {
        return {
          kind: "int",
          value: raw.value,
          truncated: raw.truncated === true,
          ...meta,
        };
      }
      if (typeof raw.value === "string") {
        return {
          kind: "int",
          value: sanitizeInlineLabel(raw.value, 64),
          truncated: raw.truncated === true,
          ...meta,
        };
      }
      return { kind: "opaque", type_name: "int", ...meta };
    case "float":
      if (typeof raw.value === "number" && Number.isFinite(raw.value)) {
        return { kind: "float", value: raw.value, ...meta };
      }
      if (
        raw.value === "NaN" ||
        raw.value === "Infinity" ||
        raw.value === "-Infinity"
      ) {
        return { kind: "float", value: raw.value, ...meta };
      }
      return { kind: "opaque", type_name: "float", ...meta };
    case "str":
      return {
        kind: "str",
        value: sanitizeUntrustedText(raw.value, {
          preserveNewlines: true,
          maxBytes: 1024,
        }).text,
        truncated: raw.truncated === true,
        ...meta,
      };
    case "bytes":
      return {
        kind: "bytes",
        value: sanitizeInlineLabel(raw.value, 96),
        length:
          typeof raw.length === "number" && raw.length >= 0 ? raw.length : 0,
        truncated: raw.truncated === true,
        ...meta,
      };
    case "truncated":
      return {
        kind: "truncated",
        type_name: sanitizeInlineLabel(raw.type_name ?? "object", 48),
        ...meta,
      };
    case "ref":
      if (typeof raw.id === "string" && SAFE_OBJ_ID_RE.test(raw.id)) {
        return { kind: "ref", id: raw.id, ...meta };
      }
      return { kind: "opaque", type_name: "ref", ...meta };
    case "function":
      return {
        kind: "function",
        name: sanitizeInlineLabel(raw.name ?? "function", 64),
        ...meta,
      };
    case "opaque":
      return {
        kind: "opaque",
        type_name: sanitizeInlineLabel(raw.type_name ?? "object", 64),
        ...meta,
      };
    default:
      return {
        kind: "opaque",
        type_name: sanitizeInlineLabel(raw.kind, 32),
        ...meta,
      };
  }
}

function parseHeapObject(raw: unknown): HeapObject | null {
  if (!isRecord(raw) || typeof raw.kind !== "string") return null;
  const length =
    typeof raw.length === "number" && raw.length >= 0 ? raw.length : 0;
  const truncated = raw.truncated === true;
  const meta = parseMemoryMeta(raw);

  if (
    raw.kind === "list" ||
    raw.kind === "tuple" ||
    raw.kind === "set" ||
    raw.kind === "frozenset" ||
    raw.kind === "array"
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
      ...meta,
    };
  }

  if (raw.kind === "dict" || raw.kind === "object" || raw.kind === "struct") {
    const rawEntries = Array.isArray(raw.entries) ? raw.entries : [];
    const entries: Array<[TraceValue, TraceValue]> = [];
    for (const pair of rawEntries.slice(0, MAX_RENDER_ITEMS)) {
      if (Array.isArray(pair) && pair.length === 2) {
        entries.push([parseTraceValue(pair[0]), parseTraceValue(pair[1])]);
      }
    }
    const label =
      typeof raw.label === "string" && raw.label.trim()
        ? sanitizeInlineLabel(raw.label, 48)
        : undefined;
    return {
      kind: raw.kind,
      length,
      entries,
      truncated: truncated || rawEntries.length > MAX_RENDER_ITEMS,
      ...(label ? { label } : {}),
      ...meta,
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
        if (!SAFE_OBJ_ID_RE.test(oid)) continue;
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
  if (value.declared_type) {
    return value.declared_type;
  }
  if (value.kind === "ref") {
    const obj = heap[value.id];
    if (!obj) return "ref";
    const objLabel = "label" in obj ? obj.label : undefined;
    return obj.declared_type ?? objLabel ?? obj.kind;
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
      return value.points_to ? `→ ${value.points_to}` : "None";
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
      if (obj.freed || value.freed) {
        return `[dangling ${value.id}]`;
      }
      const nextSeen = new Set(seen);
      nextSeen.add(value.id);
      if (isMappingHeapObject(obj)) {
        const body = obj.entries
          .slice(0, 5)
          .map(
            ([k, v]) =>
              `${formatTraceValueSummary(k, heap, nextSeen, depth + 1)}: ${formatTraceValueSummary(v, heap, nextSeen, depth + 1)}`,
          )
          .join(", ");
        const prefix = obj.label ? `${obj.label} ` : "";
        return `${prefix}{${body}${obj.truncated || obj.entries.length > 5 ? ", …" : ""}}`;
      }
      const [open, close] =
        obj.kind === "list" || obj.kind === "array"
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

export type VarChangeKind = "new" | "mutated";

/**
 * Resolve the pointer/reference target ID for a TraceValue, preferring explicit `points_to`
 * and falling back to Python `ref` IDs (`obj_N`).
 */
export function resolvePointerTarget(value: TraceValue): string | null {
  if (value.points_to) return value.points_to;
  if (value.kind === "ref") return value.id;
  return null;
}

/**
 * Classify variables in `frameIndex` (defaults to the active top frame) as newly created
 * (`"new"`) or mutated (`"mutated"`) between `prevStep` and `currStep`.
 */
export function diffFrameVarStates(
  prevStep: TraceStep | null,
  currStep: TraceStep | null,
  frameIndex?: number,
): Map<string, VarChangeKind> {
  const states = new Map<string, VarChangeKind>();
  if (!currStep || currStep.frames.length === 0) return states;
  const idx =
    frameIndex !== undefined
      ? Math.min(Math.max(0, frameIndex), currStep.frames.length - 1)
      : currStep.frames.length - 1;
  const currFrame = currStep.frames[idx];
  if (!currFrame) return states;
  const prevFrame = prevStep?.frames[idx] ?? null;

  for (const [name, val] of Object.entries(currFrame.locals)) {
    const prevVal = prevFrame?.locals[name];
    if (!prevVal) {
      states.set(name, "new");
      continue;
    }
    const currSummary = formatTraceValueSummary(val, currStep.heap);
    const prevSummary = formatTraceValueSummary(prevVal, prevStep?.heap ?? {});
    if (
      prevSummary !== currSummary ||
      val.kind !== prevVal.kind ||
      Boolean(val.freed) !== Boolean(prevVal.freed) ||
      val.points_to !== prevVal.points_to
    ) {
      states.set(name, "mutated");
    }
  }
  return states;
}

export function diffChangedLocals(
  prevStep: TraceStep | null,
  currStep: TraceStep | null,
): Set<string> {
  return new Set(diffFrameVarStates(prevStep, currStep).keys());
}
