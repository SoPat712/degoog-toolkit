import { currencySign, parseTipQuery } from "./parse-tip-query.ts";
import { readTipSearch } from "./read-tip-search.ts";
import { readSearchPhrases } from "./search-phrases.ts";
import { pickWhole, readForeignWords } from "./search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "./typed-numbers.ts";

// What both versions of the card share: reading the search and working out its numbers.

// Nobody asks for a tip in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

let inOtherLanguages = () => [];
let isForeign = () => false;
// Words of the phrase files that are English too.
const ENGLISH_WORDS = new Set("tip split bill total percent restaurant dollar dollars usd cad mxn bucks tl fr pro person".split(" "));
const isEnglish = (word) => ENGLISH_WORDS.has(word) || currencySign(word) !== "$";

// A bill can't be shared by one person and a half, and the English parser would take such a number for the amount.
const isSplitWhole = ({ search }) => {
  const ways = search.match(/\bsplit(?: the bill)? (\S+) ways$/)?.[1];
  return !ways || (/^\d+$/.test(ways) && ways >= 1 && ways <= 50);
};

// "20% trinkgeld auf 120 €" is answered as "20% tip on $120", with the sign that was typed.
export function readTip(query, lang) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return null;
  const typed = String(query || "");
  const english = groupsWithPoint(lang) ? withPointDecimals(withoutPointGroups(typed), lang) : typed;
  const asked = pickWhole(typed, english, inOtherLanguages, isForeign, parseTipQuery);
  return asked && { ...parseTipQuery(asked.search), currency: asked.lang ? asked.values.currency || "$" : currencySign(typed) };
}

export async function loadPhrases(ctx) {
  const phrases = await readSearchPhrases(ctx);
  isForeign = await readForeignWords(ctx, { isKnown: isEnglish });
  const readings = withPlainNumbers(readTipSearch(phrases, isForeign));
  inOtherLanguages = (query) => readings(query).filter(isSplitWhole);
}

const within = (value, low, high) => Math.min(Math.max(value, low), high);

/** Not every visitor names a language: "*" asks for any, and the plural rules don't take it. */
export function languageOf(locale) {
  try {
    return Intl.getCanonicalLocales(locale)[0] ?? "en";
  } catch {
    return "en";
  }
}

// What the card starts with. The search may leave out the bill, the tip and the people.
export function startingValues(request, defaultTipPercent) {
  return {
    bill: within(request.bill ?? 50, 0, 1_000_000_000),
    tipPercent: within(request.tipPercent ?? defaultTipPercent, 0, 1_000),
    split: within(request.split ?? 1, 1, 100),
    currency: request.currency,
  };
}
