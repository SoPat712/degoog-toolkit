import { extension } from "degoog";
import { cardOf } from "./card.ts";
import { asksForSports } from "./searches.ts";
import { configureSharedSettings, sharedSettingsSchema } from "./settings.ts";
import Sports from "./sports.client.jsx";
import { findSports, load, routesFor } from "./sports.ts";

export default extension({
  name: "Sports",
  description: "Shows live sports scores, schedules, and standings for soccer, NFL, NBA, and MLB above search results.",
  isClientExposed: true,
  settingsSchema: sharedSettingsSchema,
  init: (ctx) => load(ctx, ctx.apiBase),
  configure: configureSharedSettings,
  slot: {
    position: "full-width-above-results",
    supportsNojs: false,
    trigger: asksForSports,
    async execute(query, ctx) {
      const card = await findSports(query, ctx, cardOf);
      return card && { title: "", html: <Sports card={card} /> };
    },
  },
  routes: routesFor((model) => ({ card: cardOf(model) })),
});
