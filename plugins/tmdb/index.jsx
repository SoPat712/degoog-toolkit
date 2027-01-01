import { extension, raw } from "degoog";
import Browse from "./card.client.jsx";
import { findPanel, load, routes } from "./panels.ts";
import { settingsSchema } from "./settings.ts";
import { asksForTitle, configure } from "./titles.ts";

export default extension({
  name: "TMDB",
  description:
    "Shows rich info panels for movies, TV shows, and actors. Activates on natural-language queries (e.g. titles or actor names) and when film-site or database URLs appear in search results.",
  isClientExposed: false,
  settingsSchema,
  init: (ctx) => load({ ...ctx, fetchOwn: (url, init) => ctx.fetch(url, { ...init, proxy: false }) }),
  configure,
  slot: {
    position: "full-width-above-results",
    waitForResults: true,
    supportsNojs: false,
    trigger: asksForTitle,
    async execute(query, ctx) {
      const panel = await findPanel(query, { ...ctx, isCard: true });
      if (!panel) return null;
      return (
        <>
          <div class="tmdb-result">{raw(panel.html)}</div>
          <Browse />
        </>
      );
    },
  },
  routes: routes.map((route) => ({ rateLimit: false, ...route })),
});
