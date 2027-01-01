// What the card knows and does: amounts, units and the choices on screen.
import { countTo } from "./count.client.js";
import { UNITS, convertAmount, formatAmount } from "./units.client.js";

const COMMON_UNITS = {
  length: ["m", "cm", "km", "ft", "in", "mi"],
  area: ["m2", "ft2", "km2", "mi2", "ha", "ac"],
  mass: ["kg", "g", "mg", "lb", "oz", "mt"],
  volume: ["l", "ml", "gal", "cup", "fl-oz", "m3"],
  temperature: ["C", "F", "K", "R"],
  time: ["s", "min", "h", "d", "week", "year"],
  digital: ["MB", "GB", "TB", "MiB", "GiB", "TiB", "B"],
  dataRate: ["Mb/s", "MB/s", "Gb/s", "KB/s", "MiB/s", "GiB/s"],
  speed: ["m/s", "km/h", "m/h", "knot", "ft/s"],
  energy: ["J", "kJ", "Wh", "kWh"],
  power: ["W", "kW", "MW", "hp"],
  pressure: ["Pa", "kPa", "bar", "psi", "mmHg"],
};
const FIRST_UNITS = { digital: ["GB", "MB"], dataRate: ["Mb/s", "MB/s"] };
const MOST_TILES = 6;
const COLLAPSED_KEY = "degoog:unit-slot:collapsed";
const SAYS_COPIED_MS = 1200;
const SPINS_MS = 400;

export const wasCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

const keepCollapsed = (isCollapsed) => {
  try {
    localStorage.setItem(COLLAPSED_KEY, isCollapsed ? "1" : "0");
  } catch {
    // A browser that keeps nothing opens the card whole next time.
  }
};

/** What the card shows now. `result` is null without a number to convert. */
export function shownNow(props, state) {
  const now = { exact: props.amount, text: formatAmount(props.amount), ...props, ...state };
  // The field can't show every digit of an amount such as 1/3, so until someone edits it the exact one counts.
  const typed = now.text.replace(/[,\s]/g, "");
  const amount = now.text === formatAmount(now.exact) ? now.exact : typed ? Number(typed) : NaN;
  const units = UNITS[now.measure];
  const result = convertAmount(amount, units[now.from], units[now.to]);
  return { ...now, amount, units, result: Number.isFinite(result) ? result : null };
}

/** The other units people use most, with the chosen one always among them. */
export function tilesOf({ measure, units, amount, from, to, result }) {
  if (result === null) return [];
  const common = (COMMON_UNITS[measure] ?? Object.keys(units)).filter((code) => code !== from);
  const isListed = to === from || common.slice(0, MOST_TILES).includes(to);
  return (isListed ? common : [to, ...common.filter((code) => code !== to)])
    .slice(0, MOST_TILES)
    .map((code) => ({ code, value: convertAmount(amount, units[from], units[code]) }))
    .filter(({ value }) => Number.isFinite(value));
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

export function actionsOf(props, { el, state }) {
  const now = () => shownNow(props, state);
  const convert = (changes) => {
    Object.assign(state, changes);
    countTo(el.querySelector(".uxs-result"), now().result);
  };
  // True for a moment, then over.
  const flash = (name, ms) => {
    clearTimeout(state[`${name}Timer`]);
    state[name] = true;
    state[`${name}Timer`] = setTimeout(() => { state[name] = false; }, ms);
  };

  return {
    convert,
    chooseMeasure: (measure) => {
      const [from, to = from] = FIRST_UNITS[measure] ?? Object.keys(UNITS[measure]);
      convert({ measure, from, to });
    },
    chooseTile: (to) => {
      convert({ to });
      // The tiles can trade places, and the pressed one keeps the focus.
      queueMicrotask(() => el.querySelector('.uxs-quick-tile[aria-pressed="true"]')?.focus({ preventScroll: true }));
    },
    swap: () => {
      const { from, to } = now();
      flash("isSpinning", SPINS_MS);
      convert({ from: to, to: from });
    },
    /** Groups the digits of what was typed. */
    tidy: () => {
      const { amount } = now();
      if (Number.isFinite(amount)) Object.assign(state, { exact: amount, text: formatAmount(amount) });
    },
    toggle: () => {
      state.isCollapsed = !state.isCollapsed;
      keepCollapsed(state.isCollapsed);
    },
    copy: async () => {
      const { result } = now();
      if (result === null) return;
      await copyText(String(Number(result.toPrecision(12)))).then(() => flash("isCopied", SAYS_COPIED_MS), () => {});
    },
  };
}
