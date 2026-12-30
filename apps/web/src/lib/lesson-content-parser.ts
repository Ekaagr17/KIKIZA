/**
 * Pure parser for structured lesson content blocks stored in PostgreSQL.
 *
 * Supports:
 * - JSON explanation dicts (intuition, technical_explanation, core_concepts,
 *   worked_examples, common_misconceptions, exam_perspective, revision_summary,
 *   learning_objectives, prerequisites, diagram_mermaid)
 * - JSON worked-example dicts (title, problem, solution, steps, answer, code,
 *   language, output)
 * - JSON string arrays (revision summaries / cheat sheets)
 * - Python-repr single-quoted literal lists/dicts (NO eval; safe tokenizer)
 * - Standard Markdown (including double-escaped \\n sequences)
 */

export interface WorkedExampleItem {
  title?: string;
  problem?: string;
  solution?: string;
  steps?: string[];
  answer?: string;
  code?: string;
  language?: string;
  output?: string;
}

export interface ExtraSectionItem {
  heading: string;
  text?: string;
  items?: string[];
}

export interface StructuredExplanationData {
  kind: "explanation";
  intuition?: string;
  technicalExplanation?: string;
  coreConcepts: string[];
  workedExamples: WorkedExampleItem[];
  commonMistakes: string[];
  examPerspective?: string;
  keyTakeaways: string[];
  learningObjectives: string[];
  prerequisites: string[];
  diagramMermaid?: string;
  extras: ExtraSectionItem[];
}

export interface StructuredExampleData {
  kind: "example";
  example: WorkedExampleItem;
}

export interface StructuredListData {
  kind: "list";
  items: string[];
  variant: "chips" | "bullets" | "prerequisites";
}

export interface StructuredExamplesListData {
  kind: "examples_list";
  examples: WorkedExampleItem[];
}

export interface StructuredMarkdownData {
  kind: "markdown";
  markdown: string;
}

export type ParsedLessonBlock =
  | StructuredExplanationData
  | StructuredExampleData
  | StructuredListData
  | StructuredExamplesListData
  | StructuredMarkdownData;

const KNOWN_EXPLANATION_KEYS = new Set([
  "intuition_and_mental_model",
  "intuition",
  "technical_explanation",
  "explanation",
  "core_concepts",
  "key_concepts",
  "worked_examples",
  "worked_example",
  "common_misconceptions",
  "common_mistakes",
  "exam_perspective",
  "revision_summary",
  "key_takeaways",
  "learning_objectives",
  "prerequisites",
  "diagram_mermaid",
]);

/**
 * Unescape double-encoded newline/tab sequences while leaving real code-block
 * backslashes intact when content already contains literal newlines.
 */
export function normalizeEscapedText(value: string): string {
  if (!value) return "";
  let text = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const hasRealNewlines = text.includes("\n");
  // Double-encoded JSON strings contain literal "\\n" with NO real newlines.
  // Never blindly replace "\\n" or "\\t" inside multi-line Markdown containing
  // real LaTeX commands such as \nabla, \neq, \nu, \text, \times, or \theta.
  if (!hasRealNewlines && text.includes("\\n")) {
    text = text.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
  }
  if (!hasRealNewlines && text.includes("\\t") && !text.includes("\t")) {
    text = text.replace(/\\t/g, "  ");
  }
  if (text.includes('\\"')) {
    text = text.replace(/\\"/g, '"');
  }
  return text.trim();
}

export function humanizeBlockTitle(title: string): string {
  const trimmed = title.trim();
  const map: Record<string, string> = {
    prerequisites: "Prerequisites",
    worked_examples: "Worked Examples",
    worked_example: "Worked Example",
    learning_objectives: "Learning Objectives",
    core_concepts: "Key Concepts",
    common_misconceptions: "Common Pitfalls",
    common_mistakes: "Common Pitfalls",
    revision_summary: "Revision Summary",
    key_takeaways: "Key Takeaways",
    exam_perspective: "Exam Perspective",
    intuition_and_mental_model: "Intuition",
    technical_explanation: "Core Explanation",
  };
  if (trimmed in map) return map[trimmed]!;
  if (/^[a-z0-9_]+$/.test(trimmed) && trimmed.includes("_")) {
    return trimmed
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }
  return trimmed;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const cleaned = normalizeEscapedText(value);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  return undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      if (typeof entry === "string") return normalizeEscapedText(entry);
      if (typeof entry === "number" || typeof entry === "boolean") {
        return String(entry);
      }
      if (entry && typeof entry === "object") {
        const obj = entry as Record<string, unknown>;
        const title = asString(obj.title ?? obj.name ?? obj.term);
        const detail = asString(
          obj.description ?? obj.definition ?? obj.summary ?? obj.explanation,
        );
        if (title && detail) return `**${title}** — ${detail}`;
        return title ?? detail ?? "";
      }
      return "";
    })
    .filter((s) => s.length > 0);
}

