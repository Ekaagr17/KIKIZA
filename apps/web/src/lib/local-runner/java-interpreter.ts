/**
 * Lightweight, safe, zero-dependency Java subset interpreter & memory tracer.
 *
 * Supports classes, constructors, `this.field`, static & instance methods,
 * primitives, arrays (`new int[n]`, `{90, 95, 100}`, `.length`), object aliasing,
 * `if`/`else`, `for`/`while`, recursion, and `System.out.println` / `print`.
 * Emits Kikiza's exact `trace_schema_version: 1` memory graph schema.
 */

import type { LocalExecutionResult } from "./c-interpreter";

const MAX_STEPS = 500;
const MAX_DEPTH = 32;
const MAX_OPS = 200_000;
const MAX_STDOUT = 64 * 1024;

interface JHeapObj {
  id: string;
  address: string;
  kind: "object" | "array";
  className: string;
  fields: Map<string, JVal>;
  items: JVal[];
}

interface JVal {
  kind: "int" | "float" | "bool" | "str" | "ref" | "null";
  val: number | boolean | string;
  declaredType: string;
}

interface JFrame {
  name: string;
  line: number;
  locals: Map<string, { address: string; val: JVal }>;
}

interface JTok {
  kind: "kw" | "id" | "num" | "str" | "op" | "punc" | "eof";
  val: string;
  line: number;
}

const J_KW = new Set([
  "public",
  "private",
  "protected",
  "static",
  "final",
  "class",
  "void",
  "int",
  "long",
  "double",
  "float",
  "boolean",
  "char",
  "String",
  "new",
  "this",
  "return",
  "if",
  "else",
  "for",
  "while",
  "break",
  "continue",
  "true",
  "false",
  "null",
]);

function tokenizeJava(src: string): JTok[] {
  const toks: JTok[] = [];
  let i = 0;
  let line = 1;
  const n = src.length;
  while (i < n) {
    const ch = src[i]!;
    if (ch === "\n") {
      line += 1;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"') {
      let s = "";
      i += 1;
      while (i < n && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < n) {
          const e = src[i + 1]!;
          if (e === "n") s += "\n";
          else if (e === "t") s += "\t";
          else s += e;
          i += 2;
        } else {
          if (src[i] === "\n") line += 1;
          s += src[i]!;
          i += 1;
        }
      }
      i += 1;
      toks.push({ kind: "str", val: s, line });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = "";
      while (i < n && /[0-9.]/.test(src[i]!)) {
        num += src[i]!;
        i += 1;
      }
      if (i < n && /[fFdDlL]/.test(src[i]!)) i += 1;
      toks.push({ kind: "num", val: num, line });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let id = "";
      while (i < n && /[A-Za-z0-9_$]/.test(src[i]!)) {
        id += src[i]!;
        i += 1;
      }
      toks.push({ kind: J_KW.has(id) ? "kw" : "id", val: id, line });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (
      [
        "==",
        "!=",
        "<=",
        ">=",
        "&&",
        "||",
        "++",
        "--",
        "+=",
        "-=",
        "*=",
        "/=",
      ].includes(two)
    ) {
      toks.push({ kind: "op", val: two, line });
      i += 2;
      continue;
    }
    if ("+-*/%<>=!&|".includes(ch)) {
      toks.push({ kind: "op", val: ch, line });
      i += 1;
      continue;
    }
    if ("(){}[],;.".includes(ch)) {
      toks.push({ kind: "punc", val: ch, line });
      i += 1;
      continue;
    }
    throw new Error(`Line ${line}: unexpected character '${ch}'`);
  }
  toks.push({ kind: "eof", val: "", line });
  return toks;
}

interface JMethod {
  name: string;
  isStatic: boolean;
  params: Array<{ type: string; name: string }>;
  body: JStmt;
}

interface JClass {
  name: string;
  fields: Array<{ type: string; name: string }>;
  ctors: JMethod[];
  methods: Map<string, JMethod>;
}

