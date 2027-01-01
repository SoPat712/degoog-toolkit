// Finds the sum or formula in a search and works it out.
import { FUNCTION_NAMES, analyze, finishedPart, formatResult, formulasOf, isIncomplete, withoutPrefix, LONGEST_EXPRESSION } from "./math.client.js";
import { pickSearch, plainNumber, readSearchPhrases } from "./search-phrases.ts";
import { hasPart, wordsOf } from "./search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "./typed-numbers.ts";

let calcEnabled = true;
let readFile = async (name) => "";

const FUNCTION_CALL_RE = new RegExp(`\\b(?:${FUNCTION_NAMES})\\s*\\(`, "i");
const EXPLICIT_CALC_RE =
  /^(?:(?:calc|calculator|calculate|compute)\b|what(?:'s|s|\s+is)\b)\s*(?::|=)?\s*(.*)$/i;
const EXPLICIT_GRAPH_RE = /^(?:graph|plot)\b\s*(?::|=)?\s*(.+)$/i;
const DATE_LIKE_RE = /^\d{1,4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,4}$/;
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

function isCalculation(query) {
  const q = String(query || "").trim();
  if (!q || q.length > LONGEST_EXPRESSION) return false;

  const { expression, explicit, weak, graph } = getIntent(q);
  if (!expression.trim()) return explicit && /^(?:calc|calculator)$/i.test(q);

  try {
    const formulas = formulasOf(expression);
    const isGraph = graph || formulas.length > 1;
    const sums = isGraph ? formulas.map((formula) => formula.expression) : [expression];
    const analyses = sums.map((sum) => analyze(sum));
    if (explicit || graph) return analyses.length > 0;
    return analyses.every((analysis, index) => isObviousExpression(sums[index], analysis));
  } catch {
    // "what is 2+" previews; "what is sin" is a question, not a calculation.
    return (explicit || (weak && /\d\s*[+\-*/^(]/.test(expression))) && isIncomplete(expression);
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
const TYPED_SUM_RE = new RegExp(`(?<!${LETTER})(?:(?:${FUNCTION_NAMES}|pi|ans)(?!${LETTER})|[\\d.,()（）+\\-*/×÷·^²³√=:!%−–\\s]|[xхe](?!${LETTER}))+(?!${LETTER})`, "giu");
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
  return pickSearch(sum, inOtherLanguages, isCalculation);
}

export async function load(ctx) {
  readFile = ctx?.readFile ?? readFile;
  const phrases = await readSearchPhrases(ctx, { words: () => ({ operation: { "+": ["+"] } }) });
  inOtherLanguages = withPlainNumbers(readSums(phrases), { decimals: true });
}

export function configure(settings) {
  calcEnabled = settings?.enabled !== false && settings?.enabled !== "false";
}

export function asksToCalculate(query) {
  return calcEnabled && Boolean(readQuery(query));
}

function answer(expression, sum) {
  const value = sum ? analyze(sum).valueAt() : 0;
  return { expression, result: formatResult(value), ans: Number.isFinite(value) ? value : 0, mustGraph: false };
}

/** What the calculator opens with, or null for something it can't read after all. */
export function calculate(query, context) {
  const { expression: typed, graph } = getIntent(readQuery(query, context?.locale || context?.lang)?.search ?? query);
  const expression = withoutPrefix(typed).trim();
  if (!expression) return answer("");
  try {
    const formulas = formulasOf(typed);
    const analyses = formulas.map((formula) => analyze(formula.expression));
    const mustGraph = graph || analyses.length > 1 || analyses.some(({ hasX }) => hasX);
    return mustGraph ? { expression, result: "", ans: 0, mustGraph } : answer(expression, formulas[0]?.expression || typed);
  } catch {
    if (!isIncomplete(typed)) return null;
  }
  try {
    return answer(expression, finishedPart(typed));
  } catch {
    return answer(expression);
  }
}

// What the card of the old extension system fetches. Goes when that card goes.
const script = (path, file, type) => ({
  method: "get",
  path,
  rateLimit: false,
  handler: async () => new Response(await readFile(file), {
    headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "public, max-age=604800" },
  }),
});

export const cardScripts = [
  script("parser", "vendor/safe-math-parser.cjs", "application/javascript"),
  script("graph-engine", "graph-engine.mjs", "text/javascript"),
];
