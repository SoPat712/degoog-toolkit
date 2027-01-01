import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { slot } from "./index.js";
import { currencySign, parseTipQuery } from "./parse-tip-query.ts";
import { languageOf } from "./tips.ts";

await slot.init({
  template:
    '<div data-bill="{{bill}}" data-tip-percent="{{tip_percent}}" data-split="{{split}}"></div>',
});
slot.configure({});

test("percentage-of queries are calculations, not tips", () => {
  for (const query of [
    "20% of 150",
    "what is 20% of 150",
    "how much is 20% of 80",
    "100 - 10%",
    "$100 + 15%",
  ]) {
    assert.equal(parseTipQuery(query), null, query);
    assert.equal(slot.trigger(query), false, query);
  }
  // An explicit tip word keeps the tip reading.
  assert.deepEqual(parseTipQuery("tip 20% of 150"), { bill: 150, tipPercent: 20, split: 1 });
});

test("a bill equal to the tip or split is not dropped", () => {
  const cases = [
    ["$20 bill 20% tip", { bill: 20, tipPercent: 20, split: 1 }],
    ["15% tip on $15", { bill: 15, tipPercent: 15, split: 1 }],
    ["$4 bill split 4 ways", { bill: 4, tipPercent: null, split: 4 }],
    ["$1000 bill 10% tip split 10 ways", { bill: 1000, tipPercent: 10, split: 10 }],
    ["20 tip on 20", { bill: 20, tipPercent: 20, split: 1 }],
  ];
  for (const [query, expected] of cases) {
    assert.deepEqual(parseTipQuery(query), expected, query);
  }
});

