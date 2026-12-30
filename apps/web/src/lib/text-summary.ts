/**
 * Extract a clean, human-readable 1-line plain-text summary from topic/unit
 * summaries that may contain raw Markdown tables, bullets, headings, code
 * fences, bold/italic markers, or LaTeX math delimiters.
 */
export function extractCleanSummary(
  raw: string | null | undefined,
  maxChars = 110,
): string {
  if (!raw) return "";

  let s = raw
    // Strip fenced code blocks completely
    .replace(/```[\s\S]*?```/g, " ")
    // Strip inline code backticks while keeping content
    .replace(/`([^`]*)`/g, "$1");

  // Drop Markdown table separator lines and pipe rows line-by-line
  const lines = s
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      // Drop separator lines like |---|---| or ---|---
      if (/^\|?[\s:|-]+\|?$/.test(line) && line.includes("-")) return false;
      // Drop pipe-delimited table rows
      if (line.includes("|") && (line.match(/\|/g)?.length ?? 0) >= 2) {
        return false;
      }
      // Drop pure headings
      if (/^#{1,6}\s+/.test(line)) return false;
      return true;
    })
    // Strip leading bullets & list numbering
    .map((line) =>
      line
        .replace(/^[-*•+]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .trim(),
    );

  s = lines.join(" ");

  // Remove any inline residual table fragments (e.g., "| Col | Col |" after newline flattening)
  s = s.replace(/\|[^|]*\|(\s*[-:]{2,}[^|]*\|)*/g, " ");
  s = s.replace(/\|/g, " ");

  // Strip Markdown headings, bold/italic, links
  s = s
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // Simplify common LaTeX delimiters to plain readable text
  s = s
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1/$2")
    .replace(/\\([a-zA-Z]+)/g, "$1");

  // Collapse stray punctuation, dashes, trailing ellipses, and whitespace
  s = s
    .replace(/\s+-\s+/g, " ")
    .replace(/\.{3,}/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!s || s.length < 12) return "";

  // Prefer the first clean sentence when it fits comfortably
  const sentenceMatch = /^([^.!?]+[.!?])\s/.exec(s);
  if (
    sentenceMatch &&
    sentenceMatch[1] &&
    sentenceMatch[1].length <= maxChars
  ) {
    return sentenceMatch[1].trim();
  }

  if (s.length <= maxChars) {
    return s;
  }

  // Trim cleanly at a word boundary without breaking mid-word
  const clipped = s.slice(0, maxChars);
  const lastSpace = clipped.lastIndexOf(" ");
  const boundary = lastSpace > maxChars * 0.55 ? lastSpace : maxChars;
  return clipped
    .slice(0, boundary)
    .replace(/[,;:(\-–—\s]+$/, "")
    .trim();
}
