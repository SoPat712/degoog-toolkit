// Turns "120 euro zu viert teilen mit 10 prozent trinkgeld" into "10% tip on $120 split 4 ways". People name the bill,
// the percentage and the guests in any order, so each phrase only describes one of these: the word for sharing and the
// guests are cut out of the search, and what is left has to be a question about a tip or a bill.
import { hasPart, wordsOf } from "./search-wording.js";

const MAX_WORDS = 30;
// "geteilt durch 4 personen" is about the longest way to name the guests. Chinese counts characters.
const LONGEST_PART = 5;

// The phrases expect "50 €", not "€50".
// In "120€10%" it already follows its number.
const signsLast = (query) => query.replace(/(?<!\d\s?)((?:R|HK|NT|US|CA|A)?[$€£¥￥₽₴₺₹₩]|S\/|\b(?:CHF|EUR|USD|GBP)\b)\s*(\d+(?:[.,]\d+)*)(?![.,]?\d|\s*(?:%|\p{Sc}))/giu, "$2 $1 ");

// Every run of a few words, short ones first, with the search as it is without them.
function* runs(words) {
  for (let from = 0; from < words.length; from += 1) {
    for (let to = from + 1; to <= Math.min(words.length, from + LONGEST_PART); to += 1) {
      yield [words.slice(from, to).join(""), [...words.slice(0, from), ...words.slice(to)]];
    }
  }
}

// "trinkgeld 2026", but not "2000 mit 10% trinkgeld"
const isYear = (search, values) => !values.currency && !search.includes("%") && /\$(?:19|20)\d\d$/.test(search);

export function readTipSearch(phrases, isForeign) {
  return (query) => {
    const words = wordsOf(signsLast(query));
    if (words.length > MAX_WORDS) return [];
    // The same few words are looked at more than once.
    const known = new Map();
    const read = (some) => {
      const text = (Array.isArray(some) ? some.join("") : some).trim();
      if (!known.has(text)) known.set(text, phrases(text));
      return known.get(text);
    };
    const find = (some, lang, pattern) => read(some).find((reading) => reading.lang === lang && pattern.test(reading.search));
    const says = (lang, pattern) => hasPart(words, read, (part) => part.lang === lang && pattern.test(part.search));

    // Nobody shares by thousands: "entre 4 120 euros" means four people and 120 euros.
    if (/\d \d{3}|\d{4}/.test(query) && hasPart(words, read, ({ search }) => /^divided by \d{4}/.test(search))) return [];

    // "5 euro trinkgeld" may be the tip itself, and "80 euro 18%" a discount.
    const asTip = ({ search, lang, values }) => {
      if (isYear(search, values)) return "";
      if (/^\S+% tip on |^split bill calculator$|^tip calculator$/.test(search)) return search;
      if (/^\S+% on /.test(search)) return says(lang, /^leave$/) && search.replace(" on ", " tip on ");
      if (/^tip \$/.test(search)) return says(lang, /^(?:how much|calculator|the bill|on .*)$/) && search.replace("tip", "tip on");
      return search === "tip" && (words.length < (/\p{Script=Han}/u.test(query) ? 4 : 2) || says(lang, /^calculator$/)) && "tip calculator";
    };
    const tips = (some) => read(some).map((reading) => ({ ...reading, search: asTip(reading) })).filter(({ search }) => search);
    const whole = tips(words);
    if (whole.length || !words.some((word) => isForeign(word))) return whole;

    // Without a number it takes a word such as "rechnung", and so do guests without one ("zu dritt").
    const isMoney = ({ search }) => /^(?:the bill|split|tip)$/.test(search);
    const hasMoneyWord = hasPart(words, read, isMoney, /\p{Script=Han}/u.test(query) ? 2 : 1);
    if (!hasMoneyWord && !/\d/.test(query)) return [];

    const found = [];
    for (const [part, left] of runs(words)) {
      if (!hasMoneyWord && !/\d/.test(part)) continue;
      for (const { search, lang } of read(part)) {
        const [, ways, isPeople] = search.match(/^(?:divided by |on )?(\d+)( people)?$/) || [];
        if (!ways) continue;
        // Without the word for sharing, which may stand anywhere too.
        const shared = [...runs(left)].find(([word]) => find(word, lang, /^split$/));
        const rest = shared ? shared[1] : left;
        const isShared = shared || search.startsWith("divided");
        if (!shared && search.startsWith("on")) continue;
        const tip = tips(rest).find((reading) => reading.lang === lang && / on \$/.test(reading.search)) || (isShared && isPeople && find(rest, lang, /^tip \$/));
        const add = (start, values = {}) => found.push({ search: `${start} split ${ways} ways`, lang, values, ways: Number(ways), isPeople: Boolean(isPeople) });
        if (tip) { add(tip.search.replace("tip $", "tip on $"), tip.values); continue; }
        // "Hotel 100 euro 2 personen" isn't about a bill to share, and "120 durch 4" a sum.
        const bill = find(rest, lang, /^\$/);
        const isBill = says(lang, /^the bill$/);
        if (bill) { if (isShared || isBill) add(bill.search, bill.values); continue; }
        const text = rest.join("");
        const hasAmount = /\d/.test(text);
        const other = find(`${text} ${hasAmount ? "" : "1 "}$`, lang, /^\$(?!(?:19|20)\d\d$)/);
        if (other && hasAmount && (isBill || (isShared && isPeople))) add(other.search);
        else if (other && !hasAmount && isBill && isShared) add("split the bill");
      }
    }
    // In "40 durch 4 teilen" both numbers stand beside a word for sharing: the guests are the fewer.
    found.sort((a, b) => b.isPeople - a.isPeople || a.ways - b.ways);
    return found.slice(0, 1).map(({ search, lang, values }) => ({ search: search.replace("split the bill split", "split the bill"), lang, values }));
  };
}
