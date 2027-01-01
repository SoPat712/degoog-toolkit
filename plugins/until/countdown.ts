import { dayOf, wallTimeOf, writeDate } from "./target.client.js";
import chronoEn from "./vendor/chrono-node/dist/cjs/locales/en/index.js";
import { calendarId, isOfficialHolidayName, matchHoliday, resolveHoliday } from "./holidays.ts";
import { normalizeHolidayName } from "./holiday-names.ts";
import { readLocalSearches } from "./local-searches.ts";
import { parseSeasonTarget } from "./seasons.ts";

// Reads which moment a search asks about, and tells the card what it needs to count to it.

let localSearches = () => [];
const chrono = chronoEn?.casual ? chronoEn : chronoEn.default || chronoEn;
const untilChrono = chrono.casual?.clone ? chrono.casual.clone() : chrono.casual;
const DEFAULT_TOP_UNITS = 2;
const MAX_TOP_UNITS = 4;
const settings = {
  topUnits: DEFAULT_TOP_UNITS,
  holidayCalendar: "US",
};

export const TOP_UNITS_SETTING = {
  key: "topUnits",
  label: "Main answer units",
  type: "select",
  options: ["1", "2", "3", "4"],
  default: String(DEFAULT_TOP_UNITS),
  description: "How many decomposed units to show in the main answer. Default: 2.",
};

const UNIT_ALIASES = new Map(
  [
    ["year", "years"],
    ["years", "years"],
    ["yr", "years"],
    ["yrs", "years"],
    ["month", "months"],
    ["months", "months"],
    ["mo", "months"],
    ["mos", "months"],
    ["week", "weeks"],
    ["weeks", "weeks"],
    ["wk", "weeks"],
    ["wks", "weeks"],
    ["day", "days"],
    ["days", "days"],
    ["d", "days"],
    ["hour", "hours"],
    ["hours", "hours"],
    ["hr", "hours"],
    ["hrs", "hours"],
    ["minute", "minutes"],
    ["minutes", "minutes"],
    ["min", "minutes"],
    ["mins", "minutes"],
    ["second", "seconds"],
    ["seconds", "seconds"],
    ["sec", "seconds"],
    ["secs", "seconds"],
  ].map(([alias, unit]) => [alias, unit]),
);

const UNIT_PATTERN = [
  "years?",
  "yrs?",
  "months?",
  "mos?",
  "weeks?",
  "wks?",
  "days?",
  "hours?",
  "hrs?",
  "minutes?",
  "mins?",
  "seconds?",
  "secs?",
].join("|");
const FULL_UNIT_PATTERN = "years?|months?|weeks?|days?|hours?|minutes?|seconds?";
const MONTHS = new Map([
  ["jan", 0],
  ["january", 0],
  ["feb", 1],
  ["february", 1],
  ["mar", 2],
  ["march", 2],
  ["apr", 3],
  ["april", 3],
  ["may", 4],
  ["jun", 5],
  ["june", 5],
  ["jul", 6],
  ["july", 6],
  ["aug", 7],
  ["august", 7],
  ["sep", 8],
  ["sept", 8],
  ["september", 8],
  ["oct", 9],
  ["october", 9],
  ["nov", 10],
  ["november", 10],
  ["dec", 11],
  ["december", 11],
]);

const MONTH_PATTERN = Array.from(MONTHS.keys())
  .sort((a, b) => b.length - a.length)
  .join("|");
