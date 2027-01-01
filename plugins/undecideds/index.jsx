import { extension } from "degoog";
import Card from "./card.client.jsx";
import { asksToDecide, decide, loadPhrases } from "./decide.ts";

export default extension({
  name: "Undecideds",
  description: "Decision tools for coin flips, dice rolls, number picks, and yes/no choices.",
  isClientExposed: false,
  init: loadPhrases,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToDecide,
    execute: (query) => <Card {...decide(query)} />,
  },
});
