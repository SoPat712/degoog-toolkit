import { MODES, MODE_LABELS, cleanQuery, findStrips, allUrl, asksForMedia, configure, load } from "../media-search.ts";

export { mediaIntent, wantedStrips } from "../media-search.ts";

// Image & Video Strips: Google-style "Images" and "Videos" rows on the Web tab.
// The slot only renders a hidden placeholder; card.js styles it, then fills it
// from the instance's own image and video engines through same-origin
// /api/search once the web results are on screen, so the strips never hold
// back results.

let template = '<div class="mstrips" data-slot-bare data-mstrips-query="{{QUERY}}" hidden>{{SECTIONS}}</div>';
const SKELETONS = { images: 7, videos: 4 };
const LABELS = {
  images: {
    title: "{{ t:plugin-media-strips.images }}",
    all: "{{ t:plugin-media-strips.viewAllImages }}",
  },
  videos: {
    title: "{{ t:plugin-media-strips.videos }}",
    all: "{{ t:plugin-media-strips.viewAllVideos }}",
  },
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const icon = (path) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
const ICONS = {
  prev: "M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z",
  next: "M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z",
  arrow: "M12 4 10.6 5.4 16.2 11H4v2h12.2l-5.6 5.6L12 20l8-8z",
};

// The heading shares its line with "View all", so the link costs no height.
function renderSection(kind, query) {
  const href = allUrl(kind, query);
  const skeleton = Array.from(
    { length: SKELETONS[kind] },
    () => `<li class="mstrips__item mstrips__item--skeleton" aria-hidden="true"><span class="mstrips__skeleton"></span></li>`,
  ).join("");
  const label = LABELS[kind];
  return `<section class="mstrips__strip mstrips__strip--${kind}" data-mstrips-kind="${kind}" aria-label="${label.title}">
    <div class="mstrips__head">
      <h2 class="mstrips__title">${label.title}</h2>
      <a class="mstrips__all" href="${escapeHtml(href)}" data-mstrips-all="${kind}" aria-label="${label.all}">{{ t:plugin-media-strips.viewAll }}${icon(ICONS.arrow)}</a>
    </div>
    <div class="mstrips__carousel">
      <button type="button" class="mstrips__nav mstrips__nav--prev" data-mstrips-nav="prev" aria-label="{{ t:plugin-media-strips.previous }}" hidden>${icon(ICONS.prev)}</button>
      <ul class="mstrips__track" role="list" aria-busy="true">${skeleton}</ul>
      <button type="button" class="mstrips__nav mstrips__nav--next" data-mstrips-nav="next" aria-label="{{ t:plugin-media-strips.next }}" hidden>${icon(ICONS.next)}</button>
    </div>  </section>`;
}

// Function replacements keep "$&" and similar sequences in a query literal.
export function renderStrips(query, kinds) {
  const text = cleanQuery(query);
  if (!text || !kinds.length) return "";
  const values = {
    QUERY: escapeHtml(text),
    SECTIONS: kinds.map((kind) => renderSection(kind, text)).join(""),
  };
  return template.replace(/\{\{(QUERY|SECTIONS)\}\}/g, (_, key) => values[key]);
}

export const slot = {
  id: "media-strips",
  name: "Image & Video Strips",
  description: "Adds Google-style image and video rows to web results when a search asks for them.",
  position: "above-results",
  slotPositions: ["above-results", "full-width-above-results", "below-results"],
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

  configure,

  init(ctx) {
    if (ctx?.template) template = ctx.template;
    load(ctx);
  },

  trigger: asksForMedia,

  async execute(query) {
    try {
      const { kinds } = await findStrips(query);
      return { title: "", html: renderStrips(query, kinds) };
    } catch {
      return { html: "" };
    }
  },
};

export const slotPlugin = slot;
export default slot;
