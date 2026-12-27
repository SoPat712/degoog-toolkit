import Holidays from "./vendor/date-holidays/index.mjs";
import { calendars, names, records } from "./vendor/date-holidays/catalog.mjs";
import { normalizeHolidayName, holidayAliases } from "./holiday-names.mjs";
import { supplementalHolidays, correctedDates } from "./holiday-supplement.mjs";

const calendarNames = new Map();
const calendarIds = Object.keys(calendars);
for (const [id, label] of Object.entries(calendars)) {
  calendarNames.set(normalizeHolidayName(id), id);
  calendarNames.set(normalizeHolidayName(label), id);
}
for (const [name, id] of Object.entries({ usa: "US", uk: "GB", britain: "GB", "united states of america": "US", "south korea": "KR" })) calendarNames.set(name, id);

// Deterministic fallbacks when a festival is absent from the configured calendar.
// The chosen region is always displayed; explicit region requests never fall back.
const preferred = ["US", "IN", "GB", "IL", "CN", "JP", "KR", "SG", "SA", "IR", "MX", "TH", "MU"];
const instances = new Map();
const years = new Map();
function remember(cache, key, value, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}
// Official English holiday names plus the explicit English aliases. Translated
// and parenthetical alternatives ("Noel", "Bank") are deliberately excluded.
const officialNames = new Set([...records.map(([name]) => name), ...supplementalHolidays.map(({ name }) => name)].map(normalizeHolidayName));
for (const group of holidayAliases) for (const name of group) officialNames.add(normalizeHolidayName(name));
// Supplements by every name they go by, for calendars whose own list lacks them.
const supplemented = new Map();
for (const { calendar, name } of supplementalHolidays) {
  const aliases = holidayAliases.find((group) => group.includes(name)) || [name];
  for (const key of new Set(aliases.map(normalizeHolidayName))) {
    if (!supplemented.has(key)) supplemented.set(key, []);
    supplemented.get(key).push([calendar, name]);
  }
}
export function isOfficialHolidayName(key) {
  return officialNames.has(normalizeHolidayName(key));
}
export function calendarId(value) {
  return calendarNames.get(normalizeHolidayName(value)) || null;
}

export function matchHoliday(input, defaultCalendar = "US") {
  let text = String(input || "").trim().replace(/[?!.]+$/, "").replace(/^the\s+/i, "");
  if (!text || text.length > 180) return null;
  let year = null;
  const takeYear = () => {
    const match = text.match(/\s+(?:in\s+)?(\d{4})$/);
    if (match) { year = Number(match[1]); text = text.slice(0, match.index); }
  };
  takeYear();
  let requestedCalendar = null;
  const region = text.match(/\s+in\s+(.+)$/i);
  if (region) {
    requestedCalendar = calendarId(region[1]);
    if (!requestedCalendar) return null;
    text = text.slice(0, region.index);
    if (!year) takeYear();
  }
  let key = normalizeHolidayName(text);
  let forcedCalendar = null;
  const home = requestedCalendar || calendarId(defaultCalendar) || "US";
  if (key === "orthodox easter" && !supplemented.get(key).some(([id]) => id === home)) { key = "easter sunday"; forcedCalendar = "GR"; }
  if (key === "western easter") { key = "easter sunday"; forcedCalendar = "US"; }
  // Calendars list the month by its first day.
  if (/^(?:(?:start|beginning) of )?ramadan$/.test(key)) key = "first day of ramadan";
  const requested = Boolean(requestedCalendar);
  if (forcedCalendar && requestedCalendar && forcedCalendar !== requestedCalendar) {
    return { unavailable: true, name: text, calendar: requestedCalendar, year, key, requested };
  }
  const listed = Object.hasOwn(names, key) ? names[key] : [];
  const inCatalog = listed.flatMap(i => records[i][1].map(c => [calendarIds[c], records[i][0]]));
  const candidates = [...inCatalog, ...(supplemented.get(key) || [])];
  if (!candidates.length) return null;
  const selected = forcedCalendar || home;
  let choices = candidates.filter(([id]) => id === selected);
  const exactCalendar = choices.length > 0;
  let fallback = false;
  if (!choices.length) choices = candidates.filter(([id]) => id.startsWith(`${selected}.`));
  if (!choices.length && !requestedCalendar && !forcedCalendar) {
    choices = candidates.filter(([id]) => id === selected.split(".")[0]);
    if (!choices.length) {
      fallback = true;
      choices = [...(inCatalog.length ? inCatalog : candidates)].sort(([a], [b]) => {
        const rank = id => preferred.includes(id) ? preferred.indexOf(id) : 100 + id.split(".").length;
        return rank(a) - rank(b) || a.localeCompare(b);
      });
    }
  }
  if (!choices.length) return { unavailable: true, name: text, calendar: selected, year, key, requested };
  const [calendar, name] = choices[0];
  return { calendar, name, year, key, requested, exactCalendar, fallback };
}

