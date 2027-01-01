import chronoEn from "../vendor/chrono-node/dist/cjs/locales/en/index.js";
import { calendarId, isOfficialHolidayName, matchHoliday, resolveHoliday } from "../holidays.ts";
import { normalizeHolidayName } from "../holiday-names.ts";
import { readLocalSearches } from "../local-searches.ts";
import { parseSeasonTarget } from "../seasons.ts";

let template = "";
let localSearches = () => [];

const chrono = chronoEn?.casual ? chronoEn : chronoEn.default || chronoEn;
const untilChrono = chrono.casual?.clone ? chrono.casual.clone() : chrono.casual;
const DEFAULT_TOP_UNITS = 2;
const MAX_TOP_UNITS = 4;
const settings = {
  topUnits: DEFAULT_TOP_UNITS,
  holidayCalendar: "US",
};
const TOP_UNITS_SETTING = {
  key: "topUnits",
  label: "Main answer units",
  type: "select",
  options: ["1", "2", "3", "4"],
  default: String(DEFAULT_TOP_UNITS),
  description: "How many decomposed units to show in the main answer. Default: 2.",
};

const FALLBACK_TEMPLATE = `
<div class="until-card {{state_class}}" data-until-card data-until-target="{{target_iso}}" {{target_wall_attrs}} data-until-unit="{{requested_unit}}" data-until-top-units="{{top_units}}" data-compact-label="{{ t:plugin-until.compactMore }}">
  <div class="until-card__panel">
    <div class="until-card__header">
      <span class="until-card__kicker">{{ t:plugin-until.countdownBoard }}</span>
      <span class="until-card__status" data-until-status>{{status_label}}</span>
    </div>
    <div class="until-card__main">
      <div class="until-card__eyebrow">{{eyebrow}}</div>
      <div class="until-card__answer" data-until-answer role="timer">
        {{primary_html}}
      </div>
      <div class="until-card__caption" data-until-caption>{{primary_caption}}</div>
      {{holiday_note}}
    </div>
    <dl class="until-card__details" data-compact-more>
      {{details_html}}
    </dl>
  </div>
</div>`;

const USAGE_HTML = `
<div class="until-card until-card--usage" data-compact="answer">
  <div class="until-card__panel">
    <div class="until-card__header">
      <span class="until-card__kicker">{{ t:plugin-until.countdownBoard }}</span>
      <span class="until-card__status">{{ t:plugin-until.ready }}</span>
    </div>
    <div class="until-card__main">
      <div class="until-card__eyebrow">{{ t:plugin-until.until }}</div>
      <div class="until-card__answer until-card__answer--small">{{ t:plugin-until.tryQuery }}</div>
      <div class="until-card__caption">{{ t:plugin-until.examples }}: years until 3000, days since Christmas, weeks until July 6th, 2033, hours until 5pm</div>
    </div>
  </div>
</div>`;

const UNIT_MS = {
  years: 365.2425 * 24 * 60 * 60 * 1000,
  months: 30.436875 * 24 * 60 * 60 * 1000,
  weeks: 7 * 24 * 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  hours: 60 * 60 * 1000,
  minutes: 60 * 1000,
  seconds: 1000,
};

const DETAIL_UNITS = [
  "years",
  "months",
  "weeks",
  "days",
  "hours",
  "minutes",
  "seconds",
];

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

export const slot = {
  id: "until",
  name: "Until",
  description:
    "Shows countdowns and elapsed time for dates and worldwide holidays, including when is Christmas, when was Ganesh Chaturthi, days since Easter, and hours until 5pm.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema: [TOP_UNITS_SETTING, {
    key: "holidayCalendar", label: "Holiday calendar", type: "text", default: "US",
    description: "Preferred country/region (US, IN, GB, CA, US.NE, etc.). You can also search 'Thanksgiving in Canada'. The chosen calendar is shown on the card. Some regional festivals have limited year coverage.",
  }],

  async init(ctx) {
    template = ctx.template || FALLBACK_TEMPLATE;
    localSearches = await readLocalSearches(ctx);
  },

  configure: configureSettings,

  trigger(query) {
    if (isCommandQuery(query)) return true;
    return Boolean(readQuery(query, { allowTargetOnly: false }));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const isCommand = isCommandQuery(query);
    const now = new Date();
    const parsed = readQuery(query, { allowTargetOnly: isCommand, now });
    if (!parsed) {
      return isCommand
        ? { title: "", html: USAGE_HTML }
        : { title: "", html: "" };
    }
    if (parsed.target.unavailable) {
      return { title: "", html: `<div class="until-card until-card--usage"><div class="until-card__panel"><div class="until-card__eyebrow">${_esc(parsed.target.holidayName)} · ${_esc(parsed.target.calendarLabel)}</div><p class="until-card__caption">{{ t:plugin-until.dateUnavailable }}</p></div></div>` };
    }
    return renderUntil(parsed, now, context, viewerDayTargets(query, parsed, now, isCommand));
  },
};

