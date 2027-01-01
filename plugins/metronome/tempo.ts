import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

// What both versions of the card share: reading the search.

// Nobody asks for a beat in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;
const METRONOME_CMD_RX = /^!(?:metronome|bpm|tempo)\b/;
// A bare "tempo" or "bpm" is too vague; those need a number.
const KEYWORD_ONLY_RX = /^(?:(?:online\s+|google\s+|free\s+)?metronome(?:\s+online)?|tap\s+tempo)$/;
// A number is taken whole: with 70 digits in a row, every way to cut them up would be tried.
// "120 bpm" asks for the beat; "60 bpm heart rate" and "120 bpm songs" ask about something else.
const TEMPO_ONLY_RX = /^(?:(?:set|start|play|tap|click|track|at|to|the|tempo|bpm|\d{2,3}(?!\d))\s*)+[?!.]*$/;
// Words that English spells the same: "guitar metronome" is an English search, which the parser below has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:metronome|guitar|piano|violin|bass|beat|click|track|bpm|\d+|online|google|app|free)(?:\s+|$))+$/i;

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

function parseRequest(query) {
  const q = (query || "").trim().toLowerCase();
  const typed = q.match(/\b(?:metronome|bpm|tempo)\s+(\d{2,3})\b/) || q.match(/\b(\d{2,3})\s*(?:bpm|tempo|beats\s*per\s*minute)\b/);
  const bpm = typed ? Number(typed[1]) : null;
  if (typed && (bpm < 40 || bpm > 240)) return null;

  const asksForTempo = typed && (/\bmetronome\b/.test(q) || TEMPO_ONLY_RX.test(q));
  return METRONOME_CMD_RX.test(q) || KEYWORD_ONLY_RX.test(q) || asksForTempo ? { bpm } : null;
}

// "metronom 90" is answered as "metronome 90 bpm".
export function readTempo(query) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return null;
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return parseRequest(pickSearch(query, readings, parseRequest)?.search);
}
