import { randomInt as cryptoRandomInt } from "node:crypto";
import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: what the search asks for, and the first result.

let inOtherLanguages = () => [];
// Without a word of another language it is an English search, which the parser below has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:rolls?|flip|throw|balance|random|d\d*|w\d+|w|\d+|online|google|app)(?:[\s?!.,;:-]+|$))+$/i;
const MAX_ABS_NUMBER = 1_000_000_000;
// Nobody asks for a coin or a die in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

const ANSWERS = {
  yes: ["absolutely", "yesDefinitely", "certain", "withoutADoubt", "outlookGood", "mostLikely", "signsPointToYes"],
  no: ["noWay", "maybeNextTime", "dontCountOnIt", "sourcesSayNo", "doubtful", "outlookNotGood", "absolutelyNot"],
};

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

export const asksToDecide = (query) => String(query || "").length <= MAX_QUERY_LENGTH && readQuery(query) !== null;

/** What the card opens on, and the result it lands on by itself. */
export function decide(query) {
  const { mode, dieType = "d6", min = 1, max = 100 } = readQuery(query) || { mode: "coin" };
  const range = normalizeRange(min, max);
  const answer = secureRandomInt(2) === 0 ? "yes" : "no";
  const result = {
    coin: () => (secureRandomInt(2) === 0 ? "heads" : "tails"),
    dice: () => secureRandomInt(dieType === "d20" ? 20 : 6) + 1,
    number: () => range.min + secureRandomInt(range.max - range.min + 1),
    yesno: () => answer,
  }[mode]();
  return { mode, dieType, ...range, result, message: mode === "yesno" ? ANSWERS[answer][secureRandomInt(ANSWERS[answer].length)] : "" };
}

function parseQuery(query) {
  const q = String(query || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.?!]+$/g, "")
    .replace(/^(?:online|google|virtual)\s+|\s+online$/g, "")
    .replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (grouped) => grouped.replaceAll(",", ""));
  if (!q) return null;

  if (
    /^(?:please\s+)?(?:yes\s*or\s*no|decide\s+yes\s+(?:or\s+)?no|answer\s+yes\s+(?:or\s+)?no|yesno|yes-no)(?:\s+please)?$/i.test(q) ||
    /^(?:should i|will i|will it)\b.+\byes\s*or\s*no$/i.test(q)
  ) {
    return { mode: "yesno" };
  }

  if (/^(?:(?:play\s+|ask\s+(?:the\s+)?)?magic\s+(?:8|eight)[\s-]?ball)$/.test(q)) return { mode: "yesno" };

  if (isDiceRoll(q)) {
    return { mode: "dice", dieType: isD20Dice(q) ? "d20" : "d6" };
  }

  const numRangeMatch = q.match(/^(?:please\s+)?(?:(?:pick a number|random number)(?:\s+between)?|number between)\s+(-?\d+)\s*(?:-|to|and)\s*(-?\d+)$/i) ||
                        q.match(/^(?:please\s+)?(-?\d+)\s*(?:-|to|and)\s*(-?\d+)\s+(?:pick a number|random number|number generator)$/i) ||
                        q.match(/^(?:please\s+)?random\s+number\s*(?:from)?\s*(-?\d+)\s*(?:to|and)\s*(-?\d+)$/i);
  if (numRangeMatch) {
    return { mode: "number", min: parseInt(numRangeMatch[1], 10), max: parseInt(numRangeMatch[2], 10) };
  }

  if (/^(?:please\s+)?(?:pick a number|random number(?: generator| picker)?|number (?:generator|picker)|random digit)(?:\s+please)?$/i.test(q)) {
    return { mode: "number", min: 1, max: 100 };
  }

  if (/^(?:please\s+)?(?:coinflip|coin-flip|flipcoin|coin flip|coin flipper|coin toss|flip coin|flip a coin|toss coin|toss a coin|heads or tails|tails or heads)(?:\s+please)?$/i.test(q)) {
    return { mode: "coin" };
  }

  return null;
}

// "zufallszahl zwischen 1 und 50" is answered as "random number between 1 and 50".
export function readQuery(query) {
  const readings = (typed) => {
    if (ALSO_ENGLISH_RX.test(typed.trim())) return [];
    // Chinese has no spaces to tell "随机数1-100" from a list, so the dash is read as the word for "to".
    const ranged = /\p{Script=Han}/u.test(typed) ? typed.replace(/(\d)\s*[-–—~～]\s*(?=\d)/g, "$1到") : typed;
    // The minus of "随机数-5到5" is lost behind a Chinese character, and the range would be a wrong one.
    return inOtherLanguages(ranged).filter(({ values: { number1 = "", number2 } }) =>
      !number2 || !/(?<!\d\s*)[-−]\d/.test(typed) || `${number1}${number2}`.includes("-"));
  };
  return parseQuery(pickSearch(query, readings, parseQuery)?.search);
}

export function normalizeRange(min, max) {
  let normalizedMin = clampInteger(min, 1);
  let normalizedMax = clampInteger(max, 100);
  if (normalizedMin > normalizedMax) {
    [normalizedMin, normalizedMax] = [normalizedMax, normalizedMin];
  }
  return { min: normalizedMin, max: normalizedMax };
}

function clampInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(-MAX_ABS_NUMBER, Math.min(MAX_ABS_NUMBER, parsed));
}

function secureRandomInt(maxExclusive) {
  const limit = Math.floor(maxExclusive);
  if (!Number.isSafeInteger(limit) || limit < 1) return 0;
  return cryptoRandomInt(limit);
}

function isDiceRoll(q) {
  return (
    /^(?:please\s+)?(?:roll\s+)?(?:a\s+)?(?:die|dice)(?:\s+(?:roll|roller|simulator))?$/i.test(q) ||
    /^(?:please\s+)?(?:roll\s+)?(?:a\s+)?d(?:6|20)(?:\s+(?:die|dice))?$/i.test(q) ||
    /^(?:please\s+)?roll\s+(?:a\s+)?(?:6|20)\s*-?\s*sided\s+(?:die|dice)$/i.test(q)
  );
}

function isD20Dice(q) {
  return /\bd20\b/i.test(q) || /\b20\s*-?\s*sided\b/i.test(q);
}