type JExpr =
  | { t: "lit"; val: JVal; line: number }
  | { t: "id"; name: string; line: number }
  | { t: "this"; line: number }
  | { t: "bin"; op: string; l: JExpr; r: JExpr; line: number }
  | { t: "un"; op: string; e: JExpr; line: number }
  | { t: "post"; op: string; e: JExpr; line: number }
  | { t: "assign"; op: string; l: JExpr; r: JExpr; line: number }
  | { t: "newObj"; className: string; args: JExpr[]; line: number }
  | {
      t: "newArr";
      elemType: string;
      size?: JExpr;
      init?: JExpr[];
      line: number;
    }
  | { t: "member"; target: JExpr; prop: string; line: number }
  | { t: "index"; target: JExpr; idx: JExpr; line: number }
  | {
      t: "call";
      target: JExpr | null;
      name: string;
      args: JExpr[];
      line: number;
    };

type JStmt =
  | { t: "block"; stmts: JStmt[]; line: number }
  | { t: "decl"; type: string; name: string; init?: JExpr | null; line: number }
  | { t: "expr"; expr: JExpr; line: number }
  | { t: "if"; test: JExpr; cons: JStmt; alt?: JStmt | null; line: number }
  | { t: "while"; test: JExpr; body: JStmt; line: number }
  | {
      t: "for";
      init?: JStmt | null;
      test?: JExpr | null;
      step?: JExpr | null;
      body: JStmt;
      line: number;
    }
  | { t: "return"; expr?: JExpr | null; line: number }
  | { t: "break"; line: number }
  | { t: "continue"; line: number }
  | { t: "empty"; line: number };

class JParser {
  private pos = 0;
  private toks: JTok[];
  classes = new Map<string, JClass>();

  constructor(toks: JTok[]) {
    this.toks = toks;
  }

  private peek(off = 0): JTok {
    return this.toks[Math.min(this.pos + off, this.toks.length - 1)]!;
  }
  private next(): JTok {
    const t = this.peek();
    if (t.kind !== "eof") this.pos += 1;
    return t;
  }
  private is(v: string, off = 0): boolean {
    return this.peek(off).val === v;
  }
  private expect(v: string): JTok {
    const t = this.next();
    if (t.val !== v)
      throw new Error(
        `Line ${t.line}: expected '${v}', got '${t.val || "EOF"}'`,
      );
    return t;
  }

  private parseType(): string {
    let t = this.next().val;
    while (this.is("[") && this.is("]", 1)) {
      this.next();
      this.next();
      t += "[]";
    }
    return t;
  }

  private isTypeStart(): boolean {
    const v = this.peek().val;
    if (
      [
        "int",
        "long",
        "double",
        "float",
        "boolean",
        "char",
        "String",
        "void",
      ].includes(v)
    ) {
      return true;
    }
    return (
      this.peek().kind === "id" &&
      (this.peek(1).kind === "id" || (this.is("[", 1) && this.is("]", 2)))
    );
  }

  parseProgram(): void {
    while (this.peek().kind !== "eof") {
      while (
        ["public", "private", "protected", "static", "final"].includes(
          this.peek().val,
        )
      ) {
        this.next();
      }
      if (
        this.is("import") ||
        this.peek().val === "import" ||
        this.peek().val === "package"
      ) {
        while (this.peek().kind !== "eof" && !this.is(";")) this.next();
        if (this.is(";")) this.next();
        continue;
      }
      this.expect("class");
      const name = this.next().val;
      const cls: JClass = { name, fields: [], ctors: [], methods: new Map() };
      this.expect("{");
      while (!this.is("}") && this.peek().kind !== "eof") {
        let isStatic = false;
        while (
          ["public", "private", "protected", "static", "final"].includes(
            this.peek().val,
          )
        ) {
          if (this.next().val === "static") isStatic = true;
        }
        // Constructor
        if (this.peek().val === name && this.is("(", 1)) {
          this.next();
          const params = this.parseParams();
          const body = this.parseBlock();
          cls.ctors.push({ name, isStatic: false, params, body });
          continue;
        }
        const type = this.parseType();
        const memberName = this.next().val;
        if (this.is("(")) {
          const params = this.parseParams();
          const body = this.parseBlock();
          cls.methods.set(memberName, {
            name: memberName,
            isStatic,
            params,
            body,
          });
        } else {
          cls.fields.push({ type, name: memberName });
          while (!this.is(";") && this.peek().kind !== "eof") this.next();
          if (this.is(";")) this.next();
        }
      }
      this.expect("}");
      this.classes.set(name, cls);
    }
  }

