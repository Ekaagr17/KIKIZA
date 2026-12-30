/**
 * Lightweight, safe, zero-dependency C subset interpreter & memory tracer.
 *
 * Security invariants:
 * - Zero `eval` / `Function` usage; pure tokenized AST + tree-walking interpreter.
 * - Strictly bounded step count (500), call depth (32), stdout (64 KiB), and loop iterations.
 * - Emits Kikiza's exact `trace_schema_version: 1` format with synthetic stack/heap addresses,
 *   `points_to` links, and `freed: true` dangling pointer tracking.
 */

export interface LocalExecutionResult {
  status: "succeeded" | "failed" | "timed_out" | "trace_truncated";
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  errorSummary: { type: string; message: string } | null;
  trace: Record<string, unknown> | null;
}

const MAX_STEPS = 500;
const MAX_DEPTH = 32;
const MAX_STDOUT = 64 * 1024;
const MAX_OPS = 250_000;

interface CCell {
  address: string;
  name: string;
  type: string;
  value: number | string;
  /** Pointer target: stack address ("0x7ffe01") or heap object ID ("obj_1"). */
  pointsTo?: string;
  freed?: boolean;
  /** If this local is a fixed-size stack array, points to its heap-visualized slot. */
  isArray?: boolean;
}

interface CHeapObj {
  id: string;
  address: string;
  declaredType: string;
  kind: "array" | "struct";
  items: number[];
  fields: Record<string, number | string>;
  freed: boolean;
}

interface CFrame {
  name: string;
  line: number;
  locals: Map<string, CCell>;
}

type TokKind = "kw" | "id" | "num" | "str" | "char" | "op" | "punc" | "eof";

interface Tok {
  kind: TokKind;
  val: string;
  line: number;
}

const C_KEYWORDS = new Set([
  "int",
  "long",
  "short",
  "unsigned",
  "signed",
  "char",
  "float",
  "double",
  "void",
  "const",
  "static",
  "if",
  "else",
  "while",
  "for",
  "do",
  "return",
  "break",
  "continue",
  "sizeof",
  "struct",
  "typedef",
  "NULL",
]);

const C_TYPES = new Set([
  "int",
  "long",
  "short",
  "unsigned",
  "signed",
  "char",
  "float",
  "double",
  "void",
]);

