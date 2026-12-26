import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

import { slot } from "./index.js";
import convert, { UNITS } from "./convert-units.js";

const shortTemplate = {
  template:
    '<div data-from="{{from_code}}" data-to="{{to_code}}" data-result="{{result}}"></div>',
};
await slot.init(shortTemplate);

test("storage queries distinguish decimal, binary, bits, and lowercase byte shorthand", async () => {
  const cases = [
    ["15 gb to mb", "GB", "MB", "15,000"],
    ["15 GB to MB", "GB", "MB", "15,000"],
    ["15 GiB to MiB", "GiB", "MiB", "15,360"],
    ["1 gib to mib", "GiB", "MiB", "1,024"],
    ["1 GB to GiB", "GB", "GiB", "0.931323"],
    ["1 GB to Gb", "GB", "Gb", "8"],
    ["8 Mb to MB", "Mb", "MB", "1"],
    ["8 b to B", "b", "B", "1"],
    ["1 kb to bytes", "KB", "B", "1,000"],
    ["1 kB to bits", "KB", "b", "8,000"],
    ["1 gibibit to mebibits", "Gib", "Mib", "1,024"],
    ["1GBtoGb", "GB", "Gb", "8"],
  ];
  for (const [query, from, to, result] of cases) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { tab: "all" });
    assert.ok(output.html.includes(`data-from="${from}"`), `${query}: source`);
    assert.ok(output.html.includes(`data-to="${to}"`), `${query}: target`);
    assert.ok(output.html.includes(`data-result="${result}"`), `${query}: ${output.html}`);
  }
});

test("data rates preserve bit/byte case and support binary rates and full names", async () => {
  const cases = [
    ["100 Mbps to MB/s", "Mb/s", "MB/s", "12.5"],
    ["100 mbps to MB/s", "Mb/s", "MB/s", "12.5"],
    ["100 MBps to Mbps", "MB/s", "Mb/s", "800"],
    ["100 mBps to Mbps", "MB/s", "Mb/s", "800"],
    ["100 MBPS to Mbps", "MB/s", "Mb/s", "800"],
    ["100MB/s to Mbps", "MB/s", "Mb/s", "800"],
    ["100MB/stoMb/s", "MB/s", "Mb/s", "800"],
    ["1 GiB/s to MiB/s", "GiB/s", "MiB/s", "1,024"],
    ["1 Gibps to MiB/s", "Gib/s", "MiB/s", "128"],
    ["100 megabits per second to megabytes per second", "Mb/s", "MB/s", "12.5"],
    ["1 bps to GB/s", "b/s", "GB/s", "1.25e-10"],
  ];
  for (const [query, from, to, result] of cases) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { tab: "all" });
    assert.ok(output.html.includes(`data-from="${from}"`), `${query}: source`);
    assert.ok(output.html.includes(`data-to="${to}"`), `${query}: target`);
    assert.ok(output.html.includes(`data-result="${result}"`), `${query}: ${output.html}`);
  }
  assert.equal(slot.trigger("100 Mbps to MB"), false);
  assert.equal(slot.trigger("internet speed 100 Mbps"), false);
});

// The card's own functions, and the unit table as the page carries it.
async function loadCard(lang = "en", strings = {}) {
  await slot.init({ template: await readFile(new URL("./template.html", import.meta.url), "utf8") });
  const { html } = await slot.execute("5 miles to km", { tab: "all" });
  await slot.init(shortTemplate);
  const units = html.match(/ data-units='([^']*)'/)[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  const context = vm.createContext({
    t: (key) => key.split(".").reduce((value, part) => value?.[part], strings) ?? key,
    document: { documentElement: { lang }, readyState: "loading", addEventListener() {} },
    MutationObserver: class { observe() {} },
  });
  const exposed = source.replace("  function escapeLabel(", "  Object.assign(globalThis, { convertAmount, fmt, unitLabel });\n  function escapeLabel(");
  assert.notEqual(exposed, source);
  vm.runInContext(exposed, context);
  return { ...context, units: JSON.parse(units) };
}

