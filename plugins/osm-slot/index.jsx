import { extension, raw } from "degoog";
import Places from "./card.client.jsx";
import { findPanel, load, routes } from "./panel.ts";
import { asksForPlace, configure } from "./places.ts";
import { settingsSchema } from "./settings.ts";

export default extension({
  name: "Places",
  description:
    "Local place recognition — shows nearby businesses and POIs with address, hours, phone, directions, and interactive map.",
  isClientExposed: true,
  settingsSchema,
  init: load,
  configure,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    // Bare venue names ("southern spice") are only recognizable from the results.
    waitForResults: true,
    supportsNojs: false,
    trigger: asksForPlace,
    async execute(query, ctx) {
      const html = await findPanel(query, { ...ctx, isCard: true });
      if (!html) return null;
      return (
        <>
          {raw(html)}
          <Places />
        </>
      );
    },
  },
  routes,
});
