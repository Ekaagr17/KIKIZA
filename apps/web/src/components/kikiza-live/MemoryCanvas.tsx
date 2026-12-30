"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  diffFrameVarStates,
  formatTraceValueSummary,
  isMappingHeapObject,
  resolvePointerTarget,
  valueTypeLabel,
  type HeapObject,
  type TraceStep,
  type TraceValue,
} from "@/lib/trace-replay";

interface MemoryCanvasProps {
  step: TraceStep | null;
  prevStep: TraceStep | null;
  selectedFrameIndex: number | null;
  onSelectFrame: (frameIndex: number) => void;
}

interface ArrowEdge {
  id: string;
  d: string;
  kind: "heap" | "stack" | "dangling" | "cycle";
  label?: string;
}

function isTargetFreed(
  targetId: string,
  heap: Record<string, HeapObject>,
  addrToVal: Map<string, TraceValue>,
): boolean {
  const heapObj = heap[targetId];
  if (heapObj?.freed) return true;
  const stackVal = addrToVal.get(targetId);
  if (stackVal?.freed) return true;
  return false;
}

export function MemoryCanvas({
  step,
  prevStep,
  selectedFrameIndex,
  onSelectFrame,
}: MemoryCanvasProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const markerId = (kind: ArrowEdge["kind"]) => `mem-arrow-${reactId}-${kind}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState<ArrowEdge[]>([]);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });

  const frameCount = step?.frames.length ?? 0;
  const effectiveSelectedIdx =
    frameCount === 0
      ? 0
      : selectedFrameIndex !== null &&
          selectedFrameIndex >= 0 &&
          selectedFrameIndex < frameCount
        ? selectedFrameIndex
        : frameCount - 1;

  // Map every synthetic address & obj_N to quick lookup metadata for dangling checks.
  const { heapEntries, addrToVal, danglingRefs } = useMemo(() => {
    const entries = step ? Object.entries(step.heap) : [];
    const addrMap = new Map<string, TraceValue>();
    const dangling = new Set<string>();
    if (step) {
      for (const frame of step.frames) {
        for (const val of Object.values(frame.locals)) {
          if (val.address) addrMap.set(val.address, val);
        }
      }
      for (const [oid, obj] of entries) {
        if (obj.address) {
          addrMap.set(obj.address, { kind: "ref", id: oid, freed: obj.freed });
        }
        if (obj.freed) dangling.add(oid);
      }
    }
    return {
      heapEntries: entries,
      addrToVal: addrMap,
      danglingRefs: dangling,
    };
  }, [step]);

  // Measure actual DOM port nodes and compute smooth SVG Bezier arrows.
  const recomputeArrows = useCallback(() => {
    const root = containerRef.current;
    if (!root || !step) {
      setArrows([]);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    if (rootRect.width === 0 || rootRect.height === 0) return;

    const targetMap = new Map<string, DOMRect>();
    root.querySelectorAll<HTMLElement>("[data-mem-target]").forEach((el) => {
      const id = el.dataset.memTarget;
      if (id) targetMap.set(id, el.getBoundingClientRect());
    });

    const nextEdges: ArrowEdge[] = [];
    const sources = root.querySelectorAll<HTMLElement>("[data-mem-from]");

    sources.forEach((el, idx) => {
      const fromKey = el.dataset.memFrom ?? "";
      const targetId = el.dataset.memTo ?? "";
      const edgeScope = el.dataset.memScope ?? "heap";
      const isFreedEdge =
        el.dataset.memFreed === "true" || danglingRefs.has(targetId);
      if (!targetId) return;

      const tRect = targetMap.get(targetId);
      if (!tRect) return;
      const sRect = el.getBoundingClientRect();

      const sx = sRect.left + sRect.width / 2 - rootRect.left;
      const sy = sRect.top + sRect.height / 2 - rootRect.top;

      let tx: number;
      let ty: number;
      let d: string;
      let kind: ArrowEdge["kind"] = isFreedEdge
        ? "dangling"
        : edgeScope === "stack"
          ? "stack"
          : edgeScope === "cycle"
            ? "cycle"
            : "heap";

      if (edgeScope === "stack") {
        // Stack-to-stack pointer (e.g. C `int *p = &a`): route through dedicated 44px outer left channel.
        const startX = sRect.left + sRect.width / 2 - rootRect.left;
        tx = tRect.left - rootRect.left - 3;
        ty = tRect.top + tRect.height / 2 - rootRect.top;
        const channelX = Math.max(8, Math.min(startX, tx) - 26);
        d = `M ${startX} ${sy} C ${channelX} ${sy}, ${channelX} ${ty}, ${tx} ${ty}`;
      } else if (edgeScope === "cycle") {
        // Heap-to-heap / cyclic arrow arching along the right side of the heap panel.
        tx = tRect.right - rootRect.left + 2;
        ty = tRect.top + tRect.height / 2 - rootRect.top;
        const arch = Math.max(24, Math.min(44, Math.abs(sy - ty) * 0.35 + 22));
        const cx = Math.min(rootRect.width - 6, Math.max(sx, tx) + arch);
        d = `M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ty}, ${tx} ${ty}`;
      } else {
        // Standard left-to-right Stack -> Heap curved connector through clean center gutter.
        tx = tRect.left - rootRect.left - 4;
        ty = tRect.top + tRect.height / 2 - rootRect.top;
        const midX = (sx + tx) / 2;
        d = `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ty}, ${tx} ${ty}`;
      }

      if (isFreedEdge) kind = "dangling";

      nextEdges.push({
        id: `${fromKey}->${targetId}-${idx}`,
        d,
        kind,
        label: isFreedEdge ? "dangling" : undefined,
      });
    });

    setSvgSize({
      w: Math.ceil(rootRect.width),
      h: Math.ceil(rootRect.height),
    });
    setArrows(nextEdges);
  }, [step, danglingRefs]);

  useLayoutEffect(() => {
    let pendingRaf: number | null = window.requestAnimationFrame(() => {
      pendingRaf = null;
      recomputeArrows();
    });
    const scheduleRecompute = () => {
      if (pendingRaf !== null) {
        window.cancelAnimationFrame(pendingRaf);
      }
      pendingRaf = window.requestAnimationFrame(() => {
        pendingRaf = null;
        recomputeArrows();
      });
    };

    const root = containerRef.current;
    if (!root) {
      return () => {
        if (pendingRaf !== null) window.cancelAnimationFrame(pendingRaf);
      };
    }

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            // Normalize WebKit/Safari borderBoxSize array vs object safely.
            const first = entries[0];
            if (first && "borderBoxSize" in first && first.borderBoxSize) {
              const box = Array.isArray(first.borderBoxSize)
                ? first.borderBoxSize[0]
                : first.borderBoxSize;
              void box;
            }
            scheduleRecompute();
          })
        : null;
    ro?.observe(root);

    window.addEventListener("resize", scheduleRecompute);
    return () => {
      if (pendingRaf !== null) window.cancelAnimationFrame(pendingRaf);
      ro?.disconnect();
      window.removeEventListener("resize", scheduleRecompute);
    };
  }, [recomputeArrows]);

  if (!step || step.frames.length === 0) {
    return (
      <p className="ide-empty">
        Click <strong>Demo Trace</strong> or run <strong>Trace</strong> to
        visualize Stack frames, Heap objects, and live pointer arrows.
      </p>
    );
  }

  // Stack frames rendered top-down (active/topmost frame first).
  const framesTopDown = step.frames
    .map((frame, originalIdx) => ({ frame, originalIdx }))
    .reverse();

  return (
    <div
      className="mem-canvas"
      data-testid="memory-canvas"
      aria-label="Visual memory graph showing stack frames, heap objects, and pointer arrows"
    >
      <div ref={containerRef} className="mem-stage-scroll">
        {/* Curved SVG Pointer Arrow Overlay */}
        {svgSize.w > 0 && svgSize.h > 0 && arrows.length > 0 && (
          <svg
            className="mem-svg-overlay"
            width={svgSize.w}
            height={svgSize.h}
            viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
            aria-hidden="true"
          >
            <defs>
              <marker
                id={markerId("heap")}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--accent-info)" />
              </marker>
              <marker
                id={markerId("stack")}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--accent-ok)" />
              </marker>
              <marker
                id={markerId("cycle")}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--accent-warn)" />
              </marker>
              <marker
                id={markerId("dangling")}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--accent-err)" />
              </marker>
            </defs>
            {arrows.map((edge) => (
              <path
                key={edge.id}
                d={edge.d}
                fill="none"
                className={`mem-arrow mem-arrow-${edge.kind}`}
                markerEnd={`url(#${markerId(edge.kind)})`}
              />
            ))}
          </svg>
        )}

        <div className="mem-columns">
          {/* LEFT: Stack Frames */}
          <div className="mem-col mem-col-stack">
            <div className="mem-col-head">
              <span>Stack Frames</span>
              <span className="mono mem-col-count">{step.frames.length}</span>
            </div>

            <div className="mem-frame-list">
              {framesTopDown.map(({ frame, originalIdx }) => {
                const isActiveFrame = originalIdx === step.frames.length - 1;
                const isSelected = originalIdx === effectiveSelectedIdx;
                const varStates = diffFrameVarStates(
                  prevStep,
                  step,
                  originalIdx,
                );
                const localsEntries = Object.entries(frame.locals);

                return (
                  <div
                    key={`${frame.name}-${originalIdx}`}
                    className={
                      isSelected
                        ? "mem-frame mem-frame-selected"
                        : isActiveFrame
                          ? "mem-frame mem-frame-active"
                          : "mem-frame"
                    }
                  >
                    <button
                      type="button"
                      className="mem-frame-btn"
                      aria-pressed={isSelected}
                      onClick={() => onSelectFrame(originalIdx)}
                    >
                      <span className="mem-frame-title mono">
                        {frame.name}
                        {isActiveFrame && (
                          <span className="mem-frame-tag">top</span>
                        )}
                      </span>
                      <span className="mono mem-frame-line">L{frame.line}</span>
                    </button>

                    {localsEntries.length === 0 ? (
                      <div className="mem-empty-slot">no locals</div>
                    ) : (
                      <ul className="mem-var-list">
                        {localsEntries.map(([name, val]) => {
                          const change = varStates.get(name) ?? null;
                          const targetId = resolvePointerTarget(val);
                          const isDangling =
                            Boolean(val.freed) ||
                            (targetId !== null &&
                              isTargetFreed(targetId, step.heap, addrToVal));
                          const isStackTarget =
                            targetId !== null && targetId.startsWith("0x");
                          const typeLabel = valueTypeLabel(val, step.heap);
                          const summary =
                            val.kind === "ref" || val.points_to
                              ? isDangling
                                ? `dangling → ${targetId}`
                                : `→ ${targetId}`
                              : formatTraceValueSummary(val, step.heap);

                          return (
                            <li
                              key={name}
                              data-mem-target={val.address}
                              className={[
                                "mem-var",
                                change === "new" ? "mem-var-new" : "",
                                change === "mutated" ? "mem-var-mutated" : "",
                                isDangling ? "mem-var-freed" : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <div className="mem-var-top">
                                <div className="mem-var-meta">
                                  <span className="mono mem-var-name">
                                    {name}
                                  </span>
                                  <span className="mono mem-chip">
                                    {typeLabel}
                                  </span>
                                  {val.address && (
                                    <span className="mono mem-addr">
                                      {val.address}
                                    </span>
                                  )}
                                  {change === "new" && (
                                    <span className="mem-chip mem-chip-new">
                                      new
                                    </span>
                                  )}
                                  {change === "mutated" && (
                                    <span className="mem-chip mem-chip-mut">
                                      mutated
                                    </span>
                                  )}
                                  {isDangling && (
                                    <span className="mem-chip mem-chip-freed">
                                      freed
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="mem-var-val-row">
                                <span
                                  className={
                                    isDangling
                                      ? "mono mem-var-val mem-strike"
                                      : "mono mem-var-val"
                                  }
                                >
                                  {summary}
                                </span>
                                {targetId && (
                                  <span
                                    className={
                                      isDangling
                                        ? isStackTarget
                                          ? "mem-port mem-port-left mem-port-dangling"
                                          : "mem-port mem-port-dangling"
                                        : isStackTarget
                                          ? "mem-port mem-port-left mem-port-stack"
                                          : "mem-port"
                                    }
                                    data-mem-from={`${originalIdx}:${name}`}
                                    data-mem-to={targetId}
                                    data-mem-scope={
                                      isStackTarget ? "stack" : "heap"
                                    }
                                    data-mem-freed={
                                      isDangling ? "true" : "false"
                                    }
                                    title={
                                      isDangling
                                        ? `Dangling pointer to ${targetId}`
                                        : `Points to ${targetId}`
                                    }
                                  />
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Heap / Objects / Arrays */}
          <div className="mem-col mem-col-heap">
            <div className="mem-col-head">
              <span>Heap / Objects</span>
              <span className="mono mem-col-count">{heapEntries.length}</span>
            </div>

            {heapEntries.length === 0 ? (
              <div className="mem-empty-slot mem-heap-empty">
                No heap allocations at this step.
              </div>
            ) : (
              <div className="mem-heap-list">
                {heapEntries.map(([oid, obj]) => {
                  const isFreed = Boolean(obj.freed);
                  const heading =
                    obj.declared_type ??
                    ("label" in obj && obj.label ? obj.label : obj.kind);

                  return (
                    <div
                      key={oid}
                      data-mem-target={obj.address ?? oid}
                      className={
                        isFreed ? "mem-heap-obj mem-heap-freed" : "mem-heap-obj"
                      }
                    >
                      {/* Secondary invisible anchor so obj_N lookups always match even when address exists */}
                      {obj.address && (
                        <span
                          data-mem-target={oid}
                          className="mem-anchor-alias"
                          aria-hidden="true"
                        />
                      )}
                      <div className="mem-heap-head">
                        <div className="mem-var-meta">
                          <span className="mono mem-heap-id">{oid}</span>
                          <span className="mono mem-chip">{heading}</span>
                          {obj.address && (
                            <span className="mono mem-addr">{obj.address}</span>
                          )}
                        </div>
                        {isFreed && (
                          <span className="mem-chip mem-chip-freed">FREED</span>
                        )}
                      </div>

                      {isMappingHeapObject(obj) ? (
                        <dl className="mem-kv-list">
                          {obj.entries.map(([k, v], eIdx) => {
                            const ptr = resolvePointerTarget(v);
                            const valText =
                              ptr !== null
                                ? `→ ${ptr}`
                                : formatTraceValueSummary(v, step.heap);
                            return (
                              <div key={eIdx} className="mem-kv-row">
                                <dt className="mono mem-kv-key">
                                  {formatTraceValueSummary(k, step.heap)}
                                </dt>
                                <dd
                                  className={
                                    isFreed
                                      ? "mono mem-kv-val mem-strike"
                                      : "mono mem-kv-val"
                                  }
                                >
                                  {valText}
                                  {ptr && (
                                    <span
                                      className="mem-port mem-port-cycle"
                                      data-mem-from={`${oid}:entry:${eIdx}`}
                                      data-mem-to={ptr}
                                      data-mem-scope="cycle"
                                      data-mem-freed={
                                        isFreed || danglingRefs.has(ptr)
                                          ? "true"
                                          : "false"
                                      }
                                    />
                                  )}
                                </dd>
                              </div>
                            );
                          })}
                          {obj.truncated && (
                            <div className="mem-empty-slot">
                              …({obj.length} total entries)
                            </div>
                          )}
                        </dl>
                      ) : (
                        <div className="mem-array-grid">
                          {obj.items.map((item, iIdx) => {
                            const ptr = resolvePointerTarget(item);
                            const cellText =
                              ptr !== null
                                ? `→ ${ptr}`
                                : formatTraceValueSummary(item, step.heap);
                            return (
                              <div
                                key={iIdx}
                                className={
                                  isFreed
                                    ? "mem-cell mem-cell-freed"
                                    : "mem-cell"
                                }
                              >
                                <span className="mono mem-cell-idx">
                                  {obj.kind === "list" ||
                                  obj.kind === "array" ||
                                  obj.kind === "tuple"
                                    ? iIdx
                                    : "•"}
                                </span>
                                <span
                                  className={
                                    isFreed
                                      ? "mono mem-cell-val mem-strike"
                                      : "mono mem-cell-val"
                                  }
                                >
                                  {cellText}
                                  {ptr && (
                                    <span
                                      className="mem-port mem-port-cycle"
                                      data-mem-from={`${oid}:item:${iIdx}`}
                                      data-mem-to={ptr}
                                      data-mem-scope="cycle"
                                      data-mem-freed={
                                        isFreed || danglingRefs.has(ptr)
                                          ? "true"
                                          : "false"
                                      }
                                    />
                                  )}
                                </span>
                              </div>
                            );
                          })}
                          {obj.truncated && (
                            <span className="mem-empty-slot">
                              …({obj.length} total)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fixed-height Legend outside scroll container */}
      <div className="mem-legend" aria-label="Memory graph legend">
        <span className="mem-legend-item">
          <span className="mem-swatch mem-swatch-new" /> new
        </span>
        <span className="mem-legend-item">
          <span className="mem-swatch mem-swatch-mut" /> mutated
        </span>
        <span className="mem-legend-item">
          <span className="mem-swatch mem-swatch-heap" /> heap ref
        </span>
        <span className="mem-legend-item">
          <span className="mem-swatch mem-swatch-stack" /> stack ptr
        </span>
        <span className="mem-legend-item">
          <span className="mem-swatch mem-swatch-freed" /> freed / dangling
        </span>
      </div>
    </div>
  );
}