function asWorkedExample(value: unknown): WorkedExampleItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const item: WorkedExampleItem = {
    title: asString(obj.title),
    problem: asString(obj.problem ?? obj.question ?? obj.prompt),
    solution: asString(obj.solution ?? obj.explanation),
    steps: asStringArray(obj.steps),
    answer: asString(obj.answer ?? obj.result),
    code:
      typeof obj.code === "string" && obj.code.trim().length > 0
        ? obj.code.replace(/\r\n/g, "\n").replace(/\\n/g, "\n").trimEnd()
        : undefined,
    language: asString(obj.language),
    output:
      typeof obj.output === "string" && obj.output.trim().length > 0
        ? obj.output.replace(/\r\n/g, "\n").replace(/\\n/g, "\n").trimEnd()
        : undefined,
  };
  if (
    !item.title &&
    !item.problem &&
    !item.solution &&
    (!item.steps || item.steps.length === 0) &&
    !item.answer &&
    !item.code
  ) {
    return null;
  }
  return item;
}

/**
 * Safe recursive-descent parser for Python literal dicts, lists, strings, numbers,
 * booleans, and None (never invokes eval / Function).
 */
function parsePythonLiteral(source: string): unknown {
  let i = 0;
  const n = source.length;
  let failed = false;

  function skipWs(): void {
    while (i < n && /\s/.test(source[i]!)) i++;
  }

  function parseString(): string {
    const quote = source[i]!;
    const isTriple =
      source[i + 1] === quote && source[i + 2] === quote && i + 2 < n;
    i += isTriple ? 3 : 1;
    let out = "";
    while (i < n) {
      if (isTriple) {
        if (
          source[i] === quote &&
          source[i + 1] === quote &&
          source[i + 2] === quote
        ) {
          i += 3;
          return out;
        }
      } else if (source[i] === quote) {
        i += 1;
        return out;
      }
      if (source[i] === "\\" && i + 1 < n) {
        const next = source[i + 1]!;
        if (next === "n") out += "\n";
        else if (next === "t") out += "\t";
        else if (next === "r") out += "\r";
        else if (next === "\\") out += "\\";
        else if (next === "'") out += "'";
        else if (next === '"') out += '"';
        else out += next;
        i += 2;
      } else {
        out += source[i]!;
        i += 1;
      }
    }
    failed = true;
    return out;
  }

  function parseValue(): unknown {
    skipWs();
    if (i >= n) {
      failed = true;
      return undefined;
    }
    const ch = source[i]!;
    if (ch === "'" || ch === '"') return parseString();
    if (ch === "[") {
      i += 1;
      const arr: unknown[] = [];
      skipWs();
      while (i < n && source[i] !== "]") {
        arr.push(parseValue());
        if (failed) return undefined;
        skipWs();
        if (source[i] === ",") {
          i += 1;
          skipWs();
        } else {
          break;
        }
      }
      if (source[i] !== "]") {
        failed = true;
        return undefined;
      }
      i += 1;
      return arr;
    }
    if (ch === "{") {
      i += 1;
      const obj: Record<string, unknown> = {};
      skipWs();
      while (i < n && source[i] !== "}") {
        const key = parseValue();
        if (failed || typeof key !== "string") {
          failed = true;
          return undefined;
        }
        skipWs();
        if (source[i] !== ":") {
          failed = true;
          return undefined;
        }
        i += 1;
        const val = parseValue();
        if (failed) return undefined;
        obj[key] = val;
        skipWs();
        if (source[i] === ",") {
          i += 1;
          skipWs();
        } else {
          break;
        }
      }
      if (source[i] !== "}") {
        failed = true;
        return undefined;
      }
      i += 1;
      return obj;
    }
    if (source.startsWith("True", i)) {
      i += 4;
      return true;
    }
    if (source.startsWith("False", i)) {
      i += 5;
      return false;
    }
    if (source.startsWith("None", i)) {
      i += 4;
      return null;
    }
    const numMatch = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(i));
    if (numMatch) {
      i += numMatch[0].length;
      return Number(numMatch[0]);
    }
    failed = true;
    return undefined;
  }

  try {
    const value = parseValue();
    skipWs();
    if (failed || i !== n) return undefined;
    return value;
  } catch {
    return undefined;
  }
}

