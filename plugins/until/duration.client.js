// A length of time in units people use, and how its numbers are written.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DEFAULT_COUNT = 2;

export const UNIT_MS = {
  years: 365.2425 * DAY,
  months: 30.436875 * DAY,
  weeks: 7 * DAY,
  days: DAY,
  hours: HOUR,
  minutes: 60 * 1000,
  seconds: 1000,
};
export const UNITS = Object.keys(UNIT_MS);

/** Passes what fills the unit before it on to that one: 1 month and 5 weeks are 2 months and a week. */
function carry(parts) {
  for (let at = parts.length - 1; at > 0; at -= 1) {
    const [larger, part] = [parts[at - 1], parts[at]];
    const ratio = Math.round(UNIT_MS[larger.unit] / UNIT_MS[part.unit]);
    larger.value += Math.floor(part.value / ratio);
    part.value %= ratio;
  }
}

/** The `count` largest units of `ms`, or those from `unit` down. */
export function partsOf(ms, unit, count = DEFAULT_COUNT) {
  if (ms < 1000) return [];
  const first = unit && unit !== "auto" ? UNITS.indexOf(unit) : UNITS.findIndex((name) => ms >= UNIT_MS[name]);
  if (first < 0) return [];
  let rest = ms;
  // Every unit is rounded down: rounding the last one up turned 52 days into "1 month, 4 weeks".
  const parts = UNITS.slice(first, first + count).map((name) => {
    const value = Math.floor(rest / UNIT_MS[name]);
    rest -= value * UNIT_MS[name];
    return { unit: name, value };
  });
  carry(parts);
  return parts;
}

export const formatWhole = (value, lang) => new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(value);

/** All of `ms` in one unit. Years, months and weeks have decimals. */
export function formatTotal(ms, unit, lang) {
  const value = ms / UNIT_MS[unit];
  if (!["years", "months", "weeks"].includes(unit)) return formatWhole(Math.floor(value), lang);
  const decimals = value >= 10 ? { maximumFractionDigits: 1 } : { minimumFractionDigits: 1, maximumFractionDigits: 2 };
  return new Intl.NumberFormat(lang, decimals).format(value);
}

/** The unit's name the way it goes with the number: "day", "days". */
export const nameOf = (unit, value, lang) =>
  new Intl.NumberFormat(lang, { style: "unit", unit: unit.slice(0, -1), unitDisplay: "long" })
    .formatToParts(value).filter((part) => part.type === "unit").map((part) => part.value).join("");
