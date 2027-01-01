import safeMathParserModule from "../vendor/safe-math-parser.cjs";
import { splitGraphExpressions } from "../graph-engine.mjs";
import { pickSearch, plainNumber, readSearchPhrases } from "../search-phrases.ts";
import { hasPart, wordsOf } from "../search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "../typed-numbers.ts";

const safeMathParser = safeMathParserModule?.Parser
  ? safeMathParserModule
  : safeMathParserModule?.default || {};
const Parser = safeMathParser.Parser;

let calcEnabled = true;
let templateHtml = "";
let parserBundle = "";
let graphEngineBundle = "";

const DEFAULT_ANGLE_MODE = "rad";
const MAX_QUERY_LENGTH = 220;
const MATH_FUNCTIONS =
  "sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|log|ln|abs|exp|floor|ceil|round|sign|min|max|factorial";
const MATH_FUNCTION_SET = new Set(MATH_FUNCTIONS.split("|"));
const FUNCTION_CALL_RE = new RegExp(`\\b(?:${MATH_FUNCTIONS})\\s*\\(`, "i");
const FUNCTION_NAME_RE = new RegExp(`\\b(?:${MATH_FUNCTIONS})\\b`, "gi");
const NAME_AT_END_RE = new RegExp(`(?:^|[^a-zA-Z_])(?:${MATH_FUNCTIONS})$`, "i");
const FUNCTION_AT_END_RE = new RegExp(`(?:^|[+\\-*/^(])\\s*(?:${MATH_FUNCTIONS})$`, "i");
// "2pi", "3(4+1)" and "(1+2)(3+4)" multiply.
const NUMBER_BEFORE_NAME_RE = new RegExp(
  `(\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)(?=(?:x|pi|ans|e(?![+-]?\\d)|${MATH_FUNCTIONS}\\s*\\())`,
  "gi",
);
const IMPLIED_PRODUCT_RE = new RegExp(
  "((?:\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)|\\)|!|\\b(?:x|pi|e|ans)\\b)\\s*" +
    `(?=(?:\\b(?:x|pi|e|ans)\\b|\\b(?:${MATH_FUNCTIONS})\\s*\\(|\\())`,
  "gi",
);
const EXPLICIT_CALC_RE =
  /^(?:(?:calc|calculator|calculate|compute)\b|what(?:'s|s|\s+is)\b)\s*(?::|=)?\s*(.*)$/i;
const EXPLICIT_GRAPH_RE = /^(?:graph|plot)\b\s*(?::|=)?\s*(.+)$/i;
const DATE_LIKE_RE = /^\d{1,4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,4}$/;
const BARE_FUNCTION_RE = /\b(sqrt|log|ln|sin|cos|tan)\s+(\d+(?:\.\d+)?|pi\b|e\b)/gi;
const SAFE_CHARS_RE = /^[0-9a-zA-Z_\s,+\-*/^().!%]+$/;
const ALLOWED_SYMBOLS = new Set(["x", "pi", "e", "ans", "factorial"]);

const PARSER_OPTIONS = {
  operators: {
    add: true,
    subtract: true,
    multiply: true,
    divide: true,
    power: true,
    factorial: true,
    remainder: false,
    concatenate: false,
    conditional: false,
    logical: false,
    comparison: false,
    in: false,
    assignment: false,
  },
};

const FALLBACK_TEMPLATE = `
<div class="calc-card" data-calc-root data-initial="{{initial_expr}}" data-result="{{initial_result}}" data-ans="{{ans_value}}" data-angle-mode="${DEFAULT_ANGLE_MODE}" data-graph-mode="{{graph_mode}}">
  <div class="calc-display">
    <input class="calc-expression" data-calc-expression value="{{display_expr}}" aria-label="{{ t:plugin-calculator.expression }}">
    <div class="calc-result" data-calc-result>{{display_result}}</div>
  </div>
</div>`;

function factorial(value) {
  if (!Number.isFinite(value) || value < 0 || Math.floor(value) !== value) {
    return NaN;
  }
  if (value > 170) return Infinity;
  let result = 1;
  for (let i = 2; i <= value; i += 1) result *= i;
  return result;
}

function createParser(angleMode = DEFAULT_ANGLE_MODE) {
  if (!Parser) throw new Error("Calculator parser is unavailable");

  const parser = new Parser(PARSER_OPTIONS);
  const toInputAngle =
    angleMode === "deg" ? (value) => (value * Math.PI) / 180 : (value) => value;
  const fromOutputAngle =
    angleMode === "deg" ? (value) => (value * 180) / Math.PI : (value) => value;

  parser.unaryOps.sin = (value) => Math.sin(toInputAngle(value));
  parser.unaryOps.cos = (value) => Math.cos(toInputAngle(value));
  parser.unaryOps.tan = (value) => Math.tan(toInputAngle(value));
  parser.unaryOps.asin = (value) => fromOutputAngle(Math.asin(value));
  parser.unaryOps.acos = (value) => fromOutputAngle(Math.acos(value));
  parser.unaryOps.atan = (value) => fromOutputAngle(Math.atan(value));
  parser.unaryOps.sinh = Math.sinh;
  parser.unaryOps.cosh = Math.cosh;
  parser.unaryOps.tanh = Math.tanh;
  parser.unaryOps.sqrt = Math.sqrt;
  parser.unaryOps.log = Math.log10;
  parser.unaryOps.ln = Math.log;
  parser.unaryOps.abs = Math.abs;
  parser.unaryOps.exp = Math.exp;
  parser.unaryOps.floor = Math.floor;
  parser.unaryOps.ceil = Math.ceil;
  parser.unaryOps.round = Math.round;
  parser.unaryOps.sign = Math.sign;
  parser.functions.min = Math.min;
  parser.functions.max = Math.max;
  parser.functions.factorial = factorial;

  return parser;
}

function normalizeExpression(input) {
  let expr = String(input || "").trim();

  expr = stripEquationPrefix(expr);
  expr = expr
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

  // "12x12" and "12 x 12" multiply. Other panels can show for the same
  // search ("4x4"); the calculator still answers the arithmetic.
  expr = expr.replace(/(\d)\s*x\s*(?=\d)/gi, "$1 * ");
  expr = expr.replace(/\u221a\s*\(/g, "sqrt(");
  expr = expr.replace(
    /\u221a\s*(\d+(?:\.\d+)?|\b(?:x|pi|e|ans)\b)/gi,
    "sqrt($1)",
  );
  expr = expr.replace(
    FUNCTION_NAME_RE,
    (match) => match.toLowerCase(),
  );
  expr = expr.replace(BARE_FUNCTION_RE, "$1($2)");
  expr = expr.replace(/%\s*of\b/gi, "% *");
  expr = applyRelativePercent(expr);
  expr = expr.replace(
    /(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\b(?:x|pi|e|ans)\b|\))\s*%/gi,
    "$1/100",
  );

  expr = expr.replace(
    NUMBER_BEFORE_NAME_RE,
    "$1*",
  );
  expr = expr.replace(IMPLIED_PRODUCT_RE, "$1*");

  return expr.replace(/\s+/g, " ").trim();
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

function stripEquationPrefix(expr) {
  return String(expr || "")
    .trim()
    .replace(/^y\s*=\s*/i, "")
    .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, "");
}

const WORD_MULTIPLES = [
  [/^how\s+much\s+(?:is|are)\s+/i, "what is "],
  [/\b(?:a|one)\s+third\s+of\s+(?=[\d(])/gi, "1/3*"],
  [/\btwo\s+thirds\s+of\s+(?=[\d(])/gi, "2/3*"],
  [/\b(?:a|one)\s+(?:quarter|fourth)\s+of\s+(?=[\d(])/gi, "1/4*"],
  [/\b(?:a|one)\s+fifth\s+of\s+(?=[\d(])/gi, "1/5*"],
  [/\b(?:a|one)\s+tenth\s+of\s+(?=[\d(])/gi, "1/10*"],
  [/\bthree\s+(?:quarters|fourths)\s+of\s+(?=[\d(])/gi, "3/4*"],
  [/^((?:what(?:'s|s|\s+is)\s+)?)(\d+(?:\.\d+)?)\s*(?:%|percent)\s+off\s+(?:of\s+)?\$?(\d+(?:\.\d+)?)\s*\??$/i, "$1$3*(1-$2/100)"],
  [/(\d)\s+to\s+the\s+(\d{1,2}|second|third|fourth|fifth)(?:st|nd|rd|th)?(?:\s+power)\b/gi,
    (match, base, power) => `${base}^${{ second: 2, third: 3, fourth: 4, fifth: 5 }[power.toLowerCase()] ?? power}`],
  // Only as the whole question: "double 07" and "triple 8" are names in longer text.
  [/^((?:what(?:'s|s|\s+is)\s+)?)(?:double|twice)\s+(\d+(?:\.\d+)?)\s*\??$/i, "$12*$2"],
  [/^((?:what(?:'s|s|\s+is)\s+)?)triple\s+(\d+(?:\.\d+)?)\s*\??$/i, "$13*$2"],
];

const DIGIT_WORDS = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const DIGIT_WORD_RE = new RegExp(`\\b(?:${DIGIT_WORDS.join("|")})\\b`, "gi");
// "three times seven", never "one times square": both sides must be numbers.
const SPOKEN_SUM_RE = new RegExp(
  `^(?:what(?:'s|s|\\s+is)\\s+)?(?:\\d+|${DIGIT_WORDS.join("|")})(?:\\s+(?:plus|minus|times|multiplied\\s+by|divided\\s+by)\\s+(?:\\d+|${DIGIT_WORDS.join("|")}))+\\s*\\??$`, "i");

function digitsForWords(text) {
  if (!SPOKEN_SUM_RE.test(text)) return text;
  return text.replace(DIGIT_WORD_RE, (word) => String(DIGIT_WORDS.indexOf(word.toLowerCase())));
}

function getIntent(query) {
  const q = WORD_MULTIPLES.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    digitsForWords(String(query || "").trim()),
  ).replace(/\s*=\s*$/, "");
  const calcMatch = q.match(EXPLICIT_CALC_RE);
  if (calcMatch) {
    // "what is" is a general question; only calc/compute vouch for any input.
    const weak = /^what/i.test(q);
    return { expression: calcMatch[1], explicit: !weak, weak, graph: false };
  }

  const graphMatch = q.match(EXPLICIT_GRAPH_RE);
  if (graphMatch) {
    return { expression: graphMatch[1], explicit: true, graph: true };
  }

  if (/^(?:y|f\s*\(\s*x\s*\))\s*=/i.test(q)) {
    return { expression: q, explicit: false, graph: true };
  }

  return { expression: q, explicit: false, graph: false };
}

function analyzeExpression(input, angleMode = DEFAULT_ANGLE_MODE) {
  const normalized = normalizeExpression(input);
  if (!normalized || !SAFE_CHARS_RE.test(normalized)) {
    throw new Error("Expression contains unsupported characters");
  }

  const parser = createParser(angleMode);
  const parsed = parser.parse(normalized);
  const symbols =
    typeof parsed.symbols === "function" ? parsed.symbols() : parsed.variables();
  const normalizedSymbols = symbols.map((symbol) => String(symbol).toLowerCase());
  const unknown = normalizedSymbols.filter(
    (symbol) => !ALLOWED_SYMBOLS.has(symbol),
  );

  if (unknown.length) {
    throw new Error(`Unsupported symbol: ${unknown[0]}`);
  }

  return {
    normalized,
    parsed,
    symbols: normalizedSymbols,
    hasX: normalizedSymbols.includes("x"),
  };
}

function getUnknownIdentifiers(normalized) {
  const withoutNumbers = normalized.replace(
    /\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/gi,
    " ",
  );
  const identifiers = withoutNumbers.match(/[a-zA-Z_]+/g) || [];
  return identifiers
    .map((identifier) => identifier.toLowerCase())
    .filter(
      (identifier) =>
        !ALLOWED_SYMBOLS.has(identifier) && !MATH_FUNCTION_SET.has(identifier),
    );
}

function getParenState(expr) {
  const stack = [];
  for (let index = 0; index < expr.length; index += 1) {
    const char = expr[index];
    if (char === "(") stack.push(index);
    if (char === ")") {
      if (!stack.length) return { invalidClose: true, openIndexes: [] };
      stack.pop();
    }
  }

  return { invalidClose: false, openIndexes: stack };
}

function isIncompleteExpression(input) {
  const normalized = normalizeExpression(input);
  if (!normalized || !SAFE_CHARS_RE.test(normalized)) return false;
  if (getUnknownIdentifiers(normalized).length) return false;

  const compact = normalized.replace(/\s+/g, "");
  const parens = getParenState(compact);
  if (parens.invalidClose) return false;

  if (/[+\-*/^.]$/.test(compact)) return true;
  if (/\($/.test(compact)) return true;
  if (parens.openIndexes.length > 0) return true;
  if (NAME_AT_END_RE.test(compact)) {
    return true;
  }

  return false;
}

function trimIncompleteSuffix(expr) {
  let candidate = normalizeExpression(expr);

  for (let guard = 0; guard < 20 && candidate; guard += 1) {
    const before = candidate;
    candidate = candidate.trim();
    candidate = candidate.replace(/[+\-*/^.(]+$/g, "").trim();
    candidate = candidate
      .replace(FUNCTION_AT_END_RE, "")
      .trim();

    const parens = getParenState(candidate);
    if (parens.invalidClose) return "";
    if (parens.openIndexes.length) {
      candidate = candidate
        .slice(0, parens.openIndexes[parens.openIndexes.length - 1])
        .trim();
      continue;
    }

    if (candidate === before) break;
  }

  return candidate;
}

function getIncompletePreview(input) {
  const candidate = trimIncompleteSuffix(input);
  if (!candidate) return null;

  try {
    const evaluated = evaluateExpression(candidate);
    return {
      result: formatResult(evaluated.value),
      ans: Number.isFinite(evaluated.value) ? evaluated.value : 0,
    };
  } catch {
    return null;
  }
}

function evaluateExpression(input, options = {}) {
  const analysis = analyzeExpression(input, options.angleMode);
  if (analysis.hasX && typeof options.x !== "number") {
    throw new Error("Expression requires x");
  }

  const variables = {
    pi: Math.PI,
    e: Math.E,
    ans: Number.isFinite(options.ans) ? options.ans : 0,
  };

  if (typeof options.x === "number") variables.x = options.x;

  const value = analysis.parsed.evaluate(variables);
  return { ...analysis, value };
}

function isObviousExpression(rawExpression, analysis) {
  const original = String(rawExpression || "").trim();
  const normalized = analysis.normalized;

  if (DATE_LIKE_RE.test(original)) return false;
  // A lone number, signed or with a percent sign ("-1", "100%"), has nothing
  // to calculate: the card would only repeat it.
  if (/^[+-]?\s*[\d.,]+\s*(?:%|per\s?cent)?$/i.test(original)) return false;
  if (FUNCTION_CALL_RE.test(original) || FUNCTION_CALL_RE.test(normalized)) return true;
  if (analysis.hasX) {
    return /(?:^|[^a-z])x(?:[^a-z]|$)/i.test(original) &&
      /[+\-*/^()]|\d\s*x|x\s*\^/i.test(normalized);
  }

  return /(?:\d|\bpi\b|\be\b|\bans\b|\)|!)\s*(?:[+\-*/^]|\!)|(?:[+\-*/^])\s*(?:\d|\(|\bpi\b|\be\b|\bans\b)/i.test(
    normalized,
  );
}

function shouldTrigger(query) {
  const q = String(query || "").trim();
  if (!q || q.length > MAX_QUERY_LENGTH) return false;

  const intent = getIntent(q);
  if (!intent.expression.trim()) return intent.explicit && /^(?:calc|calculator)$/i.test(q);

  try {
    const graphSeries = splitGraphExpressions(intent.expression);
    if (intent.graph || graphSeries.length > 1) {
      const analyses = graphSeries.map(({ expression }) =>
        analyzeExpression(expression),
      );
      if (intent.explicit || intent.graph) return analyses.length > 0;
      return analyses.every((analysis, index) =>
        isObviousExpression(graphSeries[index].expression, analysis),
      );
    }
    const analysis = analyzeExpression(intent.expression);
    if (intent.explicit || intent.graph) return true;
    return isObviousExpression(intent.expression, analysis);
  } catch {
    // "what is 2+" previews; "what is sin" is a question, not a calculation.
    if (intent.weak) {
      return /\d\s*[+\-*/^(]/.test(intent.expression) && isIncompleteExpression(intent.expression);
    }
    return intent.explicit && isIncompleteExpression(intent.expression);
  }
}

// In "max(1,500)" the comma separates two numbers.
const COMMA_ARGUMENTS_RE = /\b(?:min|max)\s*\(/i;

// Sums typed the way they are written outside English: "2,5 * 4", "100 : 8", "3 х 4" with a Cyrillic letter.
function plainSum(typed) {
  const text = COMMA_ARGUMENTS_RE.test(typed)
    ? typed
    : typed.replace(/\d(?:[\d.,]*\d)?/g, plainNumber);
  return text
    .replace(/(\d)\s*[хХ]\s*(?=\d)/g, "$1 * ")
    .replace(/(\d|\))\s*:\s*(?=[\d(])/g, "$1 / ")
    .replace(/·/g, "*").replace(/²/g, "^2").replace(/³/g, "^3");
}

// The phrase reader takes brackets and minus signs for punctuation, so a formula comes back without the ones at its ends.
function withEnds(query, formula) {
  const at = query.indexOf(formula);
  const before = query.slice(0, at).match(/(?:(?:-\s*)?\(\s*)*(?:-\s*)?$/)[0];
  const after = query.slice(at + formula.length).match(/^[)\s]*/)[0];
  return `${before}${formula}${after}`.trim();
}

// Not "12:30", nor a phone number ("030-123 456").
const SUM_WITHOUT_WORDS_RE = /^(?!\s*\+)(?!.*(?<![\d.,])0\d)[\d\s.,+\-*/×÷·xхХ^²³()%=√−–]+$/i;

// The sum in "wie viel ist (3+4)*2 denn". Its signs mean nothing to the phrase reader, so another one stands in for it.
const LETTER = "[\\p{Script=Latin}\\p{Script=Cyrillic}]";
const TYPED_SUM_RE = new RegExp(`(?<!${LETTER})(?:(?:${MATH_FUNCTIONS}|pi|ans)(?!${LETTER})|[\\d.,()（）+\\-*/×÷·^²³√=:!%−–\\s]|[xхe](?!${LETTER}))+(?!${LETTER})`, "giu");
const STAND_IN = "1 + 1";
// "heute 12:30" is a time, "die 10-20" a range and "das 1x1" a school subject, but "wie viel ist 12:30" is a sum.
const TIME_OR_RANGE_RE = /^\d+\s*[:/\-–xх]\s*\d+$/i;

function typedSum(query) {
  return (query.match(TYPED_SUM_RE) || []).map((sum) => sum.trim()).filter((sum) => /\d/.test(sum) && /[^\d\s.,]/.test(sum)).sort((a, b) => b.length - a.length)[0];
}

// "wie viel ist 12*7" is answered as "what is 12*7", and "2,5 * 4" as "2.5 * 4".
function readSums(phrases) {
  const readAs = (query, search) => phrases(query).filter((reading) => reading.search === search);
  return (query) => {
    if (!/\p{L}{2}|\p{Script=Han}/u.test(query)) return SUM_WITHOUT_WORDS_RE.test(query) ? [{ search: plainSum(query), lang: "", values: {} }] : [];
    const sum = typedSum(query);
    if (sum) {
      const readings = readAs(query.replace(sum, ` ${STAND_IN} `), STAND_IN);
      const isSum = readings.length && (!TIME_OR_RANGE_RE.test(sum) || hasPart(wordsOf(query.replace(sum, " ").trim()), phrases, ({ search }) => search === "what is"));
      if (isSum) return readings.map((reading) => ({ ...reading, search: `what is ${plainSum(sum)}` }));
    }
    return phrases(query).flatMap((reading) => {
      const { formula } = reading.values;
      if (formula) return [{ ...reading, search: `graph ${plainSum(withEnds(query, formula))}` }];
      // "(5 plus 3) mal 2" would lose its brackets.
      return /[()]/.test(query) ? [] : [reading];
    });
  };
}

let inOtherLanguages = () => [];

function readQuery(query, lang) {
  const typed = String(query || "");
  const sum = COMMA_ARGUMENTS_RE.test(typed)
    ? typed
    : withPointDecimals(groupsWithPoint(lang) ? withoutPointGroups(typed) : typed, lang);
  return pickSearch(sum, inOtherLanguages, shouldTrigger);
}

function formatResult(value) {
  if (typeof value !== "number") return String(value);
  if (Number.isNaN(value)) return "Not a number";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";

  const cleaned = Object.is(value, -0) || Math.abs(value) < 1e-14 ? 0 : value;
  const abs = Math.abs(cleaned);

  if (abs !== 0 && (abs >= 1e12 || abs < 1e-8)) {
    return cleaned.toExponential(8).replace(/\.?0+e/, "e");
  }

  return Number(cleaned.toPrecision(12)).toLocaleString("en-US", {
    maximumFractionDigits: 10,
  });
}

function renderTemplate(values) {
  let html = templateHtml || FALLBACK_TEMPLATE;
  Object.entries(values).forEach(([key, value]) => {
    const display = key === "display_result" && value === "Not a number" ? "{{ t:plugin-calculator.notANumber }}" : key === "display_result" && value === "Infinity" ? "∞" : key === "display_result" && value === "-Infinity" ? "−∞" : value;
    html = html.split(`{{${key}}}`).join(_escAttr(display));
  });
  return html;
}

export const routes = [
  {
    path: "parser",
    method: "get",
    handler: async () =>
      new Response(parserBundle, {
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=604800",
        },
      }),
  },
  {
    path: "graph-engine",
    method: "get",
    handler: async () =>
      new Response(graphEngineBundle, {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=604800",
        },
      }),
  },
];

export const slot = {
  id: "calculator",
  name: "Calculator",
  description:
    "Scientific calculator with keyboard input and interactive multi-function graphing.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["knowledge-panel", "above-results"],
  settingsSchema: [
    {
      key: "enabled",
      label: "Enabled",
      type: "toggle",
      default: "true",
    },
  ],

  async init(ctx) {
    if (ctx?.readFile) {
      templateHtml = await ctx.readFile("template.html");
      parserBundle = await ctx.readFile("vendor/safe-math-parser.cjs");
      graphEngineBundle = await ctx.readFile("graph-engine.mjs");
    } else {
      templateHtml = ctx?.template || templateHtml;
    }
    const phrases = await readSearchPhrases(ctx, { words: () => ({ operation: { "+": ["+"] } }) });
    inOtherLanguages = withPlainNumbers(readSums(phrases), { decimals: true });
  },

  configure(settings) {
    calcEnabled = settings?.enabled !== false && settings?.enabled !== "false";
  },

  trigger(query) {
    return calcEnabled && Boolean(readQuery(query));
  },

  async execute(query, context) {
    const asked = readQuery(query, context?.locale || context?.lang);
    const intent = getIntent(asked?.search ?? query);
    const expression = stripEquationPrefix(intent.expression).trim();

    if (!expression) {
      const html = renderTemplate({
        initial_expr: "",
        display_expr: "",
        initial_result: "0",
        display_result: "0",
        ans_value: "0",
        angle_mode: DEFAULT_ANGLE_MODE,
        graph_mode: "false",
      }, context);

      return { title: "", html };
    }

    try {
      const graphSeries = splitGraphExpressions(intent.expression);
      const analyses = graphSeries.map(({ expression: graphExpression }) =>
        analyzeExpression(graphExpression),
      );
      const graphMode =
        intent.graph ||
        analyses.length > 1 ||
        analyses.some((candidate) => candidate.hasX);
      let result = "";
      let ans = 0;

      if (!graphMode) {
        const evaluated = evaluateExpression(graphSeries[0]?.expression || intent.expression);
        result = formatResult(evaluated.value);
        ans = Number.isFinite(evaluated.value) ? evaluated.value : 0;
      }

      const html = renderTemplate({
        initial_expr: expression,
        display_expr: expression,
        initial_result: result,
        display_result: result,
        ans_value: String(ans),
        angle_mode: DEFAULT_ANGLE_MODE,
        graph_mode: graphMode ? "true" : "false",
      }, context);

      return { title: "", html };
    } catch {
      if (isIncompleteExpression(intent.expression)) {
        const preview = getIncompletePreview(intent.expression);
        const html = renderTemplate({
          initial_expr: expression,
          display_expr: expression,
          initial_result: preview?.result || "0",
          display_result: preview?.result || "0",
          ans_value: String(preview?.ans || 0),
          angle_mode: DEFAULT_ANGLE_MODE,
          graph_mode: "false",
        }, context);

        return { title: "", html };
      }

      return { html: "" };
    }
  },
};

export const slotPlugin = slot;
export default slot;

function _escAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
