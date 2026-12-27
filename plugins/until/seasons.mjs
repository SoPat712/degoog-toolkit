import { calendars } from "./vendor/date-holidays/catalog.mjs";

// Seasons, solstices, equinoxes and clock changes are in no holiday calendar.

// A country's clock decides which calendar day an equinox falls on and when its
// clocks change. Countries with several zones use the most populous one; a
// calendar that is not listed gets seasons in the server's zone and no clock
// changes.
const ZONES = {
  US: "America/New_York", CA: "America/Toronto", GB: "Europe/London", IE: "Europe/Dublin",
  PT: "Europe/Lisbon", ES: "Europe/Madrid", FR: "Europe/Paris", DE: "Europe/Berlin",
  IT: "Europe/Rome", AT: "Europe/Vienna", CH: "Europe/Zurich", BE: "Europe/Brussels",
  NL: "Europe/Amsterdam", LU: "Europe/Luxembourg", DK: "Europe/Copenhagen", SE: "Europe/Stockholm",
  NO: "Europe/Oslo", FI: "Europe/Helsinki", PL: "Europe/Warsaw", CZ: "Europe/Prague",
  HU: "Europe/Budapest", GR: "Europe/Athens", RO: "Europe/Bucharest", UA: "Europe/Kiev",
  AU: "Australia/Sydney", NZ: "Pacific/Auckland", IN: "Asia/Kolkata", CN: "Asia/Shanghai",
  JP: "Asia/Tokyo", KR: "Asia/Seoul", SG: "Asia/Singapore", BR: "America/Sao_Paulo",
  ZA: "Africa/Johannesburg", RU: "Europe/Moscow", MX: "America/Mexico_City",
};
const SOUTHERN = new Set(["AU", "NZ", "ZA", "AR", "CL", "UY", "PY", "BR", "BO", "PE", "MZ", "ZW", "NA", "BW", "MG", "MU", "LS", "SZ"]);
// Seasons there begin on the first of a month, not at an equinox or solstice.
const MONTHLY = new Set(["RU", "UA"]);

// Jean Meeus, Astronomical Algorithms, chapter 27: accurate to about a minute
// for the years 2000 to 3000. Order: March, June, September, December.
const MEAN = [
  [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
];
const TERMS = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
];
const cosDeg = (degrees) => Math.cos((degrees * Math.PI) / 180);

export function seasonInstant(year, quarter) {
  const y = (year - 2000) / 1000;
  const mean = MEAN[quarter].reduceRight((sum, factor) => sum * y + factor, 0);
  const t = (mean - 2451545) / 36525;
  const w = 35999.373 * t - 2.47;
  const lambda = 1 + 0.0334 * cosDeg(w) + 0.0007 * cosDeg(2 * w);
  const s = TERMS.reduce((sum, [a, b, c]) => sum + a * cosDeg(b + c * t), 0);
  // Terrestrial Time runs about 70 seconds ahead of UTC.
  return new Date((mean + (0.00001 * s) / lambda - 2440587.5) * 86400000 - 70000);
}

const countryOf = (calendar) => String(calendar || "US").split(".")[0];

function civilDay(instant, zone) {
  if (!zone) return new Date(instant.getFullYear(), instant.getMonth(), instant.getDate());
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return new Date(parts.year, parts.month - 1, parts.day);
}

function zoneOffset(instant, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
    .formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - instant.getTime();
}

const clockCache = new Map();
function clockChanges(year, zone) {
  const key = `${zone}|${year}`;
  if (clockCache.has(key)) return clockCache.get(key);
  const changes = [];
  // Noon on the day of a change already has the new offset in every listed zone.
  const noon = (day) => new Date(Date.UTC(year, 0, day, 12) - zoneOffset(new Date(Date.UTC(year, 0, day, 12)), zone));
  let previous = zoneOffset(noon(0), zone);
  for (let day = 1; day <= 366; day += 1) {
    const offset = zoneOffset(noon(day), zone);
    if (offset !== previous) changes.push({ starts: offset > previous, date: new Date(year, 0, day) });
    previous = offset;
  }
  if (clockCache.size > 60) clockCache.clear();
  clockCache.set(key, changes);
  return changes;
}

const SEASONS = { spring: 0, summer: 1, autumn: 2, fall: 2, winter: 3 };
const SEASON_RX = /^(?:(?<lead>first day|start|beginning|last day|end) of (?:the )?)?(?<season>spring|summer|autumn|fall|winter)(?: (?:season|time))?(?: (?<tail>starts?|begins?|ends?))?$/;
const EVENT_RX = /^(?:(?<name>spring|vernal|autumnal|autumn|fall|summer|winter|march|june|september|december) (?<kind>equinox|solstice)|(?<extreme>shortest|longest) day(?<ofYear> of the year| of)?)$/;
const CLOCK_RX = /^(?:daylight savings?(?: time)?|dst)(?: (?<edge>starts?|begins?|ends?|over))?$|^(?:start|beginning|end) of (?:daylight savings?(?: time)?|dst)$|^(?:the )?(?:clocks? (?:change|go (?<way>back|forward|ahead))|time change)$/;

