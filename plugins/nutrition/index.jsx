import { extension } from "degoog";
import NutritionCard from "./card.client.jsx";
import { MACROS, MICROS, SHORT_KEYS, asksForFood, configure, findFood, load, servingOptions, shows } from "./foods.ts";

const CALORIES = { key: "calories", unit: "" };

function cardFor({ food, parsed }) {
  const { options, selected } = servingOptions(food, parsed);
  const row = ({ key, unit, dv, sub }) => ({ key, unit, dv, sub, focus: key === parsed.focus, per100: food.nutrients[key] });
  const rowsOf = (items) => items.filter((item) => shows(item, food.nutrients, parsed.focus)).map(row);
  return {
    id: `nutr-serving-${food.fdcId}`,
    name: food.description,
    source: food.dataType,
    sourceUrl: `https://fdc.nal.usda.gov/food-details/${encodeURIComponent(food.fdcId)}/nutrients`,
    servings: options,
    start: selected.grams,
    calories: row(CALORIES),
    macros: rowsOf(MACROS),
    micros: rowsOf(MICROS),
    // Calories and the main nutrients, plus the one the search names.
    short: [CALORIES, ...MACROS, ...MICROS]
      .filter(({ key }) => (key === "calories" || SHORT_KEYS.includes(key) || key === parsed.focus) && Number.isFinite(food.nutrients[key]))
      .map(row),
  };
}

export default extension({
  name: "Nutrition",
  description: "Google-style nutrition facts for foods from USDA FoodData Central.",
  isClientExposed: false,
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
  init: load,
  configure,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksForFood,
    async execute(query, ctx) {
      const found = await findFood(query, ctx);
      return found && <NutritionCard {...cardFor(found)} />;
    },
  },
});
