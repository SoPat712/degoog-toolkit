import { calendars } from "./vendor/date-holidays/catalog.mjs";
import { matchHoliday } from "./holidays.mjs";
import { compileSearchPhrases, readSearchPhrases } from "./search-phrases.js";

// Whose holidays a search in a language is about, unless another calendar was chosen: "Tag der Arbeit" is the first
// of May, not the US Labor Day. A country further on is asked for the days that the ones before it don't have.
const HOMES = {
  de: ["DE", "AT", "CH"], es: ["ES", "MX", "AR", "CO"], fr: ["FR", "BE", "CA"], it: ["IT"], pt: ["BR", "PT"],
  ru: ["RU"], uk: ["UA"], zh: ["CN", "TW", "HK"],
};
const DEFAULT_CALENDAR = "US";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const COUNTRIES = Object.keys(calendars).filter((id) => /^[A-Z]{2}$/.test(id));

function countryNames(lang) {
  const names = new Intl.DisplayNames([lang], { type: "region", fallback: "none" });
  return { country: Object.fromEntries(COUNTRIES.map((id) => [id, names.of(id)]).filter(([, name]) => name).map(([id, name]) => [id, [name]])) };
}

/** "25.12.2027" -> "december 25 2027". The day comes first, but not in Chinese. "2030" is a year. */
export function plainDate(typed, lang) {
  const text = typed.replace(/\s*[./-]\s*/g, "-").replace(/-$/, "").trim();
  if (/^[1-9]\d{3}$/.test(text)) return text;
  const yearFirst = text.match(/^([1-9]\d{3})-(\d{1,2})-(\d{1,2})$/);
  const parts = yearFirst || text.match(/^(\d{1,2})-(\d{1,2})(?:-(\d{4}|\d{2}))?$/);
  if (!parts) return null;
  let [day, month, year] = yearFirst ? [parts[3], parts[2], parts[1]] : parts.slice(1);
  if (!yearFirst && (month > 12 || (lang === "zh" && !year))) [day, month] = [month, day];
  if (!MONTHS[month - 1] || !(day >= 1 && day <= 31)) return null;
  return `${MONTHS[month - 1]} ${Number(day)}${year ? ` ${year.length === 2 ? `20${year}` : year}` : ""}`;
}

// "17", "17.30" and "17h30" as English writes them.
function plainTime(typed) {
  const [, hour, minute = "00"] = typed.match(/^(\d{1,2})(?:\s?[.:h]?\s?(\d{2}))?$/i) || [];
  return hour && hour <= 24 && minute < 60 ? `${hour % 24}:${minute}` : null;
}

function withTime({ search, values: { time, hour } }) {
  const typed = time ?? hour;
  if (!typed) return search;
  // "Las 5" can be either five o'clock; from 13 on, or with its minutes, it is clear.
  if (hour && hour < 13) return null;
  const plain = plainTime(typed);
  return plain && search.replace(typed, () => plain);
}

const isListed = (name, calendar) => {
  const holiday = matchHoliday(name, calendar);
  return Boolean(holiday && !holiday.fallback && !holiday.unavailable);
};

// Some of a file's asks, with only the lists they use.
function part(file, isWanted) {
  const asks = Object.entries(file.asks).filter(([english]) => isWanted(english));
  const phrases = asks.flatMap(([, typed]) => typed).join(" ");
  const used = (lists = {}) => Object.fromEntries(Object.entries(lists).filter(([name]) => new RegExp(`\\{${name}\\d?[?:}]`).test(phrases)));
  return JSON.stringify({ ...file, groups: used(file.groups), words: used(file.words), asks: Object.fromEntries(asks) });
}
// What a day stands in, and a holiday's name on its own.
const HAS_DAY = /\{(?:date|event|place)\}/;
const isQuestion = (english) => HAS_DAY.test(english) || !/^(?:on|the) |\{country\}/.test(english);
const isDay = (english) => !HAS_DAY.test(english);