const YEAR_PATTERN = "[1-9]\\d{2,3}";
const RELATION_PATTERN = "until|till|til|to|before|since";
const COMMAND_PREFIX_RX = /^!(?:until|countdown|timeuntil)\b\s*/i;
const EVENT_DATE_TARGET = String.raw`(?<target>.+?)\s+(?:last\s+)?(?:happen|occur|take\s+place|fall(?:\s+on)?|start|begin)(?<qualifier>\s+.+)?`;
const DATE_QUESTION_PATTERNS = [
  { direction: "past", pattern: /^(?:please\s+)?(?:when\s+(?:was|were)|what\s+(?:day|date)\s+(?:was|were))\s+(?<target>.+)$/i },
  { direction: "past", pattern: new RegExp(String.raw`^(?:please\s+)?(?:when|what\s+(?:day|date))\s+did\s+${EVENT_DATE_TARGET}$`, "i") },
  { direction: "past", pattern: new RegExp(`^(?:please\\s+)?(?:how\\s+long|how\\s+many\\s+(?<unit>${UNIT_PATTERN}))\\s+ago\\s+(?:was|were)\\s+(?<target>.+)$`, "i") },
  { direction: "past", pattern: new RegExp(String.raw`^(?:please\s+)?(?:how\s+long|how\s+many\s+(?<unit>${UNIT_PATTERN}))\s+ago\s+did\s+${EVENT_DATE_TARGET}$`, "i") },
  { direction: "future", pattern: /^(?:please\s+)?(?:when(?:['’]?s|\s+is|\s+are|\s+will)|what\s+(?:day|date)\s+(?:is|are|will))\s+(?<target>.+)$/i },
  { direction: "future", pattern: new RegExp(String.raw`^(?:please\s+)?(?:when|what\s+(?:day|date))\s+does\s+${EVENT_DATE_TARGET}$`, "i") },
];
// Major holidays that may be searched by name alone, whatever the configured
// calendar. Any other bare name must be an official English holiday name in the
// configured (or explicitly requested) calendar; "until"/"when is"/"countdown"
// phrasing still reaches the whole worldwide catalog.
const BARE_HOLIDAY_NAMES = new Set([
  "Christmas", "Christmas Day", "Christmas Eve", "Xmas", "New Year", "New Years",
  "New Year's Day", "New Year's Eve", "Easter", "Easter Sunday", "Easter Monday",
  "Good Friday", "Orthodox Easter", "Western Easter", "Palm Sunday", "Ash Wednesday",
  "Mardi Gras", "Pentecost", "Thanksgiving", "Thanksgiving Day", "Halloween",
  "Valentine's Day", "Valentine Day", "Valentines", "St. Patrick's Day",
  "Saint Patrick's Day", "Mother's Day", "Father's Day", "Boxing Day", "Juneteenth",
  "Hanukkah", "Hannukah", "Hanukah", "Chanukah", "Chanukkah", "Passover", "Yom Kippur",
  "Rosh Hashanah", "Rosh Hashana", "Sukkot", "Purim", "First day of Ramadan", "Eid al-Fitr", "Eid ul-Fitr",
  "Eid al-Adha", "Eid ul-Adha", "Diwali", "Deepavali", "Divali", "Holi",
  "Ganesh Chaturthi", "Ganesh Chaturti", "Ganesha Chaturthi", "Vinayaka Chaturthi",
  "Onam", "Raksha Bandhan", "Janmashtami", "Dussehra", "Makar Sankranti", "Vaisakhi",
  "Baisakhi", "Gudi Padwa", "Guru Nanak's Birthday", "Guru Nanak Jayanti", "Gurpurab",
  "Lunar New Year", "Chinese New Year", "Chinese Spring Festival", "Vesak",
  "Buddha Purnima", "Nowruz", "Norooz", "Navroz", "Day of the Dead",
  "Dia de los Muertos", "Día de Muertos", "Cinco de Mayo", "Bastille Day", "Canada Day",
  "Australia Day", "Anzac Day", "Waitangi Day", "Qingming Festival",
].map(normalizeHolidayName));

function isBareHolidayMatch(holiday) {
  if (!holiday?.key) return false;
  if (BARE_HOLIDAY_NAMES.has(holiday.key)) return true;
  if (holiday.fallback || !(holiday.exactCalendar || holiday.requested)) return false;
  return isOfficialHolidayName(holiday.key);
}

// "Wie viele tage bis weihnachten" is answered as "days until christmas", with the calendar that fits the language.
function readQuery(query, options) {
  const own = parseUntilQuery(query, options);
  // The calendars know many foreign names, but "tag der arbeit countdown" isn't about the US Labor Day.
  if (own && !own.target.foreignName) return own;
  for (const { search, calendar } of localSearches(stripCommandPrefix(String(query || "").trim()), settings.holidayCalendar, { dayAlone: options.allowTargetOnly })) {
    const parsed = parseUntilQuery(search, { ...options, calendar });
    // "Countdown 2019" is a film.
    const isOver = /\bcountdown\b/i.test(query) && parsed?.target.date < (options.now || new Date());
    if (parsed && !isOver) return parsed;
  }
  return own;
}

export function parseUntilQuery(input, options = {}) {
  const original = String(input || "").trim();
  if (!original || original.length > 240) return null;

  const q = normalizeQuery(stripCommandPrefix(original));
  if (!q) return null;
  // "5 minute countdown" is a timer, which Stopwatch shows.
  if (!isCommandQuery(original) && /^\d+\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)\s+(?:countdown|timer)$/i.test(q)) return null;
  const now = options.now || new Date();
  const calendar = options.calendar || settings.holidayCalendar;
  const seasonQuestion = q.match(/^(?:please\s+)?(?:when|what\s+(?:day|date))(?:['’]?s)?\s+(?:(is|are|do|does|will|did|was)\s+)?(.+)$/i);
  const seasonDirection = /^(?:did|was)$/i.test(seasonQuestion?.[1] || "") ? "past" : "future";
  const season = seasonQuestion
    ? parseSeasonTarget(seasonQuestion[2], now, seasonDirection, calendar)
    : parseSeasonTarget(q, now, "future", calendar, { bare: true });
  if (season) return { requestedUnit: "auto", target: season, direction: seasonDirection };
  // "Time to fall" and "time to spring" are not about the seasons, nor a "day to night" dress about tonight.
  if (/^(?:time\s+to\s+(?:fall|spring)|day\s+to\s+night)$/i.test(q)) return null;
  for (const { pattern, direction } of DATE_QUESTION_PATTERNS) {
    const match = q.match(pattern);
    if (!match?.groups?.target) continue;
    // Only remove a grammatical suffix, not arbitrary words from an ordinary
    // search. The remaining target must still match a complete date/holiday.
    const target = (match.groups.target + (match.groups.qualifier || ""))
      .replace(/\s+(?:be\s+)?(?:celebrated|observed|held|happening|occurring|taking\s+place|happen|occur|take\s+place|fall(?:\s+on)?|start|begin)(?=\s+(?:in\b|\d{4}\b|(?:this|last|next)\s+year\b)|$)/i, "")
      .replace(/\s+(?:be|last)(?=\s+(?:in\b|\d{4}\b|(?:this|last|next)\s+year\b)|$)/i, "");
    // Short words that some calendar uses as a holiday's name, but that ask
    // about opening times here ("when does school start").
    if (/^(?:the\s+)?(?:school|bank)$/i.test(target)) return null;
    return parseMatch(target, match.groups.unit || "auto", direction, now, calendar);
  }
  // A year makes "black friday 2027" a date search; alone it is about deals.
  if (/^(?:black\s+friday|cyber\s+monday)\s+\d{4}(?:\s+date)?$/i.test(q)) return parseMatch(q, "auto", "future", now, calendar);
  const holiday = matchHoliday(q.replace(/\s+date$/i, ""), calendar);
  if (holiday && isBareHolidayMatch(holiday)) {
    const target = resolveHoliday(holiday, now);
    // A bare name with no year or region is too weak to justify an
    // "unavailable" card; explicit qualifiers still explain missing data.
    if (target.unavailable && holiday.year === null && !holiday.requested) return null;
    return { requestedUnit: "auto", target, direction: "future" };
  }

  const patterns = [
    new RegExp(
      `^(?:please\\s+)?(?:how\\s+many\\s+)?(?<unit>${UNIT_PATTERN})\\s+(?:are\\s+there\\s+)?(?:left\\s+|has\\s+it\\s+been\\s+)?(?<relation>${RELATION_PATTERN})\\s+(?<target>.+)$`,
      "i",
    ),
    new RegExp(
      `^(?:please\\s+)?(?:how\\s+long(?:\\s+has\\s+it\\s+been)?|time|countdown)\\s+(?:left\\s+)?(?<relation>${RELATION_PATTERN})\\s+(?<target>.+)$`,
      "i",
    ),
    new RegExp(
      // "to 2026" and "before 2000" are not countdowns on their own.
      `^(?:please\\s+)?(?<relation>until|till|til|since)\\s+(?<target>.+)$`,
      "i",
    ),
    /^(?:please\s+)?(?<target>.+?)\s+countdown$/i,
  ];

  for (const pattern of patterns) {
    const match = q.match(pattern);
    if (!match?.groups?.target) continue;
    return parseMatch(
      match.groups.target,
      match.groups.unit || "auto",
      directionForRelation(match.groups.relation),
      now, calendar,
    );
  }

  // Without a relation word, only spelled-out units count ("sec 230" is not a countdown).
  const unitFirst = q.match(
    new RegExp(`^(?<unit>${options.allowTargetOnly ? UNIT_PATTERN : FULL_UNIT_PATTERN})\\s+(?<target>.+)$`, "i"),
  );
  if (unitFirst?.groups?.target) {
    return parseMatch(unitFirst.groups.target, unitFirst.groups.unit, "future", now, calendar);
  }

  if (options.allowTargetOnly) return parseMatch(q, "auto", "future", now, calendar);
  return null;
}

export function configureSettings(saved = {}) {
  if (Object.prototype.hasOwnProperty.call(saved, "holidayCalendar")) {
    settings.holidayCalendar = calendarId(saved.holidayCalendar) || "US";
  }
  if (!Object.prototype.hasOwnProperty.call(saved, "topUnits")) return;

  const topUnits = Number(saved.topUnits);
  if (
    Number.isInteger(topUnits) &&
    topUnits >= 1 &&
    topUnits <= MAX_TOP_UNITS
  ) {
    settings.topUnits = topUnits;
  }
}

function parseMatch(targetText, unitText, direction = "future", now = new Date(), calendar = settings.holidayCalendar) {
  const target = parseTargetDate(targetText, now, direction, calendar);
  if (!target) return null;

  return {
    requestedUnit: normalizeUnit(unitText),
    target,
    direction,
  };
}

function stripCommandPrefix(query) {
  return query.replace(COMMAND_PREFIX_RX, "");
}

function isCommandQuery(query) {
  return COMMAND_PREFIX_RX.test(String(query || "").trim());
}

function normalizeQuery(query) {
  return String(query || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[?!.]+$/g, "")
    .trim();
}

function normalizeUnit(unit) {
  if (!unit || unit === "auto" || unit === "time") return "auto";
  return UNIT_ALIASES.get(String(unit).toLowerCase()) || "auto";
}

function directionForRelation(relation) {
  return String(relation || "").toLowerCase() === "since" ? "past" : "future";
}

function parseTargetDate(input, now, direction = "future", calendar = settings.holidayCalendar) {
  const raw = cleanTarget(input);
  if (!raw) return null;
  const season = parseSeasonTarget(raw, now, direction, calendar);
  if (season) return season;
  const holiday = parseHolidayTarget(raw, now, direction, calendar);
  if (holiday) return holiday;

  // Period words run before chrono, which reads "tonight" as a date-only
  // "today" and would count to the midnight that has already passed.
  return (
    parsePeriodBoundaryTarget(raw, now) ||
    parseChronoTarget(raw, now, direction) ||
    parseYearTarget(raw) ||
    parseIsoTarget(raw) ||
    parseMonthNameTarget(raw, now, direction) ||
    parseNumericTarget(raw, now, direction) ||
    parseExplicitDate(raw)
  );
}

function parseHolidayTarget(raw, now, direction, calendar) {
  let text = raw;
  let explicitYear = null;
  const takeRelativeYear = () => {
    const year = text.match(/\s+(?:in\s+)?(this|last|next)\s+year$/i);
    if (!year) return;
    explicitYear = now.getFullYear() + ({ this: 0, last: -1, next: 1 }[year[1].toLowerCase()]);
    text = text.slice(0, year.index);
  };
  takeRelativeYear();
  // Also support "Christmas last year in Canada" without changing the region.
  text = text.replace(/\s+(this|last|next)\s+year(?=\s+in\s+)/i, (_whole, relative) => {
    explicitYear = now.getFullYear() + ({ this: 0, last: -1, next: 1 }[relative.toLowerCase()]);
    return "";
  });
  text = text.replace(/^(?:the\s+)?(last|previous|most\s+recent|next|upcoming)\s+/i, (_whole, occurrence) => {
    direction = /^(?:next|upcoming)$/i.test(occurrence) ? "future" : "past";
    return "";
  });
  text = text.replace(/\s+date$/i, "");
  // Shopping days are counted from Thanksgiving and are in no holiday calendar.
  const shopping = text.match(/^(black\s+friday|cyber\s+monday|(?:the\s+)?day\s+after\s+thanksgiving)(?=$|\s+(?:in\s+)?\d{4}$)/i);
  if (shopping) {
    const days = /^cyber/i.test(shopping[1]) ? 4 : 1;
    const thanksgiving = matchHoliday(text.replace(shopping[1], "thanksgiving"), "US");
    if (!thanksgiving) return null;
    if (explicitYear !== null) thanksgiving.year = explicitYear;
    // Look from as many days back, so the Friday itself still counts as this year's.
    const resolved = resolveHoliday(thanksgiving, new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, now.getHours()), direction);
    if (!resolved) return null;
    const date = new Date(resolved.date);
    date.setDate(date.getDate() + days);
    return { ...resolved, date, holidayName: days === 4 ? "Cyber Monday" : "Black Friday" };
  }
  const holiday = matchHoliday(text, calendar);
  if (!holiday) return null;
  if (explicitYear !== null) {
    if (holiday.year !== null && holiday.year !== explicitYear) return null;
    holiday.year = explicitYear;
  }
  return resolveHoliday(holiday, now, direction);
}

function cleanTarget(input) {
  return String(input || "")
    .trim()
    .replace(/[?!.]+$/g, "")
    .replace(/\bfrom\s+now$/i, "")
    .replace(/^(?:on|the|by)\s+/i, "")
    .replace(/^my\s+birthday,?\s+(?:on\s+)?(?=\S)/i, "")
    .replace(/\b(\d{1,2})(st|nd|rd|th)\b/gi, "$1")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePeriodBoundaryTarget(raw, now) {
  const lower = raw.toLowerCase();

  if (lower === "eod" || lower === "end of day" || lower === "end of today") {
    return {
      date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59),
      precision: "second",
      anchor: "day",
    };
  }
  const partOfDay = lower.match(/^(?:tonight|(?:this\s+)?(?<period>evening|afternoon))$/);
  if (partOfDay) {
    const hour = { evening: 18, afternoon: 12 }[partOfDay.groups.period] ?? 20;
    return {
      date: nextClockTime(now, hour, 0),
      precision: "minute",
      anchor: "clock",
    };
  }

  const match = lower.match(
    /^(?:the\s+)?(?<boundary>start|beginning|end)\s+of\s+(?:(?<shift>this|next|last)\s+)?(?<period>week|month|year)$/i,
  );
  if (!match?.groups) return null;

  const shift = match.groups.shift || "this";
  const period = match.groups.period;
  const isEnd = match.groups.boundary === "end";

  if (period === "week") {
    const mondayOffset = (now.getDay() + 6) % 7;
    const weekShift = shift === "next" ? 7 : shift === "last" ? -7 : 0;
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - mondayOffset + weekShift,
    );
    if (!isEnd) return { date: start, precision: "day" };
    return {
      date: new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + 6,
        23,
        59,
        59,
      ),
      precision: "second",
    };
  }

  if (period === "month") {
    const monthShift = shift === "next" ? 1 : shift === "last" ? -1 : 0;
    const start = new Date(now.getFullYear(), now.getMonth() + monthShift, 1);
    if (!isEnd) return { date: start, precision: "day" };
    return {
      date: new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59),
      precision: "second",
    };
  }

  const yearShift = shift === "next" ? 1 : shift === "last" ? -1 : 0;
  const year = now.getFullYear() + yearShift;
  if (!isEnd) {
    return { date: new Date(year, 0, 1), precision: "day" };
  }
  return {
    date: new Date(year, 11, 31, 23, 59, 59),
    precision: "second",
  };
}

function parseIsoTarget(raw) {
  const match = raw.match(
    /^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})(?:[ t](?<time>.+))?$/i,
  );
  if (!match?.groups) return null;
  if (match.groups.time && !parseTime(match.groups.time)) return null;
  const time = parseTime(match.groups.time || "") || {
    hour: 0,
    minute: 0,
    second: 0,
  };
  return makeDate(
    Number(match.groups.year),
    Number(match.groups.month) - 1,
    Number(match.groups.day),
    time.hour,
    time.minute,
    time.second || 0,
    match.groups.time ? "minute" : "day",
    { explicitYear: true },
  );
}