test("the card comes to the server's answer for every pair of units", async () => {
  const card = await loadCard();
  assert.deepEqual(card.units, UNITS);
  let pairs = 0;
  for (const measure of convert().measures()) {
    const codes = convert().possibilities(measure);
    for (const from of codes) for (const to of codes) {
      for (const amount of [1, 5, 72, -40, 1 / 3, 1e-11, 1234567.89]) {
        const answer = convert(amount).from(from).to(to);
        assert.ok(Number.isFinite(answer), `${from} to ${to}`);
        assert.equal(card.convertAmount(amount, card.units[measure][from], card.units[measure][to]), answer, `${amount} ${from} to ${to}`);
      }
      pairs += 1;
    }
  }
  assert.ok(pairs > 4000);
  assert.equal(convert(1).from("GB").to("B"), 1e9);
  assert.equal(convert(1).from("GiB").to("B"), 2 ** 30);
  assert.equal(convert(100).from("Mb/s").to("MB/s"), 12.5);
});

test("loads and renders standard unit conversions", async () => {
  assert.equal(slot.trigger("100 lb to kg"), true);

  const output = await slot.execute("100 lb to kg", {
    tab: "all",
  });

  assert.match(output.html, /data-from="lb"/);
  assert.match(output.html, /data-to="kg"/);
  assert.equal(output.title, "");
});

test("renders on main slot path by default (above-results)", async () => {
  assert.equal(slot.trigger("12 ft to in"), true);
  const output = await slot.execute("12 ft to in", { tab: "all" });
  assert.match(output.html, /data-from="ft"/);
  assert.match(output.html, /data-to="in"/);
});

test("opens a default conversion for launcher queries", async () => {
  for (const query of ["unit converter", "convert units", "!unit"]) {
    assert.equal(slot.trigger(query), true);
    const output = await slot.execute(query, { tab: "all" });
    assert.match(output.html, /data-from="m"/);
    assert.match(output.html, /data-to="ft"/);
  }
});

test("renders comma-formatted and small length conversions", async () => {
  const cases = [
    ["16,093 meters to mi", "m", "mi", "9.99973"],
    ["12 ft to mi", "ft", "mi", "0.00227273"],
  ];

  for (const [query, from, to, result] of cases) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { tab: "all" });
    assert.match(output.html, new RegExp(`data-from="${from}"`), query);
    assert.match(output.html, new RegExp(`data-to="${to}"`), query);
    assert.match(output.html, new RegExp(`data-result="${result}"`), query);
  }
});

async function assertConversion(query, from, to, result) {
  assert.equal(slot.trigger(query), true, query);
  const output = await slot.execute(query, { tab: "all" });
  assert.ok(output.html.includes(`data-from="${from}"`), `${query}: source ${output.html}`);
  assert.ok(output.html.includes(`data-to="${to}"`), `${query}: target ${output.html}`);
  assert.ok(output.html.includes(`data-result="${result}"`), `${query}: ${output.html}`);
}

test("parses fractions, mixed numbers, leading decimals, and decimal commas", async () => {
  const cases = [
    ["1/2 cup to ml", "cup", "ml", "118.294"],
    ["3/4 cup to ml", "cup", "ml", "177.441"],
    ["1 1/2 cups to ml", "cup", "ml", "354.882"],
    ["2 1/4 inch to mm", "in", "mm", "57.15"],
    [".5 kg to lb", "kg", "lb", "1.10231"],
    ["1,5 kg to lb", "kg", "lb", "3.30693"],
    ["1,000 m to km", "m", "km", "1"],
    ["1 000 m to km", "m", "km", "1"],
    ["1,500 kg to lb", "kg", "lb", "3,306.93"],
  ];
  for (const [query, from, to, result] of cases) await assertConversion(query, from, to, result);
  assert.equal(slot.trigger("1.000,50 kg to lb"), false);
  assert.equal(slot.trigger("1/0 cup to ml"), false);
});

test("digits glued to a unit stay part of the unit", async () => {
  await assertConversion("m2 to ft2", "m2", "ft2", "10.7639");
  await assertConversion("m3 to l", "m3", "l", "1,000");
});

