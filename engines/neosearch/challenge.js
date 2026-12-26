// A small interpreter for the proof-of-work snippets NeoSearch returns.
// It never evaluates remote JavaScript in the host runtime: only the AST
// nodes below are interpreted, with fixed built-ins and strict limits.

const MAX_SOURCE_CHARS = 16 * 1024;
const MAX_STEPS = 100_000;
const MAX_CALL_DEPTH = 80;
const MAX_ARRAY = 20_000;
const MAX_STRING = 4_096;
const MAX_REGEX_INPUT = 512;

class ChallengeError extends Error {}
const fail = (message = "unsupported search challenge") => { throw new ChallengeError(message); };

// ---------- Tokenizer ----------

const PUNCT = [
  ">>>=", "**=", "<<=", ">>=", "===", "!==", "...", ">>>", "&&=", "||=", "??=",
  "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=",
  "*=", "/=", "%=", "&=", "|=", "^=", "**", "<<", ">>", "?.", "(", ")", "{", "}",
  "[", "]", ".", ";", ",", "<", ">", "+", "-", "*", "/", "%", "&", "|", "^", "!",
  "~", "?", ":", "=",
];
const KEYWORDS = new Set([
  "const", "let", "var", "return", "if", "else", "for", "while", "function", "new",
  "true", "false", "null", "undefined", "typeof", "await", "export", "default",
  "in", "of", "break", "continue", "void",
]);
const END_EXPR = new Set(["num", "str", "regex", "ident", "keyword"]);
const NUMBER_RE = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)/;

function tokenize(source) {
  if (typeof source !== "string" || source.length > MAX_SOURCE_CHARS) fail("challenge is too large");
  const tokens = [];
  let i = 0;
  const prevCanEndExpr = () => {
    const t = tokens[tokens.length - 1];
    if (!t) return false;
    if (END_EXPR.has(t.type)) return true;
    if (t.type === "punct") return [")", "]", "}", "++", "--"].includes(t.value);
    return false;
  };
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "/" && source[i + 1] === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) fail("unterminated comment");
      i = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch; let value = ""; i++;
      while (i < source.length && source[i] !== quote) {
        const c = source[i++];
        if (c === "\n" || c === "\r") fail("unterminated string");
        if (c !== "\\") { value += c; continue; }
        if (i >= source.length) fail("bad escape");
        const e = source[i++];
        const simple = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0", "\\": "\\", "'": "'", '"': '"' };
        if (e in simple) { value += simple[e]; continue; }
        if (e === "x") {
          const hex = source.slice(i, i + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) fail("bad hex escape");
          value += String.fromCharCode(parseInt(hex, 16)); i += 2; continue;
        }
        if (e === "u") {
          if (source[i] === "{") {
            const end = source.indexOf("}", i);
            const hex = source.slice(i + 1, end);
            if (end < 0 || !/^[0-9a-fA-F]{1,6}$/.test(hex)) fail("bad unicode escape");
            value += String.fromCodePoint(parseInt(hex, 16)); i = end + 1; continue;
          }
          const hex = source.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("bad unicode escape");
          value += String.fromCharCode(parseInt(hex, 16)); i += 4; continue;
        }
        value += e;
      }
      if (source[i] !== quote) fail("unterminated string");
      i++;
      tokens.push({ type: "str", value });
      continue;
    }
    if (ch === "`") {
      let value = ""; i++;
      while (i < source.length && source[i] !== "`") {
        if (source[i] === "$" && source[i + 1] === "{") fail("template interpolation unsupported");
        const c = source[i++];
        if (c === "\n" || c === "\r") fail("unterminated template");
        if (c !== "\\") { value += c; continue; }
        if (i >= source.length) fail("bad escape");
        const e = source[i++];
        const simple = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0", "\\": "\\", "`": "`", "$": "$" };
        value += e in simple ? simple[e] : e;
      }
      if (source[i] !== "`") fail("unterminated template");
      i++;
      tokens.push({ type: "str", value });
      continue;
    }
    if (ch === "/" && !prevCanEndExpr()) {
      let j = i + 1, inClass = false, escaped = false;
      while (j < source.length) {
        const c = source[j++];
        if (escaped) { escaped = false; continue; }
        if (c === "\\") { escaped = true; continue; }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
        else if (c === "\n" || c === "\r") fail("unterminated regex");
      }
      if (source[j - 1] !== "/") fail("unterminated regex");
      const pattern = source.slice(i + 1, j - 1);
      i = j;
      let flags = "";
      while (i < source.length && /[a-z]/i.test(source[i])) flags += source[i++];
      tokens.push({ type: "regex", pattern, flags });
      continue;
    }
    const num = NUMBER_RE.exec(source.slice(i));
    if (num) {
      const raw = num[0].replace(/_/g, "");
      const value = Number(raw);
      if (!Number.isFinite(value)) fail("bad number");
      i += num[0].length;
      tokens.push({ type: "num", value });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_$]/.test(source[j])) j++;
      const value = source.slice(i, j); i = j;
      tokens.push({ type: KEYWORDS.has(value) ? "keyword" : "ident", value });
      continue;
    }
    const punct = PUNCT.find((p) => source.startsWith(p, i));
    if (!punct) fail(`unexpected character ${ch}`);
    i += punct.length;
    tokens.push({ type: "punct", value: punct });
  }
  tokens.push({ type: "eof", value: "<eof>" });
  return tokens;
}

// ---------- Parser ----------

const BINARY = {
  "??": 2, "||": 3, "&&": 4, "|": 5, "^": 6, "&": 7,
  "==": 8, "!=": 8, "===": 8, "!==": 8,
  "<": 9, ">": 9, "<=": 9, ">=": 9, "in": 9, "instanceof": 9,
  "<<": 10, ">>": 10, ">>>": 10,
  "+": 11, "-": 11,
  "*": 12, "/": 12, "%": 12,
  "**": 13,
};
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "**=", "<<=", ">>=", ">>>=", "&=", "|=", "^="]);