function tokenizeC(src: string): Tok[] {
  const toks: Tok[] = [];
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
    // Preprocessor directive (#include, #define lines)
    if (ch === "#") {
      while (i < n && src[i] !== "\n") i += 1;
      continue;
    }
    // Line comment
    if (ch === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i += 1;
      continue;
    }
    // Block comment
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    // String literal
    if (ch === '"') {
      let s = "";
      i += 1;
      while (i < n && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < n) {
          const esc = src[i + 1]!;
          if (esc === "n") s += "\n";
          else if (esc === "t") s += "\t";
          else if (esc === "r") s += "\r";
          else if (esc === "0") s += "\0";
          else s += esc;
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
    // Char literal
    if (ch === "'") {
      let c = "";
      i += 1;
      if (src[i] === "\\" && i + 1 < n) {
        const esc = src[i + 1]!;
        if (esc === "n") c = "\n";
        else if (esc === "t") c = "\t";
        else if (esc === "0") c = "\0";
        else c = esc;
        i += 2;
      } else if (i < n) {
        c = src[i]!;
        i += 1;
      }
      if (src[i] === "'") i += 1;
      toks.push({ kind: "char", val: String(c.charCodeAt(0) || 0), line });
      continue;
    }
    // Number literal
    if (/[0-9]/.test(ch)) {
      let num = "";
      if (ch === "0" && (src[i + 1] === "x" || src[i + 1] === "X")) {
        num = src.slice(i, i + 2);
        i += 2;
        while (i < n && /[0-9a-fA-F]/.test(src[i]!)) {
          num += src[i]!;
          i += 1;
        }
      } else {
        while (i < n && /[0-9.]/.test(src[i]!)) {
          num += src[i]!;
          i += 1;
        }
        if (
          i < n &&
          (src[i] === "f" ||
            src[i] === "F" ||
            src[i] === "L" ||
            src[i] === "l" ||
            src[i] === "u" ||
            src[i] === "U")
        ) {
          i += 1;
        }
      }
      toks.push({ kind: "num", val: num, line });
      continue;
    }
    // Identifier / keyword
    if (/[A-Za-z_]/.test(ch)) {
      let id = "";
      while (i < n && /[A-Za-z0-9_]/.test(src[i]!)) {
        id += src[i]!;
        i += 1;
      }
      toks.push({
        kind: C_KEYWORDS.has(id) ? "kw" : "id",
        val: id,
        line,
      });
      continue;
    }
    // Two-character operators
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
        "%=",
        "->",
      ].includes(two)
    ) {
      toks.push({ kind: "op", val: two, line });
      i += 2;
      continue;
    }
    if ("+-*/%<>=!&|?:".includes(ch)) {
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

interface CFuncDef {
  name: string;
  retType: string;
  params: Array<{ type: string; name: string }>;
  body: CStmt;
}

type CExpr =
  | { t: "num"; v: number; line: number }
  | { t: "str"; v: string; line: number }
  | { t: "id"; name: string; line: number }
  | { t: "null"; line: number }
  | { t: "un"; op: string; expr: CExpr; line: number }
  | { t: "post"; op: string; expr: CExpr; line: number }
  | { t: "bin"; op: string; left: CExpr; right: CExpr; line: number }
  | { t: "assign"; op: string; left: CExpr; right: CExpr; line: number }
  | { t: "cond"; test: CExpr; cons: CExpr; alt: CExpr; line: number }
  | { t: "call"; name: string; args: CExpr[]; line: number }
  | { t: "index"; target: CExpr; idx: CExpr; line: number }
  | { t: "member"; target: CExpr; field: string; arrow: boolean; line: number }
  | { t: "cast"; type: string; expr: CExpr; line: number }
  | { t: "sizeof"; type: string; line: number }
  | { t: "init"; items: CExpr[]; line: number };

type CStmt =
  | { t: "block"; stmts: CStmt[]; line: number }
  | {
      t: "decl";
      type: string;
      name: string;
      arrSize?: CExpr | null;
      init?: CExpr | null;
      line: number;
    }
  | { t: "decls"; list: CStmt[]; line: number }
  | { t: "expr"; expr: CExpr; line: number }
  | { t: "if"; test: CExpr; cons: CStmt; alt?: CStmt | null; line: number }
  | { t: "while"; test: CExpr; body: CStmt; line: number }
  | { t: "do"; body: CStmt; test: CExpr; line: number }
  | {
      t: "for";
      init?: CStmt | null;
      test?: CExpr | null;
      step?: CExpr | null;
      body: CStmt;
      line: number;
    }
  | { t: "return"; expr?: CExpr | null; line: number }
  | { t: "break"; line: number }
  | { t: "continue"; line: number }
  | { t: "empty"; line: number };

class CParser {
  private pos = 0;
  private toks: Tok[];
  funcs = new Map<string, CFuncDef>();

  constructor(toks: Tok[]) {
    this.toks = toks;
  }

  private peek(off = 0): Tok {
    return this.toks[Math.min(this.pos + off, this.toks.length - 1)]!;
  }

  private next(): Tok {
    const t = this.peek();
    if (t.kind !== "eof") this.pos += 1;
    return t;
  }

  private is(val: string, off = 0): boolean {
    return this.peek(off).val === val;
  }

  private expect(val: string): Tok {
    const t = this.next();
    if (t.val !== val) {
      throw new Error(
        `Line ${t.line}: expected '${val}', got '${t.val || "EOF"}'`,
      );
    }
    return t;
  }

  private startsWithType(): boolean {
    const t = this.peek();
    if (t.val === "const" || t.val === "static" || t.val === "struct")
      return true;
    return C_TYPES.has(t.val);
  }

  private parseType(): string {
    const parts: string[] = [];
    while (
      this.peek().val === "const" ||
      this.peek().val === "static" ||
      this.peek().val === "unsigned" ||
      this.peek().val === "signed" ||
      this.peek().val === "long" ||
      this.peek().val === "short"
    ) {
      parts.push(this.next().val);
    }
    if (this.peek().val === "struct") {
      parts.push(this.next().val);
      if (this.peek().kind === "id") parts.push(this.next().val);
    } else if (C_TYPES.has(this.peek().val)) {
      parts.push(this.next().val);
    }
    while (this.peek().val === "*") {
      this.next();
      parts.push("*");
    }
    return parts.join(" ").replace(/\s+\*/g, " *").trim() || "int";
  }

  parseProgram(): void {
    while (this.peek().kind !== "eof") {
      // Skip top-level struct definitions
      if (this.is("struct") && this.peek(2).val === "{") {
        this.next();
        this.next();
        this.skipBraced();
        if (this.is(";")) this.next();
        continue;
      }
      if (this.is("typedef")) {
        while (this.peek().kind !== "eof" && !this.is(";")) this.next();
        if (this.is(";")) this.next();
        continue;
      }
      const retType = this.parseType();
      const nameTok = this.next();
      if (nameTok.kind !== "id") {
        throw new Error(`Line ${nameTok.line}: expected function name`);
      }
      if (this.is("(")) {
        this.next();
        const params: Array<{ type: string; name: string }> = [];
        if (this.is("void") && this.is(")", 1)) {
          this.next();
        } else if (!this.is(")")) {
          while (true) {
            const pType = this.parseType();
            let pName = "";
            if (this.peek().kind === "id") {
              pName = this.next().val;
            }
            if (this.is("[")) {
              this.next();
              if (!this.is("]")) this.parseExpr();
              this.expect("]");
              if (pName) params.push({ type: `${pType} *`, name: pName });
            } else if (pName) {
              params.push({ type: pType, name: pName });
            }
            if (this.is(",")) {
              this.next();
              continue;
            }
            break;
          }
        }
        this.expect(")");
        if (this.is(";")) {
          this.next(); // Prototype
          continue;
        }
        const body = this.parseBlock();
        this.funcs.set(nameTok.val, {
          name: nameTok.val,
          retType,
          params,
          body,
        });
      } else {
        // Skip top-level global variable declarations cleanly
        while (this.peek().kind !== "eof" && !this.is(";")) this.next();
        if (this.is(";")) this.next();
      }
    }
  }

  private skipBraced(): void {
    this.expect("{");
    let depth = 1;
    while (depth > 0 && this.peek().kind !== "eof") {
      const t = this.next();
      if (t.val === "{") depth += 1;
      else if (t.val === "}") depth -= 1;
    }
  }

  private parseBlock(): CStmt {
    const start = this.expect("{");
    const stmts: CStmt[] = [];
    while (!this.is("}") && this.peek().kind !== "eof") {
      stmts.push(this.parseStmt());
    }
    this.expect("}");
    return { t: "block", stmts, line: start.line };
  }

  private parseDeclStmt(requireSemi = true): CStmt {
    const line = this.peek().line;
    const baseParts: string[] = [];
    while (
      this.peek().val === "const" ||
      this.peek().val === "static" ||
      this.peek().val === "unsigned" ||
      this.peek().val === "signed" ||
      this.peek().val === "long" ||
      this.peek().val === "short"
    ) {
      baseParts.push(this.next().val);
    }
    if (this.peek().val === "struct") {
      baseParts.push(this.next().val);
      if (this.peek().kind === "id") baseParts.push(this.next().val);
    } else if (C_TYPES.has(this.peek().val)) {
      baseParts.push(this.next().val);
    }
    const baseType = baseParts.join(" ") || "int";
    const list: CStmt[] = [];

    while (true) {
      let ptrs = "";
      while (this.is("*")) {
        this.next();
        ptrs += "*";
      }
      const idTok = this.next();
      if (idTok.kind !== "id") {
        throw new Error(`Line ${idTok.line}: expected variable name`);
      }
      let arrSize: CExpr | null = null;
      if (this.is("[")) {
        this.next();
        if (!this.is("]")) arrSize = this.parseExpr();
        else arrSize = { t: "num", v: -1, line: idTok.line };
        this.expect("]");
      }
      let init: CExpr | null = null;
      if (this.is("=")) {
        this.next();
        init = this.is("{") ? this.parseInitList() : this.parseAssign();
      }
      const fullType = ptrs
        ? `${baseType} ${ptrs}`
        : arrSize
          ? `${baseType}[]`
          : baseType;
      list.push({
        t: "decl",
        type: fullType,
        name: idTok.val,
        arrSize,
        init,
        line: idTok.line,
      });
      if (this.is(",")) {
        this.next();
        continue;
      }
      break;
    }
    if (requireSemi) this.expect(";");
    return list.length === 1 ? list[0]! : { t: "decls", list, line };
  }

  private parseInitList(): CExpr {
    const start = this.expect("{");
    const items: CExpr[] = [];
    if (!this.is("}")) {
      while (true) {
        items.push(this.parseAssign());
        if (this.is(",")) {
          this.next();
          if (this.is("}")) break;
          continue;
        }
        break;
      }
    }
    this.expect("}");
    return { t: "init", items, line: start.line };
  }

  private parseStmt(): CStmt {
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
      let alt: CStmt | null = null;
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
    if (this.is("do")) {
      this.next();
      const body = this.parseStmt();
      this.expect("while");
      this.expect("(");
      const test = this.parseExpr();
      this.expect(")");
      this.expect(";");
      return { t: "do", body, test, line: t.line };
    }
    if (this.is("for")) {
      this.next();
      this.expect("(");
      let init: CStmt | null = null;
      if (!this.is(";")) {
        init = this.startsWithType()
          ? this.parseDeclStmt(false)
          : { t: "expr", expr: this.parseExpr(), line: this.peek().line };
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
    if (this.startsWithType()) {
      return this.parseDeclStmt(true);
    }
    const expr = this.parseExpr();
    this.expect(";");
    return { t: "expr", expr, line: t.line };
  }

  private parseExpr(): CExpr {
    return this.parseAssign();
  }

  private parseAssign(): CExpr {
    const left = this.parseCond();
    if (["=", "+=", "-=", "*=", "/=", "%="].includes(this.peek().val)) {
      const op = this.next();
      const right = this.parseAssign();
      return { t: "assign", op: op.val, left, right, line: op.line };
    }
    return left;
  }

  private parseCond(): CExpr {
    const test = this.parseOr();
    if (this.is("?")) {
      const q = this.next();
      const cons = this.parseExpr();
      this.expect(":");
      const alt = this.parseCond();
      return { t: "cond", test, cons, alt, line: q.line };
    }
    return test;
  }

  private parseOr(): CExpr {
    let left = this.parseAnd();
    while (this.is("||")) {
      const op = this.next();
      left = {
        t: "bin",
        op: "||",
        left,
        right: this.parseAnd(),
        line: op.line,
      };
    }
    return left;
  }

  private parseAnd(): CExpr {
    let left = this.parseEq();
    while (this.is("&&")) {
      const op = this.next();
      left = { t: "bin", op: "&&", left, right: this.parseEq(), line: op.line };
    }
    return left;
  }

  private parseEq(): CExpr {
    let left = this.parseRel();
    while (this.is("==") || this.is("!=")) {
      const op = this.next();
      left = {
        t: "bin",
        op: op.val,
        left,
        right: this.parseRel(),
        line: op.line,
      };
    }
    return left;
  }

  private parseRel(): CExpr {
    let left = this.parseAdd();
    while (["<", "<=", ">", ">="].includes(this.peek().val)) {
      const op = this.next();
      left = {
        t: "bin",
        op: op.val,
        left,
        right: this.parseAdd(),
        line: op.line,
      };
    }
    return left;
  }

  private parseAdd(): CExpr {
    let left = this.parseMul();
    while (this.is("+") || this.is("-")) {
      const op = this.next();
      left = {
        t: "bin",
        op: op.val,
        left,
        right: this.parseMul(),
        line: op.line,
      };
    }
    return left;
  }

  private parseMul(): CExpr {
    let left = this.parseUnary();
    while (this.is("*") || this.is("/") || this.is("%")) {
      const op = this.next();
      left = {
        t: "bin",
        op: op.val,
        left,
        right: this.parseUnary(),
        line: op.line,
      };
    }
    return left;
  }

  private parseUnary(): CExpr {
    const t = this.peek();
    if (this.is("sizeof")) {
      this.next();
      this.expect("(");
      const type = this.startsWithType() ? this.parseType() : this.next().val;
      this.expect(")");
      return { t: "sizeof", type, line: t.line };
    }
    // Cast like (int *) malloc(...)
    if (
      this.is("(") &&
      (C_TYPES.has(this.peek(1).val) || this.peek(1).val === "struct")
    ) {
      const save = this.pos;
      this.next();
      const castType = this.parseType();
      if (this.is(")")) {
        this.next();
        return {
          t: "cast",
          type: castType,
          expr: this.parseUnary(),
          line: t.line,
        };
      }
      this.pos = save;
    }
    if (["-", "+", "!", "&", "*", "++", "--"].includes(t.val)) {
      this.next();
      return { t: "un", op: t.val, expr: this.parseUnary(), line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): CExpr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.is("[")) {
        const b = this.next();
        const idx = this.parseExpr();
        this.expect("]");
        expr = { t: "index", target: expr, idx, line: b.line };
      } else if (this.is(".") || this.is("->")) {
        const op = this.next();
        const field = this.next();
        expr = {
          t: "member",
          target: expr,
          field: field.val,
          arrow: op.val === "->",
          line: op.line,
        };
      } else if (this.is("++") || this.is("--")) {
        const op = this.next();
        expr = { t: "post", op: op.val, expr, line: op.line };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): CExpr {
    const t = this.next();
    if (t.kind === "num" || t.kind === "char") {
      return {
        t: "num",
        v:
          t.val.startsWith("0x") || t.val.startsWith("0X")
            ? parseInt(t.val, 16)
            : Number(t.val),
        line: t.line,
      };
    }
    if (t.kind === "str") return { t: "str", v: t.val, line: t.line };
    if (t.val === "NULL") return { t: "null", line: t.line };
    if (t.kind === "id") {
      if (this.is("(")) {
        this.next();
        const args: CExpr[] = [];
        if (!this.is(")")) {
          while (true) {
            args.push(this.parseAssign());
            if (this.is(",")) {
              this.next();
              continue;
            }
            break;
          }
        }
        this.expect(")");
        return { t: "call", name: t.val, args, line: t.line };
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

class ReturnSignal {
  value: CVal;
  constructor(value: CVal) {
    this.value = value;
  }
}
class BreakSignal {}
class ContinueSignal {}

interface CVal {
  num: number;
  str?: string;
  pointsTo?: string;
  declaredType?: string;
}

function formatPrintf(
  fmt: string,
  args: CVal[],
  heap: Map<string, CHeapObj>,
): string {
  let out = "";
  let argIdx = 0;
  for (let i = 0; i < fmt.length; i += 1) {
    if (fmt[i] === "%" && i + 1 < fmt.length) {
      i += 1;
      if (fmt[i] === "%") {
        out += "%";
        continue;
      }
      let precision: number | null = null;
      if (fmt[i] === ".") {
        let digits = "";
        i += 1;
        while (i < fmt.length && /[0-9]/.test(fmt[i]!)) {
          digits += fmt[i]!;
          i += 1;
        }
        precision = digits ? Number(digits) : 6;
      }
      if (fmt[i] === "l" && i + 1 < fmt.length) i += 1;
      const spec = fmt[i]!;
      const arg = args[argIdx++] ?? { num: 0 };
      if (spec === "d" || spec === "i") out += String(Math.trunc(arg.num));
      else if (spec === "u") out += String(Math.max(0, Math.trunc(arg.num)));
      else if (spec === "f") out += arg.num.toFixed(precision ?? 6);
      else if (spec === "c")
        out += String.fromCharCode(Math.trunc(arg.num) & 0xff);
      else if (spec === "x" || spec === "X") {
        const hex = Math.trunc(arg.num >>> 0).toString(16);
        out += spec === "X" ? hex.toUpperCase() : hex;
      } else if (spec === "p") {
        const target = arg.pointsTo;
        if (!target) out += "0x0";
        else if (target.startsWith("0x")) out += target;
        else out += heap.get(target)?.address ?? "0x0";
      } else if (spec === "s") {
        out += arg.str ?? "";
      } else {
        out += `%${spec}`;
      }
    } else {
      out += fmt[i]!;
    }
  }
  return out;
}

export function runCInBrowser(
  sourceCode: string,
  mode: "run" | "trace",
): LocalExecutionResult {
  const startMs = Date.now();
  try {
    const toks = tokenizeC(sourceCode);
    const parser = new CParser(toks);
    parser.parseProgram();
    if (!parser.funcs.has("main")) {
      return {
        status: "failed",
        stdout: "",
        stderr: "Compile error: missing int main() entry point.\n",
        exitCode: 1,
        durationMs: Date.now() - startMs,
        errorSummary: {
          type: "CompileError",
          message: "Missing main() function.",
        },
        trace: null,
      };
    }

    const frames: CFrame[] = [];
    const heap = new Map<string, CHeapObj>();
    const addrToCell = new Map<string, CCell>();
    const steps: Array<Record<string, unknown>> = [];
    let stackSeq = 1;
    let heapSeq = 1;
    let stdout = "";
    let ops = 0;
    let truncated = false;
    let lastStdoutLen = 0;

    const nextStackAddr = () =>
      `0x7ffe${(stackSeq++).toString(16).padStart(2, "0")}`;
    const nextHeapId = () => `obj_${heapSeq++}`;
    const nextHeapAddr = (n: number) =>
      `0x55a0${n.toString(16).padStart(2, "0")}`;

    const guard = () => {
      ops += 1;
      if (ops > MAX_OPS) {
        throw new Error(
          "Execution exceeded iteration safety limit (possible infinite loop).",
        );
      }
    };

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
        for (const [k, cell] of fr.locals.entries()) {
          const isPtr = cell.type.includes("*") || cell.isArray;
          if (isPtr) {
            if (cell.pointsTo) {
              locals[k] = {
                kind: "ref",
                id: cell.pointsTo,
                declared_type: cell.type,
                address: cell.address,
                points_to: cell.pointsTo,
                freed:
                  cell.freed === true ||
                  heap.get(cell.pointsTo)?.freed === true,
              };
            } else {
              locals[k] = {
                kind: "none",
                declared_type: cell.type,
                address: cell.address,
                freed: cell.freed === true,
              };
            }
          } else if (
            cell.type.includes("float") ||
            cell.type.includes("double")
          ) {
            locals[k] = {
              kind: "float",
              value: cell.value,
              declared_type: cell.type,
              address: cell.address,
            };
          } else {
            locals[k] = {
              kind: "int",
              value: cell.value,
              declared_type: cell.type,
              address: cell.address,
            };
          }
        }
        return { name: fr.name, line: fr.line, locals };
      });

      const serializedHeap: Record<string, unknown> = {};
      for (const [id, obj] of heap.entries()) {
        serializedHeap[id] = {
          kind: "array",
          declared_type: obj.declaredType,
          address: obj.address,
          length: obj.items.length,
          items: obj.items.slice(0, 25).map((v) => ({ kind: "int", value: v })),
          truncated: obj.items.length > 25,
          freed: obj.freed,
        };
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

    const appendStdout = (text: string) => {
      if (stdout.length + text.length > MAX_STDOUT) {
        stdout += text.slice(0, Math.max(0, MAX_STDOUT - stdout.length));
        return;
      }
      stdout += text;
    };

    const curFrame = () => frames[frames.length - 1]!;

    const findCell = (name: string): CCell | undefined => {
      const f = curFrame();
      return f?.locals.get(name);
    };

    const allocateHeap = (
      count: number,
      declaredType: string,
      zeroInit: boolean,
    ): CHeapObj => {
      const safeCount = Math.max(1, Math.min(64, Math.trunc(count)));
      const id = nextHeapId();
      const obj: CHeapObj = {
        id,
        address: nextHeapAddr(heapSeq - 1),
        declaredType,
        kind: "array",
        items: Array.from({ length: safeCount }, () => (zeroInit ? 0 : 0)),
        fields: {},
        freed: false,
      };
      heap.set(id, obj);
      return obj;
    };

    const writeLValue = (expr: CExpr, val: CVal): CVal => {
      if (expr.t === "id") {
        const cell = findCell(expr.name);
        if (!cell)
          throw new Error(
            `Line ${expr.line}: undeclared variable '${expr.name}'`,
          );
        if (cell.type.includes("*")) {
          cell.pointsTo = val.pointsTo;
          cell.value = val.num;
          cell.freed = false;
        } else {
          cell.value = val.num;
        }
        return val;
      }
      if (expr.t === "un" && expr.op === "*") {
        const ptr = evalExpr(expr.expr);
        if (!ptr.pointsTo) {
          throw new Error(`Line ${expr.line}: null pointer dereference`);
        }
        if (ptr.pointsTo.startsWith("0x")) {
          const target = addrToCell.get(ptr.pointsTo);
          if (!target)
            throw new Error(`Line ${expr.line}: invalid memory write`);
          target.value = val.num;
          return val;
        }
        const obj = heap.get(ptr.pointsTo);
        if (!obj) throw new Error(`Line ${expr.line}: invalid heap write`);
        if (obj.freed)
          throw new Error(`Line ${expr.line}: use-after-free write`);
        obj.items[0] = val.num;
        return val;
      }
      if (expr.t === "index") {
        const base = evalExpr(expr.target);
        const idx = Math.trunc(evalExpr(expr.idx).num);
        if (!base.pointsTo)
          throw new Error(`Line ${expr.line}: null array access`);
        const obj = heap.get(base.pointsTo);
        if (!obj) throw new Error(`Line ${expr.line}: invalid array write`);
        if (obj.freed)
          throw new Error(`Line ${expr.line}: use-after-free array write`);
        if (idx < 0 || idx >= obj.items.length) {
          throw new Error(
            `Line ${expr.line}: array index ${idx} out of bounds (len ${obj.items.length})`,
          );
        }
        obj.items[idx] = val.num;
        return val;
      }
      throw new Error(`Line ${expr.line}: invalid assignment target`);
    };

    const evalExpr = (expr: CExpr): CVal => {
      guard();
      switch (expr.t) {
        case "num":
          return { num: expr.v };
        case "str":
          return { num: 0, str: expr.v };
        case "null":
          return { num: 0, pointsTo: undefined };
        case "id": {
          const cell = findCell(expr.name);
          if (!cell)
            throw new Error(
              `Line ${expr.line}: undeclared identifier '${expr.name}'`,
            );
          return {
            num: typeof cell.value === "number" ? cell.value : 0,
            str: typeof cell.value === "string" ? cell.value : undefined,
            pointsTo: cell.pointsTo,
            declaredType: cell.type,
          };
        }
        case "sizeof": {
          const t = expr.type;
          if (t.includes("*")) return { num: 8 };
          if (t.includes("double") || t.includes("long")) return { num: 8 };
          if (t.includes("char")) return { num: 1 };
          if (t.includes("short")) return { num: 2 };
          return { num: 4 };
        }
        case "cast":
          return evalExpr(expr.expr);
        case "un": {
          if (expr.op === "&") {
            if (expr.expr.t === "id") {
              const cell = findCell(expr.expr.name);
              if (!cell)
                throw new Error(
                  `Line ${expr.line}: undeclared '${expr.expr.name}'`,
                );
              return { num: 0, pointsTo: cell.address };
            }
            throw new Error(
              `Line ${expr.line}: address-of requires a variable`,
            );
          }
          if (expr.op === "*") {
            const ptr = evalExpr(expr.expr);
            if (!ptr.pointsTo)
              throw new Error(`Line ${expr.line}: null pointer dereference`);
            if (ptr.pointsTo.startsWith("0x")) {
              const target = addrToCell.get(ptr.pointsTo);
              if (!target)
                throw new Error(
                  `Line ${expr.line}: invalid pointer dereference`,
                );
              return {
                num: typeof target.value === "number" ? target.value : 0,
                pointsTo: target.pointsTo,
              };
            }
            const obj = heap.get(ptr.pointsTo);
            if (!obj || obj.freed)
              throw new Error(`Line ${expr.line}: use-after-free dereference`);
            return { num: obj.items[0] ?? 0 };
          }
          if (expr.op === "++" || expr.op === "--") {
            const delta = expr.op === "++" ? 1 : -1;
            const cur = evalExpr(expr.expr);
            const next = { num: cur.num + delta, pointsTo: cur.pointsTo };
            return writeLValue(expr.expr, next);
          }
          const inner = evalExpr(expr.expr);
          if (expr.op === "-") return { num: -inner.num };
          if (expr.op === "+") return { num: +inner.num };
          if (expr.op === "!") return { num: inner.num === 0 ? 1 : 0 };
          return inner;
        }
        case "post": {
          const cur = evalExpr(expr.expr);
          const delta = expr.op === "++" ? 1 : -1;
          writeLValue(expr.expr, {
            num: cur.num + delta,
            pointsTo: cur.pointsTo,
          });
          return cur;
        }
        case "assign": {
          const rhs = evalExpr(expr.right);
          if (expr.op === "=") return writeLValue(expr.left, rhs);
          const lhs = evalExpr(expr.left);
          let val = lhs.num;
          if (expr.op === "+=") val += rhs.num;
          else if (expr.op === "-=") val -= rhs.num;
          else if (expr.op === "*=") val *= rhs.num;
          else if (expr.op === "/=") {
            if (rhs.num === 0)
              throw new Error(`Line ${expr.line}: division by zero`);
            val = Math.trunc(val / rhs.num);
          } else if (expr.op === "%=") {
            if (rhs.num === 0)
              throw new Error(`Line ${expr.line}: modulo by zero`);
            val %= rhs.num;
          }
          return writeLValue(expr.left, { num: val, pointsTo: lhs.pointsTo });
        }
        case "cond":
          return evalExpr(expr.test).num !== 0
            ? evalExpr(expr.cons)
            : evalExpr(expr.alt);
        case "bin": {
          if (expr.op === "&&") {
            return {
              num:
                evalExpr(expr.left).num !== 0 && evalExpr(expr.right).num !== 0
                  ? 1
                  : 0,
            };
          }
          if (expr.op === "||") {
            return {
              num:
                evalExpr(expr.left).num !== 0 || evalExpr(expr.right).num !== 0
                  ? 1
                  : 0,
            };
          }
          const l = evalExpr(expr.left);
          const r = evalExpr(expr.right);
          switch (expr.op) {
            case "+":
              return { num: l.num + r.num, pointsTo: l.pointsTo };
            case "-":
              return { num: l.num - r.num, pointsTo: l.pointsTo };
            case "*":
              return { num: l.num * r.num };
            case "/":
              if (r.num === 0)
                throw new Error(`Line ${expr.line}: division by zero`);
              return { num: Math.trunc(l.num / r.num) };
            case "%":
              if (r.num === 0)
                throw new Error(`Line ${expr.line}: modulo by zero`);
              return { num: l.num % r.num };
            case "==":
              return {
                num:
                  l.pointsTo || r.pointsTo
                    ? l.pointsTo === r.pointsTo
                      ? 1
                      : 0
                    : l.num === r.num
                      ? 1
                      : 0,
              };
            case "!=":
              return {
                num:
                  l.pointsTo || r.pointsTo
                    ? l.pointsTo !== r.pointsTo
                      ? 1
                      : 0
                    : l.num !== r.num
                      ? 1
                      : 0,
              };
            case "<":
              return { num: l.num < r.num ? 1 : 0 };
            case "<=":
              return { num: l.num <= r.num ? 1 : 0 };
            case ">":
              return { num: l.num > r.num ? 1 : 0 };
            case ">=":
              return { num: l.num >= r.num ? 1 : 0 };
          }
          return { num: 0 };
        }
        case "index": {
          const base = evalExpr(expr.target);
          const idx = Math.trunc(evalExpr(expr.idx).num);
          if (!base.pointsTo)
            throw new Error(`Line ${expr.line}: null array read`);
          const obj = heap.get(base.pointsTo);
          if (!obj) throw new Error(`Line ${expr.line}: invalid array read`);
          if (obj.freed)
            throw new Error(`Line ${expr.line}: use-after-free array read`);
          if (idx < 0 || idx >= obj.items.length) {
            throw new Error(
              `Line ${expr.line}: array index ${idx} out of bounds (len ${obj.items.length})`,
            );
          }
          return { num: obj.items[idx] ?? 0 };
        }
        case "call": {
          const args = expr.args.map((a) => evalExpr(a));
          if (expr.name === "printf") {
            const fmt = args[0]?.str ?? "";
            appendStdout(formatPrintf(fmt, args.slice(1), heap));
            return { num: 0 };
          }
          if (expr.name === "puts") {
            appendStdout(`${args[0]?.str ?? ""}\n`);
            return { num: 0 };
          }
          if (expr.name === "putchar") {
            appendStdout(String.fromCharCode((args[0]?.num ?? 0) & 0xff));
            return { num: 0 };
          }
          if (expr.name === "malloc") {
            const bytes = Math.max(4, args[0]?.num ?? 4);
            const count = Math.max(1, Math.round(bytes / 4));
            const obj = allocateHeap(count, `int[${count}]`, false);
            return { num: 0, pointsTo: obj.id, declaredType: "void *" };
          }
          if (expr.name === "calloc") {
            const count = Math.max(1, Math.trunc(args[0]?.num ?? 1));
            const obj = allocateHeap(count, `int[${count}]`, true);
            return { num: 0, pointsTo: obj.id, declaredType: "void *" };
          }
          if (expr.name === "free") {
            const targetId = args[0]?.pointsTo;
            if (targetId && heap.has(targetId)) {
              const obj = heap.get(targetId)!;
              obj.freed = true;
              for (const fr of frames) {
                for (const cell of fr.locals.values()) {
                  if (cell.pointsTo === targetId) cell.freed = true;
                }
              }
            }
            return { num: 0 };
          }
          const fn = parser.funcs.get(expr.name);
          if (!fn)
            throw new Error(
              `Line ${expr.line}: unknown function '${expr.name}'`,
            );
          return callFunc(fn, args, expr.line);
        }
        default:
          return { num: 0 };
      }
    };

    const execStmt = (stmt: CStmt): void => {
      guard();
      switch (stmt.t) {
        case "empty":
          return;
        case "block":
          for (const s of stmt.stmts) execStmt(s);
          return;
        case "decls":
          for (const s of stmt.list) execStmt(s);
          return;
        case "decl": {
          curFrame().line = stmt.line;
          const address = nextStackAddr();
          if (stmt.arrSize) {
            let count =
              stmt.arrSize.t === "num"
                ? stmt.arrSize.v
                : Math.trunc(evalExpr(stmt.arrSize).num);
            const initVals: number[] = [];
            if (stmt.init && stmt.init.t === "init") {
              for (const it of stmt.init.items) initVals.push(evalExpr(it).num);
              if (count <= 0) count = initVals.length;
            }
            const obj = allocateHeap(
              Math.max(1, count),
              `${stmt.type.replace("[]", "")}[${Math.max(1, count)}]`,
              true,
            );
            for (
              let i = 0;
              i < initVals.length && i < obj.items.length;
              i += 1
            ) {
              obj.items[i] = initVals[i]!;
            }
            const cell: CCell = {
              address,
              name: stmt.name,
              type: stmt.type,
              value: 0,
              pointsTo: obj.id,
              isArray: true,
            };
            curFrame().locals.set(stmt.name, cell);
            addrToCell.set(address, cell);
          } else {
            const val: CVal = stmt.init ? evalExpr(stmt.init) : { num: 0 };
            const cell: CCell = {
              address,
              name: stmt.name,
              type: stmt.type,
              value: val.num,
              pointsTo: stmt.type.includes("*") ? val.pointsTo : undefined,
            };
            curFrame().locals.set(stmt.name, cell);
            addrToCell.set(address, cell);
          }
          snapshot("line", stmt.line);
          return;
        }
        case "expr":
          curFrame().line = stmt.line;
          evalExpr(stmt.expr);
          snapshot("line", stmt.line);
          return;
        case "if":
          curFrame().line = stmt.line;
          if (evalExpr(stmt.test).num !== 0) execStmt(stmt.cons);
          else if (stmt.alt) execStmt(stmt.alt);
          return;
        case "while":
          while (evalExpr(stmt.test).num !== 0) {
            guard();
            try {
              execStmt(stmt.body);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          return;
        case "do":
          do {
            guard();
            try {
              execStmt(stmt.body);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          } while (evalExpr(stmt.test).num !== 0);
          return;
        case "for":
          if (stmt.init) execStmt(stmt.init);
          while (!stmt.test || evalExpr(stmt.test).num !== 0) {
            guard();
            try {
              execStmt(stmt.body);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) {
                if (stmt.step) evalExpr(stmt.step);
                continue;
              }
              throw sig;
            }
            if (stmt.step) evalExpr(stmt.step);
          }
          return;
        case "return": {
          curFrame().line = stmt.line;
          const val = stmt.expr ? evalExpr(stmt.expr) : { num: 0 };
          snapshot("return", stmt.line);
          throw new ReturnSignal(val);
        }
        case "break":
          throw new BreakSignal();
        case "continue":
          throw new ContinueSignal();
      }
    };

    const callFunc = (fn: CFuncDef, args: CVal[], callLine: number): CVal => {
      if (frames.length >= MAX_DEPTH) {
        throw new Error(
          `Line ${callLine}: maximum recursion depth (${MAX_DEPTH}) exceeded`,
        );
      }
      const fr: CFrame = { name: fn.name, line: callLine, locals: new Map() };
      for (let i = 0; i < fn.params.length; i += 1) {
        const p = fn.params[i]!;
        const a = args[i] ?? { num: 0 };
        const address = nextStackAddr();
        const cell: CCell = {
          address,
          name: p.name,
          type: p.type,
          value: a.num,
          pointsTo: p.type.includes("*") ? a.pointsTo : undefined,
        };
        fr.locals.set(p.name, cell);
        addrToCell.set(address, cell);
      }
      frames.push(fr);
      snapshot("call", callLine);
      let ret: CVal = { num: 0 };
      try {
        execStmt(fn.body);
      } catch (sig) {
        if (sig instanceof ReturnSignal) ret = sig.value;
        else {
          frames.pop();
          throw sig;
        }
      }
      frames.pop();
      return ret;
    };

    const exitVal = callFunc(parser.funcs.get("main")!, [], 1);
    const durationMs = Date.now() - startMs;

    const trace =
      mode === "trace"
        ? {
            trace_schema_version: 1,
            language: "c",
            status: truncated ? "trace_truncated" : "succeeded",
            truncated,
            truncation_reason: truncated
              ? `Step limit (${MAX_STEPS}) reached`
              : null,
            step_count: steps.length,
            error: null,
            steps,
          }
        : null;

    return {
      status: truncated ? "trace_truncated" : "succeeded",
      stdout,
      stderr: "",
      exitCode: Math.trunc(exitVal.num),
      durationMs,
      errorSummary: null,
      trace,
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