test("keeps the canonical tip queries and rejects lookalikes", async () => {
  const positives = [
    ["120$ 20% split 4 ways", "120.00", "20", "4"],
    ["120$ 20% tip split 4 ways", "120.00", "20", "4"],
    ["120$ split 4", "120.00", "15", "4"],
    ["20% on 120 bill", "120.00", "20", "1"],
    ["20 percent on 120", "120.00", "20", "1"],
    ["10% on 50", "50.00", "10", "1"],
    ["tip calculator", "50.00", "15", "1"],
  ];
  for (const [query, bill, tip, split] of positives) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { tab: "all" });
    assert.equal(
      output.html,
      `<div data-bill="${bill}" data-tip-percent="${tip}" data-split="${split}"></div>`,
      query,
    );
  }
  for (const query of [
    "gardening tips",
    "calculator",
    "calculate",
    "20% off 120",
    "10% tax on 50",
    "about%3Adebugging%23%2Fruntime%2Fthis-firefox",
  ]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let depth = 0;
  for (let index = source.indexOf("{", start); index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Unterminated ${name}`);
}

test("a new target cancels the animation still running toward the old one", async () => {
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  const frames = new Map();
  let nextFrame = 1;
  const context = vm.createContext({
    requestAnimationFrame(callback) {
      frames.set(nextFrame, callback);
      return nextFrame++;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  });
  vm.runInContext(
    `const animationDuration = 250;
     const currentValues = { totalBill: 0 };
     const activeAnimations = { totalBill: null };
     let currencySign = "$";
     ${extractFunction(source, "formatCurrency")}
     ${extractFunction(source, "animateValue")}`,
    context,
  );
  const flush = (timestamp) => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(timestamp));
  };

  const element = { textContent: "$0.00" };
  context.animateValue("totalBill", 79, element);
  flush(0);
  flush(100);
  // Back to the value the first animation started from, mid-flight.
  context.animateValue("totalBill", 0, element);
  flush(150);
  flush(1000);
  flush(2000);
  assert.equal(element.textContent, "$0.00");
});

test("a tip for a money amount is a bill, a tip for anything else is advice", async () => {
  for (const [query, expected] of [
    ["tip for 45 dollars", { bill: 45, tipPercent: null, split: 1 }],
    ["tip for $45", { bill: 45, tipPercent: null, split: 1 }],
    ["20% tip for 45 dollars", { bill: 45, tipPercent: 20, split: 1 }],
    ["tip for 45 bucks split 3 ways", { bill: 45, tipPercent: null, split: 3 }],
  ]) {
    assert.deepEqual(parseTipQuery(query), expected, query);
    assert.equal(slot.trigger(query), true, query);
  }
  for (const query of ["tips for 45 year olds", "tip for 45", "tips for travel"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  const css = await readFile(new URL("./style.css", import.meta.url), "utf8");
  assert.match(
    css,
    /\.tipcalc-input-suffix-container \{[^}]*border-radius: var\(--theme-radius-pill, 999px\)/s,
  );
});

test("the split says person or people the way each language does", async () => {
  const labels = {
    en: ["person", "people", "people", "people", "people"],
    de: ["Person", "Personen", "Personen", "Personen", "Personen"],
    es: ["persona", "personas", "personas", "personas", "personas"],
    fr: ["personne", "personnes", "personnes", "personnes", "personnes"],
    it: ["persona", "persone", "persone", "persone", "persone"],
    pt: ["pessoa", "pessoas", "pessoas", "pessoas", "pessoas"],
    ru: ["человек", "человека", "человек", "человек", "человек"],
    uk: ["особа", "особи", "осіб", "особа", "осіб"],
    zh: ["人", "人", "人", "人", "人"],
    // Not shipped, so degoog hands these the English strings.
    pl: ["person", "people", "people", "people", "people"],
    ja: ["person", "people", "people", "people", "people"],
  };
  const read = async (language) => JSON.parse(await readFile(new URL(`./locales/${language}.json`, import.meta.url), "utf8"));
  const lookup = (catalog, key) => key.split(".").reduce((node, part) => node?.[part], catalog);
  const english = await read("en");
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  for (const [language, expected] of Object.entries(labels)) {
    const catalog = /^(pl|ja)$/.test(language) ? english : await read(language);
    const context = vm.createContext({
      t: (key) => lookup(catalog, key) ?? lookup(english, key) ?? key,
      document: { documentElement: { lang: language } },
    });
    vm.runInContext(extractFunction(source, "peopleLabel"), context);
    assert.deepEqual([1, 2, 5, 21, 100].map((count) => context.peopleLabel(count)), expected, language);
  }

  // The card is readable before its script runs.
  await slot.init({ template: "{{people}}" });
  const text = async (query, locale) => (await slot.execute(query, { tab: "all", locale })).html;
  assert.equal(await text("tip calculator", "en-US"), "{{ t:plugin-tip-calculator.people.one }}");
  assert.equal(await text("120$ split 4", "en-US"), "{{ t:plugin-tip-calculator.people.other }}");
  assert.equal(await text("tip calculator", "zh-CN"), "{{ t:plugin-tip-calculator.people.other }}");
});

test("the card keeps the sign of the money a search names", async () => {
  for (const [query, sign] of [
    ["20% tip on 50", "$"], ["tip calculator", "$"], ["tip on 80 canadian dollars", "$"],
    ["€45 20% tip", "€"], ["split 90 euros 3 ways", "€"], ["£80 split 4 ways", "£"], ["tip 15% on 80 pounds", "£"],
    ["15% tip on 2000 yen", "¥"], ["10% tip on 90 swiss francs", "CHF"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal(currencySign(query), sign, query);
  }

  const template = await readFile(new URL("./template.html", import.meta.url), "utf8");
  const card = await readFile(new URL("./card.js", import.meta.url), "utf8");
  // The page's own numbers and the ones card.js writes when a value changes.
  const shown = async (query) => {
    await slot.init({ template });
    const { html } = await slot.execute(query, { tab: "all" });
    const sign = html.match(/data-currency="([^"]*)"/)[1];
    const [, setSign] = card.match(/^\s*(currencySign = .*;)$/m);
    const context = vm.createContext({ w: { getAttribute: () => sign } });
    vm.runInContext(`let currencySign; ${setSign}; ${extractFunction(card, "formatCurrency")}`, context);
    return [html.match(/id="tipcalc-total-bill">([^<]*)</)[1], html.match(/currency-symbol">([^<]*)</)[1], context.formatCurrency(1234.5)];
  };
  assert.deepEqual(await shown("20% tip on 50"), ["$0.00", "$", "$1,234.50"]);
  assert.deepEqual(await shown("20% tip on 50 euros"), ["€0.00", "€", "€1,234.50"]);
  assert.deepEqual(await shown("20% tip on 50 chf"), ["CHF\u00a00.00", "CHF", "CHF\u00a01,234.50"]);
});

test("a comma before two digits is a decimal, before three it groups", () => {
  for (const [query, bill] of [
    ["20% tip on 45,50", 45.5], ["20% tip on 1,250.50", 1250.5], ["20% tip on $1,200", 1200], ["$1,234,567 10% tip", 1234567],
  ]) assert.equal(parseTipQuery(query).bill, bill, query);
  assert.equal(parseTipQuery("hsl(120,50%,50%)"), null);
});

test("\"how much to leave\" asks for a tip", () => {
  assert.deepEqual(parseTipQuery("how much to leave on 80 at 18%"), { bill: 80, tipPercent: 18, split: 1 });
  assert.equal(parseTipQuery("how much to leave a job"), null);
});

test("a visitor without a language of its own gets the English words", () => {
  for (const asked of [undefined, "", "*", "c", "xx-notreal-zzzzzzzzzz"]) assert.equal(languageOf(asked), "en", String(asked));
  for (const asked of ["pt-BR", "zh-Hant-TW", "uk"]) assert.equal(languageOf(asked), asked);
});
