import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: reading the search.

// Exact game queries only, so "solitaire ring" or "klondike gold rush" stay
// ordinary searches.
const IN_ENGLISH_RX =
  /^(?:!(?:solitaire|klondike)|(?:(?:play|jugar(?:\s+al)?|jouer\s+au)\s+(?:(?:a|the)\s+game\s+of\s+)?)?(?:klondike(?:\s+solitaire)?|solitaire(?:\s+klondike)?)(?:\s+game)?|jugar\s+(?:al\s+)?solitario(?:\s+klondike)?)[?!.,;:]*$/i;
// Without a word of another language it is an English search, which the pattern above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:solitaires?|klondike|cards?|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

export const parseSolitaireQuery = (query) => IN_ENGLISH_RX.test(
  String(query || "").trim().replace(/\s+/g, " ").replace(/^(?:google|free)\s+|\s+online$/gi, ""),
);

export function asksToPlay(query) {
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return Boolean(pickSearch(query, readings, parseSolitaireQuery));
}
