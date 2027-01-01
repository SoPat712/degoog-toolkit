// Where everything of the chart goes.
export const PAD = { left: 52, right: 10, top: 15, bottom: 20 };
// The size before the page has told how much room there is.
const FIRST_SIZE = { width: 320, height: 190 };
const GRID_LINES = [0, 1, 2, 3];
const ROOM_PER_TIME = 64;
const MOST_TIMES = 5;
const ROOM_BEFORE_LAST_TIME = 84;

export const pointsOf = (chart) => (chart?.points ?? []).filter(({ price }) => Number.isFinite(price) && price > 0);

/** The lowest, highest and last price of a chart, and how far it moved. A day counts from the last close. */
export function movesOf({ period, previousClose, ...chart }) {
  const prices = pointsOf(chart).map(({ price }) => price);
  const from = period === "1d" && Number.isFinite(previousClose) ? previousClose : prices[0];
  const last = prices.at(-1);
  const change = last - from;
  return { low: Math.min(...prices), high: Math.max(...prices), last, change, percent: from ? (change / from) * 100 : 0 };
}

export function layoutOf(chart, { width, height } = FIRST_SIZE) {
  const points = pointsOf(chart);
  const { low, high } = movesOf(chart);
  const range = high - low || Math.max(Math.abs(high), 1) * 0.01;
  const room = { width: width - PAD.left - PAD.right, height: height - PAD.top - PAD.bottom };
  const heightOf = (price) => PAD.top + room.height - ((price - low) / range) * room.height;
  return {
    width, height, room,
    bottom: PAD.top + room.height,
    lines: GRID_LINES.map((at) => low + (at / (GRID_LINES.length - 1)) * range).map((price) => ({ price, y: heightOf(price) })),
    points: points.map(({ price, time }, at) => ({ price, time, x: PAD.left + (at / (points.length - 1)) * room.width, y: heightOf(price) })),
  };
}

/** Few enough times to fit, and always the last one, which ends at its point. */
export function labelledPoints({ points, room }) {
  const last = points.length - 1;
  const most = Math.max(2, Math.min(MOST_TIMES, Math.floor(room.width / ROOM_PER_TIME)));
  const step = Math.max(1, Math.floor(points.length / most));
  const shown = points.map((_, at) => at)
    .filter((at) => at < last && at % step === 0 && points[last].x - points[at].x >= ROOM_BEFORE_LAST_TIME);
  return [...shown, last];
}

/** The point nearest to a place on the page. */
export function pointAt({ points, width, room }, drawing, pageX) {
  const shown = drawing.getBoundingClientRect();
  if (!shown.width) return points.length - 1;
  const share = (((pageX - shown.left) / shown.width) * width - PAD.left) / room.width;
  return Math.round(Math.max(0, Math.min(1, share)) * (points.length - 1));
}