  private parseParams(): Array<{ type: string; name: string }> {
    this.expect("(");
    const params: Array<{ type: string; name: string }> = [];
    if (!this.is(")")) {
      while (true) {
        const type = this.parseType();
        const name = this.next().val;
        params.push({ type, name });
        if (this.is(",")) {
          this.next();
          continue;
        }
        break;
      }
    }
    this.expect(")");
    return params;
  }

  private parseBlock(): JStmt {
    const start = this.expect("{");
    const stmts: JStmt[] = [];
    while (!this.is("}") && this.peek().kind !== "eof") {
      stmts.push(this.parseStmt());
    }
    this.expect("}");
    return { t: "block", stmts, line: start.line };
  }

  private parseStmt(): JStmt {
    const t = this.peek();
    if (this.is("{")) return this.parseBlock();
    if (this.is(";")) {
      this.next();
      return { t: "empty", line: t.line };
    }
    if (this.is("if")) {
      this.next();
      this.expect("(");
      const test = this.parseExpr();
      this.expect(")");
      const cons = this.parseStmt();
      let alt: JStmt | null = null;
      if (this.is("else")) {
        this.next();
        alt = this.parseStmt();
      }
      return { t: "if", test, cons, alt, line: t.line };
    }
    if (this.is("while")) {
      this.next();
      this.expect("(");
      const test = this.parseExpr();
      this.expect(")");
      const body = this.parseStmt();
      return { t: "while", test, body, line: t.line };
    }
    if (this.is("for")) {
      this.next();
      this.expect("(");
      let init: JStmt | null = null;
      if (!this.is(";")) {
        if (this.isTypeStart()) {
          const type = this.parseType();
          const name = this.next().val;
          let initExpr: JExpr | null = null;
          if (this.is("=")) {
            this.next();
            initExpr = this.parseExpr();
          }
          init = { t: "decl", type, name, init: initExpr, line: t.line };
        } else {
          init = { t: "expr", expr: this.parseExpr(), line: t.line };
        }
      }
      this.expect(";");
      const test = this.is(";") ? null : this.parseExpr();
      this.expect(";");
      const step = this.is(")") ? null : this.parseExpr();
      this.expect(")");
      const body = this.parseStmt();
      return { t: "for", init, test, step, body, line: t.line };
    }
    if (this.is("return")) {
      this.next();
      const expr = this.is(";") ? null : this.parseExpr();
      this.expect(";");
      return { t: "return", expr, line: t.line };
    }
    if (this.is("break")) {
      this.next();
      this.expect(";");
      return { t: "break", line: t.line };
    }
    if (this.is("continue")) {
      this.next();
      this.expect(";");
      return { t: "continue", line: t.line };
    }
    if (this.isTypeStart()) {
      const type = this.parseType();
      const name = this.next().val;
      let init: JExpr | null = null;
      if (this.is("=")) {
        this.next();
        if (this.is("{")) {
          const arrInit = this.parseArrInit();
          init = {
            t: "newArr",
            elemType: type.replace("[]", ""),
            init: arrInit,
            line: t.line,
          };
        } else {
          init = this.parseExpr();
        }
      }
      this.expect(";");
      return { t: "decl", type, name, init, line: t.line };
    }
    const expr = this.parseExpr();
    this.expect(";");
    return { t: "expr", expr, line: t.line };
  }

  private parseArrInit(): JExpr[] {
    this.expect("{");
    const items: JExpr[] = [];
    if (!this.is("}")) {
      while (true) {
        items.push(this.parseExpr());
        if (this.is(",")) {
          this.next();
          if (this.is("}")) break;
          continue;
        }
        break;
      }
    }
    this.expect("}");
    return items;
  }

  private parseExpr(): JExpr {
    const l = this.parseOr();
    if (["=", "+=", "-=", "*=", "/="].includes(this.peek().val)) {
      const op = this.next();
      return { t: "assign", op: op.val, l, r: this.parseExpr(), line: op.line };
    }
    return l;
  }

  private parseOr(): JExpr {
    let l = this.parseAnd();
    while (this.is("||")) {
      const op = this.next();
      l = { t: "bin", op: "||", l, r: this.parseAnd(), line: op.line };
    }
    return l;
  }

  private parseAnd(): JExpr {
    let l = this.parseEq();
    while (this.is("&&")) {
      const op = this.next();
      l = { t: "bin", op: "&&", l, r: this.parseEq(), line: op.line };
    }
    return l;
  }

