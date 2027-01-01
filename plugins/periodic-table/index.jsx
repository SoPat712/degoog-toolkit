import { extension } from "degoog";
import Table from "./card.client.jsx";
import { asksForElements, elementIn, loadPhrases } from "./which-element.ts";

export default extension({
  name: "Periodic Table",
  description: "Interactive periodic table of elements with search, group highlighting, temperature state simulation, and rich element details.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "enabled",
      label: "Enabled",
      type: "toggle",
      default: true,
      description: "Show the interactive Periodic Table of Elements for matching queries.",
    },
  ],
  init: loadPhrases,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksForElements,
    execute: (query, { settings }) => (settings.enabled ? <Table asked={elementIn(query)} /> : null),
  },
});