function parseMonthNameTarget(raw, now, direction) {
  const monthFirst = raw.match(
    new RegExp(
      `^(?<month>${MONTH_PATTERN})\\s+(?<day>\\d{1,2})(?:,?\\s+(?<year>\\d{4}))?(?:\\s+(?:at\\s+)?(?<time>.+))?$`,
      "i",
    ),
  );
  if (monthFirst?.groups) {
    return makeMonthNameDate(monthFirst.groups, now, direction);
  }

  const dayFirst = raw.match(
    new RegExp(
      `^(?<day>\\d{1,2})\\s+(?<month>${MONTH_PATTERN})(?:,?\\s+(?<year>\\d{4}))?(?:\\s+(?:at\\s+)?(?<time>.+))?$`,
      "i",
    ),
  );
  if (dayFirst?.groups) {
    return makeMonthNameDate(dayFirst.groups, now, direction);
  }

  const monthYear = raw.match(
    new RegExp(`^(?<month>${MONTH_PATTERN})\\s+(?<year>\\d{4})$`, "i"),
  );
  if (monthYear?.groups) {
    const month = MONTHS.get(monthYear.groups.month.toLowerCase());
    return makeDate(Number(monthYear.groups.year), month, 1, 0, 0, 0, "month", {
      explicitYear: true,
    });
  }

  return null;
}

