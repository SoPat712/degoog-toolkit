// What a typed sum or formula means, for the search and for the card alike.
import { factorial, parseSum } from "./parser.client.js";

const FUNCTIONS = {
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, log: Math.log10, ln: Math.log, abs: Math.abs, exp: Math.exp,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, min: Math.min, max: Math.max, factorial,
};
const toDegrees = (value) => (value * 180) / Math.PI;
const toRadians = (value) => (value * Math.PI) / 180;
const ANGLE_FUNCTIONS = {
  rad: { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan },
  deg: {
    sin: (value) => Math.sin(toRadians(value)),
    cos: (value) => Math.cos(toRadians(value)),
    tan: (value) => Math.tan(toRadians(value)),
    asin: (value) => toDegrees(Math.asin(value)),
    acos: (value) => toDegrees(Math.acos(value)),
    atan: (value) => toDegrees(Math.atan(value)),
  },
};
const MOST_CURVES = 4;
export const LONGEST_EXPRESSION = 220;

export const FUNCTION_NAMES = Object.keys({ ...ANGLE_FUNCTIONS.rad, ...FUNCTIONS }).join("|");
const FUNCTION_SET = new Set(FUNCTION_NAMES.split("|"));
const FUNCTION_NAME_RE = new RegExp(`\\b(?:${FUNCTION_NAMES})\\b`, "gi");
const NAME_AT_END_RE = new RegExp(`(?:^|[^a-zA-Z_])(?:${FUNCTION_NAMES})$`, "i");
const FUNCTION_AT_END_RE = new RegExp(`(?:^|[+\\-*/^(])\\s*(?:${FUNCTION_NAMES})$`, "i");
// "2pi", "3(4+1)" and "(1+2)(3+4)" multiply.
const NUMBER_BEFORE_NAME_RE = new RegExp(
  `(\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)(?=(?:x|pi|ans|e(?![+-]?\\d)|${FUNCTION_NAMES}\\s*\\())`, "gi");
const IMPLIED_PRODUCT_RE = new RegExp(
  "((?:\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)|\\)|!|\\b(?:x|pi|e|ans)\\b)\\s*" +
  `(?=(?:\\b(?:x|pi|e|ans)\\b|\\b(?:${FUNCTION_NAMES})\\s*\\(|\\())`, "gi");
const BARE_FUNCTION_RE = /\b(sqrt|log|ln|sin|cos|tan)\s+(\d+(?:\.\d+)?|pi\b|e\b)/gi;
const KNOWN_CHARS_RE = /^[0-9a-zA-Z_\s,+\-*/^().!%]+$/;
const KNOWN_NAMES = new Set(["x", "pi", "e", "ans", "factorial"]);

export function withoutPrefix(text) {
  return String(text || "")
    .trim()
    .replace(/^y\s*=\s*/i, "")
    .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, "");
}

function normalized(input) {
  let expr = withoutPrefix(input)
    .replace(/\bdivided\s+by\b/gi, "/")
    .replace(/\bmultiplied\s+by\b/gi, "*")
    .replace(/\bto\s+the\s+power\s+of\b/gi, "^")
    .replace(/\bplus\b/gi, "+")
    .replace(/\bminus\b/gi, "-")
    .replace(/\btimes\b/gi, "*")
    .replace(/\s*\bper\s?cent\b/gi, "%")
    .replace(/(\d|\))\s*squared\b/gi, "$1^2")
    .replace(/(\d|\))\s*cubed\b/gi, "$1^3")
    .replace(/\bcube\s+root\s+of\s*(\d+(?:\.\d+)?)/gi, "$1^(1/3)")
    .replace(/(\d|\))\s*factorial\b/gi, "$1!")
    .replace(/\bhalf\s+of\s+(?=[\d(])/gi, "0.5*")
    .replace(/\*\*/g, "^")
    // An angle with its unit does not depend on the calculator's mode.
    .replace(/\b(sin|cos|tan)\s*\(?\s*(\d+(?:\.\d+)?)\s*(?:degrees?\b|deg\b|°)\s*\)?/gi, "$1($2*pi/180)")
    .replace(/\bsquare\s+root\s+of\s*/gi, "\u221a")
    .replace(/\u00d7/g, "*")
    .replace(/\u00f7/g, "/")
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/\u03c0/gi, "pi")
    .replace(/\bans\b/gi, "ans")
    .replace(/\bpi\b/gi, "pi")
    .replace(/\bE\b/g, "e");

  while (/(\d),(\d{3}\b)/.test(expr)) {
    expr = expr.replace(/(\d),(\d{3}\b)/g, "$1$2");
  }

  return applyRelativePercent(expr
    // "12x12" and "12 x 12" multiply. Other panels can show for the same
    // search ("4x4"); the calculator still answers the arithmetic.
    .replace(/(\d)\s*x\s*(?=\d)/gi, "$1 * ")
    .replace(/\u221a\s*\(/g, "sqrt(")
    .replace(/\u221a\s*(\d+(?:\.\d+)?|\b(?:x|pi|e|ans)\b)/gi, "sqrt($1)")
    .replace(FUNCTION_NAME_RE, (name) => name.toLowerCase())
    .replace(BARE_FUNCTION_RE, "$1($2)")
    .replace(/%\s*of\b/gi, "% *"))
    .replace(/(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\b(?:x|pi|e|ans)\b|\))\s*%/gi, "$1/100")
    .replace(NUMBER_BEFORE_NAME_RE, "$1*")
    .replace(IMPLIED_PRODUCT_RE, "$1*")
    .replace(/\s+/g, " ")
    .trim();
}

