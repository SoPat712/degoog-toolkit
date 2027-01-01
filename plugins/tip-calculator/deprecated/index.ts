import { loadPhrases, readTip, startingValues } from "../tips.ts";

let template = "";
let enabled = true;
let defaultTipPercent = 15;

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the tip calculator card for matching queries.",
  },
  {
    key: "defaultTipPercent",
    label: "Default Tip Percentage",
    type: "select",
    options: ["10", "15", "18", "20", "25"],
    default: "15",
    description: "Default tip percentage to use if not specified in search query.",
  },
];

export const slot = {
  id: "tip-calculator",
  name: "Tip Calculator",
  description: "Interactive tip calculator with real-time bill split, custom slider parameters, and animations.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    await loadPhrases(ctx);
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
  },

  configure(settings) {
    enabled = settings?.enabled !== false && settings?.enabled !== "false";
    defaultTipPercent = parseInt(settings?.defaultTipPercent || "15", 10);
    if (
      !Number.isFinite(defaultTipPercent) ||
      defaultTipPercent < 0 ||
      defaultTipPercent > 100
    ) {
      defaultTipPercent = 15;
    }
  },

  trigger(query) {
    return enabled && Boolean(readTip(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const request = readTip(query, context?.locale || context?.lang);
    if (!request) return { title: "", html: "" };

    const { bill, tipPercent, split, currency } = startingValues(request, defaultTipPercent);
    // Chinese is the one language here without a singular. card.js then sets the
    // exact form, and again whenever the number changes.
    const singular = split === 1 && !/^zh\b/i.test(context?.locale || context?.lang || "");
    const people = `{{ t:plugin-tip-calculator.people.${singular ? "one" : "other"} }}`;

    return {
      title: "",
      html: (template || "")
        .replaceAll("{{bill}}", bill.toFixed(2))
        .replaceAll("{{tip_percent}}", String(tipPercent))
        .replaceAll("{{split}}", String(split))
        .replaceAll("{{people}}", people)
        .replaceAll("{{currency}}", () => currency)
        // "CHF 0.00" but "$0.00", as card.js writes them.
        .replaceAll("{{zero}}", () => `${currency}${/\p{L}$/u.test(currency) ? "\u00a0" : ""}0.00`),
    };
  },
};

export const slotPlugin = slot;
export default slot;
