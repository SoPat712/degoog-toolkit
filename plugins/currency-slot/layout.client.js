// The chart of past rates, drawn at the width it has so its labels keep their size.
// The stylesheet reserves this height before there is a chart.
export const HEIGHT = 212;
export const PAD = { right: 10, top: 15, bottom: 40 };
const CHAR_WIDTH = 6;
const LABEL_GAP = 12;
export const GRID_LINES = [0, 1, 2, 3];

const px = (number) => number.toFixed(2);

// One dollar is about 0.00002 BTC, one bitcoin millions of yen.
export function formatPoint(rate) {
  if (rate >= 100_000) return rate.toFixed(0);
  if (rate >= 100) return rate.toFixed(2);
  if (rate >= 1) return rate.toFixed(4);
  return rate.toFixed(rate >= 0.001 ? 6 : 8);
}

export function formatDay(date, days) {
  const isLong = days === "max" || days > 365;
  return new Date(date).toLocaleDateString(document.documentElement.lang || undefined,
    { month: "short", ...(isLong ? { year: "numeric" } : { day: "numeric" }), timeZone: "UTC" });
}

export const curveThrough = (points) => points.reduce((path, { x, y }, at) => {
  if (!at) return `M ${px(x)} ${px(y)}`;
  const before = points[at - 1];
  const middle = px((before.x + x) / 2);
  return `${path} C ${middle} ${px(before.y)}, ${middle} ${px(y)}, ${px(x)} ${px(y)}`;
}, "");

/** As many days as fit, always ending on the latest one. */
export function labelledDays(points, names, room) {
  const last = points.length - 1;
  const width = Math.max(names[0].length, names[last].length) * CHAR_WIDTH;
  const most = Math.max(2, Math.floor(room / (width + LABEL_GAP)) + 1);
  const step = Math.max(1, Math.ceil(last / (most - 1)));
  const shown = points.map((_, at) => at).filter((at) => at < last && at % step === 0);
  // The last label ends at its point, so the one before it may be too close.
  if (shown.length > 1 && points[last].x - points[shown.at(-1)].x < width * 1.5 + LABEL_GAP) shown.pop();
  return [...shown, last];
}

export function layoutOf(history, width) {
  const rates = history.map(({ rate }) => rate);
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  const left = Math.max(60, Math.max(formatPoint(low).length, formatPoint(high).length) * CHAR_WIDTH + 8);
  const [room, height] = [width - left - PAD.right, HEIGHT - PAD.top - PAD.bottom];
  const range = high - low || 1;
  const points = rates.map((rate, at) => ({
    x: left + (at / (rates.length - 1)) * room,
    y: PAD.top + height - ((rate - low) / range) * height,
  }));
  return { low, left, range, room, height, points, bottom: PAD.top + height };
}
