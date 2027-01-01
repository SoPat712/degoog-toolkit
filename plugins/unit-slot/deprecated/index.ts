let template = "";
function t(key) {
  return `{{ t:plugin-unit-slot.${key} }}`;
}
import convert, { UNITS } from "../convert-units.ts";
import { readSearchPhrases } from "../search-phrases.ts";
import { amountLast, amountOf, pickWhole, readForeignWords } from "../search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "../typed-numbers.ts";

// The card converts with the table it was rendered with, in a single-quoted attribute.
const UNITS_ATTRIBUTE = JSON.stringify(UNITS).replace(/&/g, "&amp;").replace(/'/g, "&#39;");

const ALIASES = {
  ltr: "l",
  ltrs: "l",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  yrd: "yd",
  yrds: "yd",
  yr: "year",
  yrs: "year",
  sqft: "ft2",
  sqm: "m2",
  sqkm: "km2",
  sqmi: "mi2",
  sqin: "in2",
  floz: "fl-oz",
  "fl oz": "fl-oz",
  "fluid ounce": "fl-oz",
  "fluid ounces": "fl-oz",
  kph: "km/h",
  mph: "m/h",
  c: "C",
  f: "F",
  k: "K",
  sec: "s",
  secs: "s",
  mins: "min",
  hr: "h",
  hrs: "h",
  lbs: "lb",
  gals: "gal",
  qts: "qt",
  pt: "pnt",
  pts: "pnt",
  tbsp: "Tbs",
  tbsps: "Tbs",
  kms: "km",
  cms: "cm",
  mls: "ml",
  meter: "m",
  meters: "m",
  metre: "m",
  metres: "m",
  kilometer: "km",
  kilometers: "km",
  centimeter: "cm",
  centimeters: "cm",
  millimeter: "mm",
  millimeters: "mm",
  gram: "g",
  grams: "g",
  kilogram: "kg",
  kilograms: "kg",
  milligram: "mg",
  milligrams: "mg",
  celsius: "C",
  centigrade: "C",
  fahrenheit: "F",
  kelvin: "K",
  stones: "st",
  horsepower: "hp",
  atmosphere: "atm",
  atmospheres: "atm",
  cal: "kcal",
  cals: "kcal",
  kilo: "kg",
  kilos: "kg",
  kilocalorie: "kcal",
  kilocalories: "kcal",
  lightyear: "ly",
  lightyears: "ly",
};

const SUPPORTED_MEASURES = convert().measures();
const CASED_DIGITAL_ALIASES = new Map();

// "kilometres" and "liters" as well as "kilometers" and "litres".
const bothSpellings = (name) => {
  const other = /met(?:er|re)|lit(?:er|re)|gram/.test(name)
    ? name.replace(/(met|lit)(er|re)/g, (_, stem, end) => stem + (end === "er" ? "re" : "er")).replace(/gram(?=s?\b)/g, "gramme")
    : name;
  return other === name ? [name] : [name, other];
};

const ALL_UNITS = [];
for (const measure of SUPPORTED_MEASURES) {
  for (const abbr of convert().possibilities(measure)) {
    const desc = convert().describe(abbr);
    ALL_UNITS.push(desc);
    if (measure === "digital" || measure === "dataRate") {
      CASED_DIGITAL_ALIASES.set(abbr, abbr);
      if (abbr.startsWith("K") && abbr.includes("B")) CASED_DIGITAL_ALIASES.set("k" + abbr.slice(1), abbr);
      if (measure === "dataRate") {
        const perSecond = abbr.replace("/s", "ps");
        CASED_DIGITAL_ALIASES.set(perSecond, abbr);
        ALIASES[perSecond.toLowerCase()] = abbr;
      }
    }
    ALIASES[abbr.toLowerCase()] = abbr;
    const sing = desc.singular.toLowerCase();
    const plur = desc.plural.toLowerCase();
    for (const name of [sing, plur].flatMap(bothSpellings)) {
      addAlias(name, abbr);
      addNameVariants(name, abbr);
    }
  }
}

// Lowercase storage shorthand keeps its familiar byte meaning. Rate shorthand
// such as mbps means bits; an explicit uppercase B always means bytes.
for (const prefix of ["", "K", "M", "G", "T", "P", "E", "Ki", "Mi", "Gi", "Ti", "Pi", "Ei"]) {
  const bit = prefix + "b";
  const byte = prefix + "B";
  const lower = prefix.toLowerCase();
  for (const alias of [lower + "bps", lower + "bit/s", lower + "bits/s", lower + "b/s"]) ALIASES[alias] = bit + "/s";
  for (const alias of [lower + "bit", lower + "bits"]) ALIASES[alias] = bit;
  for (const alias of [lower + "byte", lower + "bytes"]) ALIASES[alias] = byte;
  for (const alias of [lower + "byte/s", lower + "bytes/s"]) ALIASES[alias] = byte + "/s";
}

// "t" is the SI symbol for the metric tonne; the converter's "t" is the US short
// ton, which stays reachable through "ton" and "short ton".
for (const alias of ["t", "tonne", "tonnes", "metric ton", "metric tons"]) ALIASES[alias] = "mt";
for (const alias of ["short ton", "short tons"]) ALIASES[alias] = "t";
// Micro prefixes are normalised from µ/μ to "u" before matching.
for (const alias of ["ug", "ugs"]) ALIASES[alias] = "mcg";

// Qualified units the converter doesn't know. Refusing beats silently
// answering with the statute mile, US gallon, or short ton.
const UNSUPPORTED_UNIT_RE =
  /\b(?:nautical\s+miles?|n\.?\s?mi|(?:imperial|uk|british)\s+(?:gallons?|gal|pints?|pnt|pt|quarts?|qt|cups?|fluid\s+ounces?|fl\.?\s*oz|tons?)|metric\s+(?:cups?|teaspoons?|tablespoons?)|long\s+tons?)\b/i;

function resolveAlias(raw) {
  const exact = CASED_DIGITAL_ALIASES.get(raw);
  if (exact) return exact;
  const rate = raw.match(/^([kmgtpe](?:i)?)?([bB])(?:\/s|ps)$/i);
  if (rate) {
    const prefix = rate[1] ? rate[1][0].toUpperCase() + (rate[1].length > 1 ? "i" : "") : "";
    return CASED_DIGITAL_ALIASES.get(prefix + rate[2] + "/s");
  }
  return ALIASES[raw.toLowerCase()];
}

const COMMAND_PREFIX_RE = /^!(unit|convert|conv)\b/i;
const CONVERTER_LAUNCHER_RE =
  /^(?:(?:unit|measurement)\s+convert(?:er|or)|unit\s+conversion|convert\s+units?|conversion\s+calculator)\s*[?!.,;:]*$/i;
const GLUED_CONNECTORS = ["into", "to", "in"];

const COMPACT_ALIASES = new Map();
const CASED_COMPACT_ALIASES = new Map();
for (const [alias, abbr] of CASED_DIGITAL_ALIASES) {
  CASED_COMPACT_ALIASES.set(compactUnit(alias, true), abbr);
}
for (const [alias, abbr] of Object.entries(ALIASES)) {
  const compact = compactUnit(alias);
  if (compact && !COMPACT_ALIASES.has(compact)) {
    COMPACT_ALIASES.set(compact, abbr);
  }
}

function resolveCompactAlias(raw) {
  return CASED_COMPACT_ALIASES.get(raw) || resolveAlias(raw) || COMPACT_ALIASES.get(raw.toLowerCase());
}

// Standalone amounts only: a digit glued to letters ("m2", "ft3") is part of a
// unit. Alternatives run from most to least specific; the trailing lookahead
// rejects partial matches such as "1" out of "1,5,3".
const AMOUNT_RE =
  /(?<![\p{L}\p{N}_.,'\/-])(-?)(?:(\d+)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d{1,3}(?:([,' ])\d{3})(?:\8\d{3})*(?:\.\d+)?)|(\d+),(\d{1,2})|(\d*\.\d+|\d+))(?![\d.,'\/]*\d)/u;

function findAmount(text) {
  const match = AMOUNT_RE.exec(text);
  if (!match) return null;
  const sign = match[1] ? -1 : 1;
  let value;
  if (match[2] !== undefined) {
    value = Number(match[2]) + Number(match[3]) / Number(match[4]);
  } else if (match[5] !== undefined) {
    value = Number(match[5]) / Number(match[6]);
  } else if (match[7] !== undefined) {
    value = Number(match[7].replace(/[,' ]/g, ""));
  } else if (match[9] !== undefined) {
    value = Number(`${match[9]}.${match[10]}`);
  } else {
    value = Number(match[11]);
  }
  return { value: sign * value, index: match.index, end: match.index + match[0].length };
}

// A conversion is a whole sentence made of amounts, units, connectors and a few
// filler words. Any other word means the search is about something else, however
// many units it mentions ("shortest day of the year 2026", "24 hour gym day
// pass", "50 inch tv in feet").
const CONNECTOR_WORDS = new Set([
  "to", "into", "in", "=", "is", "are", "equal", "equals",
  // The same connector in the other languages the plugin ships.
  "en", "em", "à", "zu", "nach", "para", "в", "у", "до",
]);
const FILLER_WORDS = new Set([
  "please", "from", "convert", "converted", "converting", "converter", "conversion", "conversions",
  "calculate", "calculator", "calc", "change", "turn", "what", "what's", "whats", "how", "many",
  "much", "far", "long", "tall", "high", "heavy", "hot", "cold", "big", "deep", "fast", "there",
  "do", "does", "the", "an", "one", "about", "approximately", "exactly", "equivalent", "formula",
]);

const NUMBER_WORDS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, dozen: 12, twenty: 20, thirty: 30, fifty: 50, hundred: 100, thousand: 1000,
};

function normalizeConversionText(query) {
  return String(query)
    .trim()
    .replace(/^((?:convert|what(?:'s|\s+is)|how\s+(?:much|many\s+\S+)\s+(?:is|are|in))\s+)?(?:a\s+)?(two|three(?!\s+quarters\s+of)|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|twenty|thirty|fifty|hundred|thousand)\s+(?=\p{L})/iu,
      (match, lead, word) => `${lead || ""}${NUMBER_WORDS[word.toLowerCase()]} `)
    .replace(/\bthree\s+quarters\s+of\s+an?\s+/gi, "0.75 ")
    .replace(/\b(?:one\s+)?half\s+an?\s+/gi, "0.5 ")
    .replace(/\b(?:a\s+)?quarter\s+(?:of\s+)?an?\s+(?=\p{L})/giu, "0.25 ")
    .replace(/[µμ]s\b/g, "mu")
    .replace(/[µμ]/g, "u")
    .replace(/²|\^2\b/g, "2")
    .replace(/³|\^3\b/g, "3")
    // 5'10, 5'10" and 5′10″ are feet and inches.
    .replace(/(\d+)\s*['’′]\s*(\d+(?:\.\d+)?)\s*(?:"|”|″|'')?(?=\s|$)/g, "$1 ft $2 in")
    .replace(/(\d)\s*°\s*/g, "$1 ")
    .replace(/(\d)([a-z]+)/gi, "$1 $2")
    .replace(/\b(sq|cu)\.?\s+(?=(?:ft|in|yd|mi|km|cm|mm|m)\b)/gi, "$1")
    // "degrees" alone is an angle; before a scale it is part of the unit.
    .replace(/\b(?:degrees?|deg)\s+(?=(?:c|f|k|celsius|centigrade|fahrenheit|kelvin)\b)/gi, "")
    .replace(/=/g, " = ")
    .replace(/[?!,;:]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveUnitWord(word) {
  const direct = resolveAlias(word) || resolveCompactAlias(compactUnit(word, true));
  if (direct) return direct;
  return /s$/i.test(word) && word.length > 2 ? resolveAlias(word.slice(0, -1)) || null : null;
}

// Longest name first, so "fluid ounces" and "miles per hour" stay one unit.
function matchUnitAt(words, index) {
  for (let length = Math.min(4, words.length - index); length > 1; length -= 1) {
    const unit = resolveAlias(words.slice(index, index + length).join(" "));
    if (unit) return { unit, length };
  }
  const unit = resolveUnitWord(words[index]);
  return unit ? { unit, length: 1 } : null;
}

// "1GBtoGb", "tokg" and "lbto": a connector glued to one or both units.
function splitGluedWord(word, hasAmount) {
  const compact = compactUnit(word, true);
  const lower = compact.toLowerCase();
  for (const connector of GLUED_CONNECTORS) {
    // Without an amount "hind" would read as hours in days.
    if (!hasAmount && connector === "in") continue;
    for (let i = 1; i < lower.length - connector.length; i += 1) {
      if (!lower.startsWith(connector, i)) continue;
      const left = resolveCompactAlias(compact.slice(0, i));
      const right = resolveCompactAlias(compact.slice(i + connector.length));
      if (left && right) return [{ unit: left }, { connector: true }, { unit: right }];
    }
    if (!hasAmount || lower.length <= connector.length) continue;
    if (lower.startsWith(connector)) {
      const right = resolveCompactAlias(compact.slice(connector.length));
      if (right) return [{ connector: true }, { unit: right }];
    }
    if (lower.endsWith(connector)) {
      const left = resolveCompactAlias(compact.slice(0, -connector.length));
      if (left) return [{ unit: left }, { connector: true }];
    }
  }
  return null;
}

// Returns the sentence as amount, unit and connector tokens, or null when a word
// has no place in a conversion. An explicit !convert skips such words instead.
function tokenizeConversion(text, skipUnknown) {
  const tokens = [];
  const isUnit = (token) => token?.unit !== undefined;
  let rest = text;
  const words = [];
  for (let amount = findAmount(rest); amount; amount = findAmount(rest)) {
    if (!Number.isFinite(amount.value)) return null;
    words.push(...rest.slice(0, amount.index).split(" ").filter(Boolean), amount);
    rest = rest.slice(amount.end);
  }
  words.push(...rest.split(" ").filter(Boolean));
  const hasAmount = words.some((word) => typeof word !== "string");
  let articleBeforeLastUnit = false;

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const last = tokens[tokens.length - 1];
    if (typeof word !== "string") {
      tokens.push({ amount: word.value });
      continue;
    }
    const lower = word.toLowerCase().replace(/\.$/, "");
    const next = words[i + 1];

    // "in" is inches unless it sits between two units.
    if (CONNECTOR_WORDS.has(lower) && (lower !== "in" || ((isUnit(last) || last?.connector) && next !== undefined))) {
      if (isUnit(last)) tokens.push({ connector: true });
      else if (/^(?:to|into)$/.test(lower) && !skipUnknown) return null;
      continue;
    }
    if (lower === "a" && next !== undefined && !CONNECTOR_WORDS.has(String(next).toLowerCase())) {
      articleBeforeLastUnit = Boolean(last?.connector);
      continue;
    }
    if (lower === "and" && isUnit(last) && typeof next === "object") continue;

    const stringRun = [];
    for (let j = i; typeof words[j] === "string" && j < i + 4; j += 1) stringRun.push(words[j]);
    const match = matchUnitAt(stringRun, 0);
    if (match) {
      tokens.push({ unit: match.unit });
      i += match.length - 1;
      continue;
    }
    if (FILLER_WORDS.has(lower)) {
      if (/^(?:an|one|the)$/.test(lower)) articleBeforeLastUnit = Boolean(last?.connector);
      continue;
    }
    const glued = splitGluedWord(word, hasAmount);
    if (glued) tokens.push(...glued);
    else if (!skipUnknown || /\d/.test(word)) return null;
  }
  return { tokens, articleBeforeLastUnit };
}

// 5 ft 10 in, 12 st 5 lb: one amount in the smallest unit named.
function combineAmounts(parts) {
  const smallest = parts[parts.length - 1].unit;
  let total = 0;
  for (let i = 0; i < parts.length; i += 1) {
    if (i > 0) {
      const step = normalizeUnitPair(parts[i - 1].unit, parts[i].unit);
      if (!step || convert(1).from(step.from).to(step.to) <= 1) return null;
    }
    total += parts[i].unit === smallest
      ? parts[i].amount
      : convert(parts[i].amount).from(parts[i].unit).to(smallest);
  }
  // Drop binary noise such as 69.99999999999999.
  return { amount: Number(total.toPrecision(12)), unit: smallest };
}

function parseQuery(query) {
  if (query.trim().startsWith("#")) return null;

  const normalized = normalizeConversionText(query);
  if (UNSUPPORTED_UNIT_RE.test(normalized)) return null;

  const explicitCommand = COMMAND_PREFIX_RE.test(normalized);
  const text = normalized.replace(COMMAND_PREFIX_RE, "").trim();
  if (CONVERTER_LAUNCHER_RE.test(normalized) || (explicitCommand && !text)) {
    return { amount: 1, from: "m", to: "ft", measure: "length" };
  }

  const parsed = tokenizeConversion(text, explicitCommand);
  if (!parsed) return null;
  const { tokens, articleBeforeLastUnit } = parsed;
  const shape = tokens
    .map((token) => (token.connector ? "T" : token.unit !== undefined ? "U" : "A"))
    .join("")
    .replace(/T+/g, "T");
  const units = tokens.filter((token) => token.unit !== undefined).map((token) => token.unit);
  const amounts = tokens.filter((token) => token.amount !== undefined).map((token) => token.amount);
  const howMany = /\bhow\s+many\b/i.test(text);
  const pair = (amount, from, to) => {
    const resolved = normalizeUnitPair(from, to);
    return resolved ? { amount, ...resolved } : null;
  };

  if (shape === "AUTU") return pair(amounts[0], units[0], units[1]);
  if (shape === "AUU") {
    const resolved = pair(amounts[0], units[0], units[1]);
    // "30 day month" and "40 hour week" describe a period, not a conversion.
    return resolved?.measure === "time" && !explicitCommand ? null : resolved;
  }
  if (shape === "UTU") {
    // "how many feet in a mile" and "feet in a mile" ask for one mile in feet.
    return howMany || articleBeforeLastUnit
      ? pair(1, units[1], units[0])
      : pair(1, units[0], units[1]);
  }
  if (shape === "UTAU" || (shape === "UAU" && (howMany || explicitCommand))) {
    return pair(amounts[0], units[1], units[0]);
  }
  if (/^(?:AU){2,}T?U$/.test(shape)) {
    const target = units.pop();
    const combined = combineAmounts(units.map((unit, i) => ({ unit, amount: amounts[i] })));
    return combined && pair(combined.amount, combined.unit, target);
  }
  return null;
}

function addAlias(alias, abbr) {
  const normalized = String(alias).trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized) ALIASES[normalized] = abbr;
}

function addNameVariants(name, abbr) {
  const variants = new Set([name]);
  variants.add(name.replace(/-/g, " "));
  variants.add(name.replace(/litres\b/g, "liters"));
  variants.add(name.replace(/litre\b/g, "liter"));
  variants.add(name.replace(/metres\b/g, "meters"));
  variants.add(name.replace(/metre\b/g, "meter"));
  variants.add(name.replace(/amperes\b/g, "amps"));
  variants.add(name.replace(/ampere\b/g, "amp"));

  for (const variant of variants) {
    addAlias(variant, abbr);
    if (variant.includes("-")) addAlias(variant.replace(/-/g, " "), abbr);
  }
}

function normalizeUnitPair(from, to) {
  if (from === to) return null;
  try {
    let fromDesc = convert().describe(from);
    let toDesc = convert().describe(to);

    if (from === "oz" && toDesc.measure === "volume") {
      from = "fl-oz";
      fromDesc = convert().describe(from);
    }
    if (to === "oz" && fromDesc.measure === "volume") {
      to = "fl-oz";
      toDesc = convert().describe(to);
    }
    if (from === to) return null;

    if (fromDesc.measure === toDesc.measure) {
      return { from, to, measure: fromDesc.measure };
    }
  } catch {}

  return null;
}

function compactUnit(value, preserveCase = false) {
  const normalized = String(value)
    .replace(/\u00b5/g, "u")
    .replace(/\u03bc/g, "u")
    .replace(/\u00b2/g, "2")
    .replace(/\u00b3/g, "3")
    .replace(/[^a-z0-9]+/gi, "");
  return preserveCase ? normalized : normalized.toLowerCase();
}

// Written the same in every language, so the phrase files only hold the names of the units.
const SYMBOLS = {
  unit: {
    km: ["km"], m: ["m"], cm: ["cm"], mm: ["mm"], mi: ["mi"], yd: ["yd"], ft: ["ft"], inch: ["inch"],
    kg: ["kg"], g: ["g"], mg: ["mg"], ug: ["µg"], t: ["t"], lb: ["lb", "lbs"], oz: ["oz"],
    l: ["l"], ml: ["ml"], cl: ["cl"], dl: ["dl"], gal: ["gal"], "fl oz": ["fl oz"],
    m3: ["m³", "m3"], cm3: ["cm³", "cm3"], ft3: ["ft³", "ft3"],
    mm2: ["mm²", "mm2"], cm2: ["cm²", "cm2"], m2: ["m²", "m2"], km2: ["km²", "km2"], ft2: ["ft²", "ft2", "sqft", "sq ft"], ha: ["ha"],
    c: ["°c", "c"], f: ["°f", "f"], k: ["k"],
    "km/h": ["km/h", "kmh"], mph: ["mph"], "m/s": ["m/s"], "ft/s": ["ft/s"], knot: ["kn"],
    KB: ["kb"], MB: ["mb"], GB: ["gb"], TB: ["tb"], Mb: ["mbit"], Gb: ["gbit"], "MB/s": ["mb/s"], "Mb/s": ["mbit/s", "mbps"], "Gb/s": ["gbit/s", "gbps"],
    pa: ["pa"], hpa: ["hpa", "mbar"], kpa: ["kpa"], bar: ["bar"], atm: ["atm"], psi: ["psi"], mmhg: ["mmhg"],
    w: ["w"], kw: ["kw"], wh: ["wh"], kwh: ["kwh"], j: ["j"], kj: ["kj"], kcal: ["kcal"],
  },
  time: { s: ["s"], min: ["min"], h: ["h"] },
};

// Amounts the phrases can't hold: "1/2 cup", "1m80", 5'10" and "minus 10".
function plainAmounts(query) {
  return query.replace(/º/g, "°")
    .replace(/(?<![\d.,/])(?:(\d+)\s+)?(\d+)\/([1-9]\d*)(?=\s*\p{L})/gu, (typed, whole, part, of) => String(Number(whole || 0) + part / of))
    .replace(/(\d+)\s*['’′]\s*(\d+(?:\.\d+)?)\s*(?:"|”|″|'')?(?=\s|$)/g, (typed, feet, inches) => `${feet * 12 + Number(inches)} inch`)
    .replace(/(?<![\d.,])(\d)\s?m\s?(\d\d)(?!\d)/gi, "$1.$2 m")
    .replace(/(?<!\p{L})(?:minus|menos|moins|meno|минус|мінус)\s+(?=\d)/giu, "-");
}

let inOtherLanguages = () => [];
let isForeign = () => false;
// Every word the English parser reads.
const isEnglish = (word) => CONNECTOR_WORDS.has(word) || FILLER_WORDS.has(word) || word in NUMBER_WORDS || Boolean(resolveUnitWord(word));

function isTranslation(q) {
  return /\b(translate|translation|say|говорить|mean|meaning)\b/i.test(q) ||
         /how (do|would|can) you say\b/i.test(q);
}

// Nobody asks for a conversion in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

function isConversion(query) {
  const q = query.trim();
  if (q.length < 3) return false;
  if (COMMAND_PREFIX_RE.test(q)) return true;
  return !isTranslation(q) && parseQuery(q) !== null;
}

// "1.500 km en m" and "1.500 meter in km" are conversions in English too, but there they start from one and a half.
const OTHER_LANGUAGE_RE = /\s(?:en|em|à|a|zu|nach|para)\s|\d\s*\p{L}*(?:meter|liter|gramm|watt|joule|byte|yard)\s/iu;

// "10 meilen in km" is answered as "10 miles to kilometers".
function readQuery(query, lang) {
  const typed = String(query || "");
  const plain = groupsWithPoint(lang) || OTHER_LANGUAGE_RE.test(typed) ? withoutPointGroups(typed) : typed;
  return pickWhole(typed, withPointDecimals(plain, lang), inOtherLanguages, isForeign, isConversion);
}

export const slot = {
  id: "unit-slot",
  name: "Unit Converter",
  description:
    "Unit converter for length, mass, volume, temperature, and more. Supports fuzzy natural queries like '25.4oz toml'.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["above-results", "knowledge-panel"],

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    const phrases = await readSearchPhrases(ctx, { words: () => SYMBOLS });
    const readings = withPlainNumbers((query) => phrases(query).map(amountOf(query, phrases)).filter(Boolean).map(amountLast(query, phrases)), { decimals: true });
    isForeign = await readForeignWords(ctx, { words: () => SYMBOLS, isKnown: isEnglish });
    inOtherLanguages = (query) => readings(plainAmounts(query));
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    return Boolean(readQuery(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const asked = readQuery(query, context?.locale || context?.lang);
    const parsed = asked && parseQuery(asked.search);
    if (!parsed) return { html: "" };

    const { amount, from, to, measure } = parsed;

    let result = 0;
    try {
      result = convert(amount).from(from).to(to);
    } catch { return { html: "" }; }
    if (!Number.isFinite(result)) return { html: "" };

    const amountStr = _fmtAmount(amount);
    const resultStr = _fmt(result);

    const html = template
      .split("{{t_unit_converter}}")
      .join(t("unitConverter", context))
      .split("{{units}}")
      .join(UNITS_ATTRIBUTE)
      .split("{{from_code}}")
      .join(from)
      .split("{{to_code}}")
      .join(to)
      .split("{{from_label}}")
      .join(_esc(unitSymbol(from)))
      .split("{{to_label}}")
      .join(_esc(unitSymbol(to)))
      .split("{{amount_short}}")
      .join(_fmt(amount))
      .split("{{amount_len}}")
      .join(String(amountStr.length))
      .split("{{result_len}}")
      .join(String(resultStr.length))
      .split("{{amount_for_js}}")
      .join(amount)
      .split("{{amount}}")
      .join(amountStr)
      .split("{{result}}")
      .join(resultStr)
      .split("{{measure}}")
      .join(measure)
      .split("{{measure_label}}")
      .join(t(`categories.${measure}`));

    return { html, title: "" };
  },
};

export const slotPlugin = slot;
export default slot;

// One number style everywhere (answer, equation, tiles): six significant
// digits, grouped, without padding zeros, so 1234567890 B reads 1.23457 GB in
// each place. Whole digits are never rounded away (1,234,567,890), and only
// extreme magnitudes switch to exponent form. Mirrors fmt() in card.js.
function _fmt(n) {
  const value = Number(n);
  const magnitude = Math.abs(value);
  if (value !== 0 && (magnitude < 0.000001 || magnitude >= 1e15)) {
    return value.toExponential(5).replace(/\.?0+e/, "e").replace("e+", "e");
  }
  if (magnitude < 1) {
    return value.toLocaleString("en-US", { maximumSignificantDigits: 6 });
  }
  const wholeDigits = Math.floor(Math.log10(magnitude)) + 1;
  return value.toLocaleString("en-US", {
    maximumFractionDigits: Math.max(0, 6 - wholeDigits),
  });
}

// The amount field holds the typed value, grouped but not rounded; an amount too
// small for ten decimals would read 0. Mirrors fmtAmount() in card.js.
function _fmtAmount(n) {
  if (n !== 0 && Math.abs(n) < 0.000001) return String(n);
  return n.toLocaleString("en-US", { maximumFractionDigits: 10 });
}

// Display symbols where the converter's codes read poorly: degree signs, and
// "t" for the metric tonne (the converter's "t" is the US short ton, shown as
// "ton"). Codes themselves stay as they are for conversion.
const UNIT_SYMBOLS = { C: "°C", F: "°F", R: "°R", mt: "t", t: "ton", "m/h": "mph", "fl-oz": "fl oz", pnt: "pt", Tbs: "tbsp" };
function unitSymbol(code) {
  return UNIT_SYMBOLS[code] || code;
}
function _esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