/**
 * Reads searches in other languages. A phrase leaves its day open as {date}, or as {event} when only a holiday or a
 * season fits, and the same phrase file reads that day in a second step: "wie viele tage bis weihnachten" is
 * "days until {date}", and "weihnachten" is "christmas". On its own, a day only counts when it is a holiday whose
 * name hardly means anything else; the others start with "on" or "the" in the phrase files.
 */
export async function readLocalSearches(ctx) {
  if (!ctx?.readFile) return () => [];
  // Most servers are only asked in a language or two, so the days of a language, with the names of all countries,
  // stay text until a question in it comes in.
  const dayFiles = new Map();
  const questions = await readSearchPhrases({
    pluginId: ctx.pluginId,
    async readFile(name) {
      const file = JSON.parse(await ctx.readFile(name));
      dayFiles.set(name.slice(-7, -5), part(file, isDay));
      return part(file, isQuestion);
    },
  });
  const days = new Map();
  const readingsOfDay = (typed, lang) => {
    if (!days.has(lang)) {
      const reportSkipped = (_, error) => console.warn(`[${ctx.pluginId || "plugin"}] the days in phrases/${lang}.json were skipped: ${error.message}`);
      days.set(lang, compileSearchPhrases({ [lang]: JSON.parse(dayFiles.get(lang)) }, { words: countryNames, reportSkipped }));
      dayFiles.delete(lang);
    }
    return days.get(lang)(typed);
  };

  // The English day, and whether a phrase file names it or only a calendar does.
  const readDay = (typed, lang, calendar) => {
    const plain = plainDate(typed, lang) || (/[:h]\d{2}$/i.test(typed) && plainTime(typed));
    if (plain) return { day: `on ${plain}` };
    // In Belgium "la fête nationale" isn't the French one, so a calendar someone chose goes by its own names first.
    const own = calendar !== HOMES[lang][0] && [typed, typed.replace(/^\S+\s/, "")].find((name) => isListed(name, calendar));
    if (own) return { day: own };
    const [reading] = readingsOfDay(typed, lang);
    if (reading?.values.plain) return readDay(reading.values.plain, lang, calendar);
    if (reading) return { day: withTime(reading) };
    return isListed(typed, calendar) ? { day: typed, fromCalendar: true } : {};
  };

  const readSearch = (query, reading, setting, dayAlone) => {
    const homes = [...(setting === DEFAULT_CALENDAR ? [] : [setting]), ...HOMES[reading.lang], DEFAULT_CALENDAR];
    const { date, event, place } = reading.values;
    const typed = date ?? event;
    const { day, fromCalendar } = typed || place || dayAlone ? readDay(typed || query, reading.lang, homes[0]) : { day: withTime(reading) };
    if (!day || (!dayAlone && !typed && /^(?:on|the) /.test(day)) || (event && day.startsWith("on "))) return [];
    // "In Brazil" said outright wins over the country a name belongs to.
    const name = day.replace(/ in [A-Z]{2}(?=.* in [A-Z]{2}\b)/, "");
    const plainName = name.replace(/^(?:the|next|last) /, "").replace(/ (?:this|next|last) year$/, "");
    const search = typed ? reading.search.replace(typed, () => name) : name;
    const answer = (calendar, text = search) => ({ search: text.replace(/(?<= in )[A-Z]{2}\b/, (id) => calendars[id] || id), calendar, fromCalendar });
    const listed = homes.find((calendar) => isListed(plainName, calendar));
    if (listed) return [answer(listed)];
    // Summer and the clock change are in no calendar, so a country only says whose they are.
    const country = !matchHoliday(plainName) && search.match(/ in ([A-Z]{2})\b/);
    return country ? [answer(country[1], search.replace(country[0], ""))] : homes.map((calendar) => answer(calendar));
  };

  // A calendar's list has names from many languages, so what it reads comes last.
  const readAll = (query, dayAlone) => {
    const found = questions(query);
    return found.length || !dayAlone ? found : Object.keys(HOMES).flatMap((lang) => readingsOfDay(query, lang));
  };
  return (query, setting, { dayAlone = false } = {}) => readAll(query, dayAlone)
    .flatMap((reading) => readSearch(query, reading, setting, dayAlone))
    .sort((a, b) => Boolean(a.fromCalendar) - Boolean(b.fromCalendar));
}
