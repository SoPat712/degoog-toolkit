import { asksForTime, configure, load, tellTime } from "../world-clock.ts";

let template = "";
let translations = {};
function translate(key, context, values = {}) {
  const locale = String(context?.locale || context?.lang || "en").toLowerCase().split("-")[0];
  return String(translations[locale]?.[key] || translations.en?.[key] || ({ timeIn: "Time in {place}", unknownPlace: 'Could not find a timezone for "{place}".' })[key] || key)
    .replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderUsageCard() {
  return {
    title: "",
    html: `<div class="time-result"><p class="time-card__usage">{{ t:plugin-time.usageLine1 }}</p><p class="time-card__usage">{{ t:plugin-time.usageLine2 }}</p></div>`,
  };
}

function renderTimeCard({ place, timeZone, hour12, time, date }, context) {
  const html = template
    .replaceAll("{{timezone}}", escapeHtml(timeZone))
    .replaceAll("{{hour12}}", escapeHtml(hour12))
    .replaceAll("{{time}}", escapeHtml(time))
    .replaceAll("{{dateLine}}", escapeHtml(date))
    .replaceAll("{{placeLabel}}", escapeHtml(translate("timeIn", context, { place })));

  return { title: "", html };
}

const settingsSchema = [
  {
    key: "timeFormat",
    label: "Clock format",
    type: "select",
    options: ["auto", "12h", "24h"],
    default: "auto",
    description: "12-hour, 24-hour, or follow locale when set to auto.",
  },
  {
    key: "defaultPlace",
    label: "Default place",
    type: "text",
    default: "",
    placeholder: "France",
    description: "Optional place for searches that name none, such as “what time is it”.",
  },
];

const slot = {
  id: "time",
  name: "Time",
  description: "Google-style world clock for cities and countries. Supports natural phrases like \"time in France\" and trailing queries like \"Tokyo time\".",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel", "at-a-glance"],
  settingsSchema,

  async init(ctx) {
    await load(ctx);
    if (ctx.readFile) {
      translations = Object.fromEntries(await Promise.all(
        ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async lang => {
          try { return [lang, JSON.parse(await ctx.readFile(`locales/${lang}.json`))["plugin-time"]]; }
          catch { return [lang, {}]; }
        })
      ));
    }
    template = ctx?.template || "";
  },

  configure,

  trigger: asksForTime,

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    const clock = await tellTime(query, context);
    if (!clock) return { title: "", html: "" };
    if (clock.needsPlace) return renderUsageCard();
    if (clock.unknown) {
      return {
        title: "",
        html: `<div class="time-result"><p class="time-card__usage">${escapeHtml(translate("unknownPlace", context, { place: clock.unknown }))}</p></div>`,
      };
    }
    return renderTimeCard(clock, context);
  },
};

export default slot;
export const slotPlugin = slot;
