// How prices, changes and times are written. The server has no page and writes the English way.
const language = () => globalThis.document?.documentElement.lang || "en-US";
const written = (value, decimals) =>
  value.toLocaleString(language(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** `priceHint` is the number of decimals the exchange uses, where it is known. */
export function formatPrice(value, priceHint) {
  if (Number.isFinite(priceHint)) return written(value, Math.max(0, Math.min(6, priceHint)));
  const size = Math.abs(value);
  return written(value, size < 1 ? 4 : size < 10 ? 3 : 2);
}

// Grouped so long-range moves stay readable ("+317,292.37%").
export const formatPercent = (value) => `${written(value, 2)}%`;

export function formatChange(change, percent, priceHint) {
  if (!Number.isFinite(change)) return "";
  const sign = change > 0 ? "+" : "";
  const decimals = Number.isFinite(priceHint) ? priceHint : Math.abs(change) < 1 ? 4 : 2;
  const share = Number.isFinite(percent) ? ` (${sign}${formatPercent(percent)})` : "";
  return `${sign}${formatPrice(change, decimals)}${share}`;
}

const SHORT_PERIODS = ["5d", "1mo", "6mo"];
const DAY = { month: "short", day: "numeric" };
const HOUR = { hour: "numeric", minute: "2-digit" };
const inWords = (seconds, options) => (seconds ? new Date(seconds * 1000).toLocaleString(language(), options) : "");

/** The time under the chart. Years have four digits: "Dec 84" could be a day of the month. */
export const formatAxisTime = (seconds, period) =>
  inWords(seconds, period === "1d" ? HOUR : SHORT_PERIODS.includes(period) ? DAY : { month: "short", year: "numeric" });

/** The time of one point of the chart. */
export const formatPointTime = (seconds, period) =>
  inWords(seconds, { ...DAY, ...(period === "1d" ? HOUR : { year: "numeric" }) });
