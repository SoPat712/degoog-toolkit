// Asks for other periods of the chart and for the newest price.
import { pointsOf } from "./layout.client.js";

const LIMIT_MS = 8_000;
const DAY_KEPT_MS = 60_000;
// Days and years of prices barely move while someone looks at the card.
const LONGER_KEPT_MS = 5 * 60_000;
const AHEAD_AFTER_MS = 600;
const SEEN_SHARE = 0.15;

// Charts that were asked for stay for every card on the page.
const known = new Map();

const inTime = (answer) => Promise.race([
  answer.catch(() => null),
  new Promise((resolve) => setTimeout(resolve, LIMIT_MS, null)),
]);

export function keepChart(symbol, period, answer) {
  const entry = { answer, until: Date.now() + (period === "1d" ? DAY_KEPT_MS : LONGER_KEPT_MS) };
  known.set(`${symbol}|${period}`, entry);
  return entry;
}

/** The chart of a period, or null when there is none. */
export async function fetchChart(api, symbol, period) {
  const key = `${symbol}|${period}`;
  const kept = known.get(key);
  const entry = kept?.until > Date.now() ? kept : keepChart(symbol, period, inTime(api("chart", { symbol, period })));
  const chart = await entry.answer;
  if (!chart && known.get(key) === entry) known.delete(key);
  return chart;
}

/** Calls back once people can see `button`, unless they save data. */
export function whenSeen(button, run, signal) {
  const { saveData, effectiveType } = navigator.connection ?? {};
  if (saveData || /2g/.test(effectiveType)) return;
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    setTimeout(() => signal.aborted || run(), AHEAD_AFTER_MS);
  });
  seen.observe(button);
  signal.addEventListener("abort", () => seen.disconnect());
}

/** Asks for the price again and again while the card can be seen and the market is open. */
export function followPrice({ api, signal, card, symbol, everyMs, onQuote }) {
  const over = new AbortController();
  let timer = null;
  let isSeen = false;
  let isAsking = false;

  const ask = async () => {
    if (isAsking) return;
    isAsking = true;
    const quote = await inTime(api("quote", { symbol, live: 1 }));
    isAsking = false;
    if (!quote || signal.aborted) return;
    onQuote(quote);
    // The session closed while the card was open, so this price is final.
    if (quote.marketOpen === false) over.abort();
  };
  const pause = () => {
    clearInterval(timer);
    timer = null;
  };
  const followWhenSeen = () => {
    if (!isSeen || document.hidden) return pause();
    if (timer) return;
    timer = setInterval(ask, everyMs);
    ask();
  };

  const seen = new IntersectionObserver((entries) => {
    isSeen = entries.some((entry) => entry.isIntersecting);
    followWhenSeen();
  }, { threshold: SEEN_SHARE });
  seen.observe(card);
  document.addEventListener("visibilitychange", followWhenSeen, { signal: over.signal });
  over.signal.addEventListener("abort", () => {
    pause();
    seen.disconnect();
  });
  signal.addEventListener("abort", () => over.abort());
}

/** The day's chart with its last point moved to the newest price. */
export function withNewest(chart, quote) {
  const points = pointsOf(chart);
  if (points.length < 2 || !Number.isFinite(quote.chartPoint?.price)) return chart;
  const { price, time } = quote.chartPoint;
  return { ...chart, points: [...points.slice(0, -1), { price, time: time || points.at(-1).time }], turn: (chart.turn ?? 0) + 1 };
}