function makeMonthNameDate(groups, now, direction) {
  const month = MONTHS.get(groups.month.toLowerCase());
  const day = Number(groups.day);
  if (groups.time && !parseTime(groups.time)) return null;
  const time = parseTime(groups.time || "") || {
    hour: 0,
    minute: 0,
    second: 0,
  };
  const hasExplicitYear = Boolean(groups.year);
  const year = hasExplicitYear
    ? Number(groups.year)
    : occurrenceYear(now, month, day, time.hour, time.minute, direction);

  return makeDate(
    year,
    month,
    day,
    time.hour,
    time.minute,
    time.second || 0,
    groups.time ? "minute" : "day",
    hasExplicitYear ? { explicitYear: true } : { explicitYear: false, roll: "year" },
  );
}

function parseNumericTarget(raw, now, direction) {
  const match = raw.match(
    /^(?<month>\d{1,2})\/(?<day>\d{1,2})(?:\/(?<year>\d{2,4}))?(?:\s+(?:at\s+)?(?<time>.+))?$/i,
  );
  if (!match?.groups) return null;

  const month = Number(match.groups.month) - 1;
  const day = Number(match.groups.day);
  if (match.groups.time && !parseTime(match.groups.time)) return null;
  const time = parseTime(match.groups.time || "") || {
    hour: 0,
    minute: 0,
    second: 0,
  };
  // Looking back, "9/11" is the date in 2001 rather than its last anniversary.
  if (direction === "past" && raw === "9/11") {
    return makeDate(2001, 8, 11, 0, 0, 0, "day", { explicitYear: true });
  }
  const hasExplicitYear = Boolean(match.groups.year);
  const year = hasExplicitYear
    ? normalizeYear(Number(match.groups.year))
    : occurrenceYear(now, month, day, time.hour, time.minute, direction);

  return makeDate(
    year,
    month,
    day,
    time.hour,
    time.minute,
    time.second || 0,
    match.groups.time ? "minute" : "day",
    hasExplicitYear ? { explicitYear: true } : { explicitYear: false, roll: "year" },
  );
}

