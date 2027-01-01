import { currencySign, parseTipQuery } from "../parse-tip-query.ts";
import { readTipSearch } from "../read-tip-search.ts";
import { readSearchPhrases } from "../search-phrases.ts";
import { pickWhole, readForeignWords } from "../search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "../typed-numbers.ts";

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

let inOtherLanguages = () => [];
let isForeign = () => false;
// Words of the phrase files that are English too.
const ENGLISH_WORDS = new Set("tip split bill total percent restaurant dollar dollars usd cad mxn bucks tl fr pro person".split(" "));
const isEnglish = (word) => ENGLISH_WORDS.has(word) || currencySign(word) !== "$";

// A bill can't be shared by one person and a half, and the English parser would take such a number for the amount.
const isSplitWhole = ({ search }) => {
  const ways = search.match(/\bsplit(?: the bill)? (\S+) ways$/)?.[1];
  return !ways || (/^\d+$/.test(ways) && ways >= 1 && ways <= 50);
};

// "20% trinkgeld auf 120 €" is answered as "20% tip on $120", with the sign that was typed.
function readQuery(query, lang) {
  const typed = String(query || "");
  const english = groupsWithPoint(lang) ? withPointDecimals(withoutPointGroups(typed), lang) : typed;
  const asked = pickWhole(typed, english, inOtherLanguages, isForeign, parseTipQuery);
  return asked && { ...parseTipQuery(asked.search), currency: asked.lang ? asked.values.currency || "$" : currencySign(typed) };
}

// Nobody asks for a tip in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "tip-calculator",
  name: "Tip Calculator",
  description: "Interactive tip calculator with real-time bill split, custom slider parameters, and animations.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    const phrases = await readSearchPhrases(ctx);
    isForeign = await readForeignWords(ctx, { isKnown: isEnglish });
    const readings = withPlainNumbers(readTipSearch(phrases, isForeign));
    inOtherLanguages = (query) => readings(query).filter(isSplitWhole);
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
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    return enabled && Boolean(readQuery(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const request = readQuery(query, context?.locale || context?.lang);
    if (!request) return { title: "", html: "" };

    const bill = Math.min(Math.max(request.bill ?? 50, 0), 1_000_000_000);
    const tipPercent = Math.min(
      Math.max(request.tipPercent ?? defaultTipPercent, 0),
      1_000,
    );
    const split = Math.min(Math.max(request.split ?? 1, 1), 100);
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
        .replaceAll("{{currency}}", () => request.currency)
        // "CHF 0.00" but "$0.00", as card.js writes them.
        .replaceAll("{{zero}}", () => `${request.currency}${/\p{L}$/u.test(request.currency) ? "\u00a0" : ""}0.00`),
    };
  },
};

export const slotPlugin = slot;
export default slot;
