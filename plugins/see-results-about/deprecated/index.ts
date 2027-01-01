import { load, isAmbiguous, describeChips, otherMeanings } from "../meanings.ts";

export { parseAmbiguousQuery, wikiLanguage, splitTitle, matchKind, descriptionHead, descriptionType, refinedQuery, rankCandidates, findMeanings } from "../meanings.ts";

// See results about: Google-style chips for the other meanings of a short,
// ambiguous search, read from the matching Wikipedia disambiguation page.

// Fallback for cores that do not pass template.html.
let template =
  '<nav class="sra-card" aria-label="{{ t:plugin-see-results-about.heading }}"><h2 class="sra-heading">{{ t:plugin-see-results-about.heading }}<span class="sra-hidden"> {{ t:plugin-see-results-about.fromWikipedia }}</span></h2><ul class="sra-chips">{{chips}}</ul></nav>';
const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function renderChip({ name, type, description, url, picture }) {
  const media = picture
    ? `<img class="sra-thumb" src="${escapeHtml(picture)}" alt="" width="32" height="32" loading="lazy" decoding="async">`
    : `<span class="sra-thumb sra-thumb--empty" aria-hidden="true">${escapeHtml(Array.from(name)[0] || "")}</span>`;
  return `<li class="sra-item"><a class="sra-chip" href="${escapeHtml(url)}"${description ? ` title="${escapeHtml(description)}"` : ""}>${media}<span class="sra-text"><span class="sra-name">${escapeHtml(name)}</span><span class="sra-type">${escapeHtml(type)}</span></span></a></li>`;
}

// A function replacement keeps "$&" in remote titles literal.
const drawCard = (chips) => (chips.length ? template.replace("{{chips}}", () => chips.map(renderChip).join("")) : "");

export const renderCard = (found, lang, context) => drawCard(describeChips(found, context));

export const slot = {
  id: "see-results-about",
  name: "See results about",
  description:
    "Shows Google-style chips for the other meanings of short, ambiguous searches, from Wikipedia disambiguation pages.",
  isClientExposed: false,
  // A borderless row at the top of the results, on the main results rail.
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "above-results", "above-sidebar", "below-results"],

  init(ctx) {
    if (ctx?.template) template = ctx.template;
    load(ctx);
  },

  trigger: isAmbiguous,

  async execute(query, context) {
    return { title: "", html: drawCard(await otherMeanings(query, context)) };
  },
};

export const slotPlugin = slot;
export default slot;