function parseYearTarget(raw) {
  // Bare numbers need four digits to count as a year.
  const match = raw.match(/^(?<year>[1-9]\d{3})$/);
  if (!match?.groups) return null;
  return makeDate(Number(match.groups.year), 0, 1, 0, 0, 0, "year", {
    explicitYear: true,
  });
}

function parseExplicitDate(raw) {
  if (!new RegExp(`\\b${YEAR_PATTERN}\\b`).test(raw)) {
    return null;
  }

  // Date.parse skips words it does not know, so "to month lease 2026" and "of
  // the year 200" would both come back as dates. Every word has to belong to one.
  if (!isDateOnlyText(raw)) return null;
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) return null;

  return {
    date: new Date(timestamp),
    precision: /\d{1,2}:\d{2}|\b(?:am|pm)\b/i.test(raw)
      ? "minute"
      : "day",
    explicitYear: true,
  };
}

function isDateOnlyText(raw) {
  const words = raw.toLowerCase().match(/\p{L}+/gu) || [];
  const hasMonth = words.some((word) => MONTHS.has(word));
  const numbers = raw.match(/\d+/g) || [];
  return (
    (hasMonth || numbers.length >= 3) &&
    words.every((word) =>
      MONTHS.has(word) ||
      /^(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|at|am|pm|t|z|utc|gmt|[ecmp][sd]t)$/.test(word),
    )
  );
}

