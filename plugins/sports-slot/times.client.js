const PARTS = {
  day: { month: "short", day: "numeric" },
  weekday: { weekday: "short", month: "short", day: "numeric" },
  clock: { hour: "numeric", minute: "2-digit" },
};

// Joined here because engines disagree on the word between the two: Node and Chrome write
// "Nov 8, 12:30 AM", Bun and Safari "Nov 8 at 12:30 AM".
const STYLES = {
  short: (date, locale) => date.toLocaleDateString(locale, PARTS.weekday),
  compact: (date, locale) => `${date.toLocaleDateString(locale, PARTS.day)} • ${date.toLocaleTimeString(locale, PARTS.clock)}`,
  display: (date, locale) => `${STYLES.short(date, locale)}${/^zh/i.test(locale) ? " " : ", "}${date.toLocaleTimeString(locale, PARTS.clock)}`,
};

/** When a game starts, in the time zone of whoever runs this: the server first, then the reader. */
export function writeTime(at, style, locale) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : STYLES[style](date, locale);
}

/** What a match clock shows, from the seconds left in the period. */
export const writeClock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
