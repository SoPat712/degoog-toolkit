// Tells a question in another language from an English search, and an English one that names its target first from the
// rest. Every plugin that calculates with a typed amount has its own identical copy.
import { fold, pickSearch } from "./search-phrases.js";
import { isNumberWord } from "./typed-numbers.js";

const LANGUAGES = ["de", "es", "fr", "it", "pt", "ru", "uk", "zh"];
// No other language here uses these, so one of them makes a search English.
const ENGLISH = new Set(("to into how much many what whats is are the of for from with and worth convert please does " +
  "should would will i my per each cost costs price value between calculator converter").split(" "));
// English words that also stand in a phrase file.
const SHARED = new Set("in on as at do no me was war die man hat mal come sale once more fort date real general now live".split(" "));

const LETTERS_RE = /^[\p{L}\p{M} ]+$/u;
const foldText = (text) => (LETTERS_RE.test(text) ? text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss") : fold(text).text);
// "zurück" is also typed as "zurueck".
const UMLAUTS = { ä: "ae", ö: "oe", ü: "ue" };
const spellings = (text) => (/[äöü]/.test(text) ? [foldText(text), foldText(text.replace(/[äöü]/g, (letter) => UMLAUTS[letter]))] : [foldText(text)]);
const isLetter = (text) => /\p{L}/u.test(text);

// Whether a search is in another language, judged by the words of the phrase files. `words` is the option of
// readSearchPhrases, `isKnown` tells the words the plugin's own English parser reads: it skips the ones it doesn't
// know, and would answer only part of "250 dollars canadiens en euros".
export async function readForeignWords(ctx, { words = () => ({}), isKnown = () => false } = {}) {
  const vocabulary = new Set();
  await Promise.all(LANGUAGES.map(async (lang) => {
    try {
      const rules = JSON.parse(await ctx.readFile(`phrases/${lang}.json`));
      const names = [words(lang), rules.words || {}].flatMap((lists) => Object.values(lists)).flatMap((list) => Object.values(list).flat());
      const wording = Object.values(rules.asks).flat().map((phrase) => phrase.replace(/\{[^}]*\}/g, " ")).filter((phrase) => phrase.trim());
      for (const text of [...names, ...Object.values(rules.groups || {}).flat(), ...(rules.extra || []), ...wording].flatMap(spellings)) {
        for (const word of text.split(" ")) if (word.length > 1 && isLetter(word)) vocabulary.add(word);
      }
    } catch {} // readSearchPhrases has reported it
  }));

  return (query) => {
    if (/^\s*!/.test(query)) return false;
    if (/[\p{Script=Cyrillic}\p{Script=Han}]/u.test(query)) return true;
    const typed = fold(query).text.split(" ").filter(isLetter);
    return !typed.some((word) => ENGLISH.has(word)) && typed.some((word) => isNumberWord(word) || (vocabulary.has(word) && !SHARED.has(word) && !isKnown(word)));
  };
}

// A search in words, with the spaces behind them. Chinese has none, so there it is numbers and single characters.
export const wordsOf = (query) => (/\p{Script=Han}/u.test(query) ? query.match(/\d+(?:[.,]\d+)*|\s+|./gsu) : query.match(/\S+\s*/g)) || [];

// Whether a few words of a search are a phrase of their own, such as "how much": the reader leaves extra words out and
// doesn't tell which.
export function hasPart(words, readings, isPart, longest = 5) {
  return words.some((word, at) => [1, 2, 3, 4, 5].some((count) => count <= longest && at + count <= words.length && readings(words.slice(at, at + count).join("").trim()).some(isPart)));
}

// "Wie viele euro sind 100 dollar" and "eur 100 sind wie viele dollar" are the same words without the extra ones. Both
// fit the phrase "how many {first} for {number} {second}", and a name right behind the number tells whose amount it is.
// "Un livre 10 euros" asks for nothing.
export function amountOf(query, readings) {
  // "5km" and "1'ora" are two words, and "m2" isn't a number.
  const words = wordsOf(query).flatMap((word) => word.match(/^([-+]?\d[\d.,]*)(\D.*)?$/s)?.slice(1).filter(Boolean) || word);
  const at = words.findIndex((word) => /^[-+]?\d/.test(word));
  return (reading) => {
    const [, first, amount, second] = reading.search.match(/^how many (.+) for (\S+) (.+)$/) || [];
    if (!first) return reading;
    const behind = words.slice(at + 1);
    const asks = (part) => hasPart(part, readings, ({ search, lang }) => lang === reading.lang && search === "how much");
    // In any language: "$" and "usd" alone aren't Russian.
    const isAmount = ({ search }) => /^1 (?!.* to )/.test(search);
    const length = [1, 2, 3, 4, 5, 6, 7, 8].find((count) => readings(`1 ${behind.slice(0, count).join("")}`).some(isAmount));
    if (length && !asks(behind.slice(0, length))) return asks(words.slice(0, at)) ? { ...reading, search: `${amount} ${second} to ${first}` } : null;
    return asks(behind) ? { ...reading, search: `${amount} ${first} to ${second}` } : null;
  };
}

// "How many grams in a kilo" and "grams in kilos" are the same words without the extra ones, and ask the opposite. The
// first starts with a question of its own, "how many {unit}", so its amount is the second unit.
export function amountLast(query, readings) {
  const words = wordsOf(query);
  return (reading) => {
    const [, from, to] = (!reading.values.number && reading.search.match(/^1 (\D+) to (\D+)$/)) || [];
    const isAskedFor = ({ search, lang }) => lang === reading.lang && search === `how many ${from}`;
    const isLast = from && words.slice(0, 6).some((word, at) => readings(words.slice(0, at + 1).join("").trim()).some(isAskedFor));
    return isLast ? { ...reading, search: `1 ${to} to ${from}` } : reading;
  };
}

const AMOUNT_FIRST_RE = /^((?:an?|one|half an?|\d[\d.,/ ]*) ?.+?) (?:is|are|equals?|=) how (?:many|much) (.+?)[ ?]*$/i;
const ASKED_LAST_RE = /,? (?:is|are|makes?) how (?:much|many)[ ?]*$/i;
const TARGET_FIRST_RE = /^(?:how (?:much|many) )?in ([\p{L}$€£][\p{L}$€£ .²³°/]*?),? (?:how much )?(?:(?:is|are) )?((?:[$€£¥] ?)?\d.*?)(?:,? (?:is |are )?how (?:much|many).*)?[ ?]*$/iu;

// "in euros 99 dollars" and "one mile is how many km" ask for the other direction than their word order suggests.
function restate(query) {
  const [, amount, unit] = query.match(AMOUNT_FIRST_RE) || [];
  if (amount) return `${amount} to ${unit}`;
  const [, target, typed] = query.match(TARGET_FIRST_RE) || [];
  return target ? `${typed} to ${target}` : query.replace(ASKED_LAST_RE, "");
}

// The search to answer. An English one is `english`, the typed one with its numbers as the page's language writes them;
// one in another language is only answered when a phrase fits all of it.
export function pickWhole(query, english, readings, isForeign, understands) {
  if (isForeign(query)) return readings(query).find(({ search }) => understands(search)) || null;
  const restated = restate(english);
  return pickSearch(restated !== english && understands(restated) ? restated : english, () => readings(query), understands);
}
