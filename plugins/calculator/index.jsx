import { extension } from "degoog";
import Calculator from "./calculator.client.jsx";
import { asksToCalculate, calculate, cardScripts, configure, load } from "./calculator.ts";

export default extension({
  name: "Calculator",
  description: "Scientific calculator with keyboard input and interactive multi-function graphing.",
  isClientExposed: false,
  settingsSchema: [{ key: "enabled", label: "Enabled", type: "toggle", default: "true" }],
  init: load,
  configure,
  slot: {
    position: "knowledge-panel",
    slotPositions: ["knowledge-panel", "above-results"],
    supportsNojs: false,
    trigger: asksToCalculate,
    execute: (query, ctx) => {
      const found = calculate(query, ctx);
      return found && <Calculator {...found} />;
    },
  },
  routes: cardScripts,
});
