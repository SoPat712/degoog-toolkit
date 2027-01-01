import { roundAmount } from "./amounts.client.js";
import { ENGLISH_TOO, readLocalSearches } from "./local-searches.ts";
import { DESCRIPTORS, describeMatch, foodWords, parseNutritionQuery } from "./nutrition-query.ts";

// What both versions of the card share: USDA's data, the food a search means and its servings.

const FDC_BASE = "https://api.nal.usda.gov/fdc/v1";
const DEMO_KEY = "DEMO_KEY";
// USDA revises these datasets a few times a year; the shared DEMO_KEY allows
// about 10 requests an hour, so a found food is kept for a week.
const FOOD_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_PAUSE_MS = 15 * 60 * 1000;
const SEARCH_TIMEOUT_MS = 5000;
const DETAIL_TIMEOUT_MS = 3000;
const PAGE_SIZE = 50;
// Generic foods first; Branded products are never searched.
const DATA_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"];
const DATA_TYPE_RANK = { "Survey (FNDDS)": 3, "SR Legacy": 2, Foundation: 1 };
const MAX_PORTIONS = 8;
// The plain word means the food on a plate, but USDA's nearest entry for it is fried, baked or still raw.
const AS_EATEN = new Map([
  ["rice", "cooked rice"], ["brown rice", "cooked brown rice"], ["lentil", "cooked lentils"],
  ["pasta", "cooked pasta"], ["spaghetti", "cooked pasta"], ["macaroni", "cooked pasta"], ["noodle", "cooked noodles"],
  ["bean", "cooked pinto beans"], ["navy bean", "cooked navy beans"],
]);
const MILLILITRES = { "fl oz": 29.5735, cup: 236.588 };
// FDA Daily Values for adults and children 4+ (2016 label rule), 2,000 kcal diet.
// `number` is the USDA nutrient number shared by all three datasets. `extra`
// rows only appear when the query asks for that nutrient and USDA has it.
export const MACROS = [
  { key: "fat", number: ["204"], unit: "g", dv: 78 },
  { key: "saturatedFat", number: ["606"], unit: "g", dv: 20, sub: true },
  { key: "transFat", number: ["605"], unit: "g", sub: true, extra: true },
  { key: "polyFat", number: ["646"], unit: "g", sub: true, extra: true },
  { key: "monoFat", number: ["645"], unit: "g", sub: true, extra: true },
  { key: "cholesterol", number: ["601"], unit: "mg", dv: 300 },
  { key: "sodium", number: ["307"], unit: "mg", dv: 2300 },
  { key: "carbs", number: ["205", "205.2"], unit: "g", dv: 275 },
  { key: "fiber", number: ["291"], unit: "g", dv: 28, sub: true },
  { key: "sugar", number: ["269", "269.3"], unit: "g", sub: true },
  { key: "addedSugar", number: ["539"], unit: "g", dv: 50, sub: true, extra: true },
  { key: "protein", number: ["203"], unit: "g", dv: 50 },
];
// What the short version shows next to the calories.
export const SHORT_KEYS = ["fat", "carbs", "protein"];
export const MICROS = [
  { key: "vitaminA", number: ["320"], unit: "µg", dv: 900 },
  { key: "vitaminC", number: ["401"], unit: "mg", dv: 90 },
  { key: "vitaminD", number: ["328"], unit: "µg", dv: 20 },
  { key: "vitaminE", number: ["323"], unit: "mg", dv: 15, extra: true },
  { key: "vitaminK", number: ["430"], unit: "µg", dv: 120, extra: true },
  { key: "thiamin", number: ["404"], unit: "mg", dv: 1.2, extra: true },
  { key: "riboflavin", number: ["405"], unit: "mg", dv: 1.3, extra: true },
  { key: "niacin", number: ["406"], unit: "mg", dv: 16, extra: true },
  { key: "pantothenicAcid", number: ["410"], unit: "mg", dv: 5, extra: true },
  { key: "vitaminB6", number: ["415"], unit: "mg", dv: 1.7 },
  // Daily Values count folate as dietary folate equivalents.
  { key: "folate", number: ["435", "417"], unit: "µg", dv: 400, extra: true },
  { key: "vitaminB12", number: ["418"], unit: "µg", dv: 2.4 },
  { key: "choline", number: ["421"], unit: "mg", dv: 550, extra: true },
  { key: "calcium", number: ["301"], unit: "mg", dv: 1300 },
  { key: "iron", number: ["303"], unit: "mg", dv: 18 },
  { key: "potassium", number: ["306"], unit: "mg", dv: 4700 },
  { key: "magnesium", number: ["304"], unit: "mg", dv: 420 },
  { key: "phosphorus", number: ["305"], unit: "mg", dv: 1250, extra: true },
  { key: "zinc", number: ["309"], unit: "mg", dv: 11, extra: true },
  { key: "copper", number: ["312"], unit: "mg", dv: 0.9, extra: true },
  { key: "manganese", number: ["315"], unit: "mg", dv: 2.3, extra: true },
  { key: "selenium", number: ["317"], unit: "µg", dv: 55, extra: true },
];
// Micrograms per USDA mass unit, to read an amount in the card's unit.
const MICROGRAMS = { G: 1e6, MG: 1e3, UG: 1 };
const CARD_UNITS = { g: "G", mg: "MG", "µg": "UG" };
let runtimeFetch = (...args) => fetch(...args);
let nutritionCache = null;
export let apiKey = "";
let rateLimitedUntil = 0;
let localSearches = () => [];
/** The food and nutrient a search asks about, whichever language it is in. */
function readQuery(query) {
  const own = parseNutritionQuery(query);
  if (own?.words.every((word) => ENGLISH_TOO.has(word))) return own;
  return localSearches(query).map(({ search }) => parseNutritionQuery(search)).find(Boolean) || own;
}
function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") return ctx.useCache(namespace, ttlMs);
  return typeof ctx?.createCache === "function" ? ctx.createCache(ttlMs) : null;
}
// Never logs the address: the API key is in it.
const failed = (why) => console.warn(`[nutrition] USDA FoodData Central did not answer: ${why}`);
async function fetchWithTimeout(fetcher, url, init, timeoutMs) {
  try {
    // The limit runs until the answer has been read, not only until it starts.
    return await fetcher(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${timeoutMs / 1000} s` : error?.message || error);
    throw error;
  }
}
function keyedUrl(path) {
  const url = new URL(`${FDC_BASE}${path}`);
  url.searchParams.set("api_key", apiKey || DEMO_KEY);
  return url.toString();
}
/** Per-100 g amounts keyed by MACROS/MICROS key, in the card units, plus calories. */
export function extractNutrients(foodNutrients) {
  const byNumber = new Map();
  for (const nutrient of Array.isArray(foodNutrients) ? foodNutrients : []) {
    const number = String(nutrient?.nutrientNumber ?? nutrient?.nutrient?.number ?? "");
    const value = Number(nutrient?.value ?? nutrient?.amount);
    const unit = String(nutrient?.unitName ?? nutrient?.nutrient?.unitName ?? "").toUpperCase().replace(/^[µμΜ]/, "U");
    if (number && Number.isFinite(value) && !byNumber.has(number)) byNumber.set(number, { value, unit });
  }
  const values = {};
  // Survey and SR Legacy report Energy as 208; Foundation foods often only carry Atwater energy.
  const kcal = ["208", "958", "957"].map((number) => byNumber.get(number)).find((entry) => entry?.unit === "KCAL");
  const kj = byNumber.get("268");
  if (kcal) values.calories = kcal.value;
  else if (kj?.unit === "KJ") values.calories = kj.value / 4.184;
  for (const { key, number, unit } of [...MACROS, ...MICROS]) {
    const entry = number.map((n) => byNumber.get(n)).find(Boolean);
    if (!entry) continue;
    // A mass in another unit is converted; IU and other units are left out.
    const from = MICROGRAMS[entry.unit];
    const to = MICROGRAMS[CARD_UNITS[unit]];
    if (!entry.unit || entry.unit === CARD_UNITS[unit]) values[key] = entry.value;
    else if (from) values[key] = (entry.value * from) / to;
  }
  return values;
}
function portionLabel(portion) {
  const text = String(portion?.disseminationText || portion?.portionDescription || "").trim();
  if (text) return text;
  const amount = Number(portion?.amount) || 1;
  const unit = portion?.measureUnit?.name && portion.measureUnit.name !== "undetermined" ? portion.measureUnit.name : "";
  return [amount, unit, portion?.modifier].filter(Boolean).join(" ").trim();
}
/** Standard USDA portions, best first, without "Quantity not specified" or duplicates. */
export function extractPortions(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((portion) => ({ label: portionLabel(portion), grams: Number(portion?.gramWeight), rank: Number(portion?.rank ?? portion?.sequenceNumber ?? 999) }))
    .filter(({ label, grams }) => label && Number.isFinite(grams) && grams > 0 && grams <= 5000 && !/quantity not specified/i.test(label))
    .sort((a, b) => a.rank - b.rank)
    .filter(({ label }) => !seen.has(label.toLowerCase()) && seen.add(label.toLowerCase()))
    .slice(0, MAX_PORTIONS)
    .map(({ label, grams }) => ({ label, grams }));
}

/** What a millilitre weighs, by USDA's own fluid ounce or cup of the food, or 0 when it lists neither. */
export function gramsPerMl(list) {
  const volumes = (Array.isArray(list) ? list : []).flatMap((portion) => {
    const [, amount, unit] = portionLabel(portion).match(/^(\d+(?:\.\d+)?) (fl oz|cup)\b(?!.*\bwith ice\b)/i) || [];
    const weight = Number(portion?.gramWeight) / (Number(amount) * MILLILITRES[unit?.toLowerCase()]);
    return weight > 0 && Number.isFinite(weight) ? [{ weight, isOunce: /oz/i.test(unit) }] : [];
  });
  return (volumes.find(({ isOunce }) => isOunce) || volumes[0])?.weight || 0;
}
/** Pick the generic food whose description names the request most plainly. */
export function chooseFood(foods, words) {
  let best = null;
  for (const food of Array.isArray(foods) ? foods : []) {
    if (!DATA_TYPE_RANK[food?.dataType] || !food?.fdcId || !food?.description) continue;
    const match = describeMatch(food.description, words);
    if (!match) continue;
    const nutrients = extractNutrients(food.foodNutrients);
    if (!Number.isFinite(nutrients.calories)) continue;
    // Every extra descriptor costs a little and anything else costs more; a bare
    // "raw" is what a generic produce or egg search means.
    let score = DATA_TYPE_RANK[food.dataType] - 10 * (match.used - 1) - food.description.length * 0.02;
    for (const segment of match.rest) {
      if (segment.length === 1 && segment[0] === "raw") score += 3;
      else score -= segment.every((word) => DESCRIPTORS.has(word)) ? 1 : 4;
    }
    if (!best || score > best.score) best = { score, food, nutrients };
  }
  if (!best) return null;
  return {
    fdcId: best.food.fdcId,
    description: best.food.description,
    dataType: best.food.dataType,
    nutrients: best.nutrients,
    portions: extractPortions(best.food.foodMeasures),
    gramsPerMl: gramsPerMl(best.food.foodMeasures),
  };
}
async function fetchJson(fetcher, url, init, timeoutMs) {
  const response = await fetchWithTimeout(fetcher, url, init, timeoutMs);
  if (response && !response.ok) {
    failed(({ 401: "the API key was refused", 403: "the API key was refused", 429: "the hourly limit is used up" })[response.status] || `HTTP ${response.status}`);
  }
  if (response?.status === 429) {
    rateLimitedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
    return null;
  }
  if (!response?.ok) return null;
  return response.json();
}
/** One search per new food (plus a detail call when the match lacks portions), cached. */
async function lookupFood(parsed, fetcher) {
  const name = AS_EATEN.get(parsed.words.join(" ")) || parsed.food;
  const words = name === parsed.food ? parsed.words : foodWords(name);
  // v3 entries also say what a millilitre weighs.
  const key = `food:v3:${words.join(" ")}`;
  const cached = nutritionCache ? await nutritionCache.get(key) : null;
  if (cached) return cached.food || null;
  if (Date.now() < rateLimitedUntil) return null;

  const payload = await fetchJson(fetcher, keyedUrl("/foods/search"), {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ query: name, dataType: DATA_TYPES, pageSize: PAGE_SIZE, requireAllWords: true }),
  }, SEARCH_TIMEOUT_MS);
  if (!payload || !Array.isArray(payload.foods)) return null;

  const food = chooseFood(payload.foods, words);
  if (food && !food.portions.length) {
    try {
      const detail = await fetchJson(fetcher, keyedUrl(`/food/${food.fdcId}`), { headers: { Accept: "application/json" } }, DETAIL_TIMEOUT_MS);
      food.portions = extractPortions(detail?.foodPortions);
      food.gramsPerMl = gramsPerMl(detail?.foodPortions);
    } catch {
      // The card still works with 100 g alone.
    }
  }
  if (nutritionCache) await nutritionCache.set(key, { food }, food ? FOOD_TTL_MS : MISS_TTL_MS);
  return food;
}
export function servingOptions(food, parsed) {
  const options = food.portions.map(({ label, grams }) => ({ label: `${label} (${roundAmount(grams)} g)`, grams }));
  let selected = options[0] || null;
  if (parsed.hint) selected = options.find(({ label }) => label.toLowerCase().includes(parsed.hint)) || selected;
  if (selected && parsed.count > 1) {
    const multiple = { label: `${parsed.count} × ${selected.label}`, grams: selected.grams * parsed.count };
    options.unshift(multiple);
    selected = multiple;
  }
  const hundred = { label: "100 g", grams: 100 };
  options.push(hundred);
  const volume = parsed.volume && Math.round(parsed.volume.ml * food.gramsPerMl * 10) / 10;
  if (volume || (parsed.grams && parsed.grams !== 100)) {
    const custom = volume
      ? { label: `${parsed.volume.label} (${roundAmount(volume)} g)`, grams: volume }
      : { label: `${roundAmount(parsed.grams)} g`, grams: parsed.grams };
    options.push(custom);
    selected = custom;
  } else if (parsed.grams === 100 || !selected) {
    selected = hundred;
  }
  return { options, selected };
}
// Default rows show whenever USDA has them; extra rows only for the asked nutrient.
export const shows = (item, per100, focus) => Number.isFinite(per100[item.key]) && (!item.extra || item.key === focus);
// Nobody asks for nutrition facts in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;
export async function load(ctx) {
  if (typeof ctx?.fetch === "function") runtimeFetch = ctx.fetch.bind(ctx);
  nutritionCache = createExtensionCache(ctx, "nutrition", FOOD_TTL_MS);
  localSearches = await readLocalSearches(ctx);
}
// Saving the settings, with a new key or the same one, lifts a rate-limit pause.
export function configure(settings) {
  apiKey = String(settings?.apiKey || "").trim();
  rateLimitedUntil = 0;
}
export const asksForFood = (query) => String(query || "").length <= MAX_QUERY_LENGTH && Boolean(readQuery(query));
/** The food a search asks about, its servings and the nutrient it names, or null. */
export async function findFood(query, context) {
  const parsed = readQuery(query);
  if (!parsed) return null;
  const fetcher = typeof context?.fetch === "function" ? context.fetch.bind(context) : runtimeFetch;
  try {
    const food = await lookupFood(parsed, fetcher);
    // Without a cup or fluid ounce from USDA, "500 ml" would be a guess.
    return food && (!parsed.volume || food.gramsPerMl) ? { food, parsed } : null;
  } catch {
    return null;
  }
}
