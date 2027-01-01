const MAX_MS = 24 * 60 * 60 * 1000;
const UNITS_RX =
  /(\d+(?:\.\d+)?)\s*(hours?|horas?|heures?|hrs?|hr|h|minutes?|minutos?|mins?|min|m|seconds?|segundos?|secondes?|secs?|seg|sec|s)\b/g;
const SECONDS = { h: 3600, m: 60, s: 1 };

const atMostADay = (seconds) => (seconds > 0 ? Math.min(Math.round(seconds * 1000), MAX_MS) : null);

/** "1:05.250", or "1:00:05.250" from an hour on. */
export function formatTime(ms) {
  const pad = (number, length = 2) => String(Math.floor(number)).padStart(length, "0");
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms / 60_000) % 60;
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad((ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

/** Milliseconds in "1:30", "90s", "1h 30m" or "5" (minutes). Null when it isn't a time. */
export function parseTime(typed) {
  const text = typed.trim().toLowerCase();
  const amounts = [...text.matchAll(UNITS_RX)];
  if (amounts.length) return atMostADay(amounts.reduce((sum, [, amount, unit]) => sum + amount * SECONDS[unit[0]], 0));

  const parts = text.split(":").map(Number);
  if (parts.length === 1) return atMostADay(parts[0] * 60);
  const [seconds, minutes, hours = 0] = parts.reverse();
  return atMostADay(hours * 3600 + minutes * 60 + seconds);
}
