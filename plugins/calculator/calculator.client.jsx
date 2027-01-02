/** @jsxImportSource degoog */
import { createGraph } from "./graph.client.js";
import { keysOf, shownNow } from "./keys.client.js";
import { LONGEST_EXPRESSION, formulasOf } from "./math.client.js";

const MORE_FUNCTIONS = ["abs", "exp", "floor", "ceil", "round", "sinh", "cosh", "tanh"];

// What a function key says and adds, and what it does after "Inv".
const FUNCTION_KEYS = {
  sin: ["sin", "sin(", "asin", "asin("],
  cos: ["cos", "cos(", "acos", "acos("],
  tan: ["tan", "tan(", "atan", "atan("],
  ln: ["ln", "ln(", "e^x", "e^("],
  log: ["log", "log(", "10^x", "10^("],
  sqrt: ["sqrt", "sqrt(", "x^2", "^2"],
};

export default function Calculator(props, ctx) {
  const { state, t } = ctx;
  const { expression, result, angle, isInverse, isGraph } = shownNow(props, state);
  const say = (key) => t(`plugin-calculator.${key}`);
  const { add, write, equals, clear, back, measure, invert } = keysOf(props, ctx);

  const Key = ({ kind, onPress, children, ...rest }) => (
    <button type="button" class={`calc-btn calc-btn--${kind}`} onClick={onPress} {...rest}>{children}</button>
  );
  const Digit = ({ children }) => <Key kind="digit" onPress={() => add(children)}>{children}</Key>;
  const Operator = ({ children }) => <Key kind="op" onPress={() => add(children)}>{children}</Key>;
  const Name = ({ adds, children }) => <Key kind="sci" onPress={() => add(adds ?? children)}>{children}</Key>;
  const FunctionKey = ({ name }) => {
    const [label, adds] = FUNCTION_KEYS[name].slice(isInverse ? 2 : 0);
    return <Name adds={adds}>{label}</Name>;
  };
  const Angle = ({ unit }) => <Key kind={`toggle${angle === unit ? " calc-btn--active" : ""}`} onPress={() => measure(unit)}>{say(unit)}</Key>;
  const Zoom = ({ title, onPress, children }) => (
    <button type="button" class="calc-graph-zoom-btn" title={say(title)} onClick={() => state.graph?.[onPress]()}>{children}</button>
  );

  const shownResult = { Error: say("error"), "Not a number": say("notANumber"), Infinity: "∞", "-Infinity": "−∞" }[result] ?? result;
  const resultLook = [
    "calc-result",
    result.length > 16 && "calc-result--compact",
    ["Error", "Not a number"].includes(result) && "calc-result--error",
  ].filter(Boolean).join(" ");

  return (
    <div class="calc-card" data-compact="answer" tabindex="-1" onPointerdown={focusCard}>
      <div class="calc-display" aria-live="polite">
        <div class="calc-display-head">
          <span class={`calc-mode-chip${isGraph ? " calc-mode-chip--graph" : ""}`}>{say(isGraph ? "graph" : "name")}</span>
          <span class="calc-keyboard-hint">{say("keyboardHint")}</span>
        </div>
        <input class="calc-expression" value={expression} aria-label={say("expression")} autocomplete="off" autocapitalize="off" inputmode="text"
          spellcheck="false" maxlength={LONGEST_EXPRESSION} onInput={({ target }) => write(target.value)}
          onKeydown={(event) => {
            const run = { Enter: equals, "=": equals, Escape: clear }[event.key];
            if (!run) return;
            event.preventDefault();
            run();
          }} />
        <div class={resultLook} hidden={isGraph}>{shownResult}</div>
      </div>

      <div class="calc-graph" hidden={!isGraph}>
        <div class="calc-graph-head">
          <span class="calc-graph-title">{say("graph")}</span>
          <div class="calc-graph-series">
            {isGraph && formulasOf(expression).map((formula, index) => (
              <span class="calc-graph-series-chip" style={`--calc-series-index: ${index}`}>
                <span class="calc-graph-series-dot" aria-hidden="true" />
                <span class="calc-graph-series-label">{`${formula.label} = ${formula.expression}`}</span>
              </span>
            ))}
          </div>
        </div>
        <div class="calc-graph-area">
          <canvas class="calc-graph-canvas" />
          <div class="calc-graph-zoom-controls">
            <Zoom title="zoomIn" onPress="zoomIn">+</Zoom>
            <Zoom title="zoomOut" onPress="zoomOut">−</Zoom>
            <Zoom title="resetZoom" onPress="reset">⟲</Zoom>
          </div>
        </div>
      </div>

      <div class="calc-function-strip" aria-label={say("moreFunctions")}>
        {MORE_FUNCTIONS.map((name) => <button class="calc-function-chip" type="button" onClick={() => add(`${name}(`)}>{name}</button>)}
      </div>

      <div class="calc-keypad" aria-label={say("keypad")}>
        <div class="calc-row">
          <div class="calc-angle-toggle" role="group" aria-label={say("angleMode")} data-angle-mode={angle}>
            <Angle unit="rad" />
            <Angle unit="deg" />
          </div>
          <Key kind={`sci${isInverse ? " calc-btn--active" : ""}`} onPress={invert}>Inv</Key>
          <Name>(</Name>
          <Name>)</Name>
          <Key kind="clear" onPress={clear} aria-label={say("clear")}>AC</Key>
        </div>
        <div class="calc-row">
          <FunctionKey name="sin" />
          <FunctionKey name="cos" />
          <FunctionKey name="tan" />
          <FunctionKey name="ln" />
          <FunctionKey name="log" />
          <Operator>/</Operator>
        </div>
        <div class="calc-row">
          <Name>pi</Name>
          <Name>e</Name>
          <FunctionKey name="sqrt" />
          <Name adds="^">x^y</Name>
          <Name adds="!">x!</Name>
          <Operator>*</Operator>
        </div>
        <div class="calc-row">
          <Digit>7</Digit>
          <Digit>8</Digit>
          <Digit>9</Digit>
          <Name>%</Name>
          <Name adds="Ans">{say("ans")}</Name>
          <Operator>-</Operator>
        </div>
        <div class="calc-row">
          <Digit>4</Digit>
          <Digit>5</Digit>
          <Digit>6</Digit>
          <Digit>.</Digit>
          <Name>x</Name>
          <Operator>+</Operator>
        </div>
        <div class="calc-row">
          <Digit>1</Digit>
          <Digit>2</Digit>
          <Digit>3</Digit>
          <Digit>0</Digit>
          <Key kind="sci" onPress={back}>{say("back")}</Key>
          <Key kind="equals" onPress={equals}>=</Key>
        </div>
      </div>
    </div>
  );
}

/** A press beside the keys lets people go on with their keyboard. */
function focusCard({ button, target, currentTarget }) {
  if (button === 0 && !target.closest("input, button, a")) currentTarget.focus({ preventScroll: true });
}

export function mount(props, ctx) {
  const { el, state, signal, t } = ctx;
  const { press, update } = keysOf(props, ctx);
  const graph = createGraph(el.querySelector("canvas"), (key) => t(`plugin-calculator.${key}`));
  state.graph = graph;
  update();

  // Safari doesn't focus a pressed button, so the last press counts too while nothing has the focus.
  let isLastPressed = false;
  document.addEventListener("pointerdown", ({ target }) => { isLastPressed = el.contains(target); }, { capture: true, signal });
  document.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.isContentEditable || event.target.matches?.("input, textarea")) return;
    const active = document.activeElement ?? document.body;
    if (!el.contains(active) && !(isLastPressed && active === document.body)) return;
    if (press(event.key)) event.preventDefault();
  }, { signal });

  return graph.stop;
}
