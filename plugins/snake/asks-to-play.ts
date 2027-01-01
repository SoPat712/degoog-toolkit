import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: reading the search.

const WITH_A_BANG_RX = /^!(?:snake|serpiente|serpent)\b[?!.,;:]*$/i;
// A bare "snake" or "serpent" is an animal search; require game intent.
const IN_ENGLISH_RX = /^(?:(?:play|jugar|jouer|jouer\s+au)\s+(?:(?:a|the)\s+game\s+of\s+)?(?:snake|serpiente|serpent)(?:\s+(?:game|juego|jeu))?|(?:snake|serpiente|serpent)\s+(?:game|juego|jeu)(?:\s+online)?|play\s+snake\s+online|(?:play\s+)?google\s+snake(?:\s+game)?)[?!.,;:]*$/i;
// Without a word of another language it is an English search, which the patterns above have turned down.
const ALSO_ENGLISH_RX = /^(?:(?:snakes?|sneak|cobra|serpent|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

function isEnglish(query) {
  const typed = String(query || "").trim();
  return WITH_A_BANG_RX.test(typed) || IN_ENGLISH_RX.test(typed);
}

export function asksToPlay(query) {
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return Boolean(pickSearch(query, readings, isEnglish));
}
