import { load, configure, asksForWord, findEntry, playAudio } from "../dictionary.ts";

let template = "";
let pluginRouteBase = "";

// Links stay on this instance when degoog is served under a sub-path.
function basePath() {
  const raw = String(globalThis.process?.env?.DEGOOG_BASE_URL || "").trim().replace(/\/+$/, "");
  try {
    const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
    return /^(?:\/[\w.~%-]+)+$/.test(path) ? path : "";
  } catch {
    return "";
  }
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

const FALLBACK_TEMPLATE = `
<div class="dslot-card" data-dslot-root data-dslot-word="{{word}}">
  <div class="dslot-head">
    <div class="dslot-kicker">Dictionary{{language}}</div>
    <div class="dslot-word-line">
      <h2 class="dslot-word">{{word}}</h2>
      {{phonetic_html}}
      {{audio_button}}
    </div>
  </div>
  {{body_html}}
  {{related_html}}
  {{origin_html}}
  <div class="dslot-source">Data: {{dictionary_source}}{{related_source}}</div>
</div>`;

export const slot = {
  id: "define-slot",
  name: "Dictionary",
  description:
    "Shows definitions, pronunciation, synonyms, antonyms, and origin for explicit dictionary queries.",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel"],

  settingsSchema: [
    {
      key: "definitionSource",
      label: "Definition source",
      type: "select",
      options: ["dictionaryapi", "wiktionary"],
      optionLabels: ["Free Dictionary API", "Wiktionary"],
      default: "dictionaryapi",
      description:
        "Choose the source of English meanings. Wiktionary provides definitions and examples; dedicated pronunciation and origin requests still use Free Dictionary API.",
    },
    {
      key: "triggerMode",
      label: "When to show",
      type: "select",
      options: ["keyword", "single-word"],
      default: "keyword",
      description:
        "Keyword only reacts to dictionary words like define, synonym, pronounce, origin, and meaning. Single-word also tries plain one-word searches.",
    },
    {
      key: "maxDefinitions",
      label: "Definitions",
      type: "select",
      options: ["2", "3", "5"],
      default: "3",
      description: "Maximum number of definitions to show.",
    },
    {
      key: "maxRelatedTerms",
      label: "Synonyms/antonyms per group",
      type: "number",
      default: "4",
      min: "1",
      max: "12",
      step: "1",
      description: "Maximum number of synonyms and antonyms to show in each group. Use 1-12.",
    },
  ],

  async init(ctx) {
    template = ctx?.template || FALLBACK_TEMPLATE;
    setPluginRouteBase(ctx);
    await load(ctx);
  },

  configure,

  trigger: asksForWord,

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    const entry = await findEntry(query, context);
    return { html: entry ? renderCard(entry) : "" };
  },
};

export const slotPlugin = slot;
export const routes = [
  {
    method: "get",
    path: "audio",
    rateLimit: true,
    handler: playAudio,
  },
];

export default slot;

function setPluginRouteBase(ctx) {
  if (ctx?.apiBase) {
    pluginRouteBase = ctx.apiBase;
  } else if (typeof ctx?.routeUrl === "function") {
    pluginRouteBase = ctx.routeUrl();
  } else {
    const dir = typeof ctx?.dir === "string" ? ctx.dir : "";
    const folder = dir.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop();
    const prefix = ["", "api", "plugin"].join("/");
    pluginRouteBase = folder ? `${prefix}/${encodeURIComponent(folder)}` : `${prefix}/define-slot`;
  }
}

const LINK = 'target="_blank" rel="noopener"';

