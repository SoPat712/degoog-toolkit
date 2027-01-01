import assert from "node:assert/strict";
import test from "node:test";

import { labelledPoints, layoutOf, movesOf, pointAt } from "./layout.client.js";
import { formatAxisTime, formatChange, formatPointTime, formatPrice } from "./prices.client.js";
import { fetchChart, withNewest } from "./quotes.client.js";

const chartOf = (prices, more) => ({ period: "1d", points: prices.map((price, at) => ({ price, time: 1_700_000_000 + at * 300 })), ...more });

test("a day is compared with the last close, a longer period with its start", () => {
  const prices = [100, 104, 99, 102];
  assert.deepEqual(movesOf(chartOf(prices, { previousClose: 101 })), { low: 99, high: 104, last: 102, change: 1, percent: (1 / 101) * 100 });
  assert.equal(movesOf(chartOf(prices, { period: "5d", previousClose: 101 })).change, 2);
  assert.equal(movesOf(chartOf(prices)).change, 2, "an IPO's first day has no last close");
});

test("times under the chart leave room for the last one", () => {
  for (const width of [240, 320, 760]) {
    for (const count of [2, 22, 79, 500]) {
      const layout = layoutOf(chartOf(Array.from({ length: count }, (_, at) => at + 1)), { width, height: 200 });
      const shown = labelledPoints(layout);
      const ends = shown.map((at) => layout.points[at].x);
      assert.equal(shown.at(-1), count - 1);
      assert.ok(shown.length <= 7, `${count} points, ${width}px`);
      if (shown.length > 1) assert.ok(ends.at(-1) - ends.at(-2) >= 84, `${count} points, ${width}px`);
    }
  }
});

test("the mouse finds the nearest point, also beside the chart", () => {
  const layout = layoutOf(chartOf([1, 2, 3, 4, 5]), { width: 320, height: 190 });
  const drawing = { getBoundingClientRect: () => ({ left: 10, width: 640 }) };
  const at = (x) => pointAt(layout, drawing, x);
  assert.deepEqual([at(0), at(10 + 2 * layout.points[1].x), at(10 + 2 * layout.points[3].x + 20), at(5000)], [0, 1, 3, 4]);
  assert.ok(layoutOf(chartOf([7, 7])).points.every(({ y }) => Number.isFinite(y)), "a price that stands still");
});

test("prices have the decimals of their exchange, or those that fit their size", () => {
  assert.deepEqual([[1234.5, 2], [0.01234], [5.5], [187.123], [151, 0]].map((price) => formatPrice(...price)), ["1,234.50", "0.0123", "5.500", "187.12", "151"]);
  assert.equal(formatChange(-4.86, -1.05, 2), "-4.86 (-1.05%)");
  assert.equal(formatChange(0.5, 317292.368), "+0.5000 (+317,292.37%)");
  assert.equal(formatChange(null, null), "", "no last close, no change");
});

test("times have a four-digit year once the period is long", () => {
  const time = Date.UTC(2026, 11, 15, 18) / 1000;
  assert.match(formatAxisTime(time, "1y"), /2026/);
  assert.doesNotMatch(formatAxisTime(time, "6mo"), /2026/);
  assert.match(formatPointTime(time, "6mo"), /2026/);
  assert.equal(formatAxisTime(undefined, "1d"), "");
});

test("a new price replaces the last point", () => {
  const chart = chartOf([10, 11, 12]);
  const now = withNewest(chart, { chartPoint: { price: 13, time: 1_700_009_999 } });
  assert.deepEqual(now.points.map(({ price }) => price), [10, 11, 13]);
  assert.equal(now.points.at(-1).time, 1_700_009_999);
  assert.equal(withNewest(now, { chartPoint: { price: 14, time: 0 } }).points.at(-1).time, 1_700_009_999);
  assert.equal(withNewest(chart, { chartPoint: null }), chart);
});

test("a chart is asked for once, and again after a failure", async () => {
  const asked = [];
  const api = async (path, { period }) => {
    asked.push(period);
    if (asked.length === 1) throw new Error("offline");
    return chartOf([1, 2], { period });
  };
  assert.equal(await fetchChart(api, "TEST", "5d"), null);
  const [first, second] = await Promise.all([fetchChart(api, "TEST", "5d"), fetchChart(api, "TEST", "5d")]);
  assert.equal(first, second);
  assert.equal(first.period, "5d");
  await fetchChart(api, "TEST", "1y");
  assert.deepEqual(asked, ["5d", "5d", "1y"]);
});
