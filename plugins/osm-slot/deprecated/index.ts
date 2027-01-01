import { asksForPlace, configure, isConfigured } from "../places.ts";
import { findPanel, load } from "../panel.ts";
import { settingsSchema } from "../settings.ts";

export { routes } from "../panel.ts";
export { testNameResultRelevance } from "../places.ts";

export const slot = {
  id: "osm-slot",
  name: "Places",
  description:
    "Local place recognition — shows nearby businesses and POIs with address, hours, phone, directions, and interactive map.",
  isClientExposed: true,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,
  init: load,
  configure,
  isConfigured,
  // Bare venue names ("southern spice") are only recognizable from the results.
  waitForResults: true,
  trigger: asksForPlace,

  async execute(query, context) {
    return { html: await findPanel(query, context) };
  },
};

export default slot;
