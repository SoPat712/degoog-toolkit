import { extension } from "degoog";
import { MODES, MODE_LABELS, allUrl, asksForMedia, configure, findStrips, load } from "./media-search.ts";
import Strip from "./strip.client.jsx";

export default extension({
  name: "Image & Video Strips",
  description: "Adds Google-style image and video rows to web results when a search asks for them.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "imagesMode",
      label: "Images strip",
      type: "select",
      options: MODES,
      optionLabels: MODE_LABELS,
      default: "auto",
      description:
        "By default the strip appears for searches like 'cat pictures', 'mountain wallpaper' or 'eiffel tower photos'. Each strip runs one extra search on your image engines.",
    },
    {
      key: "videosMode",
      label: "Videos strip",
      type: "select",
      options: MODES,
      optionLabels: MODE_LABELS,
      default: "auto",
      description:
        "By default the strip appears for searches like 'how to tie a tie', 'dune trailer' or 'python tutorial'. Each strip runs one extra search on your video engines.",
    },
  ],
  init: load,
  configure,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "full-width-above-results", "below-results"],
    supportsNojs: false,
    trigger: asksForMedia,
    async execute(search) {
      const { query, kinds } = await findStrips(search);
      if (!query || !kinds.length) return null;
      return (
        <div class="mstrips" data-slot-bare>
          {kinds.map((kind) => <Strip kind={kind} query={query} url={allUrl(kind, query)} />)}
        </div>
      );
    },
  },
});
