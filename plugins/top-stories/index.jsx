import { extension } from "degoog";
import { FRESH_HOURS, asksForNews, configure, findNews, load } from "./news-search.ts";
import TopStories from "./stories.client.jsx";

export default extension({
  name: "Top Stories",
  description: "Shows Google-style top stories from your news engines for newsworthy searches.",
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
  init: load,
  configure,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "full-width-above-results", "below-results"],
    supportsNojs: false,
    trigger: asksForNews,
    async execute(query, ctx) {
      const block = await findNews(query, ctx.locale);
      return block && <TopStories {...block} />;
    },
  },
});
