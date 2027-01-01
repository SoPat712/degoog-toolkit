import { randomInt as cryptoRandomInt } from "node:crypto";
import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let inOtherLanguages = () => [];
// Without a word of another language it is an English search, which the parser below has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:rolls?|flip|throw|balance|random|d\d*|w\d+|w|\d+|online|google|app)(?:[\s?!.,;:-]+|$))+$/i;
const MAX_ABS_NUMBER = 1_000_000_000;

const YES_MESSAGES = [
  "{{ t:plugin-undecideds.absolutely }}",
  "{{ t:plugin-undecideds.yesDefinitely }}",
  "{{ t:plugin-undecideds.certain }}",
  "{{ t:plugin-undecideds.withoutADoubt }}",
  "{{ t:plugin-undecideds.outlookGood }}",
  "{{ t:plugin-undecideds.mostLikely }}",
  "{{ t:plugin-undecideds.signsPointToYes }}"
];

const NO_MESSAGES = [
  "{{ t:plugin-undecideds.noWay }}",
  "{{ t:plugin-undecideds.maybeNextTime }}",
  "{{ t:plugin-undecideds.dontCountOnIt }}",
  "{{ t:plugin-undecideds.sourcesSayNo }}",
  "{{ t:plugin-undecideds.doubtful }}",
  "{{ t:plugin-undecideds.outlookNotGood }}",
  "{{ t:plugin-undecideds.absolutelyNot }}"
];

const FALLBACK_TEMPLATE = `<div class="undecideds-slot" data-undecideds-slot data-active-tab="coin" data-die-type="d6" data-num-min="1" data-num-max="100">
  <div class="undecideds-slot__card">
    <div class="undecideds-slot__tabs-carousel" data-undecideds-tabs-carousel>
      <button class="undecideds-slot__tab-nav undecideds-slot__tab-nav--prev" type="button" data-undecideds-tab-scroll="left" aria-label="{{ t:plugin-undecideds.previousModes }}"><span aria-hidden="true">&lsaquo;</span></button>
      <div class="undecideds-slot__tabs" role="tablist" data-undecideds-tabs>
        <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="coin" aria-selected="true">{{ t:plugin-undecideds.coinFlip }}</button>
        <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="dice" aria-selected="false">{{ t:plugin-undecideds.rollDie }}</button>
        <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="number" aria-selected="false">{{ t:plugin-undecideds.pickNumber }}</button>
        <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="yesno" aria-selected="false">{{ t:plugin-undecideds.yesNo }}</button>
      </div>
      <button class="undecideds-slot__tab-nav undecideds-slot__tab-nav--next" type="button" data-undecideds-tab-scroll="right" aria-label="{{ t:plugin-undecideds.nextModes }}"><span aria-hidden="true">&rsaquo;</span></button>
    </div>
  </div>
</div>`;

// Nobody asks for a coin or a die in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "undecideds-slot",
  name: "Undecideds",
  description: "Decision tools for coin flips, dice rolls, number picks, and yes/no choices.",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel"],

  async init(ctx) {
    template = ctx.template || FALLBACK_TEMPLATE;
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    return readQuery(query) !== null;
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const parsed = readQuery(query) || { mode: "coin" };
    const { mode, dieType = "d6", min = 1, max = 100 } = parsed;
    const { min: numMin, max: numMax } = normalizeRange(min, max);

    const coinResult = secureRandomInt(2) === 0 ? "heads" : "tails";
    const diceResultD6 = secureRandomInt(6) + 1;
    const diceResultD20 = secureRandomInt(20) + 1;
    const numResult = numMin + secureRandomInt(numMax - numMin + 1);
    const yesnoResult = secureRandomInt(2) === 0 ? "yes" : "no";
    const yesnoMessages = yesnoResult === "yes" ? YES_MESSAGES : NO_MESSAGES;
    const yesnoMsg = yesnoMessages[secureRandomInt(yesnoMessages.length)];

    const data = {
      active_tab: mode,
      die_type: dieType,
      num_min: String(numMin),
      num_max: String(numMax),
      auto_coin_result: mode === "coin" ? coinResult : "",
      auto_dice_result_d6: mode === "dice" ? String(diceResultD6) : "",
      auto_dice_result_d20: mode === "dice" ? String(diceResultD20) : "",
      auto_die_type: mode === "dice" ? dieType : "",
      auto_num_result: mode === "number" ? String(numResult) : "",
      auto_yesno_result: mode === "yesno" ? yesnoResult : "",
      auto_yesno_msg: mode === "yesno" ? yesnoMsg : "",
      coin_result: "heads",
      coin_result_label: "{{ t:plugin-undecideds.readyFlip }}",
      coin_ticker: "{{ t:plugin-undecideds.waiting }}",
      dice_result_d6: "1",
      dice_result_d20: "?",
      dice_result_label: "{{ t:plugin-undecideds.readyRoll }}",
      dice_ticker: "{{ t:plugin-undecideds.waiting }}",
      num_result: "?",
      num_result_label: "{{ t:plugin-undecideds.pickPrompt }}",
      yesno_result: yesnoResult,
      yesno_msg: "{{ t:plugin-undecideds.askYesNo }}",
      yesno_ticker: "{{ t:plugin-undecideds.waiting }}"
    };

    return { html: renderTemplate(template || FALLBACK_TEMPLATE, data) };
  }
};

