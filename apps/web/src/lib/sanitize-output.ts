/**
 * Untrusted student output & trace-string sanitizer (F-12 remediation).
 *
 * Strips ANSI CSI/OSC escape sequences, C0/C1 control characters (preserving
 * standard `\n` and `\t` when requested), and Unicode BiDi override/isolate
 * characters. Bounds rendered byte length cleanly without cutting valid UTF-8.
 */

// ANSI CSI (e.g. ESC [ 31 m, cursor movement) and OSC (e.g. ESC ] 8 ; ; url BEL/ST)
const ANSI_OSC_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const ANSI_CSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const ANSI_OTHER_ESC_RE = /\x1b[@-Z\\-_]/g;

// BiDi override/isolate/directional formatting marks (U+200E..200F, U+202A..202E, U+2066..2069)
const BIDI_CONTROLS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// C0 controls except \t (0x09) and \n (0x0A), plus DEL (0x7F) and C1 (0x80..0x9F)
const UNSAFE_MULTILINE_CONTROLS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g;
const UNSAFE_SINGLELINE_CONTROLS_RE = /[\x00-\x1F\x7F-\x9F]/g;

export interface SanitizeOptions {
  preserveNewlines?: boolean;
  maxBytes?: number;
}

export interface SanitizedTextResult {
  text: string;
  truncated: boolean;
  strippedControls: boolean;
}

const DEFAULT_MAX_DISPLAY_BYTES = 64 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

export function sanitizeUntrustedText(
  raw: unknown,
  options: SanitizeOptions = {},
): SanitizedTextResult {
  const preserveNewlines = options.preserveNewlines ?? true;
  const maxBytes = Math.max(64, options.maxBytes ?? DEFAULT_MAX_DISPLAY_BYTES);

  if (typeof raw !== "string") {
    return { text: "", truncated: false, strippedControls: false };
  }

  let cleaned = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const afterAnsi = cleaned
    .replace(ANSI_OSC_RE, "")
    .replace(ANSI_CSI_RE, "")
    .replace(ANSI_OTHER_ESC_RE, "")
    .replace(BIDI_CONTROLS_RE, "");

  const controlRe = preserveNewlines
    ? UNSAFE_MULTILINE_CONTROLS_RE
    : UNSAFE_SINGLELINE_CONTROLS_RE;
  const afterControls = afterAnsi.replace(controlRe, "");
  const strippedControls = afterControls !== cleaned;
  cleaned = afterControls;

  const encoded = encoder.encode(cleaned);
  if (encoded.byteLength <= maxBytes) {
    return { text: cleaned, truncated: false, strippedControls };
  }

  // Slice safely on UTF-8 boundary without splitting a multi-byte sequence.
  let end = maxBytes;
  while (end > 0 && (encoded[end]! & 0b1100_0000) === 0b1000_0000) {
    end -= 1;
  }
  return {
    text: `${decoder.decode(encoded.subarray(0, end))}\n…(display truncated)`,
    truncated: true,
    strippedControls,
  };
}

export function sanitizeInlineLabel(raw: unknown, maxLen = 120): string {
  const res = sanitizeUntrustedText(raw, {
    preserveNewlines: false,
    maxBytes: Math.max(64, maxLen * 4),
  });
  if (res.text.length <= maxLen) return res.text;
  return `${res.text.slice(0, maxLen)}…`;
}

export interface PredictionComparison {
  matched: boolean;
  normalizedPredicted: string;
  normalizedActual: string;
  explanation: string;
}

function normalizeForPrediction(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trimEnd();
}

export function comparePrediction(
  predicted: string,
  actual: string,
): PredictionComparison {
  const safePredicted = sanitizeUntrustedText(predicted, {
    preserveNewlines: true,
    maxBytes: 16 * 1024,
  }).text;
  const safeActual = sanitizeUntrustedText(actual, {
    preserveNewlines: true,
    maxBytes: 64 * 1024,
  }).text;

  const normPred = normalizeForPrediction(safePredicted);
  const normAct = normalizeForPrediction(safeActual);
  const matched = normPred === normAct;

  if (matched) {
    return {
      matched: true,
      normalizedPredicted: normPred,
      normalizedActual: normAct,
      explanation:
        normPred.length === 0
          ? "Both your prediction and actual stdout were empty."
          : "Your predicted output matched the actual stdout (ignoring trailing line whitespace).",
    };
  }

  const predLines = normPred.split("\n");
  const actLines = normAct.split("\n");
  let firstDiff = 1;
  const maxLines = Math.max(predLines.length, actLines.length);
  for (let i = 0; i < maxLines; i += 1) {
    if ((predLines[i] ?? "") !== (actLines[i] ?? "")) {
      firstDiff = i + 1;
      break;
    }
  }

  return {
    matched: false,
    normalizedPredicted: normPred,
    normalizedActual: normAct,
    explanation: `First difference on line ${firstDiff}. Predicted ${predLines.length} line${predLines.length === 1 ? "" : "s"}, actual stdout had ${actLines.length} line${actLines.length === 1 ? "" : "s"}.`,
  };
}
