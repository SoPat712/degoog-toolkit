import { UNITS, formatTotal, formatWhole, nameOf, partsOf } from "../duration.client.js";
import { TOP_UNITS_SETTING, configureSettings, asksForCountdown, findCountdown, load } from "../countdown.ts";

export { parseUntilQuery } from "../countdown.ts";

let template = "";
const FALLBACK_TEMPLATE = `
<div class="until-card {{state_class}}" data-until-card data-until-target="{{target_iso}}" {{target_wall_attrs}} data-until-unit="{{requested_unit}}" data-until-top-units="{{top_units}}" data-compact-label="{{ t:plugin-until.compactMore }}">
  <div class="until-card__panel">
    <div class="until-card__header">
      <span class="until-card__kicker">{{ t:plugin-until.countdownBoard }}</span>
      <span class="until-card__status" data-until-status>{{status_label}}</span>
    </div>
    <div class="until-card__main">
      <div class="until-card__eyebrow">{{eyebrow}}</div>
      <div class="until-card__answer" data-until-answer role="timer">
        {{primary_html}}
      </div>
      <div class="until-card__caption" data-until-caption>{{primary_caption}}</div>
      {{holiday_note}}
    </div>
    <dl class="until-card__details" data-compact-more>
      {{details_html}}
    </dl>
  </div>
</div>`;

const USAGE_HTML = `
<div class="until-card until-card--usage" data-compact="answer">
  <div class="until-card__panel">
    <div class="until-card__header">
      <span class="until-card__kicker">{{ t:plugin-until.countdownBoard }}</span>
      <span class="until-card__status">{{ t:plugin-until.ready }}</span>
    </div>
    <div class="until-card__main">
      <div class="until-card__eyebrow">{{ t:plugin-until.until }}</div>
      <div class="until-card__answer until-card__answer--small">{{ t:plugin-until.tryQuery }}</div>
      <div class="until-card__caption">{{ t:plugin-until.examples }}: years until 3000, days since Christmas, weeks until July 6th, 2033, hours until 5pm</div>
    </div>
  </div>
</div>`;

export const slot = {
  id: "until",
  name: "Until",
  description:
    "Shows countdowns and elapsed time for dates and worldwide holidays, including when is Christmas, when was Ganesh Chaturthi, days since Easter, and hours until 5pm.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema: [TOP_UNITS_SETTING, {
    key: "holidayCalendar", label: "Holiday calendar", type: "text", default: "US",
    description: "Preferred country/region (US, IN, GB, CA, US.NE, etc.). You can also search 'Thanksgiving in Canada'. The chosen calendar is shown on the card. Some regional festivals have limited year coverage.",
  }],

  async init(ctx) {
    template = ctx.template || FALLBACK_TEMPLATE;
    await load(ctx);
  },

  configure: configureSettings,

  trigger: asksForCountdown,

  async execute(query, context) {
    const found = findCountdown(query, context);
    return { title: "", html: !found ? "" : found.isUsage ? USAGE_HTML : found.unknown ? renderUnknown(found.unknown) : renderUntil(found) };
  },
};

export const slotPlugin = slot;
export default slot;

function t(key) {
  return `{{ t:plugin-until.${key} }}`;
}

// The card's moment, for the browser. The ISO instant is the server-zone fallback.
function targetAttrs({ wall, precision, direction, anchor, roll, days }) {
  if (!wall) return "";
  const perDay = Object.entries(days ?? {}).map((entry) => entry.join("=")).join(" ");
  const optional = Object.entries({ anchor, days: perDay, roll }).filter(([, value]) => value).map(([name, value]) => ` data-until-${name}="${_esc(value)}"`);
  return `data-until-wall="${wall}" data-until-precision="${_esc(precision)}" data-until-direction="${direction}"${optional.join("")}`;
}

function renderUnknown(holiday) {
  return `<div class="until-card until-card--usage"><div class="until-card__panel"><div class="until-card__eyebrow">${_esc(holiday)}</div><p class="until-card__caption">{{ t:plugin-until.dateUnavailable }}</p></div></div>`;
}

function renderUntil(countdown) {
  const { holiday, note, day, ms, isFuture, unit, topUnits, lang, target } = countdown;
  const parts = {
    t_countdown_board: t("countdownBoard"),
    t_status_label: t(isFuture ? "approaching" : "arrived"),
    status_label: t(isFuture ? "approaching" : "arrived"),
    state_class: isFuture ? "until-card--future" : "until-card--past",
    target_iso: new Date(target.at).toISOString(),
    target_wall_attrs: targetAttrs(target),
    requested_unit: _esc(unit),
    top_units: String(topUnits),
    eyebrow: `${holiday ? `${_esc(holiday)} · ` : ""}<span data-until-relation>${t(isFuture ? "until" : "since")}</span> <span data-until-target-label>${_esc(day)}</span>`,
    holiday_note: note && `<div class="until-card__caption until-card__holiday-note">${t(note)}</div>`,
    primary_html: renderPrimaryHtml(partsOf(ms, unit, topUnits), lang),
    primary_caption: t(isFuture ? "fromNow" : "ago"),
    details_html: renderDetails(ms, lang),
  };
  return (template || FALLBACK_TEMPLATE).replace(/\{\{(\w+)\}\}/g, (whole, name) => parts[name] ?? whole);
}

function renderPrimaryHtml(parts, lang) {
  if (!parts.length) return `<span class="until-card__now">${t("rightNow")}</span>`;

  return parts
    .map(({ unit, value }, index) => {
      const safe = _esc(formatWhole(value, lang));
      return `<span class="until-card__part until-card__part--${index}">
        <span class="until-card__flap" data-until-part data-until-unit="${unit}" data-until-value="${value}" data-until-display="${safe}">
          <span class="until-card__flap-sizer" aria-hidden="true">${safe}</span>
          <span class="until-card__flap-card until-card__flap-card--upper"><span class="until-card__flap-text" data-until-upper>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--lower" aria-hidden="true"><span class="until-card__flap-text" data-until-lower>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--flip-upper" aria-hidden="true"><span class="until-card__flap-text" data-until-flip-upper>${safe}</span></span>
          <span class="until-card__flap-card until-card__flap-card--flip-lower" aria-hidden="true"><span class="until-card__flap-text" data-until-flip-lower>${safe}</span></span>
        </span>
        <span class="until-card__part-unit">${_esc(nameOf(unit, value, lang))}</span>
      </span>`;
    })
    .join("");
}

function renderDetails(ms, lang) {
  return UNITS.map((unit) => {
    const safe = _esc(formatTotal(ms, unit, lang));
    return `
      <div class="until-card__detail">
        <dt>${t(unit)}</dt>
        <dd data-until-value="${unit}" data-until-detail-display="${safe}" aria-label="${safe}">
          ${renderDetailFlapHtml(safe)}
        </dd>
      </div>`;
  }).join("");
}

function renderDetailFlapHtml(safe) {
  return `
    <span class="until-card__detail-sizer" aria-hidden="true">${safe}</span>
    <span class="until-card__detail-half until-card__detail-half--upper" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-upper>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--lower" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-lower>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--flip-upper" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-flip-upper>${safe}</span></span>
    <span class="until-card__detail-half until-card__detail-half--flip-lower" aria-hidden="true"><span class="until-card__detail-text" data-until-detail-flip-lower>${safe}</span></span>`;
}

function _esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
