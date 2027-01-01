import { formatAmount, formatRate, formatTyped, shortSign } from "../currencies.client.js";
import { TARGETS, asksToConvert, configure, findConversion, load, routes } from "../currency.ts";

export { routes };

let template = "";

function makeFlag(code) {
  const sign = shortSign(code);
  const size = sign.length <= 1 ? 11 : sign.length <= 2 ? 9 : 8;
  return `<svg viewBox="0 0 20 20" width="20" height="20"><rect width="20" height="20" rx="5" fill="currentColor" fill-opacity="0.16"/><text x="10" y="14" font-size="${size}" font-weight="600" fill="currentColor" text-anchor="middle" font-family="inherit">${escapeHtml(sign)}</text></svg>`;
}

const pairHtml = ({ from, to, rate }) => `<div class="cxs-pair" data-from="${from}" data-to="${to}">
          <div class="cxs-pair-name">${from} / ${to}</div>
          <div class="cxs-pair-rate">${formatRate(rate, 0)}</div>
        </div>`;

export const slot = {
  id: "currency-slot",
  name: "Currency",
  description:
    "Currency converter with live rates. Understands searches like '100 usd to eur'.",
  isClientExposed: false,
  position: "full-width-above-results",

  settingsSchema: [
    {
      key: "defaultTo",
      label: "Default target currency",
      type: "select",
      options: TARGETS,
      default: "USD",
      description: "Currency to convert to when not specified in the query.",
    },
  ],

  async init(ctx) {
    template = ctx.template;
    await load(ctx);
  },

  configure,

  trigger: asksToConvert,

  async execute(query, context) {
    const found = await findConversion(query, context);
    if (!found) return { html: "" };
    const { amount, from, to, names, rate, pairs } = found;
    const typed = formatTyped(amount);
    const result = formatAmount(amount * rate, to);
    return {
      html: fillTemplate(template, {
        from_flag: makeFlag(from),
        from_code: from,
        from_name: escapeHtml(names.from),
        to_flag: makeFlag(to),
        to_code: to,
        to_name: escapeHtml(names.to),
        amount_for_js: amount,
        rate_for_js: rate,
        from_for_js: from,
        to_for_js: to,
        amount: typed,
        amount_len: typed.length,
        result,
        result_len: result.length,
        rate: formatRate(rate),
        pairs_html: pairs.map(pairHtml).join(""),
      }),
    };
  },
};

// ── Exports ───────────────────────────────────────────────────
// Slot-only shape: a previous version of this file also exported a
// bang `command`, but degoog's Settings → Plugins page renders one row
// per exported capability, which produced a duplicate "Currency" entry.
// The slot's own `trigger(query)` already handles the bang prefixes
// (!cur, !currency, !convert, !курс, !валюта) via COMMAND_PREFIX_RE,
// AND the bare-query regex match (e.g. "100 usd to eur") that a
// command's prefix-only `naturalLanguagePhrases` cannot express. So
// collapsing to slot-only preserves all activation paths at the cost
// of losing the autobang suggestion entry for !cur — an acceptable
// trade given the plugin's headline feature is no-bang NL matching.
export const slotPlugin = slot;
export default slot;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fillTemplate(text, values) {
  return Object.entries(values).reduce((filled, [name, value]) => filled.split(`{{${name}}}`).join(String(value)), text);
}
