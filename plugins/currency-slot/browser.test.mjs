import assert from "node:assert/strict";
import test from "node:test";

import { currenciesLike } from "./converter.client.js";
import { CODES, formatAmount, readTyped } from "./currencies.client.js";
import { fetchHistory } from "./history.client.js";
import { formatPoint, labelledDays, layoutOf } from "./layout.client.js";

const PAIR = { from: "USD", to: "EUR", days: 30 };

test("days under the chart never touch and end on the latest one", () => {
  for (const width of [300, 420, 900]) {
    for (const count of [2, 3, 22, 53, 61, 324]) {
      const { points, room } = layoutOf(Array.from({ length: count }, (_, at) => ({ rate: 1 + at / count })), width);
      const shown = labelledDays(points, points.map(() => "Dec 2026"), room);
      assert.equal(shown.at(-1), count - 1, `${count} days, ${width}px`);
      const gaps = shown.slice(1).map((at, index) => points[at].x - points[shown[index]].x);
      if (count > 2) assert.ok(gaps.every((gap) => gap >= 48), `${count} days, ${width}px: ${gaps}`);
    }
  }
});

test("rates at the chart's side stay readable at any size", () => {
  const sizes = [[5_234_567.8, "5234568"], [162.62, "162.62"], [1.0873, "1.0873"], [0.94311, "0.943110"], [0.0000115, "0.00001150"]];
  for (const [rate, text] of sizes) assert.equal(formatPoint(rate), text);
  const flat = layoutOf([{ rate: 2 }, { rate: 2 }], 400).points;
  assert.ok(flat.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
});

test("the picker finds currencies by code, name and what else they are called", () => {
  globalThis.document = { documentElement: { lang: "de" } };
  try {
    const find = (filter, texts = {}) => currenciesLike(CODES, filter, texts).map(({ code }) => code);
    assert.deepEqual(find("chf"), ["CHF"]);
    assert.ok(find("Franken").includes("CHF"));
    assert.deepEqual(find("loonie", { CAD: "canadian dollar loonie" }), ["CAD"]);
    assert.equal(find(" ").length, CODES.length);
  } finally {
    delete globalThis.document;
  }
});

test("typed amounts are read with their commas and spaces", () => {
  assert.equal(readTyped("1,234.56"), 1234.56);
  assert.equal(readTyped("12 000"), 12000);
  assert.ok(Number.isNaN(readTyped("abc")));
  assert.equal(formatAmount(1234.5, "USD"), "1,234.50");
});

test("past rates are asked once, and again after a failure", async () => {
  let asked = 0;
  const api = async () => {
    asked += 1;
    if (asked === 1) throw new Error("offline");
    return { data: [{ rate: 1 }, { rate: 2 }] };
  };
  assert.equal(await fetchHistory(api, PAIR), null);
  const [first, second] = await Promise.all([fetchHistory(api, PAIR), fetchHistory(api, PAIR)]);
  assert.equal(first.length, 2);
  assert.equal(second, first);
  assert.equal(asked, 2);
});