function parseChronoTarget(raw, now, direction) {
  if (!untilChrono?.parse) return null;

  const results = untilChrono.parse(raw, now, { forwardDate: direction !== "past" });
  if (!Array.isArray(results) || !results.length) return null;

  const result =
    results.find((item) => isCompleteChronoMatch(item, raw)) || null;
  if (!result) return null;

  const date = result?.start?.date?.();
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return null;

  const hasTime =
    result.start.isCertain?.("hour") ||
    result.start.isCertain?.("minute") ||
    /\b(?:am|pm|noon|midnight|\d{1,2}:\d{2})\b/i.test(raw);

  if (!hasTime) date.setHours(0, 0, 0, 0);

  const certain = (component) => Boolean(result.start.isCertain?.(component));
  const tags = typeof result.start.tags === "function" ? result.start.tags() : new Set();
  const datePinned = ["day", "weekday", "month", "year"].some(certain);
  const target = {
    date,
    precision: hasTime ? "minute" : "day",
    explicitYear: certain("year"),
  };
  if (tags.has("result/relativeDateAndTime") || tags.has("casualReference/now")) {
    // "in 3 hours" is an instant, not a wall-clock time.
    target.instant = true;
  } else if (hasTime && !datePinned) {
    // A bare clock time ("5pm") is the next (or, for "since", last) one.
    target.anchor = "clock";
    if (direction === "past" && date > now) date.setDate(date.getDate() - 1);
  } else if (certain("weekday") && !certain("day")) {
    // chrono picks the nearest weekday; "since monday" means the last one.
    // Looking ahead it keeps today's weekday until noon, so a missed one
    // moves to next week whatever the hour.
    if (direction === "past") while (date > now) date.setDate(date.getDate() - 7);
    else while (date < now) date.setDate(date.getDate() + 7);
    target.roll = "week";
  }
  return adjustAnnualChronoTarget(target, raw, now, direction);
}

