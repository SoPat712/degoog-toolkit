import { asksForElements, elementIn, loadPhrases } from "../which-element.ts";

let template = "";
let enabled = true;

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the interactive Periodic Table of Elements for matching queries.",
  },
];

export const slot = {
  id: "periodic-table",
  name: "Periodic Table",
  description: "Interactive periodic table of elements with search, group highlighting, temperature state simulation, and rich element details.",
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
  },

  trigger(query) {
    return enabled && asksForElements(query);
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };

    const parsedElement = elementIn(query);
    const html = (template || "")
      .replaceAll("{{default_element}}", parsedElement)
      .replace("{{compact_label}}", parsedElement ? "compactElement" : "compactMore");

    return {
      title: "",
      html,
    };
  },
};

export const slotPlugin = slot;
export default slot;