  private parseEq(): JExpr {
    let l = this.parseRel();
    while (this.is("==") || this.is("!=")) {
      const op = this.next();
      l = { t: "bin", op: op.val, l, r: this.parseRel(), line: op.line };
    }
    return l;
  }

  private parseRel(): JExpr {
    let l = this.parseAdd();
    while (["<", "<=", ">", ">="].includes(this.peek().val)) {
      const op = this.next();
      l = { t: "bin", op: op.val, l, r: this.parseAdd(), line: op.line };
    }
    return l;
  }

  private parseAdd(): JExpr {
    let l = this.parseMul();
    while (this.is("+") || this.is("-")) {
      const op = this.next();
      l = { t: "bin", op: op.val, l, r: this.parseMul(), line: op.line };
    }
    return l;
  }

  private parseMul(): JExpr {
    let l = this.parseUnary();
    while (this.is("*") || this.is("/") || this.is("%")) {
      const op = this.next();
      l = { t: "bin", op: op.val, l, r: this.parseUnary(), line: op.line };
    }
    return l;
  }

  private parseUnary(): JExpr {
    const t = this.peek();
    if (["-", "!", "++", "--"].includes(t.val)) {
      this.next();
      return { t: "un", op: t.val, e: this.parseUnary(), line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): JExpr {
    let e = this.parsePrimary();
    while (true) {
      if (this.is(".")) {
        const d = this.next();
        const prop = this.next().val;
        if (this.is("(")) {
          const args = this.parseArgs();
          e = { t: "call", target: e, name: prop, args, line: d.line };
        } else {
          e = { t: "member", target: e, prop, line: d.line };
        }
      } else if (this.is("[")) {
        const b = this.next();
        const idx = this.parseExpr();
        this.expect("]");
        e = { t: "index", target: e, idx, line: b.line };
      } else if (this.is("++") || this.is("--")) {
        const op = this.next();
        e = { t: "post", op: op.val, e, line: op.line };
      } else {
        break;
      }
    }
    return e;
  }

  private parseArgs(): JExpr[] {
    this.expect("(");
    const args: JExpr[] = [];
    if (!this.is(")")) {
      while (true) {
        args.push(this.parseExpr());
        if (this.is(",")) {
          this.next();
          continue;
        }
        break;
      }
    }
    this.expect(")");
    return args;
  }

  private parsePrimary(): JExpr {
    const t = this.next();
    if (t.kind === "num") {
      const isFloat = t.val.includes(".");
      return {
        t: "lit",
        val: {
          kind: isFloat ? "float" : "int",
          val: Number(t.val),
          declaredType: isFloat ? "double" : "int",
        },
        line: t.line,
      };
    }
    if (t.kind === "str") {
      return {
        t: "lit",
        val: { kind: "str", val: t.val, declaredType: "String" },
        line: t.line,
      };
    }
    if (t.val === "true" || t.val === "false") {
      return {
        t: "lit",
        val: { kind: "bool", val: t.val === "true", declaredType: "boolean" },
        line: t.line,
      };
    }
    if (t.val === "null") {
      return {
        t: "lit",
        val: { kind: "null", val: "", declaredType: "null" },
        line: t.line,
      };
    }
    if (t.val === "this") return { t: "this", line: t.line };
    if (t.val === "new") {
      const typeName = this.next().val;
      if (this.is("[")) {
        this.next();
        const size = this.is("]") ? undefined : this.parseExpr();
        this.expect("]");
        const init = this.is("{") ? this.parseArrInit() : undefined;
        return { t: "newArr", elemType: typeName, size, init, line: t.line };
      }
      const args = this.parseArgs();
      return { t: "newObj", className: typeName, args, line: t.line };
    }
    if (t.kind === "id" || t.val === "String") {
      if (this.is("(")) {
        const args = this.parseArgs();
        return { t: "call", target: null, name: t.val, args, line: t.line };
      }
      return { t: "id", name: t.val, line: t.line };
    }
    if (t.val === "(") {
      const inner = this.parseExpr();
      this.expect(")");
      return inner;
    }
    throw new Error(`Line ${t.line}: unexpected token '${t.val || "EOF"}'`);
  }
}

class JReturn {
  val: JVal;
  constructor(val: JVal) {
    this.val = val;
  }
}
class JBreak {}
class JContinue {}

function valToStr(v: JVal): string {
  if (v.kind === "null") return "null";
  if (v.kind === "ref") return `@${v.val}`;
  return String(v.val);
}

function serializeJVal(v: JVal, address?: string): Record<string, unknown> {
  const base: Record<string, unknown> = address ? { address } : {};
  if (v.kind === "ref") {
    return {
      ...base,
      kind: "ref",
      id: v.val,
      declared_type: v.declaredType,
      points_to: v.val,
    };
  }
  if (v.kind === "null")
    return { ...base, kind: "none", declared_type: v.declaredType };
  if (v.kind === "bool")
    return { ...base, kind: "bool", value: v.val, declared_type: "boolean" };
  if (v.kind === "float")
    return { ...base, kind: "float", value: v.val, declared_type: "double" };
  if (v.kind === "str")
    return { ...base, kind: "str", value: v.val, declared_type: "String" };
  return { ...base, kind: "int", value: v.val, declared_type: "int" };
}

export function runJavaInBrowser(
  sourceCode: string,
  mode: "run" | "trace",
): LocalExecutionResult {
  const startMs = Date.now();
  try {
    const parser = new JParser(tokenizeJava(sourceCode));
    parser.parseProgram();
    const mainCls =
      parser.classes.get("Main") ??
      [...parser.classes.values()].find((c) => c.methods.has("main"));
    const mainMethod = mainCls?.methods.get("main");
    if (!mainCls || !mainMethod) {
      return {
        status: "failed",
        stdout: "",
        stderr:
          "Compile error: missing public static void main(String[] args).\n",
        exitCode: 1,
        durationMs: Date.now() - startMs,
        errorSummary: {
          type: "CompileError",
          message: "Missing main(String[] args).",
        },
        trace: null,
      };
    }

    const frames: JFrame[] = [];
    const heap = new Map<string, JHeapObj>();
    const steps: Array<Record<string, unknown>> = [];
    let stackSeq = 1;
    let heapSeq = 1;
    let ops = 0;
    let stdout = "";
    let lastStdoutLen = 0;
    let truncated = false;

    const guard = () => {
      ops += 1;
      if (ops > MAX_OPS)
        throw new Error("Execution exceeded iteration safety limit.");
    };

    const nextStackAddr = () =>
      `0x1a${(stackSeq++).toString(16).padStart(2, "0")}`;
    const nextHeapId = () => `obj_${heapSeq++}`;
    const nextHeapAddr = (n: number) =>
      `0xcafe${n.toString(16).padStart(2, "0")}`;

    const snapshot = (event: "line" | "call" | "return", line: number) => {
      if (mode !== "trace") return;
      if (steps.length >= MAX_STEPS) {
        truncated = true;
        return;
      }
      const delta = stdout.slice(lastStdoutLen);
      lastStdoutLen = stdout.length;
      const serializedFrames = frames.map((fr) => {
        const locals: Record<string, unknown> = {};
        for (const [k, slot] of fr.locals.entries()) {
          locals[k] = serializeJVal(slot.val, slot.address);
        }
        return { name: fr.name, line: fr.line, locals };
      });
      const serializedHeap: Record<string, unknown> = {};
      for (const [id, obj] of heap.entries()) {
        if (obj.kind === "array") {
          serializedHeap[id] = {
            kind: "array",
            declared_type: `${obj.className}[${obj.items.length}]`,
            address: obj.address,
            length: obj.items.length,
            items: obj.items.slice(0, 25).map((it) => serializeJVal(it)),
            truncated: obj.items.length > 25,
          };
        } else {
          const entries = [...obj.fields.entries()].map(([fk, fv]) => [
            { kind: "str", value: fk },
            serializeJVal(fv),
          ]);
          serializedHeap[id] = {
            kind: "object",
            label: obj.className,
            declared_type: obj.className,
            address: obj.address,
            length: entries.length,
            entries,
            truncated: false,
          };
        }
      }
      steps.push({
        index: steps.length,
        event,
        line,
        depth: frames.length,
        frames: serializedFrames,
        heap: serializedHeap,
        stdout_delta: delta,
      });
    };

    const appendOut = (s: string) => {
      if (stdout.length + s.length <= MAX_STDOUT) stdout += s;
    };

    const curFrame = () => frames[frames.length - 1]!;

    const evalExpr = (e: JExpr): JVal => {
      guard();
      switch (e.t) {
        case "lit":
          return e.val;
        case "id": {
          const slot = curFrame().locals.get(e.name);
          if (!slot)
            throw new Error(`Line ${e.line}: undeclared variable '${e.name}'`);
          return slot.val;
        }
        case "this": {
          const slot = curFrame().locals.get("this");
          if (!slot)
            throw new Error(
              `Line ${e.line}: 'this' unavailable in static context`,
            );
          return slot.val;
        }
        case "newObj": {
          const cls = parser.classes.get(e.className);
          if (!cls)
            throw new Error(`Line ${e.line}: unknown class '${e.className}'`);
          const id = nextHeapId();
          const obj: JHeapObj = {
            id,
            address: nextHeapAddr(heapSeq - 1),
            kind: "object",
            className: cls.name,
            fields: new Map(),
            items: [],
          };
          for (const f of cls.fields) {
            obj.fields.set(f.name, {
              kind: "int",
              val: 0,
              declaredType: f.type,
            });
          }
          heap.set(id, obj);
          const refVal: JVal = { kind: "ref", val: id, declaredType: cls.name };
          if (cls.ctors[0]) {
            const args = e.args.map((a) => evalExpr(a));
            invokeMethod(cls, cls.ctors[0], args, refVal, e.line);
          }
          return refVal;
        }
        case "newArr": {
          const id = nextHeapId();
          const items = e.init
            ? e.init.map((it) => evalExpr(it))
            : Array.from(
                {
                  length: Math.max(
                    0,
                    Math.min(64, Number(evalExpr(e.size!).val)),
                  ),
                },
                () => ({
                  kind: "int" as const,
                  val: 0,
                  declaredType: e.elemType,
                }),
              );
          heap.set(id, {
            id,
            address: nextHeapAddr(heapSeq - 1),
            kind: "array",
            className: e.elemType,
            fields: new Map(),
            items,
          });
          return { kind: "ref", val: id, declaredType: `${e.elemType}[]` };
        }
        case "member": {
          const tgt = evalExpr(e.target);
          if (tgt.kind !== "ref")
            throw new Error(`Line ${e.line}: cannot access '${e.prop}'`);
          const obj = heap.get(String(tgt.val));
          if (!obj) throw new Error(`Line ${e.line}: invalid object reference`);
          if (obj.kind === "array" && e.prop === "length") {
            return { kind: "int", val: obj.items.length, declaredType: "int" };
          }
          return (
            obj.fields.get(e.prop) ?? {
              kind: "null",
              val: "",
              declaredType: "null",
            }
          );
        }
        case "index": {
          const tgt = evalExpr(e.target);
          const idx = Number(evalExpr(e.idx).val);
          if (tgt.kind !== "ref")
            throw new Error(`Line ${e.line}: invalid array access`);
          const obj = heap.get(String(tgt.val));
          if (!obj || obj.kind !== "array")
            throw new Error(`Line ${e.line}: not an array`);
          if (idx < 0 || idx >= obj.items.length) {
            throw new Error(`Line ${e.line}: ArrayIndexOutOfBounds ${idx}`);
          }
          return obj.items[idx]!;
        }
        case "un": {
          const v = evalExpr(e.e);
          if (e.op === "-")
            return {
              kind: v.kind,
              val: -Number(v.val),
              declaredType: v.declaredType,
            };
          if (e.op === "!")
            return { kind: "bool", val: !v.val, declaredType: "boolean" };
          if (e.op === "++" || e.op === "--") {
            const next: JVal = {
              kind: "int",
              val: Number(v.val) + (e.op === "++" ? 1 : -1),
              declaredType: "int",
            };
            assignTarget(e.e, next);
            return next;
          }
          return v;
        }
        case "post": {
          const v = evalExpr(e.e);
          const next: JVal = {
            kind: "int",
            val: Number(v.val) + (e.op === "++" ? 1 : -1),
            declaredType: "int",
          };
          assignTarget(e.e, next);
          return v;
        }
        case "assign": {
          const rhs = evalExpr(e.r);
          if (e.op === "=") {
            assignTarget(e.l, rhs);
            return rhs;
          }
          const cur = evalExpr(e.l);
          let n = Number(cur.val);
          if (e.op === "+=") n += Number(rhs.val);
          else if (e.op === "-=") n -= Number(rhs.val);
          else if (e.op === "*=") n *= Number(rhs.val);
          else if (e.op === "/=") n = Math.trunc(n / Number(rhs.val));
          const next: JVal = { kind: "int", val: n, declaredType: "int" };
          assignTarget(e.l, next);
          return next;
        }
        case "bin": {
          if (e.op === "&&")
            return {
              kind: "bool",
              val: Boolean(evalExpr(e.l).val && evalExpr(e.r).val),
              declaredType: "boolean",
            };
          if (e.op === "||")
            return {
              kind: "bool",
              val: Boolean(evalExpr(e.l).val || evalExpr(e.r).val),
              declaredType: "boolean",
            };
          const l = evalExpr(e.l);
          const r = evalExpr(e.r);
          if (e.op === "+" && (l.kind === "str" || r.kind === "str")) {
            return {
              kind: "str",
              val: `${valToStr(l)}${valToStr(r)}`,
              declaredType: "String",
            };
          }
          const ln = Number(l.val);
          const rn = Number(r.val);
          switch (e.op) {
            case "+":
              return { kind: "int", val: ln + rn, declaredType: "int" };
            case "-":
              return { kind: "int", val: ln - rn, declaredType: "int" };
            case "*":
              return { kind: "int", val: ln * rn, declaredType: "int" };
            case "/":
              if (rn === 0)
                throw new Error(
                  `Line ${e.line}: ArithmeticException: / by zero`,
                );
              return {
                kind: "int",
                val: Math.trunc(ln / rn),
                declaredType: "int",
              };
            case "%":
              return { kind: "int", val: ln % rn, declaredType: "int" };
            case "==":
              return {
                kind: "bool",
                val: l.val === r.val,
                declaredType: "boolean",
              };
            case "!=":
              return {
                kind: "bool",
                val: l.val !== r.val,
                declaredType: "boolean",
              };
            case "<":
              return { kind: "bool", val: ln < rn, declaredType: "boolean" };
            case "<=":
              return { kind: "bool", val: ln <= rn, declaredType: "boolean" };
            case ">":
              return { kind: "bool", val: ln > rn, declaredType: "boolean" };
            case ">=":
              return { kind: "bool", val: ln >= rn, declaredType: "boolean" };
          }
          return { kind: "null", val: "", declaredType: "null" };
        }
        case "call": {
          // Handle System.out.println / print
          if (
            e.target &&
            e.target.t === "member" &&
            e.target.prop === "out" &&
            e.target.target.t === "id" &&
            e.target.target.name === "System"
          ) {
            const args = e.args.map((a) => evalExpr(a));
            if (e.name === "println") {
              appendOut(`${args.map(valToStr).join("")}\n`);
            } else if (e.name === "print") {
              appendOut(args.map(valToStr).join(""));
            }
            return { kind: "null", val: "", declaredType: "void" };
          }
          const args = e.args.map((a) => evalExpr(a));
          if (!e.target) {
            const m = mainCls.methods.get(e.name);
            if (!m)
              throw new Error(`Line ${e.line}: unknown method '${e.name}'`);
            return invokeMethod(mainCls, m, args, null, e.line);
          }
          const tgt = evalExpr(e.target);
          if (tgt.kind === "ref") {
            const obj = heap.get(String(tgt.val));
            const cls = obj ? parser.classes.get(obj.className) : undefined;
            const m = cls?.methods.get(e.name);
            if (!cls || !m)
              throw new Error(`Line ${e.line}: unknown method '${e.name}'`);
            return invokeMethod(cls, m, args, tgt, e.line);
          }
          throw new Error(`Line ${e.line}: cannot call '${e.name}'`);
        }
      }
    };

    const assignTarget = (target: JExpr, val: JVal): void => {
      if (target.t === "id") {
        const slot = curFrame().locals.get(target.name);
        if (!slot)
          throw new Error(`Line ${target.line}: undeclared '${target.name}'`);
        slot.val = val;
        return;
      }
      if (target.t === "member") {
        const tgt = evalExpr(target.target);
        if (tgt.kind !== "ref")
          throw new Error(`Line ${target.line}: null field write`);
        const obj = heap.get(String(tgt.val));
        if (!obj) throw new Error(`Line ${target.line}: invalid field write`);
        obj.fields.set(target.prop, val);
        return;
      }
      if (target.t === "index") {
        const tgt = evalExpr(target.target);
        const idx = Number(evalExpr(target.idx).val);
        if (tgt.kind !== "ref")
          throw new Error(`Line ${target.line}: null array write`);
        const obj = heap.get(String(tgt.val));
        if (!obj || obj.kind !== "array")
          throw new Error(`Line ${target.line}: not an array`);
        if (idx < 0 || idx >= obj.items.length) {
          throw new Error(`Line ${target.line}: ArrayIndexOutOfBounds ${idx}`);
        }
        obj.items[idx] = val;
        return;
      }
      throw new Error(`Line ${target.line}: invalid assignment target`);
    };

    const execStmt = (s: JStmt): void => {
      guard();
      switch (s.t) {
        case "empty":
          return;
        case "block":
          for (const st of s.stmts) execStmt(st);
          return;
        case "decl": {
          curFrame().line = s.line;
          const val = s.init
            ? evalExpr(s.init)
            : { kind: "int" as const, val: 0, declaredType: s.type };
          curFrame().locals.set(s.name, {
            address: nextStackAddr(),
            val: { ...val, declaredType: s.type },
          });
          snapshot("line", s.line);
          return;
        }
        case "expr":
          curFrame().line = s.line;
          evalExpr(s.expr);
          snapshot("line", s.line);
          return;
        case "if":
          curFrame().line = s.line;
          if (evalExpr(s.test).val) execStmt(s.cons);
          else if (s.alt) execStmt(s.alt);
          return;
        case "while":
          while (evalExpr(s.test).val) {
            guard();
            try {
              execStmt(s.body);
            } catch (sig) {
              if (sig instanceof JBreak) break;
              if (sig instanceof JContinue) continue;
              throw sig;
            }
          }
          return;
        case "for":
          if (s.init) execStmt(s.init);
          while (!s.test || evalExpr(s.test).val) {
            guard();
            try {
              execStmt(s.body);
            } catch (sig) {
              if (sig instanceof JBreak) break;
              if (sig instanceof JContinue) {
                if (s.step) evalExpr(s.step);
                continue;
              }
              throw sig;
            }
            if (s.step) evalExpr(s.step);
          }
          return;
        case "return": {
          curFrame().line = s.line;
          const v = s.expr
            ? evalExpr(s.expr)
            : { kind: "null" as const, val: "", declaredType: "void" };
          snapshot("return", s.line);
          throw new JReturn(v);
        }
        case "break":
          throw new JBreak();
        case "continue":
          throw new JContinue();
      }
    };

    const invokeMethod = (
      cls: JClass,
      m: JMethod,
      args: JVal[],
      thisRef: JVal | null,
      line: number,
    ): JVal => {
      if (frames.length >= MAX_DEPTH) {
        throw new Error(`Line ${line}: StackOverflowError`);
      }
      const fr: JFrame = {
        name: `${cls.name}.${m.name}`,
        line,
        locals: new Map(),
      };
      if (thisRef)
        fr.locals.set("this", { address: nextStackAddr(), val: thisRef });
      for (let i = 0; i < m.params.length; i += 1) {
        const p = m.params[i]!;
        const a = args[i] ?? { kind: "null", val: "", declaredType: p.type };
        fr.locals.set(p.name, { address: nextStackAddr(), val: a });
      }
      frames.push(fr);
      snapshot("call", line);
      let ret: JVal = { kind: "null", val: "", declaredType: "void" };
      try {
        execStmt(m.body);
      } catch (sig) {
        if (sig instanceof JReturn) ret = sig.val;
        else {
          frames.pop();
          throw sig;
        }
      }
      frames.pop();
      return ret;
    };

    invokeMethod(mainCls, mainMethod, [], null, 1);
    return {
      status: truncated ? "trace_truncated" : "succeeded",
      stdout,
      stderr: "",
      exitCode: 0,
      durationMs: Date.now() - startMs,
      errorSummary: null,
      trace:
        mode === "trace"
          ? {
              trace_schema_version: 1,
              language: "java",
              status: truncated ? "trace_truncated" : "succeeded",
              truncated,
              truncation_reason: truncated
                ? `Step limit (${MAX_STEPS}) reached`
                : null,
              step_count: steps.length,
              error: null,
              steps,
            }
          : null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      status: "failed",
      stdout: "",
      stderr: `${message}\n`,
      exitCode: 1,
      durationMs: Date.now() - startMs,
      errorSummary: { type: "RuntimeError", message },
      trace: null,
    };
  }
}