/**
 * Reads "summer", "end of winter", "shortest day of the year 2026", "daylight
 * saving time ends" and the like. With `bare`, only wording that names a day on
 * its own counts: "summer" alone, or "summer 2027", is not a date search.
 */
export function parseSeasonTarget(raw, now, direction = "future", calendar = "US", { bare = false } = {}) {
  let text = String(raw || "").toLowerCase().replace(/[?!.]+$/, "").replace(/\s+/g, " ").trim().replace(/^the /, "");
  let year = null;
  text = text.replace(/ (?:in )?(\d{4})$/, (_all, digits) => { year = Number(digits); return ""; })
    .replace(/ (this|next|last) year$/, (_all, which) => { year = now.getFullYear() + { this: 0, next: 1, last: -1 }[which]; return ""; })
    .replace(/^(next|this|last) (?=spring|summer|autumn|fall|winter)/, (_all, which) => { if (which === "last") direction = "past"; return ""; });
  if (year !== null && (year < 1970 || year > 2100)) return null;

  const country = countryOf(calendar);
  const zone = ZONES[country];
  const south = SOUTHERN.has(country);
  const hemisphere = south ? "Southern Hemisphere" : "Northern Hemisphere";
  const quarter = (season) => (SEASONS[season] + (south ? 2 : 0)) % 4;
  const skyDay = (index, shift = 0) => (y) => {
    const day = civilDay(seasonInstant(y, index), zone);
    day.setDate(day.getDate() + shift);
    return [day];
  };
  const monthly = MONTHLY.has(country);
  const seasonDay = (index, shift = 0) => (monthly ? (y) => [new Date(y, index * 3 + 2, 1 + shift)] : skyDay(index, shift));
  const pick = (datesFor, name, label) => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const step = direction === "past" ? -1 : 1;
    const years = year !== null ? [year] : [0, 1, 2].map((offset) => now.getFullYear() + offset * step);
    for (const y of years) {
      const dates = datesFor(y).sort((a, b) => (a - b) * step);
      const date = year !== null
        ? dates.find((day) => day >= today) || dates[0]
        : dates.find((day) => (step < 0 ? day <= today : day >= today));
      if (date) return { date, precision: "day", explicitYear: year !== null, holidayName: name(date), calendarLabel: label };
    }
    return null;
  };

  const season = text.match(SEASON_RX)?.groups;
  if (season) {
    if (bare && !season.lead && !season.tail) return null;
    const ends = /^(?:last|end)/.test(season.lead || season.tail || "");
    const index = quarter(season.season);
    const name = `${ends ? "Last" : "First"} day of ${season.season}`;
    return pick(ends ? seasonDay((index + 1) % 4, -1) : seasonDay(index), () => name, monthly ? calendars[country] : hemisphere);
  }

  const event = text.match(EVENT_RX)?.groups;
  if (event) {
    let index;
    if (event.extreme) {
      index = quarter(event.extreme === "shortest" ? "winter" : "summer");
      // "Of the year" means this one, even once the day has passed.
      if (year === null && event.ofYear) year = now.getFullYear();
    } else {
      const byMonth = { march: 0, june: 1, september: 2, december: 3 }[event.name];
      index = byMonth ?? quarter({ vernal: "spring", autumnal: "autumn" }[event.name] || event.name);
      if ((event.kind === "solstice") !== (index % 2 === 1)) return null;
    }
    const name = event.extreme
      ? `${event.extreme === "shortest" ? "Shortest" : "Longest"} day of the year`
      : `${event.name[0].toUpperCase()}${event.name.slice(1)} ${event.kind}`;
    return pick(skyDay(index), () => name, hemisphere);
  }

  const clock = text.match(CLOCK_RX);
  if (clock && zone) {
    const { edge = "", way } = clock.groups;
    if (bare && !edge && !way && year === null && !/^(?:start|beginning|end) of/.test(text)) return null;
    const wantsEnd = /^(?:end|over)/.test(edge) || way === "back" || text.startsWith("end of");
    const wantsStart = /^(?:start|begin)/.test(edge) || (way && way !== "back") || /^(?:start|beginning) of/.test(text);
    const starts = (day) => clockChanges(day.getFullYear(), zone).find(({ date }) => date.getTime() === day.getTime())?.starts;
    return pick(
      (y) => clockChanges(y, zone).filter((change) => (wantsEnd ? !change.starts : wantsStart ? change.starts : true)).map(({ date }) => new Date(date)),
      (day) => `Daylight saving time ${starts(day) ? "starts" : "ends"}`,
      calendars[country] || country,
    );
  }
  return null;
}
