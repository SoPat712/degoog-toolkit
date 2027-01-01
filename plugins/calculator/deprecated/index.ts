import { load, configure, asksToCalculate, calculate, cardScripts } from "../calculator.ts";

let templateHtml = "";

const FALLBACK_TEMPLATE = `
<div class="calc-card" data-calc-root data-initial="{{initial_expr}}" data-result="{{initial_result}}" data-ans="{{ans_value}}" data-angle-mode="rad" data-graph-mode="{{graph_mode}}">
  <div class="calc-display">
    <input class="calc-expression" data-calc-expression value="{{display_expr}}" aria-label="{{ t:plugin-calculator.expression }}">
    <div class="calc-result" data-calc-result>{{display_result}}</div>
  </div>
</div>`;

const RESULT_WORDS = { "Not a number": "{{ t:plugin-calculator.notANumber }}", Infinity: "∞", "-Infinity": "−∞" };

function renderCard({ expression, result, ans, mustGraph }) {
  const values = {
    initial_expr: expression,
    display_expr: expression,
    initial_result: result,
    display_result: RESULT_WORDS[result] ?? result,
    ans_value: ans,
    angle_mode: "rad",
    graph_mode: mustGraph,
  };
  return Object.entries(values).reduce(
    (html, [key, value]) => html.split(`{{${key}}}`).join(_escAttr(value)),
    templateHtml || FALLBACK_TEMPLATE,
  );
}

export const routes = cardScripts;

export const slot = {
  id: "calculator",
  name: "Calculator",
  description:
    "Scientific calculator with keyboard input and interactive multi-function graphing.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["knowledge-panel", "above-results"],
  settingsSchema: [
    {
      key: "enabled",
      label: "Enabled",
      type: "toggle",
      default: "true",
    },
  ],

  async init(ctx) {
    templateHtml = ctx?.readFile ? await ctx.readFile("template.html") : ctx?.template || templateHtml;
    await load(ctx);
  },

  configure,

  trigger: asksToCalculate,

  async execute(query, context) {
    const found = calculate(query, context);
    return found ? { title: "", html: renderCard(found) } : { html: "" };
  },
};

export const slotPlugin = slot;
export default slot;

function _escAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
