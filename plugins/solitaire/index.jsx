import { extension } from "degoog";
import Card from "./card.client.jsx";
import { asksToPlay, loadPhrases } from "./asks-to-play.ts";

export default extension({
  name: "Solitaire",
  description: "Klondike solitaire with drag and drop, tap-to-move, undo, and draw 1 or draw 3.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the Solitaire game card for matching queries." },
    {
      key: "drawCount",
      label: "Cards per draw",
      type: "select",
      options: ["1", "3"],
      default: "1",
      description: "How many cards the stock turns over at a time. Players can switch on the card.",
    },
  ],
  init: loadPhrases,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToPlay,
    execute: (_query, { settings }) => (settings.enabled ? <Card drawCount={Number(settings.drawCount)} /> : null),
  },
});
