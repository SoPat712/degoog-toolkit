// The moment a card counts to, by the clock and calendar of the person looking at it. The server's may be
// on another day.
const MOST_MISSED = 8;

const pad = (value, size = 2) => String(value).padStart(size, "0");
export const dayOf = (date) => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const wallTimeOf = (date) => `${dayOf(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

function dateAt(wall) {
  const [year, month, day, hour, minute, second] = wall.split(/[-T:]/).map(Number);
  const date = new Date(year, month - 1, day, hour, minute, second);
  // Years below 100 would count from 1900.
  date.setFullYear(year);
  return date;
}

// "5pm" is the next one, or the last one looking back. "End of day" is today's.
function onClock(wall, { anchor, direction }, now) {
  const { hour, minute, second } = /T(?<hour>\d+):(?<minute>\d+):(?<second>\d+)/.exec(wall).groups;
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, second);
  if (anchor === "clock" && direction === "past" && date > now) date.setDate(date.getDate() - 1);
  if (anchor === "clock" && direction !== "past" && date <= now) date.setDate(date.getDate() + 1);
  return date;
}

// "Friday" or "July 6" without a year: once the clock here has passed it, the next one counts, or the last one
// looking back.
function notMissed(date, { roll, direction }, now) {
  const isPast = direction === "past";
  const isMissed = (one) => (isPast ? one > now : one < now);
  if (!roll || !isMissed(date)) return date;
  for (let count = 1; count <= MOST_MISSED; count += 1) {
    const next = new Date(date);
    const steps = isPast ? -count : count;
    if (roll === "week") next.setDate(date.getDate() + 7 * steps);
    else next.setFullYear(date.getFullYear() + steps, date.getMonth(), date.getDate());
    // February 29 only exists in leap years.
    const exists = roll === "week" || next.getDate() === date.getDate();
    if (exists && !isMissed(next)) return next;
  }
  return date;
}

/** `hasMoved` tells that the day may be another one than the server wrote down. */
export function targetFor(target, now) {
  if (!target.wall) return { date: new Date(target.at), hasMoved: false };
  const wall = target.days?.[dayOf(now)] ?? target.wall;
  if (target.anchor) return { date: onClock(wall, target, now), hasMoved: true };
  const planned = dateAt(wall);
  const date = notMissed(planned, target, now);
  return { date, hasMoved: wall !== target.wall || date !== planned };
}

export function writeDate(date, precision, lang) {
  const time = precision === "minute" || precision === "second" ? { hour: "numeric", minute: "2-digit" } : {};
  return date.toLocaleString(lang, { weekday: "long", year: "numeric", month: "long", day: "numeric", ...time });
}
