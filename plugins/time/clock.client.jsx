/** @jsxImportSource degoog */
const offsetOf = (now, timeZone) => new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
  .formatToParts(now).find(({ type }) => type === "timeZoneName")?.value ?? "";

const readClock = (now, { timeZone, hour12 }) => {
  const language = document.documentElement.lang || undefined;
  const date = now.toLocaleDateString(language, { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const offset = offsetOf(now, timeZone);
  return {
    time: now.toLocaleTimeString(language, { timeZone, hour: "numeric", minute: "2-digit", ...(hour12 === "auto" ? {} : { hour12: hour12 === "true" }) }),
    date: offset ? `${date} (${offset})` : date,
  };
};

export default function Clock({ place, time, date }, { state, t }) {
  return (
    <div class="time-result" data-compact="answer">
      <h3 class="time-place">{t("plugin-time.timeIn", { place })}</h3>
      <p class="time-time">{state.time ?? time}</p>
      <p class="time-date">{state.date ?? date}</p>
    </div>
  );
}

// A hidden tab pauses and catches up as soon as it is looked at.
export function mount(props, { state }) {
  const tick = () => {
    if (document.hidden) return;
    const now = readClock(new Date(), props);
    if (now.time !== state.time || now.date !== state.date) Object.assign(state, now);
  };
  tick();
  const timer = setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}
