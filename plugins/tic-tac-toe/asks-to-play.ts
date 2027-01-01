import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: reading the search.

// Nobody asks for a game in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;
const IN_ENGLISH = new Set([
  "!tictactoe", "!tic-tac-toe", "tictactoe", "tic-tac-toe", "tic tac toe", "play tictactoe", "play tic-tac-toe", "play tic tac toe",
  "play a game of tictactoe", "play a game of tic-tac-toe", "play a game of tic tac toe", "noughts and crosses",
]);
// Without a word of another language it is an English search, which the list above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:tic|tac|toe|tictactoe|x|o|xo|oxo|play|games?|classic|original|simple|mini|retro|digital|virtual|online|free|internet|google|windows|xp|microsoft|nokia|mobile|computer|pc|laptop|tablet|app|start|tour|in|a|on|no|\d+)(?:[\s?!.,;:]+|$))+$/i;

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

const isEnglish = (query) => IN_ENGLISH.has(
  String(query || "").trim().toLowerCase().replace(/[?!.,;:]+$/, "").replace(/^(?:google|free)\s+|\s+(?:online|game)$/g, ""),
);

export function asksToPlay(query) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return false;
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return Boolean(pickSearch(query, readings, isEnglish));
}
