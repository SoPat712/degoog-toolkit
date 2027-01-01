import { findPanel, load } from "../panels.ts";
import { settingsSchema } from "../settings.ts";
import { asksForTitle, configure } from "../titles.ts";

export { routes, testBuildRatingsHtml, testBuildServiceChoices, testRenderPerson, testWrapTabs } from "../panels.ts";
export { _withTimeout } from "../titles.ts";

let template = "";

// Use callback replacement to avoid issues with $ in content (lyrics-style)
const _render = (data) => {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? "");
};

export const slot = {
  id: "tmdb",
  name: "TMDB",
  description:
    "Shows rich info panels for movies, TV shows, and actors. Activates on natural-language queries (e.g. titles or actor names) and when film-site or database URLs appear in search results.",
  isClientExposed: false,
  position: "full-width-above-results",
  waitForResults: true,
  settingsSchema,

  async init(ctx) {
    template = ctx.template || "";
    if (!template && ctx.readFile) template = await ctx.readFile("template.html");
    await load(ctx);
  },

  configure,
  trigger: asksForTitle,

  async execute(query, ctx) {
    const panel = await findPanel(query, ctx);
    return { html: panel ? _render({ content: panel.html }) : "" };
  },
};

export default slot;
