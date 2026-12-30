"use client";

import { useState } from "react";
import {
  formatTraceValueSummary,
  isMappingHeapObject,
  valueTypeLabel,
  type HeapObject,
  type TraceStep,
  type TraceValue,
} from "@/lib/trace-replay";

interface VariableInspectorProps {
  step: TraceStep | null;
  changedNames: ReadonlySet<string>;
  selectedFrameIndex?: number | null;
}

function HeapValueDetail({
  value,
  heap,
  seen,
  depth,
}: {
  value: TraceValue;
  heap: Record<string, HeapObject>;
  seen: ReadonlySet<string>;
  depth: number;
}) {
  if (depth > 4) {
    return <span className="var-muted">…(depth cap)</span>;
  }

  if (value.kind !== "ref") {
    return (
      <span className={`var-val var-kind-${value.kind}`}>
        {formatTraceValueSummary(value, heap)}
      </span>
    );
  }

  if (seen.has(value.id)) {
    return <span className="var-cycle">cyclic → {value.id}</span>;
  }

  const obj = heap[value.id];
  if (!obj) {
    return <span className="var-ref">{value.id}</span>;
  }

  const nextSeen = new Set(seen);
  nextSeen.add(value.id);

  if (isMappingHeapObject(obj)) {
    return (
      <ul className="var-nested-list">
        {obj.entries.map(([k, v], idx) => (
          <li key={idx} className="var-nested-item">
            <span className="var-key">
              {formatTraceValueSummary(k, heap, nextSeen, depth + 1)}
            </span>
            <span className="var-sep">: </span>
            <HeapValueDetail
              value={v}
              heap={heap}
              seen={nextSeen}
              depth={depth + 1}
            />
          </li>
        ))}
        {obj.truncated && (
          <li className="var-muted">…({obj.length} total entries)</li>
        )}
      </ul>
    );
  }

  return (
    <ul className="var-nested-list">
      {obj.items.map((item, idx) => (
        <li key={idx} className="var-nested-item">
          {obj.kind === "list" || obj.kind === "tuple" ? (
            <span className="var-index">{idx}: </span>
          ) : null}
          <HeapValueDetail
            value={item}
            heap={heap}
            seen={nextSeen}
            depth={depth + 1}
          />
        </li>
      ))}
      {obj.truncated && (
        <li className="var-muted">…({obj.length} total items)</li>
      )}
    </ul>
  );
}

export function VariableInspector({
  step,
  changedNames,
  selectedFrameIndex = null,
}: VariableInspectorProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const frameCount = step?.frames.length ?? 0;
  const activeIdx =
    frameCount === 0
      ? 0
      : selectedFrameIndex !== null &&
          selectedFrameIndex >= 0 &&
          selectedFrameIndex < frameCount
        ? selectedFrameIndex
        : frameCount - 1;
  const activeFrame = step?.frames[activeIdx] ?? null;
  const entries = activeFrame ? Object.entries(activeFrame.locals) : [];
  const heap = step?.heap ?? {};

  // Compute aliasing counts per obj_N within the active frame.
  const aliasCounts = new Map<string, number>();
  for (const [, val] of entries) {
    if (val.kind === "ref") {
      aliasCounts.set(val.id, (aliasCounts.get(val.id) ?? 0) + 1);
    }
  }

  if (!step || !activeFrame) {
    return (
      <p className="ide-empty">
        Run <strong>Trace</strong> to inspect variable snapshots and references.
      </p>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="ide-empty">
        No local variables in{" "}
        <code className="inline-code">{activeFrame.name}</code> at line{" "}
        {step.line}.
      </p>
    );
  }

  return (
    <ul className="var-list" aria-label="Variable snapshots">
      {entries.map(([name, val]) => {
        const isChanged = changedNames.has(name);
        const typeLabel = valueTypeLabel(val, heap);
        const isRef = val.kind === "ref";
        const refId = isRef ? val.id : null;
        const isFreed =
          Boolean(val.freed) || (refId !== null && Boolean(heap[refId]?.freed));
        const isAliased = refId !== null && (aliasCounts.get(refId) ?? 0) > 1;
        const isOpen = expanded[name] === true;
        const summary = formatTraceValueSummary(val, heap);
        const isCyclic = summary.includes("[cyclic ");

        return (
          <li
            key={name}
            className={[
              "var-row",
              isChanged ? "var-row-changed" : "",
              isFreed ? "mem-var-freed" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div className="var-row-head">
              <div className="var-name-group">
                <span className="var-name mono">{name}</span>
                <span className="var-type mono">{typeLabel}</span>
                {val.address && (
                  <span className="mono mem-addr">{val.address}</span>
                )}
                {isChanged && (
                  <span className="var-badge-changed">changed</span>
                )}
                {isFreed && (
                  <span className="mem-chip mem-chip-freed">freed</span>
                )}
                {refId && (
                  <span
                    className={
                      isAliased
                        ? "var-badge-ref var-badge-alias"
                        : "var-badge-ref"
                    }
                    title={
                      isAliased
                        ? `Shares object ${refId} with another variable`
                        : `Synthetic object reference ${refId}`
                    }
                  >
                    {refId}
                    {isAliased ? " · alias" : ""}
                  </span>
                )}
                {isCyclic && <span className="var-cycle-badge">cyclic</span>}
              </div>
              {isRef && heap[val.id] && (
                <button
                  type="button"
                  className="var-expand-btn"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [name]: !isOpen }))
                  }
                >
                  {isOpen ? "Collapse" : "Inspect"}
                </button>
              )}
            </div>
            <div className="var-summary mono">{summary}</div>
            {isOpen && isRef && (
              <div className="var-nested-box mono">
                <HeapValueDetail
                  value={val}
                  heap={heap}
                  seen={new Set()}
                  depth={0}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