function isCompleteChronoMatch(result, raw) {
  const text = String(result?.text || "").trim().toLowerCase();
  const target = String(raw || "").trim().toLowerCase();
  if (!text || !target) return false;
  return text === target;
}

function adjustAnnualChronoTarget(target, raw, now, direction) {
  if (
    !target ||
    target.explicitYear ||
    !isAnnualDateLike(raw) ||
    (direction !== "past" && direction !== "future")
  ) {
    return target;
  }

  target.roll = "year";
  if (direction === "past" && target.date > now) {
    return { ...target, date: findAnnualDate(target.date, now, -1) };
  }
  if (direction === "future" && target.date < now) {
    return { ...target, date: findAnnualDate(target.date, now, 1) };
  }

  return target;
}

function isAnnualDateLike(raw) {
  const lower = String(raw || "").toLowerCase();
  return (
    /\b(?:christmas|halloween|new year'?s?|valentine'?s?|independence day)\b/.test(
      lower,
    ) ||
    new RegExp(`\\b(?:${MONTH_PATTERN})\\b`, "i").test(raw) ||
    /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s|$)/.test(lower)
  );
}

function findAnnualDate(date, now, step) {
  const wantsPast = step < 0;
  let year = date.getFullYear();

  for (let attempts = 0; attempts < 12; attempts += 1) {
    year += step;
    const candidate = cloneDateWithYear(date, year);
    if (!candidate) continue;
    if (wantsPast ? candidate <= now : candidate >= now) {
      return candidate;
    }
  }

  return date;
}

function cloneDateWithYear(date, year) {
  const month = date.getMonth();
  const day = date.getDate();
  const clone = new Date(date.getTime());
  clone.setFullYear(year, month, day);

  if (
    clone.getFullYear() !== year ||
    clone.getMonth() !== month ||
    clone.getDate() !== day
  ) {
    return null;
  }

  return clone;
}

function parseTime(raw) {
  const lower = String(raw || "").trim().toLowerCase();
  if (lower === "noon") return { hour: 12, minute: 0, second: 0 };
  if (lower === "midnight") return { hour: 0, minute: 0, second: 0 };

  const match = String(raw || "")
    .trim()
    .match(/^(?<hour>\d{1,2})(?::(?<minute>\d{2}))?\s*(?<period>am|pm)?$/i);
  if (!match?.groups) return null;

  let hour = Number(match.groups.hour);
  const minute = match.groups.minute ? Number(match.groups.minute) : 0;
  const period = match.groups.period?.toLowerCase();

  if (minute > 59) return null;
  if (period) {
    if (hour < 1 || hour > 12) return null;
    if (period === "pm" && hour !== 12) hour += 12;
    if (period === "am" && hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }

  return { hour, minute, second: 0 };
}

function nextClockTime(now, hour, minute) {
  const date = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
  );
  if (date <= now) {
    date.setDate(date.getDate() + 1);
  }
  return date;
}