export const slotPlugin = slot;
export default slot;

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

function configureSettings(saved = {}) {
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

function t(key, _context) {
  return `{{ t:plugin-until.${key} }}`;
}

const pad = (value, size = 2) => String(value).padStart(size, "0");
const wallDay = (date) => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const wallTime = (date) => `${wallDay(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

// The reader's calendar day can be a day either side of the server's. The query
// is resolved again as of each of those days, so the browser can take the one
// for its own date: "tomorrow", "friday" and Christmas follow the reader's
// calendar, not the server's. Returns "" when every day agrees.
function viewerDayTargets(query, parsed, now, allowTargetOnly) {
  if (parsed.target.instant || parsed.target.anchor) return "";
  const serverWall = wallTime(parsed.target.date);
  const entries = [];
  let differs = false;
  for (const shift of [-1, 0, 1]) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    // As of the start of that day (its end, looking back), so a same-day
    // occurrence still counts; data-until-roll moves past it in the browser.
    const asOf = parsed.direction === "past"
      ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999)
      : day;
    const target = readQuery(query, { allowTargetOnly, now: asOf })?.target;
    if (!target?.date || target.unavailable || target.instant || target.anchor) continue;
    const wall = wallTime(target.date);
    differs ||= wall !== serverWall;
    entries.push(`${wallDay(day)}=${wall}`);
  }
  return differs ? entries.join(" ") : "";
}

// Calendar targets travel as wall-clock parts so the browser resolves them in
// the reader's own time zone; the ISO instant is the server-zone fallback.
function wallClockAttrs(target, direction, days = "") {
  if (target.instant) return "";
  const anchor = target.anchor ? ` data-until-anchor="${_esc(target.anchor)}"` : "";
  const perDay = days ? ` data-until-days="${_esc(days)}"` : "";
  const roll = target.roll ? ` data-until-roll="${_esc(target.roll)}"` : "";
  return `data-until-wall="${wallTime(target.date)}" data-until-precision="${_esc(target.precision || "day")}" data-until-direction="${direction}"${anchor}${perDay}${roll}`;
}

function renderUntil(parsed, now, context, days = "") {
  const targetDate = parsed.target.date;
  const diffMs = targetDate.getTime() - now.getTime();
  const absMs = Math.abs(diffMs);
  const primary = formatPrimary(absMs, parsed.requestedUnit, context);
  const targetLabel = formatTargetLabel(targetDate, parsed.target.precision, context);
  const holidayLabel = parsed.target.holidayName
    ? `${parsed.target.holidayName} · ${parsed.target.calendarLabel} · ` : "";
  const future = diffMs >= 0;
  const html = (template || FALLBACK_TEMPLATE)
    .replaceAll("{{t_countdown_board}}", t("countdownBoard", context))
    .replaceAll("{{t_status_label}}", future ? t("approaching", context) : t("arrived", context))
    .split("{{state_class}}")
    .join(future ? "until-card--future" : "until-card--past")
    .split("{{target_iso}}")
    .join(_esc(targetDate.toISOString()))
    .split("{{target_wall_attrs}}")
    .join(wallClockAttrs(parsed.target, parsed.direction || (future ? "future" : "past"), days))
    .split("{{requested_unit}}")
    .join(_esc(parsed.requestedUnit))
    .split("{{top_units}}")
    .join(String(settings.topUnits))
    .split("{{eyebrow}}")
    .join(`${_esc(holidayLabel)}<span data-until-relation>${_esc(future ? t("until", context) : t("since", context))}</span> <span data-until-target-label>${_esc(targetLabel)}</span>`)
    .replaceAll("{{holiday_note}}", parsed.target.note ? `<div class="until-card__caption until-card__holiday-note">${t(({"Celebrated November 1\u20132; countdown is to the first calendar day. Regional traditions vary.":"noteDayOfDead","Begins at local sunset on this date; countdown is to the calendar day, not an exact sunset time.":"noteSunset","Calendar estimate; local moon sighting can change the date. Countdown is to the calendar day.":"noteMoon","Calendar date; local observances may differ.":"noteCalendar"})[parsed.target.note] || "noteCalendar", context)}</div>` : "")
    .split("{{status_label}}")
    .join(_esc(future ? t("approaching", context) : t("arrived", context)))
    .split("{{primary_html}}")
    .join(primary.html)
    .split("{{primary_caption}}")
    .join(_esc(future ? t("fromNow", context) : t("ago", context)))
    .split("{{details_html}}")
    .join(renderDetails(absMs, context));

  return { title: "", html };
}

function formatPrimary(absMs, requestedUnit, context) {
  const parts = decomposeDuration(absMs, requestedUnit, settings.topUnits);
  return { html: renderPrimaryHtml(parts, context) };
}

function getUnitTranslation(unit, value, context) {
  const singular = unit.endsWith("s") ? unit.slice(0, -1) : unit;
  return new Intl.NumberFormat(getLanguage(context), { style: "unit", unit: singular, unitDisplay: "long" })
    .formatToParts(value).filter((part) => part.type === "unit").map((part) => part.value).join("");
}

function renderPrimaryHtml(parts, context) {
  if (!parts.length) {
    return `<span class="until-card__now">${_esc(t("rightNow", context))}</span>`;
  }

  return parts
    .map((part, index) => {
      const level = Math.min(index, MAX_TOP_UNITS - 1);
      const displayValue = formatWhole(part.value, context);
      const safe = _esc(displayValue);
      return `<span class="until-card__part until-card__part--${level}">
        <span class="until-card__flap" data-until-part data-until-unit="${_esc(part.unit)}" data-until-value="${_esc(String(part.value))}" data-until-display="${safe}">
          <span class="until-card__flap-sizer" aria-hidden="true">${safe}</span>
          <span class="until-card__flap-card until-card__flap-card--upper"><span class="until-card__flap-text" data-until-upper>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--lower" aria-hidden="true"><span class="until-card__flap-text" data-until-lower>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--flip-upper" aria-hidden="true"><span class="until-card__flap-text" data-until-flip-upper>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--flip-lower" aria-hidden="true"><span class="until-card__flap-text" data-until-flip-lower>${safe}</span></span>
        </span>
        <span class="until-card__part-unit">${_esc(getUnitTranslation(part.unit, part.value, context))}</span>
      </span>`;
    })
    .join("");
}

function decomposeDuration(absMs, requestedUnit, count) {
  if (absMs < 1000) return [];

  const startIndex =
    requestedUnit && requestedUnit !== "auto"
      ? DETAIL_UNITS.indexOf(requestedUnit)
      : findAutoStartIndex(absMs);
  if (startIndex < 0) return [];

  const unitCount = Math.max(
    1,
    Math.min(
      Number(count) || DEFAULT_TOP_UNITS,
      DETAIL_UNITS.length - startIndex,
    ),
  );
  const units = DETAIL_UNITS.slice(startIndex, startIndex + unitCount);
  let remaining = absMs;
  const parts = [];

  // Floor every unit: rounding the last one up turned 52 days into
  // "1 month, 4 weeks", which the carry then showed as "2 months, 0 weeks".
  for (const unit of units) {
    const value = Math.floor(remaining / UNIT_MS[unit]);
    parts.push({ unit, value });
    remaining -= value * UNIT_MS[unit];
  }

  normalizeDurationCarry(parts);

  return parts;
}

function findAutoStartIndex(absMs) {
  const index = DETAIL_UNITS.findIndex((unit) => absMs >= UNIT_MS[unit]);
  return index === -1 ? DETAIL_UNITS.length - 1 : index;
}

function normalizeDurationCarry(parts) {
  for (let index = parts.length - 1; index > 0; index -= 1) {
    const current = parts[index];
    const previous = parts[index - 1];
    const ratio = Math.round(UNIT_MS[previous.unit] / UNIT_MS[current.unit]);
    if (!Number.isFinite(ratio) || ratio <= 1 || current.value < ratio) {
      continue;
    }

    previous.value += Math.floor(current.value / ratio);
    current.value %= ratio;
  }
}

function renderDetails(absMs, context) {
  return DETAIL_UNITS.map((unit) => {
    const value = absMs / UNIT_MS[unit];
    const label = capitalize(t(unit, context));
    const display = formatDetailNumber(value, unit, context);
    const safe = _esc(display);
    return `
      <div class="until-card__detail">
        <dt>${_esc(label)}</dt>
        <dd data-until-value="${_esc(unit)}" data-until-detail-display="${safe}" aria-label="${safe}">
          ${renderDetailFlapHtml(safe)}
        </dd>
      </div>`;
  }).join("");
}

function renderDetailFlapHtml(safe) {
  return `
    <span class="until-card__detail-sizer" aria-hidden="true">${safe}</span>
    <span class="until-card__detail-half until-card__detail-half--upper" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-upper>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--lower" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-lower>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--flip-upper" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-flip-upper>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--flip-lower" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-flip-lower>${safe}</span></span>`;
}

function formatTargetLabel(date, precision, context) {
  const lang = getLanguage(context);
  const locale = lang;
  const options =
    precision === "minute" || precision === "second"
      ? {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      : {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        };

  return date.toLocaleString(locale, options);
}

function formatDetailNumber(value, unit, context) {
  if (unit === "years" || unit === "months" || unit === "weeks") {
    return formatDecimal(value, value >= 10 ? 1 : 2, context);
  }
  return formatWhole(Math.floor(value), context);
}

function formatWhole(value, context) {
  const lang = getLanguage(context);
  const locale = lang;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    value,
  );
}

function formatDecimal(value, digits, context) {
  const lang = getLanguage(context);
  const locale = lang;
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: value < 10 ? Math.min(1, digits) : 0,
  }).format(value);
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function _esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
