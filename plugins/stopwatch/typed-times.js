import { fold, plainNumber } from "./search-phrases.js";

const LANGUAGES = ["de", "es", "fr", "it", "pt", "ru", "uk", "zh"];
const LETTERS = { ru: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, zh: /\p{Script=Han}/u };
const SECONDS = { hours: 3600, minutes: 60, seconds: 1 };
const CLOCK_RX = /(?<![\d:])(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?![\d:])/;

// "fünf" is also typed "fuenf".
const spelled = (word) => word.replace(/ä/gi, "ae").replace(/ö/gi, "oe").replace(/ü/gi, "ue");
const inSeconds = (time) => {
  let total = 0;
  for (const [, amount, unit] of time.matchAll(/([\d.]+) (hours|minutes|seconds)/g)) total += amount * SECONDS[unit];
  return total;
};
const meanings = (list = {}) =>
  new Map(Object.entries(list).flatMap(([meaning, typed]) => typed.flatMap((word) => [word, spelled(word)].map((form) => [fold(form).text, meaning]))));
const oneOf = (words) => [...words.keys()].sort((a, b) => b.length - a.length).map((word) => word.replace(/[/.]/g, "\\$&")).join("|") || "(?!)";

// The lists of a phrase file: "unit" and "count" make "5 Minuten" and "fünf Minuten", "length" has times with a name
// of their own ("halbe Stunde"), "and" may stand between two of them, and "rest" is what "y media" adds.
function compileTimes({ unit, count, length, and, rest }, hasSpaces) {
  const [units, counts, lengths, joins, rests] = [unit, count, length, and, rest].map(meanings);
  const [start, end] = hasSpaces ? ["(?<![\\p{L}\\p{M}\\d.,]|\\/ ?)", "(?![\\p{L}\\p{M}])"] : ["(?<![\\d.,]|\\/ ?)", ""];
  const one = `(?:(${oneOf(lengths)})|(\\d+(?:[.,]\\d+)?|${oneOf(counts)}) ?(${oneOf(units)}))${end}`;
  const plain = one.replace(/\((?!\?)/g, "(?:");
  const join = ` ?(?:(?:${oneOf(joins)}) ?)?`;
  const more = new Map([...counts].filter(([, number]) => number >= 10));
  const last = `(?:${join}(${oneOf(rests)}|[0-5]\\d(?![\\d.,])|${oneOf(more)})${end})?`;
  const whole = new RegExp(`${start}${plain}(?:${join}${plain})*${last}`, "u");
  const each = new RegExp(one, "gu");
  return (text) => {
    const found = whole.exec(text);
    if (!found) return null;
    let seconds = 0;
    let smallest = 0;
    for (const [, named, amount, typedUnit] of found[0].matchAll(each)) {
      const time = named ? lengths.get(named) : `${counts.get(amount) ?? plainNumber(amount)} ${units.get(typedUnit)}`;
      seconds += inSeconds(time);
      smallest = SECONDS[/^\d+ (\w+)$/.exec(time)?.[1]] ?? 0;
    }
    // The number behind the last unit counts the next smaller one: "1 Std 30".
    const rest = found[1] && Number(rests.get(found[1]) ?? more.get(found[1]) ?? found[1]);
    if (rest && smallest < 60) return null;
    return { text: `${text.slice(0, found.index)} TIME ${text.slice(found.index + found[0].length)}`, seconds: seconds + (rest ? rest * smallest / 60 : 0) };
  };
}

// Finds the length of time in a search, so that a phrase only has to say where one stands: with the word TIME.
export async function readTypedTimes(ctx) {
  const readers = [];
  for (const lang of typeof ctx?.readFile === "function" ? LANGUAGES : []) {
    try {
      readers.push([lang, compileTimes(JSON.parse(await ctx.readFile(`phrases/${lang}.json`)).words, lang !== "zh")]);
    } catch { /* a file with a mistake is reported with its phrases */ }
  }
  return (typed) => {
    const clock = CLOCK_RX.exec(typed);
    if (clock) {
      const [hours, minutes, seconds] = clock.slice(1).map((part) => Number(part || 0));
      return [{ langs: LANGUAGES, isClock: true, text: typed.replace(CLOCK_RX, " TIME "), seconds: hours * 3600 + minutes * 60 + seconds }];
    }
    const { text } = fold(typed);
    const found = [];
    for (const [lang, read] of readers) {
      const time = (LETTERS[lang] ?? /[a-z]/).test(text) && read(text);
      if (!time) continue;
      const same = found.find((one) => one.text === time.text && one.seconds === time.seconds);
      if (same) same.langs.push(lang);
      else found.push({ langs: [lang], ...time });
    }
    return found;
  };
}
