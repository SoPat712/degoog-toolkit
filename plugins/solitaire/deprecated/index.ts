import { asksToPlay, loadPhrases, parseSolitaireQuery } from "../asks-to-play.ts";

let template = "";
let enabled = true;
let drawCount = "1";

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the Solitaire game card for matching queries.",
  },
  {
    key: "drawCount",
    label: "Cards per draw",
    type: "select",
    options: ["1", "3"],
    default: "1",
    description: "How many cards the stock turns over at a time. Players can switch on the card.",
  },
];

export { parseSolitaireQuery };

export const slot = {
  id: "solitaire",
  name: "Solitaire",
  description: "Klondike solitaire with drag and drop, tap-to-move, undo, and draw 1 or draw 3.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    await loadPhrases(ctx);
  },

  configure(settings) {
    enabled = settings?.enabled !== false && settings?.enabled !== "false";
    drawCount = String(settings?.drawCount ?? "1").trim() === "3" ? "3" : "1";
  },

  trigger(query) {
    return enabled && asksToPlay(query);
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    if (!enabled || !asksToPlay(query)) return { title: "", html: "" };
    return {
      title: "",
      html: (template || "").replaceAll("{{draw_count}}", drawCount),
    };
  },
};

export const slotPlugin = slot;
export default slot;