// Phone and Google semantics: "a - b%" is "a - a*b/100", where a is the whole
// additive left operand inside the same parentheses.
function applyRelativePercent(expr) {
  const re = /([+-])\s*(\d+(?:\.\d+)?)\s*%(?=\s*(?:$|[)+-]))/g;
  let result = expr;
  let match;
  while ((match = re.exec(result))) {
    const left = result.slice(0, match.index);
    let start = left.length;
    let depth = 0;
    while (start > 0) {
      const char = left[start - 1];
      if (char === ")") depth += 1;
      if ((char === "(" || char === ",") && depth === 0) break;
      if (char === "(") depth -= 1;
      start -= 1;
    }
    const operand = left.slice(start).trim();
    // Leave unary signs ("2*-10%") and exponents ("1e-5%") alone.
    if (!operand || /[+\-*/^(,]$/.test(operand) || /\de$/i.test(left)) continue;
    const prefix = left.slice(0, start) + left.slice(start).match(/^\s*/)[0];
    const replacement = `(${operand})*(1${match[1]}${match[2]}/100)`;
    result = prefix + replacement + result.slice(match.index + match[0].length);
    re.lastIndex = prefix.length + replacement.length;
  }
  return result;
}

function hasUnknownNames(text) {
  const names = text.replace(/\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/gi, " ").match(/[a-zA-Z_]+/g) ?? [];
  return names.some((name) => !KNOWN_NAMES.has(name.toLowerCase()) && !FUNCTION_SET.has(name.toLowerCase()));
}

/** Where the brackets that are still open start, or null when one is closed that never opened. */
function openBrackets(text) {
  const open = [];
  for (const [at, char] of [...text].entries()) {
    if (char === "(") open.push(at);
    if (char === ")" && open.pop() === undefined) return null;
  }
  return open;
}

/** Nothing wrong with it so far, like "2 +" and "sqrt(". */
export function isIncomplete(text) {
  const sum = normalized(text);
  if (!KNOWN_CHARS_RE.test(sum) || hasUnknownNames(sum)) return false;
  const compact = sum.replace(/\s+/g, "");
  const open = openBrackets(compact);
  return open !== null && (open.length > 0 || /[+\-*/^.]$/.test(compact) || NAME_AT_END_RE.test(compact));
}

/** The part of an unfinished sum that can be worked out already. */
export function finishedPart(text) {
  let part = normalized(text);
  for (let guard = 0; guard < 20 && part; guard++) {
    const before = part;
    part = part.replace(/[+\-*/^.(]+$/, "").trim().replace(FUNCTION_AT_END_RE, "").trim();
    const open = openBrackets(part);
    if (!open) return "";
    if (open.length) part = part.slice(0, open.at(-1)).trim();
    else if (part === before) break;
  }
  return part;
}

/** Throws when it can't be worked out. `valueAt` takes an x for a formula that has one. */
export function analyze(text, angle = "rad") {
  const sum = normalized(text);
  if (!KNOWN_CHARS_RE.test(sum)) throw new Error("Not a sum");
  const { symbols, evaluate } = parseSum(sum, { ...FUNCTIONS, ...ANGLE_FUNCTIONS[angle] });
  const names = symbols.map((name) => name.toLowerCase());
  if (!names.every((name) => KNOWN_NAMES.has(name))) throw new Error("Not a sum");
  return {
    normalized: sum,
    hasX: names.includes("x"),
    valueAt: (x, ans = 0) => evaluate({ pi: Math.PI, e: Math.E, ans, ...(x !== undefined && { x }) }),
  };
}

/** The formulas in "graph y = sin(x); x^2", each with the name it gets on the graph. */
export function formulasOf(text) {
  const formulas = [""];
  let depth = 0;
  for (const char of String(text || "").trim().replace(/^(?:graph|plot)\b\s*(?::|=)?\s*/i, "")) {
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (/[;\n]/.test(char) && !depth) formulas.push("");
    else formulas[formulas.length - 1] += char;
  }
  return formulas
    .map((formula) => formula.trim().replace(/^y\d*\s*=\s*/i, "").replace(/^f\d*\s*\(\s*x\s*\)\s*=\s*/i, ""))
    .filter(Boolean)
    .slice(0, MOST_CURVES)
    .map((expression, index, { length }) => ({ expression, label: length > 1 ? `y${index + 1}` : "y" }));
}

export function formatResult(value) {
  if (Number.isNaN(value)) return "Not a number";
  if (!Number.isFinite(value)) return String(value);
  const size = Math.abs(value);
  if (size < 1e-14) return "0";
  if (size >= 1e12 || size < 1e-8) return value.toExponential(8).replace(/\.?0+e/, "e");
  return Number(value.toPrecision(12)).toLocaleString("en-US", { maximumFractionDigits: 10 });
}
