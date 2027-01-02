import { writeTime } from "./times.client.js";
import { currentLocale } from "./words.ts";

// Dates, clocks and periods as the providers write them, and as the card does.

const EMBEDDED_TIMESTAMP_PATTERN =
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;

export function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(date, days) {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

const writer = (style) => (at) => writeTime(at, style, currentLocale());
export const formatDisplayTime = writer("display");
export const formatShortDate = writer("short");
export const formatCompactDateTime = writer("compact");

export const LOCAL_TIME_FORMATTERS = {
  display: formatDisplayTime,
  short: formatShortDate,
  compact: formatCompactDateTime,
};

export function formatMaybeTimestamp(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (isIsoLikeTimestamp(text)) return formatCompactDateTime(text) || text;

  return text.replace(EMBEDDED_TIMESTAMP_PATTERN, (match) => {
    return formatCompactDateTime(match) || match;
  });
}

export function isIsoLikeTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(
      value.trim(),
    )
  );
}

export function parseClockToSeconds(rawClock) {
  const match = String(rawClock ?? "").match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function ordinal(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? "");
  const mod100 = number % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${number}th`;
  const mod10 = number % 10;
  if (mod10 === 1) return `${number}st`;
  if (mod10 === 2) return `${number}nd`;
  if (mod10 === 3) return `${number}rd`;
  return `${number}th`;
}

export function formatNbaPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  if (!period) return "Live";
  if (period <= 4) return `${ordinal(period)} Qtr`;
  return period === 5 ? "OT" : `${period - 4}OT`;
}

export function formatNflPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  if (!period) return "Live";
  if (period <= 4) return `Q${period}`;
  return period === 5 ? "OT" : `${period - 4}OT`;
}

// BALLDONTLIE's MLB games give the current inning as period, without the
// half, so live cards read "5th Inning".
export function formatMlbPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  return Number.isInteger(period) && period > 0 ? `${ordinal(period)} Inning` : "";
}
