/**
 * Data-driven bespoke interactive storyboard engine (`concept-flow`).
 * Used for theory, software engineering, compiler phases, Linux shell/Git,
 * physics, IT ethics/governance, mobile computing, and system-design topics
 * so ZERO unrelated topics get crammed into a sorting/array simulator.
 */

export interface ConceptFlowPill {
  label: string;
  value: string;
}

export interface ConceptFlowNode {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  tone?: "cyan" | "green" | "amber" | "red" | "neutral";
}

export interface ConceptFlowEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ConceptFlowStep {
  headline: string;
  activeNodes: string[];
  completedNodes?: string[];
  activeEdge?: { from: string; to: string; token?: string } | null;
  metrics?: Array<{ label: string; value: string }>;
  activeCodeLine?: number;
}

export interface ConceptFlowSpec {
  title: string;
  inputPills: ConceptFlowPill[];
  nodes: ConceptFlowNode[];
  edges: ConceptFlowEdge[];
  codeTitle?: string;
  codeLines?: string[];
  steps: ConceptFlowStep[];
}

export function getConceptFlowInputSummary(
  spec: ConceptFlowSpec,
): ConceptFlowPill[] {
  return spec.inputPills;
}

export const DEFAULT_CONCEPT_FLOW: ConceptFlowSpec = {
  title: "Compiler Translation Pipeline",
  inputPills: [
    { label: "Source", value: "sum = a + b * 2" },
    { label: "Target", value: "Three-Address Code" },
  ],
  nodes: [
    {
      id: "lex",
      label: "Lexer",
      sublabel: "Tokens",
      x: 90,
      y: 120,
      tone: "cyan",
    },
    {
      id: "parse",
      label: "Parser",
      sublabel: "AST",
      x: 245,
      y: 120,
      tone: "amber",
    },
    {
      id: "sem",
      label: "Semantic",
      sublabel: "Types",
      x: 400,
      y: 120,
      tone: "green",
    },
    {
      id: "ir",
      label: "IR Gen",
      sublabel: "3AC",
      x: 540,
      y: 120,
      tone: "cyan",
    },
  ],
  edges: [
    { from: "lex", to: "parse", label: "tokens" },
    { from: "parse", to: "sem", label: "AST" },
    { from: "sem", to: "ir", label: "typed" },
  ],
  codeTitle: "Pipeline Trace",
  codeLines: [
    "tokens: [ID(sum), EQ, ID(a), PLUS, ID(b), MUL, NUM(2)]",
    "ast:    Assign(sum, Add(a, Mul(b, 2)))",
    "types:  int = int + (int * int)  # valid",
    "3ac:    t1 = b * 2; t2 = a + t1; sum = t2",
  ],
  steps: [
    {
      headline: "Lexer tokenizes raw source characters into typed tokens",
      activeNodes: ["lex"],
      completedNodes: [],
      activeEdge: null,
      metrics: [{ label: "Tokens", value: "7" }],
      activeCodeLine: 1,
    },
    {
      headline: "Parser groups tokens by precedence into an AST",
      activeNodes: ["parse"],
      completedNodes: ["lex"],
      activeEdge: { from: "lex", to: "parse", token: "7 tok" },
      metrics: [{ label: "AST Depth", value: "3" }],
      activeCodeLine: 2,
    },
    {
      headline: "Semantic analyzer verifies symbol types and scopes",
      activeNodes: ["sem"],
      completedNodes: ["lex", "parse"],
      activeEdge: { from: "parse", to: "sem", token: "AST" },
      metrics: [{ label: "Errors", value: "0" }],
      activeCodeLine: 3,
    },
    {
      headline: "IR generator emits linear three-address code instructions",
      activeNodes: ["ir"],
      completedNodes: ["lex", "parse", "sem"],
      activeEdge: { from: "sem", to: "ir", token: "typed" },
      metrics: [{ label: "3AC Ops", value: "3" }],
      activeCodeLine: 4,
    },
  ],
};
