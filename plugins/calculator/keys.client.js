// What happens to the sum when somebody types or presses a key.
import { LONGEST_EXPRESSION, analyze, formatResult, formulasOf, isIncomplete } from "./math.client.js";

const ERRORS = ["Error", "Not a number"];

/** What the calculator shows now: what it opened with, and what was typed since. */
export const shownNow = (props, state) => ({ angle: "rad", isInverse: false, isDone: false, isGraph: false, ...props, ...state });

function orNaN(run) {
  try {
    return run();
  } catch {
    return NaN;
  }
}

/** Curves for the graph, or an empty list and the `value`. Throws when it can't be read. */
function workOut({ expression, angle, ans, mustGraph }) {
  const formulas = formulasOf(expression).map((formula) => ({ ...formula, ...analyze(formula.expression, angle) }));
  if (!formulas.length) throw new Error("Nothing to work out");
  const isGraph = mustGraph || formulas.length > 1 || formulas[0].hasX;
  return isGraph
    ? { curves: formulas.map(({ valueAt }) => ({ valueAt: (x) => orNaN(() => valueAt(x, ans)) })) }
    : { curves: [], value: formulas[0].valueAt(undefined, ans) };
}

function resultOf({ expression, result, isDone }, worked) {
  if (!expression) return isDone ? result : "0";
  if (worked) return worked.curves.length ? "" : formatResult(worked.value);
  if (!isIncomplete(expression)) return "Error";
  return !result || ERRORS.includes(result) ? "0" : result;
}

export function keysOf(props, { state }) {
  const now = () => shownNow(props, state);

  const update = (changes = {}) => {
    const next = { ...now(), ...changes };
    let worked = null;
    try {
      if (next.expression) worked = workOut(next);
    } catch {
      // The result says so.
    }
    const curves = worked?.curves ?? [];
    Object.assign(state, changes, { result: resultOf(next, worked), isGraph: curves.length > 0 });
    // The canvas has no size until the card is drawn again.
    queueMicrotask(() => state.graph?.show(curves, next.expression));
  };

  const keys = {
    write: (expression) => update({ expression: expression.slice(0, LONGEST_EXPRESSION), isDone: false }),
    /** Goes on with the last result after an operator, and starts a new sum after anything else. */
    add: (token) => {
      const { expression, ans, isDone } = now();
      const last = /^[+\-*/^%!]/.test(token) ? String(Number(ans.toPrecision(12))) : "";
      const before = isDone ? last : expression;
      if (token === "." && before.split(/[+\-*/^()]/).at(-1).includes(".")) return;
      update({ expression: before + token, isDone: false });
    },
    equals: () => {
      const { expression, ans } = now();
      if (!expression) return;
      try {
        const { value, curves } = workOut(now());
        if (curves.length) return update({ isDone: false });
        update({ expression: "", result: formatResult(value), ans: Number.isFinite(value) ? value : ans, isDone: true });
      } catch {
        update({ isDone: false });
      }
    },
    clear: () => update({ expression: "", result: "0", mustGraph: false, isDone: false }),
    back: () => update({ expression: now().isDone ? "" : now().expression.slice(0, -1), isDone: false }),
    measure: (angle) => update({ angle }),
    invert: () => { state.isInverse = !now().isInverse; },
    update,
  };

  const named = { Enter: keys.equals, "=": keys.equals, Escape: keys.clear, Delete: keys.clear, Backspace: keys.back };

  return {
    ...keys,
    /** False when the key means nothing to the calculator. */
    press: (key) => {
      const run = named[key] ?? (/^[a-z\d.+\-*/%^()]$/i.test(key) && (() => keys.add(key.toLowerCase())));
      if (run) run();
      return Boolean(run);
    },
  };
}
