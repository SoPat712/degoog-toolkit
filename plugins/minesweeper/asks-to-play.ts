import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: reading the search.

const IN_ENGLISH_RX = /^(?:!(?:minesweeper|ms|buscaminas|demineur|démineur)\b|(?:google\s+|(?:play|jugar|jouer|jouer\s+au)\s+(?:(?:a|the)\s+game\s+of\s+)?)?(?:minesweeper|buscaminas|démineur|demineur)(?:\s+game)?(?:\s+online)?)[?!.,;:]*$/i;
// Without a word of another language it is an English search, which the pattern above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:minesweeper|mines?|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

const isEnglish = (query) => IN_ENGLISH_RX.test(String(query || "").trim());

export function asksToPlay(query) {
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return Boolean(pickSearch(query, readings, isEnglish));
}