test("micro prefixes written with µ or μ keep their scale", async () => {
  await assertConversion("500 µg to mg", "mcg", "mg", "0.5");
  await assertConversion("500 μg to mg", "mcg", "mg", "0.5");
  await assertConversion("5 ug to mg", "mcg", "mg", "0.005");
  await assertConversion("500 µs to ms", "mu", "ms", "0.5");
  // The bundled library has no micrometre, so refuse instead of using metres.
  assert.equal(slot.trigger("1 μm to mm"), false);
});

test("fluid ounces are not split into fragments or collapsed into themselves", async () => {
  await assertConversion("1 fl oz to ml", "fl-oz", "ml", "29.5735");
  await assertConversion("8 fl oz to cups", "fl-oz", "cup", "1");
  await assertConversion("2 fluid ounces to ml", "fl-oz", "ml", "59.1471");
  await assertConversion("12 oz to ml", "fl-oz", "ml", "354.882");
});

test("how many A in B converts one B into A", async () => {
  const cases = [
    ["how many feet in a mile", "mi", "ft", "5,280"],
    ["how many ounces in a pound", "lb", "oz", "16"],
    ["how many cups in a gallon", "gal", "cup", "16"],
    ["how many days in a year", "year", "d", "365.25"],
    ["how many feet are there in a mile?", "mi", "ft", "5,280"],
    ["how many feet in 3 miles", "mi", "ft", "15,840"],
    ["how many ml in 2 cups", "cup", "ml", "473.176"],
  ];
  for (const [query, from, to, result] of cases) await assertConversion(query, from, to, result);
  assert.equal(slot.trigger("how many people in a room"), false);
  assert.equal(slot.trigger("how many calories in a cup of rice"), false);
});

