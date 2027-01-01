import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let enabled = true;
let drawCount = "1";
let inOtherLanguages = () => [];

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the Solitaire game card for matching queries.",
  },
  {
    key: "drawCount",
    label: "Cards per draw",
    type: "select",
    options: ["1", "3"],
    default: "1",
    description: "How many cards the stock turns over at a time. Players can switch on the card.",
  },
];

// Exact game queries only, so "solitaire ring" or "klondike gold rush" stay
// ordinary searches.
const SOLITAIRE_QUERY =
  /^(?:!(?:solitaire|klondike)|(?:(?:play|jugar(?:\s+al)?|jouer\s+au)\s+(?:(?:a|the)\s+game\s+of\s+)?)?(?:klondike(?:\s+solitaire)?|solitaire(?:\s+klondike)?)(?:\s+game)?|jugar\s+(?:al\s+)?solitario(?:\s+klondike)?)[?!.,;:]*$/i;

export function parseSolitaireQuery(query) {
  const text = String(query || "").trim().replace(/\s+/g, " ").replace(/^(?:google|free)\s+|\s+online$/gi, "");
  return SOLITAIRE_QUERY.test(text);
}

// Without a word of another language it is an English search, which the parser above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:solitaires?|klondike|cards?|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;
const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
const isSolitaireSearch = (query) => Boolean(pickSearch(query, readings, parseSolitaireQuery));

export const slot = {
  id: "solitaire",
  name: "Solitaire",
  description: "Klondike solitaire with drag and drop, tap-to-move, undo, and draw 1 or draw 3.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  configure(settings) {
    enabled = settings?.enabled !== false && settings?.enabled !== "false";
    drawCount = String(settings?.drawCount ?? "1").trim() === "3" ? "3" : "1";
  },

  trigger(query) {
    return enabled && isSolitaireSearch(query);
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    if (!enabled || !isSolitaireSearch(query)) return { title: "", html: "" };
    return {
      title: "",
      html: (template || "").replaceAll("{{draw_count}}", drawCount),
    };
  },
};

export const slotPlugin = slot;
export default slot;
