import { basename } from "node:path";
import { extension } from "degoog";
import Snake from "./card.client.jsx";
import { asksToPlay, loadPhrases } from "./asks-to-play.ts";

const SPEEDS_MS = { Easy: 215, Normal: 145, Hard: 88 };
// The settings of the card and the command are saved under the card's id.
const folder = basename(import.meta.dirname).toLowerCase();

const draw = ({ settings: { enabled, boardSize, initialSpeed } }) =>
  enabled ? <Snake board={boardSize.split(" ")[0]} speedMs={SPEEDS_MS[initialSpeed]} /> : null;

export default extension({
  id: folder.endsWith("-slot") ? folder : `${folder}-slot`,
  name: "Snake Game",
  description: "A snake game plugin with mobile support and full screen mode.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the Snake game card for matching queries." },
    {
      key: "boardSize",
      label: "Board size",
      type: "select",
      options: ["Small (9×10)", "Standard (15×17)", "Large (21×24)"],
      default: "Standard (15×17)",
      description: "Playfield size (columns × rows), matching common Snake variants.",
    },
    {
      key: "initialSpeed",
      label: "Initial Speed",
      type: "select",
      options: ["Easy", "Normal", "Hard"],
      default: "Normal",
      description: "The starting speed of the snake.",
    },
  ],
  init: loadPhrases,
  command: {
    trigger: "snake",
    aliases: ["serpiente", "serpent"],
    execute: (_args, ctx) => ({ title: "", html: draw(ctx) }),
  },
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToPlay,
    execute: (_query, ctx) => draw(ctx),
  },
});
