/** @jsxImportSource degoog */
const TIP_SLIDER_MAX = 50;
const SPLIT_SLIDER_MAX = 20;
const COUNT_UP_MS = 250;
const NUMBERS = ["total", "tip", "tipPerPerson", "totalPerPerson"];

const atLeast = (low, typed) => Math.max(low, Number.parseFloat(typed) || low);

// "CHF 0.00" but "$0.00".
const money = (amount, currency) => currency.replace(/\p{L}$/u, "$&\u00a0")
  + amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const workOut = ({ bill, tipPercent, split }) => {
  const people = Math.floor(atLeast(1, split));
  const amount = atLeast(0, bill);
  const tip = (amount * atLeast(0, tipPercent)) / 100;
  return { total: amount + tip, tip, tipPerPerson: tip / people, totalPerPerson: (amount + tip) / people };
};

// A language without its own forms reads the English ones, which may lack the one it needs.
const peopleWord = (count, locale, t) => {
  const form = count === 1 && !/^zh\b/i.test(locale) ? "one" : new Intl.PluralRules(locale).select(count);
  const keys = [form, "other"].map((name) => `plugin-tip-calculator.people.${name}`);
  return t(keys.find((key) => t(key) !== key) ?? keys[1]);
};

const Slider = ({ label, value, min, max, onInput }) => {
  const shown = Math.min(max, atLeast(min, value));
  const filled = ((shown - min) / (max - min)) * 100;
  return (
    <div class="tipcalc-slider-container">
      <input class="tipcalc-range-slider" type="range" min={min} max={max} step="1" value={shown} aria-label={label}
        style={`--tipcalc-progress: ${filled.toFixed(2)}%`} onInput={onInput} />
    </div>
  );
};

const Row = ({ label, value, big }) => (
  <div class={`tipcalc-result-row${big ? " tipcalc-result-row-total" : ""}`}>
    <span class="tipcalc-result-label">{label}</span>
    <span class="tipcalc-result-value">{value}</span>
  </div>
);

export default function TipCard(props, { state, t }) {
  const say = (key) => t(`plugin-tip-calculator.${key}`);
  const { currency, locale } = props;
  const typed = { bill: props.bill.toFixed(2), tipPercent: props.tipPercent, split: props.split, ...state.typed };
  const change = (key) => ({ target }) => {
    const before = state.shown ?? workOut(typed);
    state.typed = { ...typed, [key]: target.value };
    countUp(state, before, workOut(state.typed));
  };
  const shown = state.shown ?? workOut(typed);
  const split = Math.floor(atLeast(1, typed.split));
  return (
    <div class="tipcalc-card" data-compact="answer" data-tipcalc-widget>
      <div class="tipcalc-title">{say("tipCalculator")}</div>
      <div class="tipcalc-body">
        <div class="tipcalc-inputs-col">
          <div class="tipcalc-group">
            <div class="tipcalc-label-row">
              <label class="tipcalc-label" for="tipcalc-bill-input">{say("bill")}</label>
              <div class="tipcalc-input-prefix-container">
                <span class="tipcalc-currency-symbol">{currency}</span>
                <input class="tipcalc-number-input" id="tipcalc-bill-input" type="number" step="0.01" min="0" placeholder="0.00"
                  aria-label={say("bill")} value={typed.bill} onInput={change("bill")} />
              </div>
            </div>
          </div>
          <div class="tipcalc-group">
            <div class="tipcalc-label-row">
              <label class="tipcalc-label" for="tipcalc-tip-input">{say("tip")}</label>
              <div class="tipcalc-input-suffix-container">
                <input class="tipcalc-number-input" id="tipcalc-tip-input" type="number" step="1" min="0" max="1000"
                  aria-label={say("tip")} value={typed.tipPercent} onInput={change("tipPercent")} />
                <span class="tipcalc-suffix">%</span>
              </div>
            </div>
            <Slider label={say("tip")} value={typed.tipPercent} min={0} max={TIP_SLIDER_MAX} onInput={change("tipPercent")} />
          </div>
          <div class="tipcalc-group">
            <div class="tipcalc-label-row">
              <label class="tipcalc-label" for="tipcalc-split-input">{say("split")}</label>
              <div class="tipcalc-input-suffix-container">
                <input class="tipcalc-number-input" id="tipcalc-split-input" type="number" step="1" min="1" max="100"
                  aria-label={say("split")} value={typed.split} onInput={change("split")} />
                <span class="tipcalc-suffix">{peopleWord(split, locale, t)}</span>
              </div>
            </div>
            <Slider label={say("split")} value={typed.split} min={1} max={SPLIT_SLIDER_MAX} onInput={change("split")} />
          </div>
        </div>
        <div class="tipcalc-results-col">
          <div class="tipcalc-results-card">
            <Row label={say("total")} value={money(shown.total, currency)} big />
            <Row label={say("tipAmount")} value={money(shown.tip, currency)} />
            <div class="tipcalc-split-results" hidden={split < 2}>
              <div class="tipcalc-result-divider" />
              <Row label={say("tipPerPerson")} value={money(shown.tipPerPerson, currency)} />
              <Row label={say("totalPerPerson")} value={money(shown.totalPerPerson, currency)} big />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// The amounts glide to their new value. Only the last change counts, so an older one stops.
let latest = 0;
function countUp(state, from, to) {
  const run = ++latest;
  let started;
  const step = (now) => {
    if (run !== latest) return;
    started ??= now;
    const progress = Math.min(1, (now - started) / COUNT_UP_MS);
    const eased = progress * (2 - progress);
    state.shown = Object.fromEntries(NUMBERS.map((key) => [key, progress === 1 ? to[key] : from[key] + (to[key] - from[key]) * eased]));
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
