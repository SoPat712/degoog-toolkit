import { FRESH_HOURS, describe, findNews, configure, load, asksForNews } from "../news-search.ts";

export { parseNewsQuery } from "../news-search.ts";

// Top Stories: Google's "Top stories" block for newsworthy searches. The slot
// only decides cheaply whether a query may want headlines and renders a hidden
// placeholder; card.js fills it from the instance's own news engines through
// same-origin /api/search once the web results are on screen, so the block
// never holds back results.

let template = '<section class="tstories" data-slot-bare data-tstories-query="{{QUERY}}" hidden></section>';
const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// The hidden placeholder card.js fills. Function replacements keep "$&" and
// similar sequences in a query literal.
function drawPlaceholder(block) {
  const values = {
    QUERY: escapeHtml(block.query),
    HOURS: String(block.hours),
    EXPLICIT: block.explicit ? "1" : "0",
    QUESTION: block.question ? "1" : "0",
    LOCALE: escapeHtml(block.locale),
    NEWS_HREF: escapeHtml(block.newsUrl),
  };
  return template.replace(/\{\{(QUERY|HOURS|EXPLICIT|QUESTION|LOCALE|NEWS_HREF)\}\}/g, (_, key) => values[key]);
}

export const renderPlaceholder = (parsed, locale) => drawPlaceholder(describe(parsed, locale));

export const slot = {
  id: "top-stories",
  name: "Top Stories",
  description: "Shows Google-style top stories from your news engines for newsworthy searches.",
  position: "above-results",
  slotPositions: ["above-results", "full-width-above-results", "below-results"],
  isClientExposed: false,
  settingsSchema: [
    {
      key: "freshHours",
      label: "Freshness window",
      type: "select",
      options: FRESH_HOURS,
      optionLabels: FRESH_HOURS.map((hours) => `${hours} hours`),
      default: "48",
      description:
        "Stories older than this are ignored. Top stories appear only when at least three stories are this fresh.",
    },
    {
      key: "triggerMode",
      label: "When to look for stories",
      type: "select",
      options: ["auto", "explicit"],
      optionLabels: ["Newsworthy searches", "Only searches that mention news"],
      default: "auto",
      description:
        "The first option runs short topic searches on your news engines and shows stories only when most results are fresh. The second option looks only when a search mentions news (for example news, headlines, breaking or latest).",
    },
  ],

  configure,

  async init(ctx) {
    if (ctx?.template) template = ctx.template;
    await load(ctx);
  },

  trigger: asksForNews,

  async execute(query, context = {}) {
    try {
      const block = await findNews(query, context.locale);
      return block ? { title: "", html: drawPlaceholder(block) } : { html: "" };
    } catch {
      return { html: "" };
    }
  },
};

export const slotPlugin = slot;
export default slot;