function parse(source) {
  const tokens = tokenize(source);
  let pos = 0;
  const peek = (n = 0) => tokens[pos + n];
  const at = (type, value) => peek().type === type && (value === undefined || peek().value === value);
  const eat = (type, value) => {
    if (!at(type, value)) fail(`expected ${value ?? type}`);
    return tokens[pos++];
  };
  const match = (type, value) => at(type, value) ? tokens[pos++] : null;

  const isArrowAhead = () => {
    if (!at("punct", "(")) return false;
    let depth = 0;
    for (let j = pos; j < tokens.length; j++) {
      const t = tokens[j];
      if (t.type === "punct" && t.value === "(") depth++;
      else if (t.type === "punct" && t.value === ")") {
        depth--;
        if (depth === 0) return tokens[j + 1]?.type === "punct" && tokens[j + 1].value === "=>";
      }
    }
    return false;
  };

  const parseParams = () => {
    const params = [];
    if (match("punct", "(")) {
      while (!at("punct", ")")) {
        if (at("punct", "...")) eat("punct", "...");
        const name = eat("ident").value;
        params.push(name);
        if (!match("punct", ",")) break;
      }
      eat("punct", ")");
    } else {
      params.push(eat("ident").value);
    }
    return params;
  };

  const parseBlock = () => {
    eat("punct", "{");
    const body = [];
    while (!at("punct", "}")) {
      if (at("eof")) fail("unterminated block");
      body.push(parseStatement());
    }
    eat("punct", "}");
    return { type: "Block", body };
  };

  const parseArrow = () => {
    const params = parseParams();
    eat("punct", "=>");
    const body = at("punct", "{") ? parseBlock() : parseAssignment();
    return { type: "Function", params, body, expression: body.type !== "Block" };
  };

  function parseStatement() {
    if (match("punct", ";")) return { type: "Empty" };
    if (at("punct", "{")) return parseBlock();
    if (at("keyword", "export")) {
      eat("keyword", "export");
      eat("keyword", "default");
      const expr = parseAssignment();
      match("punct", ";");
      return { type: "ExportDefault", expr };
    }
    if (at("keyword", "const") || at("keyword", "let") || at("keyword", "var")) {
      const kind = tokens[pos++].value;
      const decls = [];
      do {
        const name = eat("ident").value;
        let init = null;
        if (match("punct", "=")) init = parseAssignment();
        decls.push({ name, init });
      } while (match("punct", ","));
      match("punct", ";");
      return { type: "VarDecl", kind, decls };
    }
    if (match("keyword", "return")) {
      let expr = null;
      if (!at("punct", ";") && !at("punct", "}") && !at("eof")) expr = parseAssignment();
      match("punct", ";");
      return { type: "Return", expr };
    }
    if (match("keyword", "if")) {
      eat("punct", "(");
      const test = parseExpression();
      eat("punct", ")");
      const consequent = parseStatement();
      let alternate = null;
      if (match("keyword", "else")) alternate = parseStatement();
      return { type: "If", test, consequent, alternate };
    }
    if (match("keyword", "for")) {
      eat("punct", "(");
      let init = null;
      if (!at("punct", ";")) {
        if (at("keyword", "const") || at("keyword", "let") || at("keyword", "var")) {
          const kind = tokens[pos++].value;
          const name = eat("ident").value;
          eat("punct", "=");
          init = { type: "VarDecl", kind, decls: [{ name, init: parseAssignment() }] };
        } else {
          init = { type: "ExprStatement", expr: parseExpression() };
        }
      }
      eat("punct", ";");
      const test = at("punct", ";") ? null : parseExpression();
      eat("punct", ";");
      const update = at("punct", ")") ? null : parseExpression();
      eat("punct", ")");
      const body = parseStatement();
      return { type: "For", init, test, update, body };
    }
    if (match("keyword", "while")) {
      eat("punct", "(");
      const test = parseExpression();
      eat("punct", ")");
      const body = parseStatement();
      return { type: "While", test, body };
    }
    if (match("keyword", "function")) {
      const name = eat("ident").value;
      const params = parseParams();
      const body = parseBlock();
      return { type: "FunctionDecl", name, params, body };
    }
    if (at("keyword", "break")) { eat("keyword", "break"); match("punct", ";"); return { type: "Break" }; }
    if (at("keyword", "continue")) { eat("keyword", "continue"); match("punct", ";"); return { type: "Continue" }; }
    const expr = parseExpression();
    match("punct", ";");
    return { type: "ExprStatement", expr };
  }

  function parseExpression() {
    let expr = parseAssignment();
    while (match("punct", ",")) expr = { type: "Sequence", left: expr, right: parseAssignment() };
    return expr;
  }

  function parseAssignment() {
    if (at("ident") && peek(1).type === "punct" && peek(1).value === "=>") return parseArrow();
    if (isArrowAhead()) return parseArrow();
    if (at("keyword", "await")) {
      eat("keyword", "await");
      return { type: "Await", expr: parseUnary() };
    }
    if (at("keyword", "async") && peek(1).type === "ident" && peek(2).type === "punct" && peek(2).value === "=>") fail("async unsupported");
    const left = parseConditional();
    if (peek().type === "punct" && ASSIGN.has(peek().value)) {
      const op = tokens[pos++].value;
      if (left.type !== "Identifier" && left.type !== "Member") fail("bad assignment");
      return { type: "Assign", op, left, right: parseAssignment() };
    }
    return left;
  }

  function parseConditional() {
    const test = parseBinary(1);
    if (!match("punct", "?")) return test;
    const consequent = parseAssignment();
    eat("punct", ":");
    const alternate = parseAssignment();
    return { type: "Conditional", test, consequent, alternate };
  }

  function parseBinary(minPrec) {
    let left = parseUnary();
    while (true) {
      const t = peek();
      const op = t.type === "punct" ? t.value : t.type === "keyword" && (t.value === "in" || t.value === "instanceof") ? t.value : null;
      const prec = op && BINARY[op];
      if (!prec || prec < minPrec) break;
      pos++;
      const nextMin = op === "**" ? prec : prec + 1;
      const right = parseBinary(nextMin);
      left = { type: "Binary", op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek().type === "punct" && ["!", "~", "+", "-"].includes(peek().value)) {
      const op = tokens[pos++].value;
      return { type: "Unary", op, arg: parseUnary() };
    }
    if (peek().type === "keyword" && ["typeof", "void"].includes(peek().value)) {
      const op = tokens[pos++].value;
      return { type: "Unary", op, arg: parseUnary() };
    }
    if (match("keyword", "await")) return { type: "Await", expr: parseUnary() };
    const expr = parsePostfix();
    if (peek().type === "punct" && (peek().value === "++" || peek().value === "--")) {
      const op = tokens[pos++].value;
      if (expr.type !== "Identifier" && expr.type !== "Member") fail("bad update");
      return { type: "Update", op, arg: expr, prefix: false };
    }
    return expr;
  }

  function parseArgs() {
    const args = [];
    eat("punct", "(");
    while (!at("punct", ")")) {
      if (match("punct", "...")) args.push({ type: "Spread", arg: parseAssignment() });
      else args.push(parseAssignment());
      if (!match("punct", ",")) break;
    }
    eat("punct", ")");
    return args;
  }

  function parsePrimary() {
    const t = peek();
    if (t.type === "num" || t.type === "str") { pos++; return { type: "Literal", value: t.value }; }
    if (t.type === "regex") { pos++; return { type: "Regex", pattern: t.pattern, flags: t.flags }; }
    if (t.type === "ident") { pos++; return { type: "Identifier", name: t.value }; }
    if (t.type === "keyword") {
      if (t.value === "true") { pos++; return { type: "Literal", value: true }; }
      if (t.value === "false") { pos++; return { type: "Literal", value: false }; }
      if (t.value === "null") { pos++; return { type: "Literal", value: null }; }
      if (t.value === "undefined") { pos++; return { type: "Identifier", name: "undefined" }; }
      if (t.value === "new") { pos++; return parseNew(); }
      if (t.value === "function") {
        pos++;
        let name = null;
        if (at("ident")) name = tokens[pos++].value;
        const params = parseParams();
        const body = parseBlock();
        return { type: "Function", params, body, expression: false, name };
      }
    }
    if (match("punct", "(")) {
      const expr = parseExpression();
      eat("punct", ")");
      return expr;
    }
    if (match("punct", "[")) {
      const elements = [];
      while (!at("punct", "]")) {
        if (match("punct", "...")) elements.push({ type: "Spread", arg: parseAssignment() });
        else elements.push(parseAssignment());
        if (!match("punct", ",")) break;
      }
      eat("punct", "]");
      return { type: "Array", elements };
    }
    if (match("punct", "{")) {
      const props = [];
      while (!at("punct", "}")) {
        const keyTok = peek();
        if (keyTok.type === "ident" || keyTok.type === "keyword" || keyTok.type === "str" || keyTok.type === "num") {
          pos++;
          const key = String(keyTok.value);
          let value;
          if (match("punct", ":")) value = parseAssignment();
          else if (keyTok.type === "ident") value = { type: "Identifier", name: key };
          else fail("bad object literal");
          props.push({ key, value });
        } else fail("bad object key");
        if (!match("punct", ",")) break;
      }
      eat("punct", "}");
      return { type: "Object", props };
    }
    if (match("punct", "!")) return { type: "Unary", op: "!", arg: parseUnary() };
    fail(`unexpected token ${t.value}`);
  }

  function parseNew() {
    let callee = parsePrimary();
    while (match("punct", ".")) {
      const name = eat("ident").value;
      callee = { type: "Member", object: callee, property: { type: "Literal", value: name }, computed: false };
    }
    while (match("punct", "[")) {
      const property = parseExpression();
      eat("punct", "]");
      callee = { type: "Member", object: callee, property, computed: true };
    }
    const args = at("punct", "(") ? parseArgs() : [];
    return { type: "New", callee, args };
  }

  function parsePostfix() {
    let expr = parsePrimary();
    while (true) {
      if (match("punct", ".")) {
        const name = eat("ident").value;
        expr = { type: "Member", object: expr, property: { type: "Literal", value: name }, computed: false };
      } else if (match("punct", "[")) {
        const property = parseExpression();
        eat("punct", "]");
        expr = { type: "Member", object: expr, property, computed: true };
      } else if (at("punct", "(")) {
        expr = { type: "Call", callee: expr, args: parseArgs() };
      } else if (match("punct", "++") || match("punct", "--")) {
        const op = tokens[pos - 1].value;
        if (expr.type !== "Identifier" && expr.type !== "Member") fail("bad update");
        expr = { type: "Update", op, arg: expr, prefix: false };
      } else break;
    }
    return expr;
  }

  const program = { type: "Program", body: [] };
  while (!at("eof")) program.body.push(parseStatement());
  return program;
}

// ---------- Built-in value types ----------

class Closure { constructor(params, body, env, expression) { this.params = params; this.body = body; this.env = env; this.expression = expression; } }
class Native { constructor(fn) { this.fn = fn; } }
class Builtin { constructor(props) { this.props = props; } }
class JSObject { constructor(map = new Map()) { this.map = map; } }
class SetVal { constructor(values = []) { this.values = values; } }
class ArrayBufferVal { constructor(bytes) { this.bytes = bytes; } }
class TypedArrayVal {
  constructor(kind, buffer, byteOffset = 0, length = null) {
    this.kind = kind;
    this.buffer = buffer;
    this.byteOffset = byteOffset;
    const size = kind.bytes;
    this.length = length ?? Math.max(0, Math.floor((buffer.bytes.length - byteOffset) / size));
  }
}
class DataViewVal { constructor(buffer, byteOffset = 0, byteLength = null) { this.buffer = buffer; this.byteOffset = byteOffset; this.byteLength = byteLength ?? buffer.bytes.length - byteOffset; } }
class RegexVal { constructor(pattern, flags) { this.pattern = pattern; this.flags = flags; } }

const TYPED = {
  Uint8Array: { bytes: 1, signed: false, float: false },
  Int8Array: { bytes: 1, signed: true, float: false },
  Uint16Array: { bytes: 2, signed: false, float: false },
  Int16Array: { bytes: 2, signed: true, float: false },
  Uint32Array: { bytes: 4, signed: false, float: false },
  Int32Array: { bytes: 4, signed: true, float: false },
  Float32Array: { bytes: 4, signed: true, float: true },
  Float64Array: { bytes: 8, signed: true, float: true },
};

function numberTo32(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return value | 0;
}
function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") return value.trim() === "" ? 0 : Number(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value === null) return 0;
  if (value === undefined) return NaN;
  return NaN;
}
function toInt32(value) { const n = toNumber(value); return Number.isNaN(n) || !Number.isFinite(n) ? 0 : n | 0; }
function toUint32(value) { return toInt32(value) >>> 0; }
function toStringValue(value) {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return checkString(value.map((v) => v === null || v === undefined ? "" : toStringValue(v)).join(","));
  if (value instanceof JSObject) return "[object Object]";
  if (value instanceof SetVal) return "[object Set]";
  fail("cannot convert value to string");
}
function truthy(value) {
  if (value === undefined || value === null || value === false || value === 0 || value === "" || Number.isNaN(value)) return false;
  return true;
}
function checkString(value) { if (typeof value !== "string" || value.length > MAX_STRING) fail("string is too large"); return value; }
function checkArrayLength(value) { if (!Array.isArray(value) || value.length > MAX_ARRAY) fail("array is too large"); return value; }
function sameValueZero(a, b) { return a === b || (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)); }

