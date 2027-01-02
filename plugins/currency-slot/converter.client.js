// What the card knows and does: the pair, its rate, the picker and the chart.
import { countTo } from "./count.client.js";
import { currencyName, formatAmount, formatTyped, readTyped } from "./currencies.client.js";
import { fetchHistory } from "./history.client.js";

const PICKER_LEAVES_MS = 300;
const PICKER_FOCUS_MS = 100;
const SAYS_COPIED_MS = 1200;
const SPINS_MS = 500;
const DIPS_MS = 100;
const FLAG_LEAVES_MS = 50;
const NAME_LEAVES_MS = 150;

let searchTexts = null;

/** What else people call each currency. Without an answer the picker still finds codes and names. */
function loadSearchTexts(api) {
  searchTexts ??= api("search-index").catch(() => {
    searchTexts = null;
    return {};
  });
  return searchTexts;
}

/** What the card shows now: what it opened with, and what was changed since. */
export const shownNow = (props, state) => ({
  text: formatTyped(props.amount),
  flags: { from: props.from, to: props.to },
  quoted: { from: props.from, to: props.to, rate: props.rate },
  days: 30,
  ...props,
  ...state,
});

export function currenciesLike(codes, filter, texts) {
  const wanted = filter.trim().toLowerCase();
  const lang = document.documentElement.lang || "en";
  return codes
    .map((code) => ({ code, name: currencyName(code, lang) }))
    .filter(({ code, name }) => [code.toLowerCase(), name.toLowerCase(), texts[code] ?? ""].some((text) => text.includes(wanted)));
}

// A page opened over plain http has no clipboard of its own.
function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const field = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
  field.style.cssText = "position: fixed; opacity: 0";
  document.body.append(field);
  field.select();
  const isCopied = document.execCommand("copy");
  field.remove();
  return isCopied ? Promise.resolve() : Promise.reject(new Error("copy failed"));
}

function dip(button) {
  button.style.transform = "scale(0.95)";
  setTimeout(() => { button.style.transform = ""; }, DIPS_MS);
}

export function actionsOf(props, { el, state, api }) {
  const now = () => shownNow(props, state);
  // True for a moment, then over.
  const flash = (name, ms) => {
    clearTimeout(state[`${name}Timer`]);
    state[name] = true;
    state[`${name}Timer`] = setTimeout(() => { state[name] = false; }, ms);
  };

  const showResult = ({ isInstant = false } = {}) => {
    const { text, from, to, rate } = now();
    state.quoted = { from, to, rate };
    countTo(el.querySelector(".cxs-result"), (readTyped(text) || 0) * rate, (value) => (rate ? formatAmount(value, to) : "—"), isInstant || !rate);
  };

  const loadChart = async (days) => {
    const { from, to } = now();
    const asked = { from, to, days };
    Object.assign(state, { days, asked, chart: null, pointed: null });
    const history = await fetchHistory(api, asked);
    if (state.asked === asked) state.chart = { ...asked, history: history?.length > 1 ? history : null };
  };

  /** The old flags and names leave before the new ones come. */
  const showPair = ({ from, to }) => {
    const lang = document.documentElement.lang || "en";
    Object.assign(state, { from, to, chart: null, pointed: null, areFlagsGone: true, areNamesGone: true });
    setTimeout(() => Object.assign(state, { flags: { from: state.from, to: state.to }, areFlagsGone: false }), FLAG_LEAVES_MS);
    setTimeout(() => {
      const names = { from: currencyName(state.from, lang), to: currencyName(state.to, lang) };
      Object.assign(state, { names, areNamesGone: false });
    }, NAME_LEAVES_MS);
  };

  const changePair = async (pair) => {
    showPair(pair);
    // Only the newest pair's rate may land; a slow answer for an earlier one would go with the wrong names.
    const request = Symbol("rate");
    state.request = request;
    const rate = await api("rate", { from: pair.from, to: pair.to }).then((answer) => answer.rate, () => null);
    if (state.request !== request) return;
    // Without an answer there is no rate: the last one belongs to another pair.
    state.rate = rate > 0 ? rate : null;
    showResult();
    loadChart(now().days);
  };

  const closePicker = () => {
    if (!state.picker?.isOpen) return;
    state.picker = { ...state.picker, isOpen: false };
    setTimeout(() => { if (!state.picker?.isOpen) state.picker = null; }, PICKER_LEAVES_MS);
  };

  return {
    loadChart,
    closePicker,
    loadAhead: (days) => fetchHistory(api, { from: now().from, to: now().to, days }),
    openPicker: async (side) => {
      state.picker = { side, chosen: now()[side], filter: "", isOpen: true, isShown: state.picker?.isShown };
      requestAnimationFrame(() => { if (state.picker) state.picker = { ...state.picker, isShown: true }; });
      setTimeout(() => el.querySelector(".cxs-picker-search")?.focus(), PICKER_FOCUS_MS);
      state.searchTexts ??= await loadSearchTexts(api);
    },
    filterPicker: (filter) => { state.picker = { ...state.picker, filter }; },
    pick: (code) => {
      const { from, to } = now();
      const { side } = state.picker;
      closePicker();
      changePair({ from, to, [side]: code });
    },
    swap: () => {
      const { from, to, rate } = now();
      flash("isSpinning", SPINS_MS);
      changePair({ from: to, to: from });
      // Close enough until the real rate is here.
      state.rate = rate && 1 / rate;
      showResult();
    },
    choosePair: (pair, button) => {
      dip(button);
      changePair(pair);
      Object.assign(state, { text: "1", rate: pair.rate });
      showResult();
    },
    type: (text) => {
      state.text = text;
      showResult({ isInstant: true });
    },
    /** Groups the digits of what was typed. */
    tidy: () => {
      const amount = readTyped(now().text);
      if (Number.isFinite(amount)) state.text = formatTyped(amount);
    },
    chooseAmount: (amount, button) => {
      dip(button);
      state.text = formatTyped(amount);
      showResult();
    },
    copy: () => copyText(el.querySelector(".cxs-result").textContent.trim()).then(() => flash("isCopied", SAYS_COPIED_MS), () => {}),
    /** Puts the label over its point, inside the chart. */
    point: (at) => {
      state.pointed = { at, left: 0 };
      queueMicrotask(() => {
        const body = el.querySelector(".cxs-chart-body").getBoundingClientRect();
        const dot = el.querySelector(".cxs-chart-hl-line").getBoundingClientRect();
        const { offsetWidth } = el.querySelector(".cxs-chart-tooltip");
        state.pointed = { at, left: Math.max(0, Math.min(dot.x - body.x - offsetWidth / 2, body.width - offsetWidth)) };
      });
    },
    leaveChart: () => { state.pointed = null; },
  };
}