function nextOccurrenceYear(now, month, day, hour = 0, minute = 0) {
  const candidate = new Date(now.getFullYear(), month, day, hour, minute);
  return candidate > now ? now.getFullYear() : now.getFullYear() + 1;
}

function previousOccurrenceYear(now, month, day, hour = 0, minute = 0) {
  const candidate = new Date(now.getFullYear(), month, day, hour, minute);
  return candidate <= now ? now.getFullYear() : now.getFullYear() - 1;
}

function occurrenceYear(now, month, day, hour = 0, minute = 0, direction) {
  if (direction === "past") {
    return previousOccurrenceYear(now, month, day, hour, minute);
  }
  return nextOccurrenceYear(now, month, day, hour, minute);
}

function normalizeYear(year) {
  if (year >= 100) return year;
  return year >= 70 ? 1900 + year : 2000 + year;
}

function makeDate(year, month, day, hour, minute, second, precision, meta = {}) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const date = new Date(year, month, day, hour, minute, second || 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }

  return { date, precision, ...meta };
}

function getLanguage(context) {
  // Core passes the request locale as context.locale; older builds used lang.
  const lang = String(context?.locale || context?.lang || "").split("-")[0].toLowerCase();
  return ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].includes(lang) ? lang : "en";
}

// The reader's calendar day can be a day either side of the server's. The query
// is resolved again as of each of those days, so the browser can take the one
// for its own date: "tomorrow", "friday" and Christmas follow the reader's
// calendar, not the server's. Null when every day agrees.
function viewerDayTargets(query, parsed, now, allowTargetOnly) {
  if (parsed.target.instant || parsed.target.anchor) return null;
  const serverWall = wallTimeOf(parsed.target.date);
  const days = {};
  let differs = false;
  for (const shift of [-1, 0, 1]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    // As of the start of that day (its end, looking back), so a same-day
    // occurrence still counts; `roll` moves past it in the browser.
    const asOf = parsed.direction === "past"
      ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999)
      : day;
    const target = readQuery(query, { allowTargetOnly, now: asOf })?.target;
    if (!target?.date || target.unavailable || target.instant || target.anchor) continue;
    const wall = wallTimeOf(target.date);
    differs ||= wall !== serverWall;
    days[dayOf(day)] = wall;
  }
  return differs ? days : null;
}

const NOTES = {
  "Celebrated November 1\u20132; countdown is to the first calendar day. Regional traditions vary.": "noteDayOfDead",
  "Begins at local sunset on this date; countdown is to the calendar day, not an exact sunset time.": "noteSunset",
  "Calendar estimate; local moon sighting can change the date. Countdown is to the calendar day.": "noteMoon",
};

/** What the card needs to know, in plain data. `target` tells when it is wherever the reader is. */
function countdownTo({ target, direction, requestedUnit }, now, lang, days) {
  const ms = target.date.getTime() - now.getTime();
  const isFuture = ms >= 0;
  return {
    holiday: target.holidayName ? `${target.holidayName} · ${target.calendarLabel}` : "",
    note: target.note ? NOTES[target.note] ?? "noteCalendar" : "",
    day: writeDate(target.date, target.precision, lang),
    ms: Math.abs(ms),
    isFuture,
    unit: requestedUnit,
    topUnits: settings.topUnits,
    lang,
    target: {
      at: target.date.getTime(),
      precision: target.precision || "day",
      // A moment like "in 3 hours" is the same everywhere. The others are a day and a time on the reader's own clock.
      ...(!target.instant && { wall: wallTimeOf(target.date), direction: direction || (isFuture ? "future" : "past"), anchor: target.anchor, roll: target.roll, days }),
    },
  };
}

export function asksForCountdown(query) {
  return isCommandQuery(query) || Boolean(readQuery(query, { allowTargetOnly: false }));
}

/** The countdown that was asked for. `{ isUsage }` is a command without a date, `{ unknown }` a holiday without one. */
export function findCountdown(query, context) {
  if (context?.tab && context.tab !== "all") return null;
  const isCommand = isCommandQuery(query);
  const now = new Date();
  const parsed = readQuery(query, { allowTargetOnly: isCommand, now });
  if (!parsed) return isCommand ? { isUsage: true } : null;
  const { target } = parsed;
  if (target.unavailable) return { unknown: `${target.holidayName} · ${target.calendarLabel}` };
  return countdownTo(parsed, now, getLanguage(context), viewerDayTargets(query, parsed, now, isCommand));
}

export async function load(ctx) {
  localSearches = await readLocalSearches(ctx);
}
