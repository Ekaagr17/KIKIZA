"use client";

import DOMPurify from "dompurify";
import katex from "katex";
import { useMemo, useSyncExternalStore } from "react";
import { splitMathSegments, type MathSegment } from "@/lib/math-parse";

const subscribeNoop = () => () => {};
const getClientTrue = () => true;
const getServerFalse = () => false;

function renderSafeKatex(expr: string, displayMode: boolean): string | null {
  try {
    const rawHtml = katex.renderToString(expr, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: "ignore",
      output: "htmlAndMathml",
      maxExpand: 100,
      maxSize: 20,
    });
    return DOMPurify.sanitize(rawHtml, {
      USE_PROFILES: { html: true, mathMl: true },
      FORBID_TAGS: ["script", "iframe", "object", "embed", "style", "a"],
      FORBID_ATTR: ["onclick", "onerror", "onload", "onmouseover", "href"],
    });
  } catch {
    return null;
  }
}

function MathChunk({ segment }: { segment: MathSegment }) {
  // Ensures DOMPurify runs strictly client-side so SSR & initial hydration match byte-for-byte.
  const isClient = useSyncExternalStore(
    subscribeNoop,
    getClientTrue,
    getServerFalse,
  );
  const html = useMemo(() => {
    if (!isClient || segment.kind === "text") return null;
    return renderSafeKatex(segment.value, segment.kind === "display");
  }, [isClient, segment]);

  if (segment.kind === "text") {
    return <>{segment.value}</>;
  }

  const fallbackText =
    segment.kind === "display" ? `$$${segment.value}$$` : `$${segment.value}$`;

  if (!html) {
    return (
      <code
        className="inline-code math-fallback"
        role="note"
        title="Mathematical expression source"
      >
        {fallbackText}
      </code>
    );
  }

  if (segment.kind === "display") {
    return (
      <span
        className="math-display"
        style={{
          display: "block",
          overflowX: "auto",
          padding: "0.45rem 0",
          textAlign: "center",
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span className="math-inline" dangerouslySetInnerHTML={{ __html: html }} />
  );
}

export function MathText({ text }: { text: string }) {
  const segments = useMemo(() => splitMathSegments(text), [text]);
  if (segments.length === 0) return null;
  return (
    <>
      {segments.map((seg, idx) => (
        <MathChunk key={`${seg.kind}-${idx}`} segment={seg} />
      ))}
    </>
  );
}
