import { extension } from "degoog";
import Game from "./game.client.jsx";
import { asksToPlay, loadPhrases } from "./asks-to-play.ts";

export default extension({
  name: "Tic-Tac-Toe",
  description: "Tic-Tac-Toe game with AI difficulty settings, local multiplayer, and win-line animation.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "defaultDifficulty",
      label: "Default Difficulty",
      type: "select",
      options: ["easy", "medium", "hard", "impossible", "pvp"],
      default: "impossible",
      description: "The default difficulty for Tic-Tac-Toe AI.",
    },
    {
      key: "defaultSymbol",
      label: "Default Symbol",
      type: "select",
      options: ["X", "O"],
      default: "X",
      description: "The default symbol you play as.",
    },
  ],
  init: loadPhrases,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToPlay,
    execute: (_query, { settings }) => <Game difficulty={settings.defaultDifficulty} symbol={settings.defaultSymbol} />,
  },
});
