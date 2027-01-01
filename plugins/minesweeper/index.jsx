import { extension } from "degoog";
import Card from "./card.client.jsx";
import { asksToPlay, loadPhrases } from "./asks-to-play.ts";

export default extension({
  name: "Minesweeper",
  description: "Minesweeper game card with board sizes, flags, a mobile flag toggle, and a timer.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the Minesweeper game card for matching queries." },
  ],
  init: loadPhrases,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToPlay,
    execute: (_query, { settings }) => (settings.enabled ? <Card /> : null),
  },
});