function tryParseStructured(raw: string): unknown {
  const trimmed = raw.trim();
  if (!(
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  )) {
    return undefined;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    // Handle double-encoded JSON literals or Python repr() lists/dicts.
    const py = parsePythonLiteral(trimmed);
    if (py !== undefined) return py;
    if (trimmed.includes('\\"')) {
      try {
        return JSON.parse(trimmed.replace(/\\"/g, '"'));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

function isExplanationObject(obj: Record<string, unknown>): boolean {
  return (
    "technical_explanation" in obj ||
    "intuition_and_mental_model" in obj ||
    "learning_objectives" in obj ||
    "core_concepts" in obj ||
    "common_misconceptions" in obj ||
    "common_mistakes" in obj ||
    "revision_summary" in obj ||
    "exam_perspective" in obj ||
    "worked_examples" in obj
  );
}

function isExampleObject(obj: Record<string, unknown>): boolean {
  return (
    ("problem" in obj || "solution" in obj || "steps" in obj) &&
    !isExplanationObject(obj)
  );
}

export function parseLessonBlockContent(
  raw: string,
  meta?: { title?: string; contentKind?: string },
): ParsedLessonBlock {
  const trimmed = raw.trim();
  const parsed = tryParseStructured(trimmed);

  // Double-encoded string wrapping JSON inside quotes.
  const unwrapped =
    typeof parsed === "string" ? tryParseStructured(parsed) : parsed;

  if (unwrapped && typeof unwrapped === "object" && !Array.isArray(unwrapped)) {
    const obj = unwrapped as Record<string, unknown>;
    if (isExplanationObject(obj)) {
      const workedRaw = Array.isArray(obj.worked_examples)
        ? obj.worked_examples
        : obj.worked_example
          ? [obj.worked_example]
          : [];
      const workedExamples = workedRaw
        .map(asWorkedExample)
        .filter((x): x is WorkedExampleItem => x !== null);

      const extras: ExtraSectionItem[] = [];
      for (const [key, val] of Object.entries(obj)) {
        if (KNOWN_EXPLANATION_KEYS.has(key)) continue;
        if (typeof val === "string") {
          const text = asString(val);
          if (text) extras.push({ heading: humanizeBlockTitle(key), text });
        } else if (Array.isArray(val)) {
          const items = asStringArray(val);
          if (items.length > 0) {
            extras.push({ heading: humanizeBlockTitle(key), items });
          }
        }
      }

      return {
        kind: "explanation",
        intuition: asString(obj.intuition_and_mental_model ?? obj.intuition),
        technicalExplanation: asString(
          obj.technical_explanation ?? obj.explanation,
        ),
        coreConcepts: asStringArray(obj.core_concepts ?? obj.key_concepts),
        workedExamples,
        commonMistakes: asStringArray(
          obj.common_misconceptions ?? obj.common_mistakes,
        ),
        examPerspective: asString(obj.exam_perspective),
        keyTakeaways: asStringArray(obj.revision_summary ?? obj.key_takeaways),
        learningObjectives: asStringArray(obj.learning_objectives),
        prerequisites: asStringArray(obj.prerequisites),
        diagramMermaid: asString(obj.diagram_mermaid),
        extras,
      };
    }

    if (isExampleObject(obj)) {
      const example = asWorkedExample(obj);
      if (example) {
        return { kind: "example", example };
      }
    }
  }

  if (Array.isArray(unwrapped)) {
    const exampleItems = unwrapped
      .map(asWorkedExample)
      .filter((x): x is WorkedExampleItem => x !== null);
    if (
      exampleItems.length > 0 &&
      unwrapped.every((el) => el && typeof el === "object")
    ) {
      return { kind: "examples_list", examples: exampleItems };
    }

    const strings = asStringArray(unwrapped);
    if (strings.length > 0) {
      const lowerTitle = (meta?.title ?? "").toLowerCase();
      if (lowerTitle.includes("prerequisite")) {
        return { kind: "list", items: strings, variant: "prerequisites" };
      }
      if (lowerTitle.includes("concept") || meta?.contentKind === "summary") {
        return { kind: "list", items: strings, variant: "chips" };
      }
      return { kind: "list", items: strings, variant: "bullets" };
    }
  }

  return { kind: "markdown", markdown: normalizeEscapedText(trimmed) };
}

/**
 * Helper used in tests and assertions to guarantee zero raw JSON payload tokens
 * leak into rendered lesson text.
 */
export function containsRawStructuredLeak(visibleText: string): boolean {
  return (
    visibleText.includes('{"learning_objectives"') ||
    visibleText.includes('"technical_explanation":') ||
    visibleText.includes('"intuition_and_mental_model":') ||
    visibleText.includes('"common_misconceptions":') ||
    visibleText.includes('"revision_summary":') ||
    visibleText.includes('"worked_examples":') ||
    // Ignore valid LaTeX commands (\nabla, \nu, \neq, \nmid, \notin, \neg, etc.)
    // while catching double-encoded literal newline tokens like "line1\nline2".
    /\\n(?!(?:eq|e|u|abla|otin|eg|atural|orm|lim|umber|ot|mid)(?:\b|_))(?=[A-Za-z0-9#*`\-])/.test(
      visibleText,
    )
  );
}
