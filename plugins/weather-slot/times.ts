import { settings } from "./settings.ts";

export function localeOf(context) {
  try { return Intl.getCanonicalLocales(context?.locale || context?.lang || "en-US")[0] || "en-US"; }
  catch { return "en-US"; }
}

// The forecast writes the time of the place, without its offset.
export function readTime(text, offsetSeconds) {
  const parts = typeof text === "string" && text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!parts) return null;
  const [year, month, day, hour = 0, minute = 0, second = 0] = parts.slice(1).map((part) => Number(part || 0));
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second) - offsetSeconds * 1000);
}

/** Writes times and dates the way people at the place read them, in the language of the page. */
export function writerOf({ locale, offsetSeconds, now, say }) {
  const atPlace = (date) => new Date(date.getTime() + offsetSeconds * 1000);
  const unit = (value, name) => new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "short" }).format(value);

  function clock(date, { isHour = false } = {}) {
    if (!date) return "—";
    const options = { timeZone: "UTC", hour: "numeric", ...(!isHour && { minute: "2-digit" }) };
    if (settings.timeFormat === "12h") options.hour12 = true;
    if (settings.timeFormat === "24h") Object.assign(options, { hour12: false, ...(isHour && { hour: "2-digit", minute: "2-digit" }) });
    // 12-hour clocks read "6:53 AM"; 24-hour clocks keep "06:53".
    if (!isHour && !new Intl.DateTimeFormat(locale, options).resolvedOptions().hour12) options.hour = "2-digit";
    return atPlace(date).toLocaleTimeString(locale, options);
  }

  return {
    clock,
    day: (date) => atPlace(date).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }),
    weekday: (date) => atPlace(date).getUTCDay(),
    duration(seconds) {
      if (!Number.isFinite(seconds)) return "—";
      const minutes = Math.round(seconds / 60);
      return `${unit(Math.floor(minutes / 60), "hour")} ${unit(minutes % 60, "minute")}`;
    },
    /** "in 2 hr 5 min" or "40 min ago". */
    fromNow(date) {
      if (!date) return "—";
      const isAhead = date >= now;
      const minutes = Math.max(1, Math.ceil(Math.abs(date - now) / 60_000));
      const hours = Math.floor(minutes / 60);
      const time = [hours ? unit(hours, "hour") : "", unit(minutes % 60, "minute")].filter(Boolean).join(" ");
      return say(isAhead ? "inTime" : "agoTime", { time })
        || new Intl.RelativeTimeFormat(locale).format((isAhead ? 1 : -1) * minutes, "minute");
    },
  };
}
