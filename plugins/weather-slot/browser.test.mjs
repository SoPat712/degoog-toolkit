import assert from "node:assert/strict";
import test from "node:test";

import { conditionsOf } from "./conditions.client.js";
import { CHARTS, hourAt, layoutOf, pathThrough } from "./hours.client.js";

const day = (valueOf) => Array.from({ length: 24 }, (_, hour) => valueOf(hour));
const hours = { temp: day((hour) => 10 + hour / 2), feels: day((hour) => 4 + hour / 2), precipProb: day((hour) => hour * 4), wind: day(() => 7), gusts: day(() => 7), humidity: day(() => 60) };
const drawn = (tab, width) => layoutOf(CHARTS[tab], hours, { width, height: 140 });

test("narrow charts draw the full day at real size with spaced hour labels", () => {
  for (const [width, labelEvery] of [[240, 6], [300, 4], [420, 3], [640, 2], [1100, 1]]) {
    const layout = drawn("temp", width);
    assert.deepEqual([layout.width, layout.height, layout.labelEvery], [width, 122, labelEvery]);
    assert.deepEqual([layout.points[0].x, Math.round(layout.points[23].x)], [16, width - 16]);
  }
});

test("percentages keep the whole scale, other charts fit both of their lines", () => {
  const rain = drawn("precip", 300);
  assert.equal(rain.points[0].y, rain.bottom, "nothing at 0%");
  assert.equal(rain.others.length, 0);
  const { points, others, bottom } = drawn("temp", 300);
  for (const { y } of [...points, ...others]) assert.ok(y > 14 && y < bottom);
  assert.ok(others.every(({ y }, hour) => y > points[hour].y), "what it feels like is colder, so lower");
  assert.ok(drawn("wind", 300).points.every(({ y }) => Number.isFinite(y)), "a day without a change");
});

test("the mouse finds the nearest hour, also beside the line", () => {
  const layout = drawn("temp", 300);
  const [, one, two] = layout.points;
  assert.deepEqual([-40, 0, one.x + 2, two.x - 1, 299, 900].map((x) => hourAt(layout, x)), [0, 0, 1, 2, 23, 23]);
});

test("the line passes through every hour", () => {
  const path = pathThrough([{ x: 0, y: 10 }, { x: 10, y: 20 }, { x: 20, y: 5 }]);
  assert.equal(path, "M 0.00 10.00 C 5.00 10.00, 5.00 20.00, 10.00 20.00 C 15.00 20.00, 15.00 5.00, 20.00 5.00");
  assert.equal(pathThrough([]), "");
});

test("the top of the card says how it is now, and sums up every other day", () => {
  const later = { longName: "Saturday", desc: "Rain", icon: "rain", hi: 16, lo: 3, feelsHi: 14, windMax: "9.0", windDirDom: "W", gustsMax: "20", uvMax: "2.0", cloudsMid: 80, precipSum: "1.5", hourly: { humidity: day((hour) => hour) } };
  const current = { temp: 9, desc: "Clear sky", iconType: "sun", isDay: false, uvLevel: "Low" };
  const card = { current, days: [{ ...later, longName: "Today", desc: "Overcast", icon: "cloud" }, later] };
  const now = conditionsOf(card, 0);
  assert.deepEqual([now.longName, now.temp, now.hi, now.desc, now.icon], ["Today", 9, 16, "Clear sky", "moon"], "not the day's worst, and no sun at night");
  assert.equal(conditionsOf({ ...card, current: { ...current, isDay: true } }, 0).icon, "sun");
  const next = conditionsOf(card, 1);
  assert.deepEqual([next.temp, next.desc, next.icon, next.humidity, next.uvLevel, next.isDay], [16, "Rain", "rain", 12, "", true]);
});
