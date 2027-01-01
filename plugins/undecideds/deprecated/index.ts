import { asksToDecide, decide, loadPhrases, normalizeRange } from "../decide.ts";

let template = "";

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

export const slot = {
  id: "undecideds-slot",
  name: "Undecideds",
  description: "Decision tools for coin flips, dice rolls, number picks, and yes/no choices.",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel"],

  async init(ctx) {
    template = ctx.template || FALLBACK_TEMPLATE;
    await loadPhrases(ctx);
  },

  trigger(query) {
    return asksToDecide(query);
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const { mode, dieType, min: numMin, max: numMax, result, message } = decide(query);

    const data = {
      active_tab: mode,
      die_type: dieType,
      num_min: String(numMin),
      num_max: String(numMax),
      auto_coin_result: mode === "coin" ? result : "",
      auto_dice_result_d6: mode === "dice" && dieType === "d6" ? String(result) : "",
      auto_dice_result_d20: mode === "dice" && dieType === "d20" ? String(result) : "",
      auto_die_type: mode === "dice" ? dieType : "",
      auto_num_result: mode === "number" ? String(result) : "",
      auto_yesno_result: mode === "yesno" ? result : "",
      auto_yesno_msg: message && `{{ t:plugin-undecideds.${message} }}`,
      coin_result: "heads",
      coin_result_label: "{{ t:plugin-undecideds.readyFlip }}",
      coin_ticker: "{{ t:plugin-undecideds.waiting }}",
      dice_result_d6: "1",
      dice_result_d20: "?",
      dice_result_label: "{{ t:plugin-undecideds.readyRoll }}",
      dice_ticker: "{{ t:plugin-undecideds.waiting }}",
      num_result: "?",
      num_result_label: "{{ t:plugin-undecideds.pickPrompt }}",
      yesno_result: mode === "yesno" ? result : "yes",
      yesno_msg: "{{ t:plugin-undecideds.askYesNo }}",
      yesno_ticker: "{{ t:plugin-undecideds.waiting }}"
    };

    return { html: renderTemplate(template || FALLBACK_TEMPLATE, data) };
  }
};

export const slotPlugin = slot;
export default slot;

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