export const slotPlugin = slot;
export default slot;

function parseQuery(query) {
  const q = String(query || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.?!]+$/g, "")
    .replace(/^(?:online|google|virtual)\s+|\s+online$/g, "")
    .replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (grouped) => grouped.replaceAll(",", ""));
  if (!q) return null;

  if (
    /^(?:please\s+)?(?:yes\s*or\s*no|decide\s+yes\s+(?:or\s+)?no|answer\s+yes\s+(?:or\s+)?no|yesno|yes-no)(?:\s+please)?$/i.test(q) ||
    /^(?:should i|will i|will it)\b.+\byes\s*or\s*no$/i.test(q)
  ) {
    return { mode: "yesno" };
  }

  if (/^(?:(?:play\s+|ask\s+(?:the\s+)?)?magic\s+(?:8|eight)[\s-]?ball)$/.test(q)) return { mode: "yesno" };

  if (isDiceRoll(q)) {
    return { mode: "dice", dieType: isD20Dice(q) ? "d20" : "d6" };
  }

  const numRangeMatch = q.match(/^(?:please\s+)?(?:(?:pick a number|random number)(?:\s+between)?|number between)\s+(-?\d+)\s*(?:-|to|and)\s*(-?\d+)$/i) ||
                        q.match(/^(?:please\s+)?(-?\d+)\s*(?:-|to|and)\s*(-?\d+)\s+(?:pick a number|random number|number generator)$/i) ||
                        q.match(/^(?:please\s+)?random\s+number\s*(?:from)?\s*(-?\d+)\s*(?:to|and)\s*(-?\d+)$/i);
  if (numRangeMatch) {
    return { mode: "number", min: parseInt(numRangeMatch[1], 10), max: parseInt(numRangeMatch[2], 10) };
  }

  if (/^(?:please\s+)?(?:pick a number|random number(?: generator| picker)?|number (?:generator|picker)|random digit)(?:\s+please)?$/i.test(q)) {
    return { mode: "number", min: 1, max: 100 };
  }

  if (/^(?:please\s+)?(?:coinflip|coin-flip|flipcoin|coin flip|coin flipper|coin toss|flip coin|flip a coin|toss coin|toss a coin|heads or tails|tails or heads)(?:\s+please)?$/i.test(q)) {
    return { mode: "coin" };
  }

  return null;
}

// "zufallszahl zwischen 1 und 50" is answered as "random number between 1 and 50".
function readQuery(query) {
  const readings = (typed) => {
    if (ALSO_ENGLISH_RX.test(typed.trim())) return [];
    // Chinese has no spaces to tell "随机数1-100" from a list, so the dash is read as the word for "to".
    const ranged = /\p{Script=Han}/u.test(typed) ? typed.replace(/(\d)\s*[-–—~～]\s*(?=\d)/g, "$1到") : typed;
    // The minus of "随机数-5到5" is lost behind a Chinese character, and the range would be a wrong one.
    return inOtherLanguages(ranged).filter(({ values: { number1 = "", number2 } }) =>
      !number2 || !/(?<!\d\s*)[-−]\d/.test(typed) || `${number1}${number2}`.includes("-"));
  };
  return parseQuery(pickSearch(query, readings, parseQuery)?.search);
}

function normalizeRange(min, max) {
  let normalizedMin = clampInteger(min, 1);
  let normalizedMax = clampInteger(max, 100);
  if (normalizedMin > normalizedMax) {
    [normalizedMin, normalizedMax] = [normalizedMax, normalizedMin];
  }
  return { min: normalizedMin, max: normalizedMax };
}

function clampInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(-MAX_ABS_NUMBER, Math.min(MAX_ABS_NUMBER, parsed));
}

function secureRandomInt(maxExclusive) {
  const limit = Math.floor(maxExclusive);
  if (!Number.isSafeInteger(limit) || limit < 1) return 0;
  return cryptoRandomInt(limit);
}

function isDiceRoll(q) {
  return (
    /^(?:please\s+)?(?:roll\s+)?(?:a\s+)?(?:die|dice)(?:\s+(?:roll|roller|simulator))?$/i.test(q) ||
    /^(?:please\s+)?(?:roll\s+)?(?:a\s+)?d(?:6|20)(?:\s+(?:die|dice))?$/i.test(q) ||
    /^(?:please\s+)?roll\s+(?:a\s+)?(?:6|20)\s*-?\s*sided\s+(?:die|dice)$/i.test(q)
  );
}

function isD20Dice(q) {
  return /\bd20\b/i.test(q) || /\b20\s*-?\s*sided\b/i.test(q);
}

function renderTemplate(tpl, data) {
  let result = tpl;
  for (const [key, value] of Object.entries(data)) {
    result = result.split(`{{${key}}}`).join(esc(value));
  }
  return result;
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export { normalizeRange as testNormalizeRange };
