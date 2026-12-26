/** Pure parser splitting text into plain text, inline math, and display math segments. */

export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "inline"; value: string }
  | { kind: "display"; value: string };

const MAX_MATH_EXPR_LEN = 2000;

/**
 * Splits prose into plain text and KaTeX segments while respecting:
 * - escaped dollar signs (`\$`)
 * - backtick inline code spans (`` `$HOME` ``)
 * - display math (`$$...$$`, `\[...\]`)
 * - inline math (`$...$`, `\(...\)`)
 */
export function splitMathSegments(input: string): MathSegment[] {
  if (!input) return [];
  const out: MathSegment[] = [];
  let buf = "";
  let i = 0;

  const flushText = () => {
    if (buf) {
      out.push({ kind: "text", value: buf });
      buf = "";
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Preserve escaped literal dollar sign (\$ -> $)
    if (ch === "\\" && input[i + 1] === "$") {
      buf += "$";
      i += 2;
      continue;
    }

    // Preserve inline code spans untouched
    if (ch === "`") {
      const end = input.indexOf("`", i + 1);
      if (end !== -1) {
        buf += input.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }

    // Display math: $$...$$
    if (ch === "$" && input[i + 1] === "$") {
      const end = input.indexOf("$$", i + 2);
      if (end !== -1 && end - (i + 2) <= MAX_MATH_EXPR_LEN) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "display", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Display math: \[...\]
    if (ch === "\\" && input[i + 1] === "[") {
      const end = input.indexOf("\\]", i + 2);
      if (end !== -1 && end - (i + 2) <= MAX_MATH_EXPR_LEN) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "display", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Inline math: \(...\)
    if (ch === "\\" && input[i + 1] === "(") {
      const end = input.indexOf("\\)", i + 2);
      if (end !== -1 && end - (i + 2) <= MAX_MATH_EXPR_LEN) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "inline", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Inline math: $...$ (avoid matching currency like "$100 and $200" with leading/trailing spaces)
    if (ch === "$" && input[i + 1] !== " " && input[i + 1] !== undefined) {
      let end = i + 1;
      while (end < input.length) {
        if (input[end] === "\\" && input[end + 1] === "$") {
          end += 2;
          continue;
        }
        if (input[end] === "\n") {
          end = -1;
          break;
        }
        if (input[end] === "$") break;
        end += 1;
      }
      if (
        end !== -1 &&
        end < input.length &&
        end > i + 1 &&
        input[end - 1] !== " " &&
        end - (i + 1) <= MAX_MATH_EXPR_LEN
      ) {
        const expr = input.slice(i + 1, end);
        flushText();
        out.push({ kind: "inline", value: expr });
        i = end + 1;
        continue;
      }
    }

    buf += ch;
    i += 1;
  }

  flushText();
  return out;
}
