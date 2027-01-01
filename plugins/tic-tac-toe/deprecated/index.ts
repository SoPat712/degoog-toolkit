import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let inOtherLanguages = () => [];

let defaultDifficulty = "impossible";
let defaultSymbol = "X";
const VALID_DIFFICULTIES = new Set([
  "easy",
  "medium",
  "hard",
  "impossible",
  "pvp",
]);

const settingsSchema = [
  {
    key: "defaultDifficulty",
    label: "Default Difficulty",
    type: "select",
    options: ["easy", "medium", "hard", "impossible", "pvp"],
    default: "impossible",
    description: "The default difficulty for Tic-Tac-Toe AI.",
  },
  {
    key: "defaultSymbol",
    label: "Default Symbol",
    type: "select",
    options: ["X", "O"],
    default: "X",
    description: "The default symbol you play as.",
  },
];

// Nobody asks for a game in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

function isTicTacToeQuery(query) {
  const q = String(query || "")
    .trim()
    .toLowerCase()
    .replace(/[?!.,;:]+$/, "")
    .replace(/^(?:google|free)\s+|\s+(?:online|game)$/g, "");
  return (
    q === "!tictactoe" ||
    q === "!tic-tac-toe" ||
    q === "tictactoe" ||
    q === "tic-tac-toe" ||
    q === "tic tac toe" ||
    q === "play tictactoe" ||
    q === "play tic-tac-toe" ||
    q === "play tic tac toe" ||
    q === "play a game of tictactoe" ||
    q === "play a game of tic-tac-toe" ||
    q === "play a game of tic tac toe" ||
    q === "noughts and crosses"
  );
}

// Without a word of another language it is an English search, which the check above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:tic|tac|toe|tictactoe|x|o|xo|oxo|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

export const slot = {
  id: "tic-tac-toe",
  name: "Tic-Tac-Toe",
  description:
    "Tic-Tac-Toe game with AI difficulty settings, local multiplayer, and win-line animation.",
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
    defaultDifficulty = VALID_DIFFICULTIES.has(settings?.defaultDifficulty)
      ? settings.defaultDifficulty
      : "impossible";
    defaultSymbol = settings?.defaultSymbol === "O" ? "O" : "X";
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
    return Boolean(pickSearch(query, readings, isTicTacToeQuery));
  },
  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const html = (template || "")
      .replaceAll("{{default_difficulty}}", defaultDifficulty)
      .replaceAll("{{default_symbol}}", defaultSymbol);
    return {
      title: "",
      html,
    };
  },
};

export const slotPlugin = slot;
export default slot;