function renderCard({ word, language, phonetic, audio, asked, definitions, notice, related, origin, wiktionaryUrl, hasThesaurus }) {
  const more = (part) => (part === asked ? "" : " data-compact-more");
  return applyTemplate({
    word: esc(word),
    language: language ? ` · ${esc(language)}` : "",
    related_source: hasThesaurus ? ` · Related: <a href="https://www.powerthesaurus.org/" ${LINK}>Power Thesaurus</a>` : "",
    phonetic_html: phonetic ? `<span class="dslot-phonetic">${esc(phonetic)}</span>` : "",
    audio_button: audio ? renderAudioButton(`${withBasePath(pluginRouteBase)}/audio?src=${encodeURIComponent(audio)}`, word) : "",
    body_html: definitions.length ? renderDefinitions(definitions, more("definitions"))
      : notice ? `<div class="dslot-empty" role="status">${t(notice)}</div>` : "",
    related_html: related.length ? `<div class="dslot-related"${more("related")}>${related.map(renderRelatedGroup).join("")}</div>` : "",
    origin_html: origin ? renderOrigin(origin, more("origin")) : "",
    dictionary_source: wiktionaryUrl
      ? `<a href="${escAttr(wiktionaryUrl)}" ${LINK}>Wiktionary</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/" ${LINK}>CC BY-SA 4.0</a>; text adapted)`
      : `<a href="https://dictionaryapi.dev/" ${LINK}>dictionaryapi.dev</a>`,
  });
}

function applyTemplate(replacements) {
  let html = template || FALLBACK_TEMPLATE;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.split(`{{${key}}}`).join(String(value ?? ""));
  }
  return html;
}

function renderAudioButton(audioRoute, word) {
  return `<button class="dslot-audio" type="button" data-dslot-audio="${escAttr(audioRoute)}" aria-label="${t("playPronunciationFor")} ${escAttr(word)}" aria-pressed="false" title="${t("playPronunciation")}">
    <svg class="dslot-audio-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 8v4h3l4 3V5L6 8H3z"></path>
      <path d="M13 7.2a4 4 0 0 1 0 5.6"></path>
      <path d="M15.2 5a7 7 0 0 1 0 10"></path>
    </svg>
  </button>`;
}

function renderDefinitions(definitions, more) {
  const rows = definitions.map(({ partOfSpeech, definition, example }, index) => `<li class="dslot-def">
        <span class="dslot-def-num">${index + 1}</span>
        <div class="dslot-def-copy">
          <div class="dslot-def-line">${partOfSpeech ? `<span class="dslot-pos">${esc(partOfSpeech)}</span>` : ""}<span class="dslot-def-text">${esc(definition)}</span></div>
          ${example ? `<div class="dslot-example">${esc(example)}</div>` : ""}
        </div>
      </li>`).join("");
  return `<ol class="dslot-definitions"${more}>${rows}</ol>`;
}

function renderRelatedGroup({ kind, shown, more, terms }) {
  const button = more
    ? `<button class="dslot-more" type="button" data-dslot-more-kind="${kind}" data-dslot-more-terms="${escAttr(JSON.stringify(terms))}">+${more} ${t("moreFromPower")}</button>`
    : "";
  return `<div class="dslot-related-group">
    <div class="dslot-label">${t(`${kind}s`)}</div>
    <div class="dslot-tags">${terms.slice(0, shown).map(renderTerm).join("")}${button}</div>
  </div>`;
}

function renderTerm({ word, search, rating, partsOfSpeech, tags }) {
  const details = (partsOfSpeech.length ? `<span class="dslot-term-meta">${esc(partsOfSpeech.join(", "))}</span>` : "")
    + (tags.length ? `<span class="dslot-term-tags">${tags.map((tag) => `<span>#${esc(tag)}</span>`).join("")}</span>` : "");
  const asked = search.replace(/^define /, "");
  const control = search
    ? `<button class="dslot-term-word dslot-tag-button" type="button" data-dslot-lookup="${escAttr(asked)}"${asked === search ? ` data-dslot-search="${escAttr(search)}"` : ""} aria-label="${t("lookUp")} ${escAttr(word)}">${esc(word)}</button>`
    : `<span class="dslot-term-word">${esc(word)}</span>`;
  return `<span class="dslot-term">
    <span class="dslot-term-main">${control}${rating ? `<span class="dslot-rating" title="${t("powerRating")}">${esc(rating)}</span>` : ""}</span>
    ${details ? `<span class="dslot-term-detail">${details}</span>` : ""}
  </span>`;
}

function renderOrigin(origin, more = "") {
  return `<div class="dslot-origin"${more}>
    <div class="dslot-label">${t("origin")}</div>
    <p>${esc(origin)}</p>
  </div>`;
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escAttr(value) {
  return esc(value).replace(/`/g, "&#096;");
}

function t(key) {
  return `{{ t:plugin-define-slot.${key} }}`;
}
