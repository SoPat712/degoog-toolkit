import { amountText, dvText } from "../amounts.client.js";
import { describeMatch, parseNutritionQuery } from "../nutrition-query.ts";
import { MACROS, SHORT_KEYS, MICROS, servingOptions, shows, load, configure, asksForFood, findFood } from "../foods.ts";

export { extractNutrients, extractPortions, gramsPerMl, chooseFood } from "../foods.ts";
export { describeMatch, parseNutritionQuery } from "../nutrition-query.ts";

let template = "";
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function nutrientRow(item, per100, grams, focus) {
  if (!shows(item, per100, focus)) return "";
  const amount = (per100[item.key] * grams) / 100;
  const classes = ["nutr-row", item.sub ? "nutr-row-sub" : "", focus === item.key ? "nutr-row-focus" : ""].filter(Boolean).join(" ");
  const dv = item.dv
    ? `<td class="nutr-dv" data-nutr-dv="${item.key}" data-nutr-base="${item.dv}">${dvText(amount, item.dv)}</td>`
    : '<td class="nutr-dv"></td>';
  return `<tr class="${classes}"><th scope="row"><span class="nutr-name">{{ t:plugin-nutrition.${item.key} }}</span> <span class="nutr-amount" data-nutr-value="${item.key}" data-nutr-unit="${item.unit}">${amountText(amount, item.unit)}</span></th>${dv}</tr>`;
}

function microItem(item, per100, grams, focus) {
  if (!shows(item, per100, focus)) return "";
  const amount = (per100[item.key] * grams) / 100;
  return `<li class="nutr-micro${focus === item.key ? " nutr-row-focus" : ""}">
      <span class="nutr-micro-name">{{ t:plugin-nutrition.${item.key} }}</span>
      <span class="nutr-micro-amount" data-nutr-value="${item.key}" data-nutr-unit="${item.unit}">${amountText(amount, item.unit)}</span>
      <span class="nutr-micro-dv" data-nutr-dv="${item.key}" data-nutr-base="${item.dv}">${dvText(amount, item.dv)}</span>
    </li>`;
}

export function renderNutritionCard(food, parsed) {
  const { options, selected } = servingOptions(food, parsed);
  const grams = selected.grams;
  const per100 = food.nutrients;
  const id = `nutr-serving-${food.fdcId}`;
  const optionHtml = options
    .map((option) => `<option value="${option.grams}"${option === selected ? " selected" : ""}>${escapeHtml(option.label)}</option>`)
    .join("");
  const micros = MICROS.map((item) => microItem(item, per100, grams, parsed.focus)).join("");
  // Calories and the main nutrients, plus the one the search names.
  const short = [{ key: "calories", unit: "" }, ...[...MACROS, ...MICROS].filter(({ key }) => SHORT_KEYS.includes(key) || key === parsed.focus)]
    .filter(({ key }) => Number.isFinite(per100[key]))
    .map(({ key, unit }) => {
      const amount = (per100[key] * grams) / 100;
      return `<div${key === parsed.focus ? ' class="nutr-short-focus"' : ""}><strong data-nutr-value="${key}" data-nutr-unit="${unit}">${unit ? amountText(amount, unit) : Math.round(amount)}</strong><span>{{ t:plugin-nutrition.${key} }}</span></div>`;
    })
    .join("");
  const sourceUrl = `https://fdc.nal.usda.gov/food-details/${encodeURIComponent(food.fdcId)}/nutrients`;
  const content = `<div class="nutr-head">
      <div class="nutr-heading">
        <div class="nutr-kicker">{{ t:plugin-nutrition.kicker }}</div>
        <h2 class="nutr-title">${escapeHtml(food.description)}</h2>
      </div>
      <div class="nutr-serving">
        <label class="nutr-serving-label" for="${id}">{{ t:plugin-nutrition.amountPer }}</label>
        <select class="nutr-serving-select" id="${id}" data-nutr-serving>${optionHtml}</select>
      </div>
    </div>
    ${short ? `<div class="nutr-short" data-compact-only hidden>${short}</div>` : ""}
    <div class="nutr-body" data-compact-more>
      <div class="nutr-main">
        <div class="nutr-calories${parsed.focus === "calories" ? " nutr-row-focus" : ""}">
          <span class="nutr-calories-label">{{ t:plugin-nutrition.calories }}</span>
          <span class="nutr-calories-value" data-nutr-value="calories" data-nutr-unit="">${Math.round((per100.calories * grams) / 100)}</span>
        </div>
        <table class="nutr-table">
          <thead><tr><th scope="col"><span class="nutr-visually-hidden">{{ t:plugin-nutrition.nutrient }}</span></th><th scope="col" class="nutr-dv">{{ t:plugin-nutrition.dailyValue }}</th></tr></thead>
          <tbody>${MACROS.map((item) => nutrientRow(item, per100, grams, parsed.focus)).join("")}</tbody>
        </table>
      </div>
      ${micros ? `<section class="nutr-side"><h3 class="nutr-side-title">{{ t:plugin-nutrition.vitaminsMinerals }}</h3><ul class="nutr-micros">${micros}</ul></section>` : ""}
    </div>
    <div class="nutr-foot" data-compact-more>
      <span>{{ t:plugin-nutrition.dvNote }}</span>
      <span>{{ t:plugin-nutrition.source }} <a href="${sourceUrl}" target="_blank" rel="noopener">USDA FoodData Central</a> · ${escapeHtml(food.dataType)}</span>
    </div>`;
  const rows = [...MACROS, ...MICROS].filter((item) => shows(item, per100, parsed.focus));
  const per100Json = escapeHtml(JSON.stringify(Object.fromEntries([
    ["calories", per100.calories],
    ...rows.map(({ key }) => [key, per100[key]]),
  ])));
  const source = template || '<div class="nutr-card" data-nutr-card data-nutr-per100="{{per100}}">{{content}}</div>';
  return source.replace(/\{\{per100\}\}/g, per100Json).replace(/\{\{content\}\}/g, content);
}

export const slot = {
  id: "nutrition",
  name: "Nutrition",
  description: "Google-style nutrition facts for foods from USDA FoodData Central.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema: [
    {
      key: "apiKey",
      label: "USDA API key",
      type: "password",
      secret: true,
      description:
        "Optional. The shared demo key allows only about 10 requests an hour. A free personal key from [api.data.gov](https://fdc.nal.usda.gov/api-key-signup) removes the limit.",
    },
  ],

  async init(ctx) {
    template = ctx?.template || "";
    await load(ctx);
  },

  configure,

  trigger: asksForFood,

  async execute(query, context) {
    const found = await findFood(query, context);
    return { title: "", html: found ? renderNutritionCard(found.food, found.parsed) : "" };
  },
};

export const slotPlugin = slot;
export default slot;
