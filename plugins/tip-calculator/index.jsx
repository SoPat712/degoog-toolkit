import { extension } from "degoog";
import TipCard from "./tip.client.jsx";
import { languageOf, loadPhrases, readTip, startingValues } from "./tips.ts";

export default extension({
  name: "Tip Calculator",
  description: "Interactive tip calculator with real-time bill split, custom slider parameters, and animations.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the tip calculator card for matching queries." },
    {
      key: "defaultTipPercent",
      label: "Default Tip Percentage",
      type: "select",
      options: ["10", "15", "18", "20", "25"],
      default: "15",
      description: "Default tip percentage to use if not specified in search query.",
    },
  ],
  init: loadPhrases,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: (query) => Boolean(readTip(query)),
    execute: (query, { settings, locale }) => {
      const request = settings.enabled && readTip(query, locale);
      return request ? <TipCard {...startingValues(request, Number(settings.defaultTipPercent))} locale={languageOf(locale)} /> : null;
    },
  },
});
