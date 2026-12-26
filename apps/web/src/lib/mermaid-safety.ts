/** Security guards for authored Mermaid diagram source & generated SVG sanitization. */

const ALLOWED_DIAGRAM_HEADERS = [
  "flowchart ",
  "flowchart\n",
  "graph ",
  "graph\n",
  "sequenceDiagram",
  "stateDiagram-v2",
  "stateDiagram",
  "classDiagram",
  "erDiagram",
  "xychart-beta",
];

const MAX_DIAGRAM_CHARS = 12_000;

export function validateMermaidSource(source: string): {
  ok: boolean;
  reason?: string;
} {
  if (typeof source !== "string") {
    return { ok: false, reason: "Diagram source must be text." };
  }
  const trimmed = source.trim();
  if (!trimmed) {
    return { ok: false, reason: "Diagram source is empty." };
  }
  if (trimmed.length > MAX_DIAGRAM_CHARS) {
    return {
      ok: false,
      reason: `Diagram exceeds safe size limit (${MAX_DIAGRAM_CHARS} characters).`,
    };
  }
  if (!ALLOWED_DIAGRAM_HEADERS.some((h) => trimmed.startsWith(h))) {
    return {
      ok: false,
      reason: "Unsupported or unrecognized Mermaid diagram type.",
    };
  }
  if (/<\s*script\b|javascript:|on[a-z]+\s*=/i.test(trimmed)) {
    return {
      ok: false,
      reason: "Diagram source contains disallowed active content.",
    };
  }
  return { ok: true };
}

/**
 * Defense-in-depth SVG post-sanitizer applied after DOMPurify (also pure/testable in Node).
 * Strips script/foreignObject/iframe/object/embed tags, inline event handlers, and unsafe hrefs.
 */
export function stripUnsafeSvgConstructs(rawSvg: string): string {
  if (typeof rawSvg !== "string") return "";
  return rawSvg
    .replace(
      /<\s*(script|foreignObject|iframe|object|embed)\b[\s\S]*?<\s*\/\s*\1\s*>/gi,
      "",
    )
    .replace(/<\s*(script|foreignObject|iframe|object|embed)\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(
      /\s+(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi,
      "",
    );
}