const BLOCKED_KEYS = new Set(["constructor", "__proto__", "prototype", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"]);

class Env {
  constructor(parent = null) { this.parent = parent; this.values = new Map(); this.consts = new Set(); }
  define(name, value, isConst = false) { this.values.set(name, value); if (isConst) this.consts.add(name); }
  has(name) { return this.values.has(name) || !!this.parent?.has(name); }
  get(name) {
    if (this.values.has(name)) return this.values.get(name);
    if (this.parent) return this.parent.get(name);
    fail(`unknown identifier ${name}`);
  }
  set(name, value) {
    if (this.values.has(name)) {
      if (this.consts.has(name)) fail("assignment to constant");
      this.values.set(name, value); return;
    }
    if (this.parent) { this.parent.set(name, value); return; }
    fail(`unknown identifier ${name}`);
  }
}

// ---------- SHA-256 ----------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
function sha256(input) {
  const bytes = Array.from(input, (b) => Number(b) & 0xff);
  if (bytes.length > MAX_ARRAY * 8) fail("hash input is too large");
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  bytes.push((high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff);
  bytes.push((low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const out = [];
  for (const h of [h0, h1, h2, h3, h4, h5, h6, h7]) out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  return out;
}

// ---------- Interpreter ----------

export function solveChallenge(source) {
  const program = parse(source);
  const state = { steps: 0, depth: 0 };

  const tick = (n = 1) => { state.steps += n; if (state.steps > MAX_STEPS) fail("challenge is too expensive"); };

  const toBytes = (value) => {
    if (value instanceof ArrayBufferVal) return value.bytes;
    if (value instanceof TypedArrayVal) return Array.from({ length: value.length }, (_, i) => readTyped(value, i));
    if (typeof value === "string") return Array.from(new TextEncoder().encode(value));
    if (Array.isArray(value)) return value.map((v) => toUint32(v) & 0xff);
    fail("bad byte source");
  };
  const toArrayBuffer = (value) => {
    if (value instanceof ArrayBufferVal) return value;
    if (value instanceof TypedArrayVal) return value.buffer;
    fail("bad buffer");
  };
  const readTyped = (arr, index) => {
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) return undefined;
    const { bytes, signed, float } = arr.kind;
    const start = arr.byteOffset + index * bytes;
    const buf = arr.buffer.bytes;
    if (float) {
      const view = new DataView(Uint8Array.from(buf).buffer);
      if (bytes === 4) return view.getFloat32(start, true);
      return view.getFloat64(start, true);
    }
    let value = 0;
    for (let i = 0; i < bytes; i++) value += buf[start + i] * (2 ** (8 * i));
    if (signed && value >= 2 ** (8 * bytes - 1)) value -= 2 ** (8 * bytes);
    return value;
  };
  const writeTyped = (arr, index, value) => {
    if (!Number.isInteger(index) || index < 0 || index >= arr.length) fail("index out of range");
    const { bytes, signed, float } = arr.kind;
    const start = arr.byteOffset + index * bytes;
    const buf = arr.buffer.bytes;
    if (float) {
      const host = Uint8Array.from(buf).buffer;
      const view = new DataView(host);
      if (bytes === 4) view.setFloat32(start, Number(value), true); else view.setFloat64(start, Number(value), true);
      for (let i = 0; i < bytes; i++) buf[start + i] = view.getUint8(start + i);
      return;
    }
    let n = Number(value);
    if (!Number.isFinite(n)) n = 0;
    n = Math.trunc(n);
    const mod = 2 ** (8 * bytes);
    n = ((n % mod) + mod) % mod;
    for (let i = 0; i < bytes; i++) { buf[start + i] = n % 256; n = Math.floor(n / 256); }
  };
  const makeTyped = (kind, arg) => {
    if (arg === undefined) return new TypedArrayVal(kind, new ArrayBufferVal([]), 0, 0);
    if (typeof arg === "number") {
      const len = Math.max(0, toInt32(arg));
      if (len * kind.bytes > MAX_ARRAY * 8) fail("typed array too large");
      return new TypedArrayVal(kind, new ArrayBufferVal(new Array(len * kind.bytes).fill(0)), 0, len);
    }
    if (arg instanceof ArrayBufferVal) return new TypedArrayVal(kind, arg);
    if (arg instanceof TypedArrayVal) {
      const len = arg.length;
      const buffer = new ArrayBufferVal(new Array(len * kind.bytes).fill(0));
      const out = new TypedArrayVal(kind, buffer, 0, len);
      for (let i = 0; i < len; i++) writeTyped(out, i, readTyped(arg, i));
      return out;
    }
    const items = iterableToList(arg);
    const buffer = new ArrayBufferVal(new Array(items.length * kind.bytes).fill(0));
    const out = new TypedArrayVal(kind, buffer, 0, items.length);
    for (let i = 0; i < items.length; i++) writeTyped(out, i, items[i]);
    return out;
  };
  const iterableToList = (value) => {
    if (typeof value === "string") return Array.from(value);
    if (Array.isArray(value)) return arraySlice(value, 0, value.length);
    if (value instanceof SetVal) return arraySlice(value.values, 0, value.values.length);
    if (value instanceof TypedArrayVal) return Array.from({ length: value.length }, (_, i) => readTyped(value, i));
    if (value instanceof JSObject && value.map.has("length")) {
      const len = Math.max(0, Math.min(MAX_ARRAY, toInt32(value.map.get("length"))));
      const out = [];
      for (let i = 0; i < len; i++) out.push(value.map.get(String(i)));
      return out;
    }
    fail("value is not iterable");
  };
  const arraySlice = (arr, start, end) => {
    const a = start === undefined ? 0 : toInt32(start);
    const b = end === undefined ? arr.length : toInt32(end);
    const s = a < 0 ? Math.max(arr.length + a, 0) : Math.min(a, arr.length);
    const e = b < 0 ? Math.max(arr.length + b, 0) : Math.min(b, arr.length);
    const out = [];
    for (let i = s; i < e; i++) out.push(arr[i]);
    checkArrayLength(out);
    return out;
  };

  const makeRegex = (pattern, flags) => {
    const p = checkString(pattern), f = checkString(flags);
    if (p.length > 160 || !/^[dgimsuvy]*$/.test(f)) fail("bad regex");
    if (/\\[1-9]/.test(p)) fail("regex backreferences unsupported");
    // Reject quantified groups that contain alternation or nested repetition:
    // those are the common catastrophic-backtracking shapes.
    for (let i = 0; i < p.length; i++) {
      if (p[i] !== "(" || p[i - 1] === "\\") continue;
      let depth = 1, j = i + 1;
      for (; j < p.length && depth > 0; j++) {
        if (p[j] === "\\") { j++; continue; }
        if (p[j] === "(") depth++;
        else if (p[j] === ")") depth--;
      }
      const after = p.slice(j).match(/^\s*[*+?{]/);
      if (after && /[*+?{|]/.test(p.slice(i + 1, j - 1))) fail("unsafe regex");
    }
    try { return new RegExp(p, f); } catch { return fail("bad regex"); }
  };
  const regexInputCheck = (s) => { if (s.length > MAX_REGEX_INPUT) fail("regex input is too large"); return s; };

  const toJsonable = (value, inArray = false) => {
    if (value === undefined) return inArray ? null : undefined;
    if (value === null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (Array.isArray(value)) return value.map((v) => toJsonable(v, true));
    if (value instanceof JSObject) {
      const out = Object.create(null);
      for (const [k, v] of value.map) {
        const j = toJsonable(v, false);
        if (j !== undefined) out[k] = j;
      }
      return out;
    }
    if (value instanceof TypedArrayVal || value instanceof SetVal) return toJsonable(iterableToList(value), true);
    if (value instanceof ArrayBufferVal) return {};
    fail("cannot stringify value");
  };

  const callNative = (fn, args) => {
    tick();
    return fn(args);
  };
  const callFunction = (callee, args) => {
    if (callee instanceof Native) return callNative(callee.fn, args);
    if (!(callee instanceof Closure)) fail("value is not callable");
    if (state.depth >= MAX_CALL_DEPTH) fail("call depth exceeded");
    state.depth++;
    try {
      const env = new Env(callee.env);
      for (let i = 0; i < callee.params.length; i++) env.define(callee.params[i], args[i]);
      if (callee.expression) return evalExpr(callee.body, env);
      const result = execBlock(callee.body, env);
      return result?.value;
    } finally { state.depth--; }
  };

  const memberKey = (node, env) => node.computed ? evalExpr(node.property, env) : node.property.value;
  const getIndex = (obj, key) => {
    if (obj instanceof JSObject) return obj.map.get(key);
    if (Array.isArray(obj)) {
      if (key === "length") return obj.length;
      if (typeof key === "number" && Number.isInteger(key) && key >= 0 && key < obj.length) return obj[key];
      return undefined;
    }
    if (typeof obj === "string") {
      if (key === "length") return obj.length;
      if (typeof key === "number" && Number.isInteger(key) && key >= 0 && key < obj.length) return obj[key];
      return getStringProp(obj, String(key));
    }
    if (typeof obj === "number" || typeof obj === "boolean") return getPrimitiveProp(obj, String(key));
    if (obj instanceof TypedArrayVal) {
      if (key === "length") return obj.length;
      if (key === "byteLength") return obj.length * obj.kind.bytes;
      if (key === "byteOffset") return obj.byteOffset;
      if (key === "buffer") return obj.buffer;
      if (typeof key === "number" || (typeof key === "string" && /^\d+$/.test(key))) return readTyped(obj, Number(key));
      return getTypedProp(obj, String(key));
    }
    if (obj instanceof ArrayBufferVal) {
      if (key === "byteLength") return obj.bytes.length;
      return undefined;
    }
    if (obj instanceof DataViewVal) {
      if (key === "buffer") return obj.buffer;
      if (key === "byteOffset") return obj.byteOffset;
      if (key === "byteLength") return obj.byteLength;
      return getDataViewProp(obj, String(key));
    }
    if (obj instanceof SetVal) {
      if (key === "size") return obj.values.length;
      return getSetProp(obj, String(key));
    }
    if (obj instanceof Builtin) {
      if (obj.props.has(String(key))) return obj.props.get(String(key));
      return undefined;
    }
    if (obj instanceof Native && obj.props instanceof Map) return obj.props.get(String(key));
    return undefined;
  };

  const nf = (fn) => new Native(fn);

  const getPrimitiveProp = (obj, key) => {
    if (key === "constructor" || key === "__proto__" || key === "prototype") fail("blocked property");
    if (typeof obj === "number") {
      if (key === "toString") return nf((args) => {
        const radix = args.length && args[0] !== undefined ? toInt32(args[0]) : 10;
        if (radix < 2 || radix > 36) fail("bad radix");
        return obj.toString(radix);
      });
      if (key === "toFixed") return nf((args) => {
        const digits = args.length ? toInt32(args[0]) : 0;
        if (digits < 0 || digits > 100) fail("bad digits");
        return obj.toFixed(digits);
      });
      if (key === "toPrecision") return nf((args) => {
        if (!args.length) return String(obj);
        const p = toInt32(args[0]);
        if (p < 1 || p > 100) fail("bad precision");
        return obj.toPrecision(p);
      });
      if (key === "valueOf") return nf(() => obj);
    }
    if (typeof obj === "boolean" && key === "toString") return nf(() => String(obj));
    return undefined;
  };

  const getStringProp = (str, key) => {
    if (BLOCKED_KEYS.has(key)) fail("blocked property");
    const native = (fn) => nf((args) => checkString(fn(args)));
    switch (key) {
      case "toUpperCase": return native(() => str.toUpperCase());
      case "toLowerCase": return native(() => str.toLowerCase());
      case "trim": return native(() => str.trim());
      case "trimStart": return native(() => str.trimStart());
      case "trimEnd": return native(() => str.trimEnd());
      case "charAt": return nf((args) => str.charAt(toInt32(args[0])));
      case "charCodeAt": return nf((args) => { const i = args.length ? toInt32(args[0]) : 0; return i < 0 || i >= str.length ? NaN : str.charCodeAt(i); });
      case "codePointAt": return nf((args) => { const i = args.length ? toInt32(args[0]) : 0; return i < 0 || i >= str.length ? undefined : str.codePointAt(i); });
      case "at": return nf((args) => { let i = toInt32(args[0]); if (i < 0) i += str.length; return i < 0 || i >= str.length ? undefined : str[i]; });
      case "indexOf": return nf((args) => str.indexOf(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : 0));
      case "lastIndexOf": return nf((args) => str.lastIndexOf(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : undefined));
      case "includes": return nf((args) => str.includes(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : 0));
      case "startsWith": return nf((args) => str.startsWith(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : 0));
      case "endsWith": return nf((args) => str.endsWith(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : undefined));
      case "slice": return native((args) => str.slice(args.length ? toInt32(args[0]) : undefined, args.length > 1 ? toInt32(args[1]) : undefined));
      case "substring": return native((args) => str.substring(args.length ? toInt32(args[0]) : undefined, args.length > 1 ? toInt32(args[1]) : undefined));
      case "substr": return native((args) => str.substr(args.length ? toInt32(args[0]) : undefined, args.length > 1 ? toInt32(args[1]) : undefined));
      case "padStart": return native((args) => {
        const len = toInt32(args[0]);
        if (len > MAX_STRING) fail("string too large");
        return str.padStart(len, args.length > 1 ? toStringValue(args[1]) : " ");
      });
      case "padEnd": return native((args) => {
        const len = toInt32(args[0]);
        if (len > MAX_STRING) fail("string too large");
        return str.padEnd(len, args.length > 1 ? toStringValue(args[1]) : " ");
      });
      case "repeat": return native((args) => {
        const n = toInt32(args[0]);
        if (n < 0 || n > 1000 || str.length * n > MAX_STRING) fail("bad repeat");
        return str.repeat(n);
      });
      case "concat": return native((args) => checkString(str + args.map(toStringValue).join("")));
      case "split": return nf((args) => {
        const sep = args[0];
        let out;
        if (sep instanceof RegexVal) {
          regexInputCheck(str);
          out = str.split(makeRegex(sep.pattern, sep.flags));
        } else if (sep === undefined) out = [str];
        else out = str.split(toStringValue(sep));
        if (args.length > 1) out = out.slice(0, Math.max(0, toInt32(args[1])));
        checkArrayLength(out);
        return out;
      });
      case "replace":
      case "replaceAll": return nf((args) => {
        const search = args[0], replacement = args[1];
        const all = key === "replaceAll";
        const substitute = (match, offset, input, captures = []) => {
          if (replacement instanceof Closure || replacement instanceof Native) {
            return toStringValue(callFunction(replacement, [match, ...captures.map((c) => c === undefined ? undefined : String(c)), offset, input]));
          }
          const text = toStringValue(replacement);
          let out = "";
          for (let i = 0; i < text.length; i++) {
            if (text[i] !== "$" || i + 1 >= text.length) { out += text[i]; continue; }
            const next = text[i + 1];
            if (next === "$") { out += "$"; i++; }
            else if (next === "&") { out += match; i++; }
            else if (next === "`") { out += input.slice(0, offset); i++; }
            else if (next === "'") { out += input.slice(offset + match.length); i++; }
            else if (/[0-9]/.test(next)) {
              let digits = next, j = i + 2;
              if (j < text.length && /[0-9]/.test(text[j])) { digits += text[j]; j++; }
              const index = Number(digits);
              if (index > 0 && index <= captures.length) { out += captures[index - 1] ?? ""; i = j - 1; }
              else out += "$";
            } else out += "$";
          }
          return out;
        };
        let out;
        if (search instanceof RegexVal) {
          if (all && !search.flags.includes("g")) fail("replaceAll requires global regex");
          regexInputCheck(str);
          const flags = all && !search.flags.includes("g") ? search.flags + "g" : search.flags;
          let re;
          try { re = makeRegex(search.pattern, flags); } catch { fail("bad replace"); }
          out = str.replace(re, (...args) => {
            const hasGroups = typeof args[args.length - 1] === "object" && args[args.length - 1] !== null;
            const input = hasGroups ? args[args.length - 3] : args[args.length - 1];
            const offset = hasGroups ? args[args.length - 4] : args[args.length - 2];
            const captures = hasGroups ? args.slice(1, -4) : args.slice(1, -2);
            return substitute(String(args[0]), Number(offset), String(input), captures);
          });
        } else {
          const needle = toStringValue(search);
          const idx = str.indexOf(needle);
          if (idx < 0) return str;
          if (!all) out = str.slice(0, idx) + substitute(needle, idx, str) + str.slice(idx + needle.length);
          else {
            out = "";
            let from = 0;
            while (true) {
              const at = str.indexOf(needle, from);
              if (at < 0) { out += str.slice(from); break; }
              out += str.slice(from, at) + substitute(needle, at, str);
              from = at + Math.max(needle.length, 1);
              if (!needle.length) { if (from > str.length) break; out += str[at] ?? ""; from = at + 1; }
            }
          }
        }
        return checkString(out);
      });
      case "toString":
      case "valueOf": return nf(() => str);
      default: return undefined;
    }
  };

  const arrayMethods = (arr) => {
    const method = (name, fn) => [name, nf(fn)];
    return new Map([
      method("map", (args) => {
        const cb = args[0];
        return arrayCheck(arr.map((v, i) => callFunction(cb, [v, i, arr])));
      }),
      method("filter", (args) => {
        const cb = args[0];
        return arrayCheck(arr.filter((v, i) => truthy(callFunction(cb, [v, i, arr]))));
      }),
      method("forEach", (args) => { const cb = args[0]; arr.forEach((v, i) => callFunction(cb, [v, i, arr])); return undefined; }),
      method("reduce", (args) => {
        const cb = args[0];
        let acc, start;
        if (args.length > 1) { acc = args[1]; start = 0; }
        else { if (!arr.length) fail("reduce of empty array"); acc = arr[0]; start = 1; }
        for (let i = start; i < arr.length; i++) acc = callFunction(cb, [acc, arr[i], i, arr]);
        return acc;
      }),
      method("join", (args) => {
        const sep = args.length && args[0] !== undefined ? toStringValue(args[0]) : ",";
        return checkString(arr.map((v) => v === null || v === undefined ? "" : toStringValue(v)).join(sep));
      }),
      method("reverse", () => { arr.reverse(); return arr; }),
      method("sort", (args) => {
        const cmp = args[0];
        const keyed = arr.map((v, i) => ({ v, i }));
        keyed.sort((a, b) => {
          if (cmp !== undefined) {
            const n = toNumber(callFunction(cmp, [a.v, b.v]));
            if (n !== n) return 0;
            if (n !== 0) return n;
            return a.i - b.i;
          }
          const sa = toStringValue(a.v), sb = toStringValue(b.v);
          return sa < sb ? -1 : sa > sb ? 1 : a.i - b.i;
        });
        for (let i = 0; i < arr.length; i++) arr[i] = keyed[i].v;
        return arr;
      }),
      method("slice", (args) => arraySlice(arr, args[0], args[1])),
      method("concat", (args) => {
        const out = arraySlice(arr, 0, arr.length);
        for (const arg of args) {
          if (Array.isArray(arg)) out.push(...arg); else out.push(arg);
          checkArrayLength(out);
        }
        return out;
      }),
      method("includes", (args) => arr.some((v) => sameValueZero(v, args[0]))),
      method("indexOf", (args) => arr.findIndex((v) => sameValueZero(v, args[0]))),
      method("find", (args) => arr.find((v, i) => truthy(callFunction(args[0], [v, i, arr])))),
      method("findIndex", (args) => arr.findIndex((v, i) => truthy(callFunction(args[0], [v, i, arr])))),
      method("some", (args) => arr.some((v, i) => truthy(callFunction(args[0], [v, i, arr])))),
      method("every", (args) => arr.every((v, i) => truthy(callFunction(args[0], [v, i, arr])))),
      method("flat", (args) => {
        const depth = args.length ? toInt32(args[0]) : 1;
        const flatten = (list, d) => list.flatMap((v) => Array.isArray(v) && d > 0 ? flatten(v, d - 1) : [v]);
        return arrayCheck(flatten(arr, Math.max(0, Math.min(depth, 10))));
      }),
      method("flatMap", (args) => {
        const out = [];
        arr.forEach((v, i) => {
          const r = callFunction(args[0], [v, i, arr]);
          if (Array.isArray(r)) out.push(...r); else out.push(r);
          checkArrayLength(out);
        });
        return out;
      }),
      method("push", (args) => { arr.push(...args); checkArrayLength(arr); return arr.length; }),
      method("pop", () => arr.pop()),
      method("shift", () => arr.shift()),
      method("unshift", (args) => { arr.unshift(...args); checkArrayLength(arr); return arr.length; }),
      method("fill", (args) => {
        const start = args.length > 1 ? toInt32(args[1]) : 0;
        const end = args.length > 2 ? toInt32(args[2]) : arr.length;
        for (let i = start; i < end && i < arr.length; i++) arr[i] = args[0];
        return arr;
      }),
      method("toString", () => toStringValue(arr)),
    ]);
  };
  const getArrayProp = (arr, key) => {
    if (BLOCKED_KEYS.has(key)) fail("blocked property");
    if (key === "length") return arr.length;
    if (typeof key === "number" && Number.isInteger(key) && key >= 0 && key < arr.length) return arr[key];
    const methods = arrayMethods(arr);
    return methods.get(key);
  };
  const arrayCheck = (value) => checkArrayLength(value);

  const getTypedProp = (arr, key) => {
    if (BLOCKED_KEYS.has(key)) fail("blocked property");
    const methods = arrayMethods(iterableToList(arr));
    if (methods.has(key)) {
      return nf((args) => {
        const list = iterableToList(arr);
        const fn = arrayMethods(list).get(key);
        const result = callFunction(fn, args);
        return Array.isArray(result) ? result : result;
      });
    }
    return undefined;
  };
  const getSetProp = (set, key) => {
    if (BLOCKED_KEYS.has(key)) fail("blocked property");
    switch (key) {
      case "add": return nf((args) => { const v = args[0]; if (!set.values.some((x) => sameValueZero(x, v))) { checkArrayLength([...set.values, v]); set.values.push(v); } return set; });
      case "delete": return nf((args) => { const i = set.values.findIndex((x) => sameValueZero(x, args[0])); if (i < 0) return false; set.values.splice(i, 1); return true; });
      case "has": return nf((args) => set.values.some((x) => sameValueZero(x, args[0])));
      case "clear": return nf(() => { set.values.length = 0; return undefined; });
      case "values":
      case "keys": return nf(() => arraySlice(set.values, 0, set.values.length));
      case "entries": return nf(() => set.values.map((v) => [v, v]));
      case "forEach": return nf((args) => { for (const v of arraySlice(set.values, 0, set.values.length)) callFunction(args[0], [v, v, set]); return undefined; });
      default: return undefined;
    }
  };

  const dvGet = (view, offset, bytes, little, signed) => {
    if (offset + bytes > view.byteLength) fail("data view out of range");
    const start = view.byteOffset + offset;
    let value = 0;
    for (let i = 0; i < bytes; i++) {
      const idx = little ? start + bytes - 1 - i : start + i;
      value = value * 256 + view.buffer.bytes[idx];
    }
    if (signed && value >= 2 ** (bytes * 8 - 1)) value -= 2 ** (bytes * 8);
    return value;
  };
  const dvSet = (view, offset, bytes, little, value) => {
    if (offset + bytes > view.byteLength) fail("data view out of range");
    let n = Number(value);
    if (!Number.isFinite(n)) n = 0;
    n = Math.trunc(n);
    const mod = 2 ** (bytes * 8);
    n = ((n % mod) + mod) % mod;
    const start = view.byteOffset + offset;
    for (let i = 0; i < bytes; i++) {
      const idx = little ? start + i : start + bytes - 1 - i;
      view.buffer.bytes[idx] = n & 0xff;
      n = Math.floor(n / 256);
    }
  };
  const getDataViewProp = (view, key) => {
    if (BLOCKED_KEYS.has(key)) fail("blocked property");
    const get = (bytes, signed) => nf((args) => dvGet(view, toInt32(args[0]), bytes, truthy(args[1]), signed));
    const set = (bytes) => nf((args) => { dvSet(view, toInt32(args[0]), bytes, truthy(args[2]), args[1]); return undefined; });
    switch (key) {
      case "getUint8": return get(1, false);
      case "getInt8": return get(1, true);
      case "getUint16": return get(2, false);
      case "getInt16": return get(2, true);
      case "getUint32": return nf((args) => dvGet(view, toInt32(args[0]), 4, truthy(args[1]), false));
      case "getInt32": return nf((args) => dvGet(view, toInt32(args[0]), 4, truthy(args[1]), true));
      case "setUint8": return set(1);
      case "setInt8": return set(1);
      case "setUint16": return nf((args) => { dvSet(view, toInt32(args[0]), 2, truthy(args[2]), args[1]); return undefined; });
      case "setInt16": return nf((args) => { dvSet(view, toInt32(args[0]), 2, truthy(args[2]), args[1]); return undefined; });
      case "setUint32": return nf((args) => { dvSet(view, toInt32(args[0]), 4, truthy(args[2]), args[1]); return undefined; });
      case "setInt32": return nf((args) => { dvSet(view, toInt32(args[0]), 4, truthy(args[2]), args[1]); return undefined; });
      default: return undefined;
    }
  };

  const objectGet = (obj, key) => {
    const k = String(key);
    if (BLOCKED_KEYS.has(k)) fail("blocked property");
    return getIndex(obj, typeof key === "string" && obj instanceof JSObject ? key : key);
  };
  const getProp = (obj, key) => {
    if (obj instanceof JSObject) {
      const k = String(key);
      if (obj.map.has(k)) return obj.map.get(k);
      if (BLOCKED_KEYS.has(k)) fail("blocked property");
      return undefined;
    }
    if (Array.isArray(obj)) return getArrayProp(obj, key);
    return getIndex(obj, key);
  };
  const setProp = (obj, key, value) => {
    if (obj instanceof JSObject) { const k = String(key); if (BLOCKED_KEYS.has(k)) fail("blocked property"); obj.map.set(k, value); return; }
    if (Array.isArray(obj)) {
      if (key === "length") fail("setting length unsupported");
      const i = Number(key);
      if (Number.isInteger(i) && i >= 0 && i < MAX_ARRAY) { obj[i] = value; return; }
      fail("bad array assignment");
    }
    if (obj instanceof TypedArrayVal) {
      const i = Number(key);
      if (Number.isInteger(i)) { writeTyped(obj, i, value); return; }
      fail("bad typed array assignment");
    }
    fail("cannot set property");
  };

  const globals = new Env(null);
  globals.define("undefined", undefined, true);
  globals.define("NaN", NaN, true);
  globals.define("Infinity", Infinity, true);
  globals.define("true", true, true);
  globals.define("false", false, true);

  const builtin = (props) => new Builtin(new Map(Object.entries(props)));
  const constructor = (name, construct) => {
    const fn = nf((args) => construct(args));
    fn.construct = construct;
    return fn;
  };

  globals.define("Array", (() => {
    const ctor = nf((args) => args.length === 1 && typeof args[0] === "number" ? new Array(Math.min(Math.max(0, toInt32(args[0])), MAX_ARRAY)).fill(undefined) : arrayCheck(arraySlice(iterableToList(args), 0, 1000)));
    ctor.props = new Map([
      ["from", nf((args) => {
        const items = iterableToList(args[0]);
        const mapFn = args[1];
        const out = items.map((v, i) => mapFn instanceof Closure || mapFn instanceof Native ? callFunction(mapFn, [v, i]) : v);
        return arrayCheck(out);
      })],
      ["isArray", nf((args) => Array.isArray(args[0]))],
      ["of", nf((args) => arrayCheck(args.slice()))],
    ]);
    return ctor;
  })());
  globals.define("Set", constructor("Set", (args) => {
    const values = [];
    if (args.length && args[0] !== undefined && args[0] !== null) {
      for (const v of iterableToList(args[0])) if (!values.some((x) => sameValueZero(x, v))) values.push(v);
    }
    checkArrayLength(values);
    return new SetVal(values);
  }));
  for (const [name, kind] of Object.entries(TYPED)) {
    const ctor = constructor(name, (args) => makeTyped(kind, args[0]));
    ctor.props = new Map([["BYTES_PER_ELEMENT", kind.bytes]]);
    globals.define(name, ctor);
  }
  globals.define("ArrayBuffer", constructor("ArrayBuffer", (args) => {
    const len = Math.max(0, toInt32(args[0]));
    if (len > MAX_ARRAY * 8) fail("buffer too large");
    return new ArrayBufferVal(new Array(len).fill(0));
  }));
  globals.define("DataView", constructor("DataView", (args) => {
    const buffer = toArrayBuffer(args[0]);
    const offset = args.length > 1 ? toInt32(args[1]) : 0;
    const length = args.length > 2 ? toInt32(args[2]) : buffer.bytes.length - offset;
    if (offset < 0 || length < 0 || offset + length > buffer.bytes.length) fail("bad DataView range");
    return new DataViewVal(buffer, offset, length);
  }));
  globals.define("TextEncoder", constructor("TextEncoder", () => builtin({
    encode: nf((args) => {
      const bytes = Array.from(new TextEncoder().encode(toStringValue(args[0])));
      if (bytes.length > MAX_ARRAY) fail("text too large");
      const buffer = new ArrayBufferVal(bytes);
      return new TypedArrayVal(TYPED.Uint8Array, buffer, 0, bytes.length);
    }),
  })));
  globals.define("crypto", builtin({
    subtle: builtin({
      digest: nf((args) => {
        const algo = toStringValue(args[0]).toUpperCase();
        if (algo !== "SHA-256") fail("unsupported digest algorithm");
        const bytes = toBytes(args[1]);
        return new ArrayBufferVal(sha256(bytes));
      }),
    }),
  }));
  globals.define("JSON", builtin({
    stringify: nf((args) => {
      const value = toJsonable(args[0], false);
      if (value === undefined) return undefined;
      const space = args.length > 2 && (typeof args[2] === "number" || typeof args[2] === "string") ? args[2] : undefined;
      const out = JSON.stringify(value, null, typeof space === "number" ? Math.min(10, Math.max(0, toInt32(space))) : typeof space === "string" ? space.slice(0, 10) : undefined);
      return out === undefined ? undefined : checkString(out);
    }),
  }));
  const mathProps = {
    imul: nf((args) => Math.imul(toInt32(args[0]), toInt32(args[1]))),
    floor: nf((args) => Math.floor(toNumber(args[0]))),
    ceil: nf((args) => Math.ceil(toNumber(args[0]))),
    round: nf((args) => Math.round(toNumber(args[0]))),
    trunc: nf((args) => Math.trunc(toNumber(args[0]))),
    abs: nf((args) => Math.abs(toNumber(args[0]))),
    sign: nf((args) => Math.sign(toNumber(args[0]))),
    sqrt: nf((args) => Math.sqrt(toNumber(args[0]))),
    cbrt: nf((args) => Math.cbrt(toNumber(args[0]))),
    pow: nf((args) => Math.pow(toNumber(args[0]), toNumber(args[1]))),
    max: nf((args) => Math.max(...args.map(toNumber))),
    min: nf((args) => Math.min(...args.map(toNumber))),
    log: nf((args) => Math.log(toNumber(args[0]))),
    log2: nf((args) => Math.log2(toNumber(args[0]))),
    log10: nf((args) => Math.log10(toNumber(args[0]))),
    sin: nf((args) => Math.sin(toNumber(args[0]))),
    cos: nf((args) => Math.cos(toNumber(args[0]))),
    tan: nf((args) => Math.tan(toNumber(args[0]))),
    PI: Math.PI,
    E: Math.E,
    LN2: Math.LN2,
    LN10: Math.LN10,
    SQRT2: Math.SQRT2,
  };
  globals.define("Math", builtin(mathProps));
  globals.define("Number", (() => {
    const ctor = nf((args) => args.length ? toNumber(args[0]) : 0);
    ctor.props = new Map([
      ["isInteger", nf((args) => Number.isInteger(args[0]))],
      ["isFinite", nf((args) => Number.isFinite(args[0]))],
      ["isNaN", nf((args) => Number.isNaN(args[0]))],
      ["parseInt", nf((args) => parseInt(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : undefined))],
      ["parseFloat", nf((args) => parseFloat(toStringValue(args[0])))],
    ]);
    return ctor;
  })());
  globals.define("String", (() => {
    const ctor = nf((args) => args.length ? toStringValue(args[0]) : "");
    ctor.props = new Map([
      ["fromCharCode", nf((args) => checkString(String.fromCharCode(...args.map(toInt32))))],
      ["fromCodePoint", nf((args) => checkString(String.fromCodePoint(...args.map(toInt32))))],
    ]);
    return ctor;
  })());
  globals.define("Boolean", nf((args) => truthy(args[0])));
  globals.define("parseInt", nf((args) => parseInt(toStringValue(args[0]), args.length > 1 ? toInt32(args[1]) : undefined)));
  globals.define("parseFloat", nf((args) => parseFloat(toStringValue(args[0]))));
  globals.define("isNaN", nf((args) => Number.isNaN(toNumber(args[0]))));
  globals.define("isFinite", nf((args) => Number.isFinite(toNumber(args[0]))));
  globals.define("atob", nf((args) => checkString(Buffer.from(checkString(toStringValue(args[0])), "base64").toString("binary"))));
  globals.define("btoa", nf((args) => checkString(Buffer.from(checkString(toStringValue(args[0])), "binary").toString("base64"))));

  const evalExpr = (node, env) => {
    tick();
    switch (node.type) {
      case "Literal": return node.value;
      case "Regex": return new RegexVal(node.pattern, node.flags);
      case "Identifier": {
        if (env.has(node.name)) return env.get(node.name);
        if (globals.has(node.name)) return globals.get(node.name);
        if (node.name === "undefined") return undefined;
        return fail(`unknown identifier ${node.name}`);
      }
      case "Array": {
        const out = [];
        for (const el of node.elements) {
          if (el.type === "Spread") out.push(...iterableToList(evalExpr(el.arg, env)));
          else out.push(evalExpr(el, env));
          checkArrayLength(out);
        }
        return out;
      }
      case "Object": {
        const obj = new JSObject();
        for (const prop of node.props) obj.map.set(prop.key, evalExpr(prop.value, env));
        return obj;
      }
      case "Function": return new Closure(node.params, node.body, env, node.expression);
      case "Unary": {
        const v = evalExpr(node.arg, env);
        switch (node.op) {
          case "!": return !truthy(v);
          case "-": return -toNumber(v);
          case "+": return toNumber(v);
          case "~": return ~toInt32(v);
          case "typeof": return v === undefined ? "undefined" : v === null ? "object" : Array.isArray(v) || v instanceof JSObject ? "object" : typeof v === "function" ? "function" : typeof v;
          case "void": return undefined;
          default: fail("bad unary operator");
        }
      }
      case "Await": return evalExpr(node.expr, env);
      case "Binary": {
        if (node.op === "&&") { const l = evalExpr(node.left, env); return truthy(l) ? evalExpr(node.right, env) : l; }
        if (node.op === "||") { const l = evalExpr(node.left, env); return truthy(l) ? l : evalExpr(node.right, env); }
        if (node.op === "??") { const l = evalExpr(node.left, env); return l !== null && l !== undefined ? l : evalExpr(node.right, env); }
        const l = evalExpr(node.left, env), r = evalExpr(node.right, env);
        switch (node.op) {
          case "+": return typeof l === "string" || typeof r === "string" ? checkString(toStringValue(l) + toStringValue(r)) : toNumber(l) + toNumber(r);
          case "-": return toNumber(l) - toNumber(r);
          case "*": return toNumber(l) * toNumber(r);
          case "/": return toNumber(l) / toNumber(r);
          case "%": return toNumber(l) % toNumber(r);
          case "**": return toNumber(l) ** toNumber(r);
          case "&": return toInt32(l) & toInt32(r);
          case "|": return toInt32(l) | toInt32(r);
          case "^": return toInt32(l) ^ toInt32(r);
          case "<<": return toInt32(l) << (toUint32(r) & 31);
          case ">>": return toInt32(l) >> (toUint32(r) & 31);
          case ">>>": return toUint32(l) >>> (toUint32(r) & 31);
          case "==": return l == r;
          case "!=": return l != r;
          case "===": return l === r;
          case "!==": return l !== r;
          case "<": return l < r;
          case ">": return l > r;
          case "<=": return l <= r;
          case ">=": return l >= r;
          case "in": return (r instanceof JSObject && r.map.has(String(l))) || (Array.isArray(r) && typeof l === "number" && l >= 0 && l < r.length);
          case "instanceof": return false;
          default: fail("bad binary operator");
        }
      }
      case "Conditional": return truthy(evalExpr(node.test, env)) ? evalExpr(node.consequent, env) : evalExpr(node.alternate, env);
      case "Sequence": evalExpr(node.left, env); return evalExpr(node.right, env);
      case "Member": {
        const obj = evalExpr(node.object, env);
        const key = memberKey(node, env);
        if (obj === null || obj === undefined) fail("cannot read property");
        if (BLOCKED_KEYS.has(String(key))) fail("blocked property");
        return getProp(obj, key);
      }
      case "Call": {
        const callee = evalExpr(node.callee, env);
        const args = [];
        for (const a of node.args) {
          if (a.type === "Spread") args.push(...iterableToList(evalExpr(a.arg, env)));
          else args.push(evalExpr(a, env));
        }
        return callFunction(callee, args);
      }
      case "New": {
        const callee = evalExpr(node.callee, env);
        if (!(callee instanceof Native) || typeof callee.construct !== "function") fail("not a constructor");
        const args = [];
        for (const a of node.args) {
          if (a.type === "Spread") args.push(...iterableToList(evalExpr(a.arg, env)));
          else args.push(evalExpr(a, env));
        }
        return callee.construct(args);
      }
      case "Assign": {
        const value = evalExpr(node.right, env);
        const current = node.left.type === "Identifier" ? env.get(node.left.name) : getProp(evalExpr(node.left.object, env), memberKey(node.left, env));
        let next = value;
        if (node.op !== "=") {
          const l = current, r = value;
          switch (node.op) {
            case "+=": next = typeof l === "string" || typeof r === "string" ? checkString(toStringValue(l) + toStringValue(r)) : toNumber(l) + toNumber(r); break;
            case "-=": next = toNumber(l) - toNumber(r); break;
            case "*=": next = toNumber(l) * toNumber(r); break;
            case "/=": next = toNumber(l) / toNumber(r); break;
            case "%=": next = toNumber(l) % toNumber(r); break;
            case "**=": next = toNumber(l) ** toNumber(r); break;
            case "<<=": next = toInt32(l) << (toUint32(r) & 31); break;
            case ">>=": next = toInt32(l) >> (toUint32(r) & 31); break;
            case ">>>=": next = toUint32(l) >>> (toUint32(r) & 31); break;
            case "&=": next = toInt32(l) & toInt32(r); break;
            case "|=": next = toInt32(l) | toInt32(r); break;
            case "^=": next = toInt32(l) ^ toInt32(r); break;
            default: fail("bad assignment operator");
          }
        }
        if (node.left.type === "Identifier") env.set(node.left.name, next);
        else setProp(evalExpr(node.left.object, env), memberKey(node.left, env), next);
        return next;
      }
      case "Update": {
        const old = node.arg.type === "Identifier" ? env.get(node.arg.name) : getProp(evalExpr(node.arg.object, env), memberKey(node.arg, env));
        const next = node.op === "++" ? toNumber(old) + 1 : toNumber(old) - 1;
        if (node.arg.type === "Identifier") env.set(node.arg.name, next);
        else setProp(evalExpr(node.arg.object, env), memberKey(node.arg, env), next);
        return node.prefix ? next : toNumber(old);
      }
      default: fail(`unsupported expression ${node.type}`);
    }
  };

  const execBlock = (block, parentEnv) => {
    const env = new Env(parentEnv);
    for (const stmt of block.body) {
      const result = execStmt(stmt, env);
      if (result) return result;
    }
    return null;
  };
  const execStmt = (node, env) => {
    tick();
    switch (node.type) {
      case "Empty": return null;
      case "ExprStatement": evalExpr(node.expr, env); return null;
      case "VarDecl": {
        for (const d of node.decls) {
          const val = d.init === null ? undefined : evalExpr(d.init, env);
          env.define(d.name, val, node.kind === "const");
        }
        return null;
      }
      case "Return": return { type: "return", value: node.expr === null ? undefined : evalExpr(node.expr, env) };
      case "Break": return { type: "break" };
      case "Continue": return { type: "continue" };
      case "Block": return execBlock(node, env);
      case "If":
        if (truthy(evalExpr(node.test, env))) return execStmt(node.consequent, env);
        return node.alternate ? execStmt(node.alternate, env) : null;
      case "For": {
        const loopEnv = new Env(env);
        if (node.init) execStmt(node.init, loopEnv);
        while (!node.test || truthy(evalExpr(node.test, loopEnv))) {
          tick();
          const r = execStmt(node.body, loopEnv);
          if (r?.type === "break") break;
          if (r?.type === "return") return r;
          if (node.update) evalExpr(node.update, loopEnv);
        }
        return null;
      }
      case "While": {
        while (truthy(evalExpr(node.test, env))) {
          tick();
          const r = execStmt(node.body, env);
          if (r?.type === "break") break;
          if (r?.type === "return") return r;
        }
        return null;
      }
      case "FunctionDecl": {
        const closure = new Closure(node.params, node.body, env, false);
        env.define(node.name, closure);
        return null;
      }
      case "ExportDefault": return { type: "export", value: evalExpr(node.expr, env) };
      default: fail(`unsupported statement ${node.type}`);
    }
  };

  let exported = null;
  const globalEnv = new Env(globals);
  for (const stmt of program.body) {
    const result = execStmt(stmt, globalEnv);
    if (result?.type === "export") exported = result.value;
    else if (result?.type === "return") fail("return outside function");
  }
  if (!(exported instanceof JSObject)) fail("challenge did not export an object");
  const id = exported.map.get("id");
  const answer = exported.map.get("answer");
  if (typeof id !== "string" || typeof answer !== "string" || !/^[a-f0-9]{8,128}$/i.test(id) || !/^[a-f0-9]{8,128}$/i.test(answer)) {
    fail("challenge returned an invalid proof");
  }
  return { id, answer };
}