test("qualified units map to the right unit or refuse", async () => {
  await assertConversion("1 metric ton to kg", "mt", "kg", "1,000");
  await assertConversion("1 t to kg", "mt", "kg", "1,000");
  await assertConversion("1 tonne to kg", "mt", "kg", "1,000");
  await assertConversion("1 ton to kg", "t", "kg", "907.185");
  await assertConversion("1 short ton to kg", "t", "kg", "907.185");
  for (const query of [
    "1 nautical mile to km",
    "1 imperial gallon to l",
    "1 uk pint to ml",
    "1 long ton to kg",
  ]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("everyday plural and short unit spellings resolve", async () => {
  const cases = [
    ["460 kg to lbs", "kg", "lb", "1,014.13"],
    ["460 lbs to kg", "lb", "kg", "208.652"],
    ["5 hrs to min", "h", "min", "300"],
    ["5 gals to l", "gal", "l", "18.9271"],
    ["5 qts to l", "qt", "l", "4.73176"],
    ["2 pt to cups", "pnt", "cup", "4"],
    ["5 tbsp to ml", "Tbs", "ml", "73.9338"],
    ["5 kms to mi", "km", "mi", "3.10686"],
  ];
  for (const [query, from, to, result] of cases) {
    assert.equal(slot.trigger(query), true, query);
    const output = await slot.execute(query, { tab: "all" });
    assert.ok(output.html.includes(`data-from="${from}"`), `${query}: source`);
    assert.ok(output.html.includes(`data-to="${to}"`), `${query}: target`);
    assert.ok(output.html.includes(`data-result="${result}"`), `${query}: ${output.html}`);
  }
});

// How many of the first unit make one of each of the others, to at most seven
// digits: from NIST Special Publication 811, appendix B.8, where it lists the
// unit, or else from the SI prefix or the unit's definition.
const REFERENCE = {
  length: { m: 1, mm: 1e-3, cm: 1e-2, km: 1e3, in: 2.54e-2, yd: 9.144e-1, "ft-us": 3.048006e-1, ft: 3.048e-1, mi: 1.609344e3, ly: 9.46073e15 },
  // An acre is 43,560 square feet; NIST lists the one based on the survey foot.
  area: { m2: 1, mm2: 1e-6, cm2: 1e-4, ha: 1e4, km2: 1e6, in2: 6.4516e-4, yd2: 8.361274e-1, ft2: 9.290304e-2, ac: 4.046856e3, mi2: 2.589988e6 },
  // A stone is 14 pounds.
  mass: { kg: 1, mcg: 1e-9, mg: 1e-6, g: 1e-3, mt: 1e3, oz: 2.834952e-2, lb: 4.535924e-1, st: 6.350293, t: 9.071847e2 },
  // The Swedish kitchen measures are 1, 5, 15, 150 and 200 ml; the kanna was 2.617 l.
  volume: {
    l: 1, mm3: 1e-6, cm3: 1e-3, ml: 1e-3, cl: 1e-2, dl: 1e-1, kl: 1e3, m3: 1e3, km3: 1e12,
    krm: 1e-3, tsk: 5e-3, msk: 15e-3, kkp: 0.15, glas: 0.2, kanna: 2.617,
    tsp: 4.928922e-3, Tbs: 1.478676e-2, in3: 1.638706e-2, "fl-oz": 2.957353e-2, cup: 2.365882e-1, pnt: 4.731765e-1, qt: 9.463529e-1, gal: 3.785412, ft3: 2.831685e1, yd3: 7.645549e2,
  },
  each: { ea: 1, dz: 12 },
  time: { s: 1, ns: 1e-9, mu: 1e-6, ms: 1e-3, min: 60, h: 3.6e3, d: 8.64e4, week: 6.048e5, month: 2.6298e6, year: 3.15576e7 },
  partsPer: { ppm: 1, ppb: 1e-3, ppt: 1e-6, ppq: 1e-9 },
  speed: { "m/s": 1, "km/h": 2.777778e-1, "m/h": 4.4704e-1, knot: 5.144444e-1, "ft/s": 3.048e-1 },
  pressure: { Pa: 1, kPa: 1e3, MPa: 1e6, hPa: 1e2, bar: 1e5, atm: 1.01325e5, mmHg: 1.333224e2, torr: 1.333224e2, psi: 6.894757e3, ksi: 6.894757e6 },
  current: { A: 1, mA: 1e-3, kA: 1e3 },
  voltage: { V: 1, mV: 1e-3, kV: 1e3 },
  power: { W: 1, hp: 7.456999e2, mW: 1e-3, kW: 1e3, MW: 1e6, GW: 1e9 },
  reactivePower: { VAR: 1, mVAR: 1e-3, kVAR: 1e3, MVAR: 1e6, GVAR: 1e9 },
  apparentPower: { VA: 1, mVA: 1e-3, kVA: 1e3, MVA: 1e6, GVA: 1e9 },
  energy: { J: 1, kJ: 1e3, Wh: 3.6e3, mWh: 3.6, kWh: 3.6e6, MWh: 3.6e9, GWh: 3.6e12, kcal: 4.184e3 },
  reactiveEnergy: { VARh: 1, mVARh: 1e-3, kVARh: 1e3, MVARh: 1e6, GVARh: 1e9 },
  illuminance: { lx: 1, "ft-cd": 1.076391e1 },
  // One turn is 6.283185 radians or 360 degrees.
  frequency: { Hz: 1, mHz: 1e-3, kHz: 1e3, MHz: 1e6, GHz: 1e9, THz: 1e12, rpm: 1.666667e-2, "deg/s": 2.777778e-3, "rad/s": 1.591549e-1 },
  angle: { rad: 1, deg: 1.745329e-2, grad: 1.570796e-2, arcmin: 2.908882e-4, arcsec: 4.848137e-6 },
};
REFERENCE.pace = { "s/m": 1, "min/km": 60 / 1e3, "min/mi": 60 / REFERENCE.length.mi, "s/ft": 1 / REFERENCE.length.ft };
REFERENCE.digital = { b: 1, B: 8 };
["K", "M", "G", "T", "P", "E"].forEach((prefix, index) => {
  for (const [unit, bits] of [["b", 1], ["B", 8]]) {
    REFERENCE.digital[prefix + unit] = bits * 1000 ** (index + 1);
    REFERENCE.digital[`${prefix}i${unit}`] = bits * 1024 ** (index + 1);
  }
});
REFERENCE.dataRate = Object.fromEntries(Object.entries(REFERENCE.digital).map(([unit, bits]) => [`${unit}/s`, bits]));
REFERENCE.volumeFlowRate = { "l/s": 1 };
for (const code of convert().possibilities("volumeFlowRate")) {
  const [volume, time] = code.split("/");
  REFERENCE.volumeFlowRate[code] = REFERENCE.volume[volume] / REFERENCE.time[time];
}

test("British and American spellings give the same answer", async () => {
  for (const [british, american] of [
    ["5 kilometres to miles", "5 kilometers to miles"],
    ["10 centimetres to inches", "10 centimeters to inches"],
    ["10 square metres to square feet", "10 square meters to square feet"],
    ["5 cubic metres to litres", "5 cubic meters to liters"],
    ["3 millilitres to teaspoons", "3 milliliters to teaspoons"],
    ["100 grammes to ounces", "100 grams to ounces"],
    ["2 kilogrammes to pounds", "2 kilograms to pounds"],
    ["10 metres per second to km/h", "10 meters per second to km/h"],
  ]) {
    assert.equal(slot.trigger(british), true, british);
    const [first, second] = await Promise.all([british, american].map((query) => slot.execute(query)));
    assert.match(first.html, /data-result="[\d.,]+"/, british);
    assert.equal(first.html, second.html, british);
  }
});

test("every unit has the size NIST or its definition gives it", () => {
  assert.deepEqual([...Object.keys(REFERENCE), "temperature"].sort(), convert().measures().sort());
  for (const [measure, sizes] of Object.entries(REFERENCE)) {
    assert.deepEqual(Object.keys(sizes).sort(), convert().possibilities(measure).sort(), measure);
    const [base] = Object.keys(sizes);
    for (const [code, size] of Object.entries(sizes)) {
      const actual = convert(1).from(code).to(base);
      assert.ok(Math.abs(actual - size) <= size * 6e-7, `1 ${code} is ${size} ${base}, not ${actual}`);
    }
  }
});

test("units defined by an exact number use exactly that number", () => {
  const close = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-14, `${actual} != ${expected}`);
  close(convert(5).from("mi").to("mm"), 8046720);
  close(convert(1).from("lb").to("kg"), 0.45359237);
  close(convert(1).from("gal").to("in3"), 231);
  close(convert(1).from("yd3").to("ft3"), 27);
  close(convert(1).from("ft3/min").to("in3/s"), 28.8);
  close(convert(1).from("ac").to("ft2"), 43560);
  close(convert(1).from("mi2").to("ac"), 640);
  close(convert(1).from("gal").to("Tbs"), 256);
  close(convert(1000).from("knot").to("km/h"), 1852);
  close(convert(3600).from("ft/s").to("m/h"), (3600 * 3600) / 5280);
  close(convert(1.609344).from("min/mi").to("min/km"), 1);
  close(convert(760).from("torr").to("atm"), 1);
  close(convert(1).from("psi").to("Pa"), (0.45359237 * 9.80665) / 0.0254 ** 2);
  close(convert(1).from("hp").to("W"), 550 * 0.3048 * 0.45359237 * 9.80665);
  close(convert(1).from("ly").to("km"), (299792458 * 365.25 * 86400) / 1000);
  close(convert(200).from("kcal").to("kJ"), 836.8);
});

test("temperature scales meet at their fixed points", () => {
  // Absolute zero, 0 °F, freezing, where Celsius and Fahrenheit cross, boiling.
  const points = [
    { C: -273.15, K: 0, F: -459.67, R: 0 },
    { C: -40, K: 233.15, F: -40, R: 419.67 },
    { C: 0, K: 273.15, F: 32, R: 491.67 },
    { C: 100, K: 373.15, F: 212, R: 671.67 },
  ];
  for (const point of points) for (const [from, reading] of Object.entries(point)) for (const [to, expected] of Object.entries(point)) {
    const actual = convert(reading).from(from).to(to);
    assert.ok(Math.abs(actual - expected) < 1e-9, `${reading} ${from} is ${expected} ${to}, not ${actual}`);
    if (expected === 0) assert.ok(Object.is(actual, 0), `${reading} ${from} is exactly 0 ${to}, not ${actual}`);
  }
  assert.throws(() => convert(1).from("C").to("m"), /Cannot convert/);
  assert.throws(() => convert(1).from("nope").to("m"), /Unsupported unit/);
});

test("the answer, equation and amount share one number style and readable symbols", async () => {
  await slot.init({ template: await readFile(new URL("./template.html", import.meta.url), "utf8") });
  let output = await slot.execute("1234567890 bytes to gb", { tab: "all" });
  assert.match(output.html, /value="1,234,567,890" style="--uxs-amount-chars: 13"/);
  assert.match(output.html, /<output[^>]*>1\.23457<\/output>/);
  assert.match(output.html, /1,234,567,890 B = 1\.23457 GB/);
  assert.doesNotMatch(output.html, /e9/);

  output = await slot.execute("100 f to c", { tab: "all" });
  assert.match(output.html, /100 °F = 37\.7778 °C/);
  assert.match(output.html, /data-selected="F"/);

  output = await slot.execute("2 metric tons to kg", { tab: "all" });
  assert.match(output.html, /2 t = 2,000 kg/);
  assert.match(output.html, /data-selected="mt"/);

  const [css, client] = await Promise.all(
    ["style.css", "card.js"].map((file) => readFile(new URL(`./${file}`, import.meta.url), "utf8")),
  );
  assert.match(css, /\.uxs-unit-select \{[^}]*border-radius: var\(--theme-radius-pill, 999px\)/s);
  assert.match(client, /var UNIT_SYMBOLS = \{ C: "°C", F: "°F", R: "°R", mt: "t", t: "ton", "m\/h": "mph"/);
  assert.doesNotMatch(client, /compactNumber/);
});

test("unit names are translated, and never just repeat the code", async () => {
  for (const [lang, kilometers] of [["en", "Kilometers"], ["de", "Kilometer"], ["fr", "kilomètres"], ["pt", "quilômetros"], ["zh", "公里"]]) {
    const strings = JSON.parse(await readFile(new URL(`./locales/${lang}.json`, import.meta.url), "utf8"));
    const card = await loadCard(lang, strings);
    assert.equal(card.unitLabel(card.units.length, "km", 2), kilometers);
    for (const units of Object.values(card.units)) for (const [code, [, singular, plural]] of Object.entries(units)) {
      const names = strings["plugin-unit-slot"].units[Array.from(code, (character) => character.codePointAt(0).toString(16)).join("_")];
      assert.ok(names, `${lang}: ${code} has no entry`);
      if (lang === "en") assert.deepEqual(names, { one: singular, other: plural });
      // The bar and the torr really are called that.
      if (plural !== code) assert.notEqual(card.unitLabel(units, code, 2), code, `${lang}: ${code}`);
    }
  }
});

test("no two units share a name", () => {
  const owners = new Map();
  for (const code of convert().measures().flatMap((measure) => convert().possibilities(measure))) {
    const { singular, plural } = convert().describe(code);
    for (const name of new Set([singular, plural])) {
      assert.equal(owners.get(name) ?? code, code, `${name} is both ${owners.get(name)} and ${code}`);
      owners.set(name, code);
    }
  }
});

test("lengths spelled out in centimeters are not read as areas", async () => {
  await slot.init({ template: "{{amount}} {{from_code}} = {{result}} {{to_code}}" });
  for (const [query, answer] of [
    ["5 centimeters to inches", "5 cm = 1.9685 in"],
    ["how many centimeters in an inch", "1 in = 2.54 cm"],
    ["4 square centimeters to mm2", "4 cm2 = 400 mm2"],
    ["5 light years to km", "5 ly = 47,303,652,362,904 km"],
    ["200 kcal to kj", "200 kcal = 836.8 kJ"],
    ["0.00000000001 km to m", "1e-11 km = 1e-8 m"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal((await slot.execute(query, { tab: "all" })).html, answer);
  }
});
