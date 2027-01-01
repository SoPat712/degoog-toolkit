import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let enabled = true;
let inOtherLanguages = () => [];

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the Minesweeper game card for matching queries.",
  },
];

const isMinesweeperQuery = (query) =>
  /^(?:!(?:minesweeper|ms|buscaminas|demineur|démineur)\b|(?:google\s+|(?:play|jugar|jouer|jouer\s+au)\s+(?:(?:a|the)\s+game\s+of\s+)?)?(?:minesweeper|buscaminas|démineur|demineur)(?:\s+game)?(?:\s+online)?)[?!.,;:]*$/i.test(
    String(query || "").trim(),
  );

// Without a word of another language it is an English search, which the check above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:minesweeper|mines?|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

export const slot = {
  id: "minesweeper",
  name: "Minesweeper",
  description: "Minesweeper game card with board sizes, flags, a mobile flag toggle, and a timer.",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel"],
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
  },

  trigger(query) {
    if (!enabled) return false;
    const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
    return Boolean(pickSearch(query, readings, isMinesweeperQuery));
  },
  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    return {
      title: "",
      html: template || "",
    };
  },
};

export const slotPlugin = slot;
export default slot;
