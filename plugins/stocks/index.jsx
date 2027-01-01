import { extension } from "degoog";
import Quote from "./quote.client.jsx";
import { UPDATE_SECONDS, asksForStock, cardOf, configure, findStock, load, routes } from "./quotes.ts";

export default extension({
  name: "Stocks",
  description: "Shows no-key stock quotes for explicit ticker and company-share queries using server-side Yahoo Finance data with Stooq fallback.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "liveUpdates",
      label: "Live price updates",
      type: "toggle",
      default: "true",
      description: "Refresh the quote while the card is visible (uses extra Yahoo Finance requests).",
    },
    {
      key: "liveUpdateIntervalSeconds",
      label: "Update interval (seconds)",
      type: "select",
      options: UPDATE_SECONDS.map(String),
      default: "10",
      description: "How often to poll for a fresh price when live updates are on.",
    },
  ],
  init: load,
  configure,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    waitForResults: true,
    supportsNojs: false,
    trigger: asksForStock,
    execute: async (query, ctx) => {
      const quote = await findStock(query, ctx);
      return quote && <Quote {...cardOf(quote)} />;
    },
  },
  routes,
});
