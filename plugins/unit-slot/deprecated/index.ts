import { asksToConvert, findConversion, load } from "../conversion.ts";
import { UNITS, formatAmount, formatNumber, unitSymbol } from "../units.client.js";

let template = "";

// The card converts with the table it was rendered with, in a single-quoted attribute.
const UNITS_ATTRIBUTE = JSON.stringify(UNITS).replace(/&/g, "&amp;").replace(/'/g, "&#39;");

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
    await load(ctx);
  },

  trigger: asksToConvert,

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    const found = findConversion(query, context);
    return found ? { html: renderCard(found), title: "" } : { html: "" };
  },
};

export const slotPlugin = slot;
export default slot;

function renderCard({ amount, from, to, measure, result }) {
  const values = {
    t_unit_converter: "{{ t:plugin-unit-slot.unitConverter }}",
    units: UNITS_ATTRIBUTE,
    from_code: from,
    to_code: to,
    from_label: unitSymbol(from),
    to_label: unitSymbol(to),
    amount_short: formatNumber(amount),
    amount_len: formatAmount(amount).length,
    result_len: formatNumber(result).length,
    amount_for_js: amount,
    amount: formatAmount(amount),
    result: formatNumber(result),
    measure,
    measure_label: `{{ t:plugin-unit-slot.categories.${measure} }}`,
  };
  return Object.entries(values).reduce((html, [key, value]) => html.split(`{{${key}}}`).join(value), template);
}