// The days of one holiday. The others in the calendar aren't worked out: Chinese and Hebrew ones take the longest.
function holidaysForYear(calendar, year, name) {
  const key = `${calendar}|${year}|${name}`;
  if (years.has(key)) return years.get(key);
  let h = instances.get(calendar);
  if (!h) {
    // UTC is only used to obtain civil dates. Countdown semantics remain the
    // existing server-local date, not a claimed exact religious start instant.
    h = new Holidays(calendar, { languages: "en", timezone: "UTC" });
    for (const extra of supplementalHolidays.filter(x => x.calendar === calendar && !/^\d{4}-/.test(x.rule))) {
      h.setHoliday(extra.rule, { name: { en: extra.name }, type: "observance" });
    }
    remember(instances, calendar, h, 12);
  }
  const supplements = supplementalHolidays.filter(x => x.calendar === calendar && x.rule.startsWith(`${year}-`));
  const nameOf = (holiday) => (typeof holiday?.name === "object" ? h.getLanguages().map(code => holiday.name[code]).find(Boolean) : holiday?.name);
  const only = Object.create(h, { holidays: { value: Object.fromEntries(Object.entries(h.holidays).filter(([, holiday]) => nameOf(holiday) === name)) } });
  const dates = only.getHolidays(year).filter(h => h.name === name && !h.substitute && !supplements.some(x => x.name === h.name));
  dates.push(...supplements.filter(x => x.name === name).map(x => ({ name, date: `${x.rule} 00:00:00`, rule: x.rule })));
  return remember(years, key, dates, 48);
}

export function resolveHoliday(match, now = new Date(), direction = "future") {
  if (!match) return null;
  const metadata = { holidayName: match.name, calendar: match.calendar, calendarLabel: calendars[match.calendar] || match.calendar, foreignName: !isOfficialHolidayName(match.key) };
  const missing = { ...metadata, unavailable: true };
  if (match.unavailable) return missing;
  const year = match.year ?? now.getFullYear();
  // Upstream table-backed Hebrew/Hijri rules have finite ranges. Restrict all
  // holiday lookups to this documented window, never invent dates outside it.
  if (year < 1970 || year > 2080) return missing;
  // Undated lookups look up to four years ahead (or back) so holidays that do
  // not occur every year, such as the US presidential Election Day, still resolve.
  const step = direction === "past" ? -1 : 1;
  const requestedYears = match.year ? [year] : [0, 1, 2, 3, 4].map(offset => year + offset * step);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const y of requestedYears) {
    if (y < 1970 || y > 2080) continue;
    const dates = holidaysForYear(match.calendar, y, match.name).map(h => {
      const civil = correctedDates[`${match.calendar}|${h.name}|${y}`] || h.date.slice(0, 10);
      const [yy, mm, dd] = civil.split("-").map(Number);
      const evening = / -0600$/.test(h.date);
      // For sunset-based calendars, count to the beginning of the eve's civil
      // day. No hard-coded "6pm sunset" precision is presented as fact.
      const date = new Date(yy, mm - 1, dd - (evening ? 1 : 0));
      return { date, evening, rule: h.rule };
    }).sort((a, b) => direction === "past" ? b.date - a.date : a.date - b.date);
    // Looking back, a holiday of several days began on the first of them.
    if (direction === "past") {
      const dayBefore = ({ date }) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1).getTime();
      for (let i = dates.length - 2; i >= 0; i -= 1) if (dates[i + 1].date.getTime() === dayBefore(dates[i])) dates[i] = dates[i + 1];
    }
    const target = dates.find(({ date }) => match.year || (direction === "past" ? date <= today : date >= today));
    if (target) return {
      ...metadata, date: target.date, precision: "day", explicitYear: Boolean(match.year),
      note: match.name === "Day of the Dead" && match.calendar === "MX"
        ? "Celebrated November 1–2; countdown is to the first calendar day. Regional traditions vary."
        : target.evening
        ? "Begins at local sunset on this date; countdown is to the calendar day, not an exact sunset time."
        : /Muharram|Safar|Rabi|Jumada|Rajab|Shaban|Ramadan|Shawwal|Dhu/i.test(target.rule)
          ? "Calendar estimate; local moon sighting can change the date. Countdown is to the calendar day."
          : "Calendar date; local observances may differ.",
    };
  }
  return missing;
}
