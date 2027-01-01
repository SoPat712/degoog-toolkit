import { EVERYDAY_WORDS } from "../everyday-words.ts";
import { ENGLISH_LOOKING_RE, TRANSLATED_WORDS } from "../foreign-words.ts";
import { readSearchPhrases } from "../search-phrases.ts";
import {
  cleanHtmlText, cleanWiktionaryText, decodeHtmlEntities, findWord, SECTIONS, WIKTIONARY_USER_AGENT,
} from "../wiktionary.ts";

let template = "";
let pluginFetch = (...args) => fetch(...args);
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
let dictionaryCache = null;
let inOtherLanguages = () => [];

const DICTIONARY_API_BASE =
  "https://api.dictionaryapi.dev/api/v2/entries/en";
const WIKTIONARY_API_BASE = "https://en.wiktionary.org/api/rest_v1/page/definition";
const POWER_THESAURUS_API_URL = "https://api.powerthesaurus.org";
const POWER_THESAURUS_WEB_URL = "https://www.powerthesaurus.org";
const FETCH_TIMEOUT_MS = 4000;
// Word lists from Power Thesaurus are an extra: the definition doesn't wait longer than this for them.
const RELATED_WAIT_MS = 1500;
// A search for synonyms is about them, so that one waits longer.
const RELATED_ASKED_WAIT_MS = 4000;
const AUDIO_HOSTS = new Set([
  "api.dictionaryapi.dev",
  "ssl.gstatic.com",
  "www.gstatic.com",
  "upload.wikimedia.org",
]);

const POWER_THESAURUS_SEARCH_QUERY = `query SEARCH_QUERY($query: String!) {
  search(query: $query) {
    terms {
      id
      name
    }
  }
}`;

const POWER_THESAURUS_THESAURUS_QUERY = `query THESAURUSES_QUERY($after: String, $first: Int, $before: String, $last: Int, $termID: ID!, $list: List!, $sort: ThesaurusSorting!, $tagID: Int, $posID: Int, $syllables: Int) {
  thesauruses(termId: $termID, sort: $sort, list: $list, after: $after, first: $first, before: $before, last: $last, tagId: $tagID, partOfSpeechId: $posID, syllables: $syllables) {
    edges {
      node {
        id
        targetTerm {
          id
          name
          slug
          counters
        }
        relations
        rating
        votes
      }
    }
  }
}`;

const POWER_PARTS_OF_SPEECH = new Map([
  [1, "adj."],
  [2, "n."],
  [3, "pr."],
  [4, "adv."],
  [5, "idi."],
  [6, "v."],
  [7, "int."],
  [8, "phr."],
  [9, "conj."],
  [10, "prep."],
  [11, "phr. v."],
]);

const POWER_USER_AGENT = "Degoog-Define-Slot/1.0";

function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") {
    return ctx.useCache(namespace, ttlMs);
  }
  return typeof ctx?.createCache === "function"
    ? ctx.createCache(ttlMs)
    : null;
}

async function cacheGet(cache, key) {
  return cache ? await cache.get(key) : null;
}

async function cacheSet(cache, key, value, ttlMs) {
  if (cache) await cache.set(key, value, ttlMs);
}

const WORD_CAPTURE = "([A-Za-z](?:[A-Za-z'-]{0,46}[A-Za-z])?)";
const LOOKUP_WORD_RE = /^[A-Za-z](?:[A-Za-z'-]{0,46}[A-Za-z])?$/;

const DEFAULT_SETTINGS = {
  definitionSource: "dictionaryapi",
  triggerMode: "keyword",
  maxDefinitions: 3,
  maxRelatedTerms: 4,
};

const settings = { ...DEFAULT_SETTINGS };

const QUERY_PATTERNS = [
  {
    intent: "definition",
    pattern: new RegExp(
      `^!?\\s*(?:define|(?:word\\s+)?(?:definition|meaning))\\b(?:\\s+(?:of|for))?\\s*[:=-]?\\s*${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "synonym",
    pattern: new RegExp(
      `^(?:what(?:'s|\\s+is)\\s+)?(?:(?:another|a\\s+(?:better|different))\\s+word\\s+for|other\\s+words\\s+for|words?\\s+(?:similar\\s+to|like))\\s+${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "antonym",
    pattern: new RegExp(`^(?:what(?:'s|\\s+is)\\s+)?(?:the\\s+)?opposite\\s+(?:of|word\\s+(?:of|for))\\s+${WORD_CAPTURE}$`, "i"),
  },
  {
    intent: "synonym",
    pattern: new RegExp(
      `^!?\\s*(?:synonym|synonyms)\\b(?:\\s+(?:for|of))?\\s*[:=-]?\\s*${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "antonym",
    pattern: new RegExp(
      `^!?\\s*(?:antonym|antonyms)\\b(?:\\s+(?:for|of))?\\s*[:=-]?\\s*${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "pronunciation",
    pattern: new RegExp(
      `^!?\\s*(?:pronounce|pronunciation)\\b(?:\\s+(?:of|for))?\\s*[:=-]?\\s*${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "origin",
    // Bare "origin <x>" is left out: "origin pc", "origin download".
    pattern: new RegExp(
      `^!?\\s*(?:etymology(?:\\s+(?:of|for))?|(?:word\\s+)?origin\\s+of\\s+the\\s+word|word\\s+origin(?:\\s+(?:of|for))?)\\s*[:=-]?\\s*${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "definition",
    pattern: new RegExp(
      `^(?:what\\s+is|what's|whats)\\s+(?:the\\s+)?(?:definition|meaning)\\s+of\\s+${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "synonym",
    pattern: new RegExp(
      `^(?:what\\s+is|what\\s+are|what's|whats)\\s+(?:a\\s+|some\\s+|the\\s+)?(?:synonym|synonyms)\\s+(?:for|of)\\s+${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "antonym",
    pattern: new RegExp(
      `^(?:what\\s+is|what\\s+are|what's|whats)\\s+(?:a\\s+|some\\s+|the\\s+)?(?:antonym|antonyms)\\s+(?:for|of)\\s+${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "pronunciation",
    pattern: new RegExp(
      `^how\\s+(?:(?:do|to)\\s+(?:(?:i|you)\\s+)?)?pronounce\\s+${WORD_CAPTURE}$`,
      "i",
    ),
  },
  {
    intent: "definition",
    pattern: new RegExp(`^what\\s+does\\s+${WORD_CAPTURE}\\s+mean$`, "i"),
  },
  // Weak forms only render when the lookup has content for the intent, so
  // names and brands ("olivia meaning", "what is chatgpt") stay silent.
  {
    intent: "definition",
    weak: true,
    pattern: new RegExp(`^(?:what\\s+is|what's|whats)\\s+${WORD_CAPTURE}$`, "i"),
  },
  {
    intent: "definition",
    trailing: true,
    weak: true,
    pattern: new RegExp(`^${WORD_CAPTURE}\\s+(?:definition|meaning|define)$`, "i"),
  },
  {
    intent: "synonym",
    trailing: true,
    weak: true,
    pattern: new RegExp(`^${WORD_CAPTURE}\\s+(?:synonym|synonyms)$`, "i"),
  },
  {
    intent: "antonym",
    trailing: true,
    weak: true,
    pattern: new RegExp(`^${WORD_CAPTURE}\\s+(?:antonym|antonyms)$`, "i"),
  },
  {
    intent: "pronunciation",
    trailing: true,
    weak: true,
    pattern: new RegExp(`^${WORD_CAPTURE}\\s+pronunciation$`, "i"),
  },
  {
    // Bare "<word> origin" is left out: "ea origin", "covid origin".
    intent: "origin",
    trailing: true,
    weak: true,
    pattern: new RegExp(`^${WORD_CAPTURE}\\s+(?:etymology|word\\s+origin)$`, "i"),
  },
];

// Trailing-keyword queries where the word modifies the keyword instead of
// being the lookup target ("high definition", "true meaning").
const TRAILING_MODIFIER_BLOCKLIST = new Set([
  "high",
  "standard",
  "low",
  "ultra",
  "true",
  "real",
  "hidden",
  "deeper",
  "deep",
  "double",
  "literal",
  "song",
  "lyrics",
  "lyric",
  "name",
  "dream",
  "emoji",
  "circular",
  "operational",
  "working",
  "legal",
  "formal",
  "informal",
  "dictionary",
  "textbook",
  "technical",
  "scientific",
  "medical",
  "mathematical",
  "lexical",
  "recursive",
  "ostensive",
  "stipulative",
  "persuasive",
  "precising",
  "received",
  "correct",
  "proper",
  "british",
  "american",
  "english",
  "folk",
  "false",
]);

// Questions about the thing X names rather than about the word.
const ABOUT_THE_THING_RE =
  /^(?:(?:what\s+is|what's|whats)\s+(?:(?:the\s+)?meaning\s+of\s+)?|meaning\s+of\s+)\S+$/i;

// "what does it mean" and "how to pronounce this" point at something else.
const POINTING_WORDS = new Set([
  "it", "this", "that", "these", "those", "he", "she", "they", "him", "her", "them", "you",
]);
const POINTING_QUERY_RE = /^(?:what\s+does\s+\S+\s+mean|.*\bpronounce\s+\S+)$/i;

// "synonym finder" and "pronunciation guide" want a tool, not that word.
const KEYWORD_TOOL_RE = new RegExp(
  "^(?:definition|meaning|synonyms?|antonyms?|pronunciation|etymology)\\s+" +
    "(?:apps?|checker|dictionary|finder|generator|lookup|maker|online|pdf|please|quiz|thesaurus|tools?|" +
    "website|worksheets?)$|^pronunciation\\s+(?:guide|practice|rules|symbols)$",
  "i",
);

const SINGLE_WORD_BLOCKLIST = new Set([
  "weather",
  "forecast",
  "currency",
  "convert",
  "unit",
  "units",
  "map",
  "maps",
  "sports",
  "speedtest",
  "history",
  "settings",
  "images",
  "videos",
  "news",
  "calc",
  "calculator",
  "graph",
  "plot",
  "math",
  "stopwatch",
  "timer",
  "countdown",
  "coinflip",
  "yesno",
  "dice",
  "die",
  "stocks",
  "stock",
  "tip",
  "tips",
  "gratuity",
  "gratuities",
  "translate",
  "translation",
  "time",
  "timezone",
  "clock",
  "book",
  "books",
  "paper",
  "papers",
  "music",
  "movie",
  "movies",
  "until",
]);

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

// Nobody asks for a word in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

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
    if (typeof ctx?.fetch === "function") {
      pluginFetch = (...args) => ctx.fetch(...args);
    }
    dictionaryCache = createExtensionCache(
      ctx,
      "ext:define-slot:lookups",
      6 * 60 * 60 * 1000,
    );
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  configure(nextSettings) {
    settings.definitionSource = nextSettings?.definitionSource === "wiktionary"
      ? "wiktionary" : DEFAULT_SETTINGS.definitionSource;
    settings.triggerMode =
      nextSettings?.triggerMode === "single-word" ? "single-word" : "keyword";
    settings.maxDefinitions = readBoundedInteger(
      nextSettings?.maxDefinitions,
      DEFAULT_SETTINGS.maxDefinitions,
      1,
      5,
    );
    settings.maxRelatedTerms = readBoundedInteger(
      nextSettings?.maxRelatedTerms,
      DEFAULT_SETTINGS.maxRelatedTerms,
      1,
      12,
    );
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    return Boolean(parseDictionaryQuery(query)) || readOtherLanguages(query).length > 0;
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const parsed = parseDictionaryQuery(query);
    const asked = readOtherLanguages(query);
    const home = pageLanguage(context);
    if (!asked.length) return { html: parsed ? (await answerInEnglish(parsed, context)).html : "" };
    if (!parsed && isWordedInEnglish(query, asked) && !asked.some(({ lang }) => lang === home)) return { html: "" };

    // "definition gift" is worded alike in English and in German. The page's language settles it, and the other
    // reading gets its turn when the first one finds nothing.
    if (parsed && !asked.some(({ lang }) => lang === home)) {
      const answer = await answerInEnglish(parsed, context);
      return { html: (answer.isMissing && (await answerInLanguage(query, asked, home, context)).html) || answer.html };
    }
    const answer = await answerInLanguage(query, asked, home, context);
    if (answer.html || answer.status !== "missing") return { html: answer.html };
    // No word of that language, so it is an English one people met: "was bedeutet serendipity".
    const word = cleanLookupWord(asked[0].word);
    const { intent, what } = asked[0];
    if (parsed) return { html: (await answerInEnglish(parsed, context)).html };
    if (!word || (what && EVERYDAY_WORDS.has(word))) return { html: "" };
    return { html: (await answerInEnglish({ word, intent, weak: intent === "definition" }, context, "en")).html };
  },
};

// The English searches in the phrase files. Asking what something is comes last: that is only a question about the
// word when the dictionary has more to say than an everyday word.
const ASKED = [
  { search: "define ", intent: "definition" },
  { search: "what does it mean ", intent: "definition", means: true },
  { search: "synonyms for ", intent: "synonym" },
  { search: "antonyms for ", intent: "antonym" },
  { search: "how to pronounce ", intent: "pronunciation" },
  { search: "etymology of ", intent: "origin" },
  { search: "what is ", intent: "definition", means: true, what: true },
];
const FOREIGN_WORD_RE = /^\p{L}[\p{L}\p{M}]*(?:[-'’]\p{L}[\p{L}\p{M}]*)*$/u;
const SCRIPT_OF = { ru: /^[\p{Script=Cyrillic}'’-]+$/u, uk: /^[\p{Script=Cyrillic}'’-]+$/u, zh: /^\p{Script=Han}+$/u };
const TRANSLATED_QUESTION_RE = /^\s*(?:как|як)\s+(?:(?:правильно\s+)?(?:произносится|вимовляється)|по[\s-]другому\s+сказать)\s+(?!слово\s)/iu;
const LATIN_WORD_RE = /^[\p{Script=Latin}\p{M}'’-]+$/u;

/** The word a search in another language asks about: { word, intent, lang }, one for each language it may be in. */
function readOtherLanguages(query) {
  return inOtherLanguages(query).flatMap(({ search, lang, values }) => {
    const kind = ASKED.find((one) => search.startsWith(one.search));
    const word = String(values.word || "").normalize("NFC");
    if (!kind || !FOREIGN_WORD_RE.test(word) || word.length > 48) return [];
    if (lang !== "zh" && word.replace(/[^\p{L}]/gu, "").length < 2) return [];
    const isOwnScript = (SCRIPT_OF[lang] || LATIN_WORD_RE).test(word);
    // "que veut dire because" and "что значит serendipity" ask for a translation, and Translate answers those.
    if (kind.means && !isOwnScript && (!LATIN_WORD_RE.test(word) || /[aeiouy]/i.test(word))) return [];
    if (kind.means && !SCRIPT_OF[lang] && (TRANSLATED_WORDS.has(word.toLowerCase()) || ENGLISH_LOOKING_RE.test(word))) return [];
    // Translate answers "как произносится schedule".
    if (!isOwnScript && TRANSLATED_QUESTION_RE.test(query)) return [];
    if (lang === "zh" && isOwnScript && word.length > 6) return [];
    return [{ word, lang, intent: kind.intent, what: Boolean(kind.what), isForeign: Boolean(SCRIPT_OF[lang]) && !isOwnScript }];
  });
}

// Accents in the question tell languages apart that share its words: "sinônimo de feliz" is Portuguese on any page.
const LETTERS = { de: "äöüß", es: "áéíóúñü¿¡", fr: "àâçéèêëîïôùûœ’'", it: "àèéìòù’'", pt: "áâãàçéêíóôõú" };
const SPANISH_ONLY = new Set(["cómo", "qué", "cuál", "cuáles", "etimología"]);
function questionLanguage(query, word, langs) {
  const words = query.normalize("NFC").toLowerCase().replace(word.toLowerCase(), " ").split(/\s+/);
  if (langs.includes("es") && words.some((one) => SPANISH_ONLY.has(one.replace(/^¿/, "")))) return ["es"];
  const marks = words.join("").match(/[^\x00-\x7f]/g);
  const fitting = marks ? langs.filter((lang) => marks.every((mark) => LETTERS[lang]?.includes(mark))) : [];
  return fitting.length < langs.length ? fitting : [];
}

// "standard definition" is worded alike in English, German and French, and English declines it on purpose.
const ENGLISH_WORDING = new Set(["definition", "definitions", "def", "define", "meaning", "meanings", "synonym", "synonyms", "antonym", "antonyms", "etymology", "etymologies",
  "pronunciation", "pronunciations", "pronounce", "origin", "origins", "defination", "definiton", "defintion", "defenition", "synonim", "synonims"]);
function isWordedInEnglish(query, asked) {
  if (/[^\x00-\x7f]/.test(query)) return false;
  const lower = query.toLowerCase();
  return asked.every(({ word }) => lower.replace(word.toLowerCase(), " ").split(/[^a-z']+/).every((one) => !one || ENGLISH_WORDING.has(one)));
}

const pageLanguage = (context) => String(context?.locale || context?.lang || "en").toLowerCase().split(/[-_]/)[0];

async function answerInLanguage(query, asked, home, context) {
  const fetcher = typeof context?.fetch === "function" ? (...args) => context.fetch(...args) : pluginFetch;
  const { word } = asked[0];
  // "синоним к слову happy" is about an English word: no Russian one has Latin letters.
  if (asked[0].isForeign) return { html: "", status: "missing" };
  const langs = asked.filter((one) => one.word === word).map(({ lang }) => lang);
  const fitting = questionLanguage(query, word, langs);
  const found = await findWord(word, langs, { fetcher, cache: dictionaryCache, home: fitting.length && !fitting.includes(home) ? fitting[0] : home });
  if (found.status !== "ok") return { html: "", status: found.status };
  const { intent, what } = asked.find(({ lang }) => lang === found.lang);
  // "was ist liebe" is about love itself. The explanations are in English, so the English list tells.
  const senses = found.meanings.flatMap(({ definitions }) => definitions.map(({ definition }) => definition.toLowerCase()));
  if (what && senses.some((sense) => EVERYDAY_WORDS.has(sense.replace(/\s*\(.*$|^(?:an?|the|to)\s+/g, "")))) return { html: "", status: "ok" };
  const related = (terms) => terms.map((term) => ({ ...makeSimpleRelatedTerm(term, "synonym"), search: query.replace(word, () => term) }));
  const entry = {
    ...normalizeDictionaryData([{ word: found.word, meanings: found.meanings, phonetic: found.phonetic,
      phonetics: [{ audio: found.audio }], origin: found.origin }], found.word),
    source: "wiktionary",
    lang: found.lang,
    title: found.title,
    synonyms: related(found.synonyms),
    antonyms: related(found.antonyms),
  };
  // Without the synonyms or the origin asked for, the word's meaning still helps, as it does in English.
  return { html: hasRenderableEntry(entry) ? renderEntry(entry, intent, "ok", languageName(found.lang, home)) : "", status: "ok" };
}

function languageName(lang, home) {
  try {
    return new Intl.DisplayNames([home], { type: "language" }).of(lang) || "";
  } catch {
    return "";
  }
}

/** The card for an English word. `isMissing` when there is no such word, rather than no answer from the dictionary. */
async function answerInEnglish(parsed, context, lang = "") {
  const label = lang ? languageName(lang, pageLanguage(context)) : "";
  const [result, relatedTerms] = await Promise.all([
    lookupDictionary(parsed.word, context, parsed.intent),
    relatedInTime(parsed, context),
  ]);

  // Wiktionary's definitions carry no word lists, and Power Thesaurus often
  // turns servers away. The Free Dictionary API has both kinds.
  const wanted = { synonym: "synonyms", antonym: "antonyms" }[parsed.intent];
  if (wanted && result.source === "wiktionary" && !relatedTerms[wanted].length) {
    const other = await lookupFreeDictionary(parsed.word, context);
    if (other.data) {
      const lists = normalizeDictionaryData(other.data, parsed.word);
      for (const [key, kind] of [["synonyms", "synonym"], ["antonyms", "antonym"]]) {
        relatedTerms[key] = mergeRelatedTerms(relatedTerms[key], lists[key], kind);
      }
    }
  }

  if (result.status === "ok" || result.status === "incomplete") {
    const entry = normalizeDictionaryData(result.data, parsed.word);
    entry.source = result.source;
    entry.synonyms = mergeRelatedTerms(
      relatedTerms.synonyms,
      entry.synonyms,
      "synonym",
    );
    entry.antonyms = mergeRelatedTerms(
      relatedTerms.antonyms,
      entry.antonyms,
      "antonym",
    );

    const found = hasIntentContent(entry, parsed.intent);
    if (hasRenderableEntry(entry) && (!parsed.weak || found)) {
      return { html: renderEntry(entry, parsed.intent, result.status, label) };
    }
  }

  const isMissing = result.status === "not-found";
  const relatedOnlyEntry = {
    source: result.source,
    word: parsed.word,
    phonetic: "",
    audioUrl: "",
    origin: "",
    definitions: [],
    synonyms: relatedTerms.synonyms,
    antonyms: relatedTerms.antonyms,
  };
  const found = hasIntentContent(relatedOnlyEntry, parsed.intent);
  if (hasRenderableEntry(relatedOnlyEntry) && (!parsed.weak || found)) {
    return { html: renderEntry(relatedOnlyEntry, parsed.intent, result.status, label), isMissing };
  }

  if (parsed.explicit && (parsed.intent === "definition" || result.status === "not-found")) {
    return { html: renderEmpty(parsed.word, result.status, result.source), isMissing };
  }

  return { html: "", isMissing };
}

export const slotPlugin = slot;
export const routes = [
  {
    method: "get",
    path: "audio",
    rateLimit: true,
    handler: async (request) => {
      const url = new URL(request.url);
      const source = normalizeAudioUrl(decodeAudioUrl(url.searchParams.get("src")));

      if (!source) {
        return new Response("Invalid audio URL", {
          status: 400,
          headers: { "Cache-Control": "no-store" },
        });
      }

      try {
        const response = await fetchWithTimeout(pluginFetch, source, {
          // Wikimedia turns away requests that don't say who is asking.
          headers: { Accept: "audio/*,*/*;q=0.1", "User-Agent": WIKTIONARY_USER_AGENT },
        });

        if (!response.ok) {
          return new Response("Audio unavailable", {
            status: 502,
            headers: { "Cache-Control": "no-store" },
          });
        }

        return new Response(response.body, {
          status: 200,
          headers: {
            "Cache-Control": "public, max-age=86400",
            "Content-Type":
              response.headers.get("content-type") || "audio/mpeg",
          },
        });
      } catch {
        return new Response("Audio unavailable", {
          status: 502,
          headers: { "Cache-Control": "no-store" },
        });
      }
    },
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

function parseDictionaryQuery(query) {
  const q = normalizeQuery(query);
  // Only a Latin word can match, and the first try on another script compiles every pattern again.
  if (!/[a-z]/i.test(q) || KEYWORD_TOOL_RE.test(q)) return null;

  for (const { intent, pattern, trailing, weak } of QUERY_PATTERNS) {
    const match = q.match(pattern);
    if (!match) continue;
    const word = cleanLookupWord(match[1]);
    if (!word) continue;
    if (trailing && TRAILING_MODIFIER_BLOCKLIST.has(word)) continue;
    if (EVERYDAY_WORDS.has(word) && ABOUT_THE_THING_RE.test(q)) continue;
    if (POINTING_WORDS.has(word) && POINTING_QUERY_RE.test(q)) continue;
    const isWeakWhatIsQuery = /^(?:what\s+is|what's|whats)\b/i.test(q);
    if (!(isWeakWhatIsQuery && SINGLE_WORD_BLOCKLIST.has(word))) {
      return { word, intent, explicit: !weak, weak: Boolean(weak) };
    }
  }

  if (settings.triggerMode === "single-word") {
    const word = cleanLookupWord(q);
    if (word && !SINGLE_WORD_BLOCKLIST.has(word)) {
      return { word, intent: "definition", explicit: false };
    }
  }

  return null;
}

function normalizeQuery(query) {
  return String(query || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[?!.,;:]+$/g, "");
}

function cleanLookupWord(value) {
  const word = String(value || "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/[?!.,;:]+$/g, "")
    .toLowerCase();

  if (!LOOKUP_WORD_RE.test(word)) return "";
  if (word.replace(/[^a-z]/g, "").length < 2) return "";
  if (/--|''|^-|-$|^'|'$/.test(word)) return "";
  return word;
}

function readBoundedInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

async function lookupDictionary(word, context, intent) {
  // Preserve the existing metadata provider for those dedicated requests.
  const source = settings.definitionSource === "wiktionary" &&
    intent !== "pronunciation" && intent !== "origin" ? "wiktionary" : "dictionaryapi";
  const result = source === "wiktionary"
    ? await lookupWiktionary(word, context)
    : await lookupFreeDictionary(word, context);
  return { ...result, source };
}

async function lookupFreeDictionary(word, context) {
  // Older cached successes could contain no usable definitions for six hours.
  const cacheKey = `en:v2:${word}`;
  const cached = await cacheGet(dictionaryCache, cacheKey);
  if (cached) return cached;

  const fetcher =
    typeof context?.fetch === "function" ? (...args) => context.fetch(...args) : pluginFetch;

  try {
    const response = await fetchDictionaryJson(
      fetcher,
      `${DICTIONARY_API_BASE}/${encodeURIComponent(word)}`,
      { headers: { Accept: "application/json" } },
    );

    if (response.status === 404) {
      const result = { status: "not-found", data: null };
      await cacheSet(dictionaryCache, cacheKey, result, 30 * 60 * 1000);
      return result;
    }

    if (!response.ok) return { status: "error", data: null };

    const data = response.data;
    if (!Array.isArray(data)) return { status: "error", data: null };
    if (!data.length) {
      return { status: "not-found", data: null };
    }
    if (!normalizeDictionaryData(data, word).definitions.length) {
      return { status: "incomplete", data };
    }

    const result = { status: "ok", data };
    await cacheSet(dictionaryCache, cacheKey, result);
    return result;
  } catch {
    return { status: "error", data: null };
  }
}

async function lookupWiktionary(word, context) {
  const cacheKey = `en:wiktionary:v1:${word}`;
  const cached = await cacheGet(dictionaryCache, cacheKey);
  if (cached) return cached;
  const fetcher = typeof context?.fetch === "function"
    ? (...args) => context.fetch(...args) : pluginFetch;
  try {
    const response = await fetchDictionaryJson(fetcher,
      `${WIKTIONARY_API_BASE}/${encodeURIComponent(word)}`,
      { headers: { Accept: "application/json", "User-Agent": WIKTIONARY_USER_AGENT } });
    if (response.status === 404) {
      const result = { status: "not-found", data: null };
      await cacheSet(dictionaryCache, cacheKey, result, 30 * 60 * 1000);
      return result;
    }
    if (!response.ok) return { status: "error", data: null };
    const payload = response.data;
    if (!payload || Array.isArray(payload) || typeof payload !== "object") {
      return { status: "error", data: null };
    }
    if (!Array.isArray(payload.en)) {
      const languages = Object.entries(payload);
      return { status: languages.length && languages.every(([key, value]) =>
        /^[a-z]{2,3}$/.test(key) && Array.isArray(value)) ? "not-found" : "error", data: null };
    }
    const meanings = [];
    for (const entry of payload.en) {
      if (!entry || typeof entry !== "object" || !Array.isArray(entry.definitions)) {
        return { status: "error", data: null };
      }
      const definitions = entry.definitions.flatMap(sense => {
        if (typeof sense?.definition !== "string") return [];
        const definition = cleanWiktionaryText(sense.definition);
        if (!definition) return [];
        const example = firstString(asArray(sense.examples)
          .filter(value => typeof value === "string").map(value => usableExample(cleanWiktionaryText(value))));
        return [{ definition, example }];
      });
      if (definitions.length) meanings.push({
        partOfSpeech: typeof entry.partOfSpeech === "string" ? cleanWiktionaryText(entry.partOfSpeech) : "",
        definitions,
      });
    }
    if (!meanings.length) return { status: "error", data: null };
    const result = { status: "ok", data: [{ word, meanings }] };
    await cacheSet(dictionaryCache, cacheKey, result);
    return result;
  } catch {
    return { status: "error", data: null };
  }
}

function normalizeDictionaryData(data, requestedWord) {
  const entries = Array.isArray(data) ? data : [];
  const first = entries[0] || {};
  const phonetics = entries.flatMap((entry) =>
    Array.isArray(entry.phonetics) ? entry.phonetics : [],
  );
  const definitions = [];
  const synonyms = new Map();
  const antonyms = new Map();

  for (const entry of entries) {
    for (const meaning of asArray(entry.meanings)) {
      collectTerms(synonyms, meaning.synonyms);
      collectTerms(antonyms, meaning.antonyms);

      for (const definition of asArray(meaning.definitions)) {
        collectTerms(synonyms, definition.synonyms);
        collectTerms(antonyms, definition.antonyms);

        if (typeof definition?.definition !== "string" || !definition.definition.trim()) continue;
        definitions.push({
          partOfSpeech: String(meaning.partOfSpeech || "").trim(),
          definition: String(definition.definition || "").trim(),
          example: usableExample(definition.example),
        });
      }
    }
  }

  return {
    word: String(first.word || requestedWord || "").trim(),
    phonetic:
      String(first.phonetic || "").trim() ||
      String(phonetics.find((item) => item?.text)?.text || "").trim(),
    audioUrl: firstValidAudioUrl(phonetics),
    origin:
      firstString(entries.map((entry) => entry.origin)) ||
      firstString(entries.map((entry) => entry.etymology)),
    definitions,
    synonyms: [...synonyms.values()].map((word) =>
      makeSimpleRelatedTerm(word, "synonym"),
    ),
    antonyms: [...antonyms.values()].map((word) =>
      makeSimpleRelatedTerm(word, "antonym"),
    ),
  };
}

/** The word lists, or none when they take too long. The lookup goes on and fills the cache for the next search. */
async function relatedInTime({ word, intent }, context) {
  const wait = intent === "synonym" || intent === "antonym" ? RELATED_ASKED_WAIT_MS : RELATED_WAIT_MS;
  let timer;
  const tooLate = new Promise((resolve) => {
    timer = setTimeout(resolve, wait);
  });
  const lists = await Promise.race([lookupPowerThesaurus(word, context).catch(() => null), tooLate]);
  clearTimeout(timer);
  return { synonyms: lists?.synonyms || [], antonyms: lists?.antonyms || [] };
}

async function lookupPowerThesaurus(word, context) {
  const cacheKey = `power:${word}`;
  const cached = await cacheGet(dictionaryCache, cacheKey);
  if (cached) return cached;

  const fetcher =
    typeof context?.fetch === "function" ? (...args) => context.fetch(...args) : pluginFetch;

  const result = await lookupPowerThesaurusGraphql(word, fetcher).catch(() => ({
    synonyms: [],
    antonyms: [],
  }));

  if (!result.synonyms.length && !result.antonyms.length) {
    const fallback = await lookupPowerThesaurusWeb(word, fetcher).catch(() => ({
      synonyms: [],
      antonyms: [],
    }));
    result.synonyms = fallback.synonyms;
    result.antonyms = fallback.antonyms;
  }

  const ttl = result.synonyms.length || result.antonyms.length
    ? 12 * 60 * 60 * 1000
    : 15 * 60 * 1000;
  await cacheSet(dictionaryCache, cacheKey, result, ttl);
  return result;
}

async function lookupPowerThesaurusGraphql(word, fetcher) {
  const term = await searchPowerThesaurusTerm(word, fetcher);
  if (!term?.id) return { synonyms: [], antonyms: [] };

  const [synonyms, antonyms] = await Promise.all([
    fetchPowerThesaurusList(term.id, "synonym", fetcher),
    fetchPowerThesaurusList(term.id, "antonym", fetcher),
  ]);

  return { synonyms, antonyms };
}

async function searchPowerThesaurusTerm(word, fetcher) {
  const json = await postPowerThesaurus(fetcher, {
    operationName: "SEARCH_QUERY",
    variables: { query: word },
    query: POWER_THESAURUS_SEARCH_QUERY,
  });

  const terms = Array.isArray(json?.data?.search?.terms)
    ? json.data.search.terms
    : [];
  const normalizedWord = normalizeTermKey(word);
  return (
    terms.find((term) => normalizeTermKey(term?.name) === normalizedWord) ||
    null
  );
}

async function fetchPowerThesaurusList(termId, kind, fetcher) {
  const json = await postPowerThesaurus(fetcher, {
    operationName: "THESAURUSES_QUERY",
    variables: {
      list: kind.toUpperCase(),
      termID: termId,
      sort: { field: "RATING", direction: "DESC" },
      limit: 50,
      syllables: null,
      query: null,
      posID: null,
      first: 50,
      after: "",
    },
    query: POWER_THESAURUS_THESAURUS_QUERY,
  });

  const edges = Array.isArray(json?.data?.thesauruses?.edges)
    ? json.data.thesauruses.edges
    : [];
  return dedupePowerTerms(
    edges
      .map((edge) => normalizePowerTerm(edge?.node, kind))
      .filter(Boolean),
  );
}

async function postPowerThesaurus(fetcher, payload) {
  const response = await fetchWithTimeout(fetcher, POWER_THESAURUS_API_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": POWER_USER_AGENT,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Power Thesaurus returned ${response.status}`);
  }

  const json = await response.json();
  if (Array.isArray(json?.errors) && json.errors.length) {
    throw new Error("Power Thesaurus returned GraphQL errors");
  }
  return json;
}

async function lookupPowerThesaurusWeb(word, fetcher) {
  const [synonyms, antonyms] = await Promise.all([
    fetchPowerThesaurusWebList(word, "synonym", fetcher),
    fetchPowerThesaurusWebList(word, "antonym", fetcher),
  ]);
  return { synonyms, antonyms };
}

async function fetchPowerThesaurusWebList(word, kind, fetcher) {
  const url = buildPowerTermUrl(word, kind);
  const response = await fetchWithTimeout(fetcher, url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": POWER_USER_AGENT,
    },
  });
  if (!response.ok) return [];

  const html = await response.text();
  if (isCloudflareChallenge(html)) return [];

  const terms = [
    ...extractPowerTermsFromJson(html, kind),
    ...extractPowerTermsFromHtml(html, kind),
  ];
  return dedupePowerTerms(terms);
}

function extractPowerTermsFromJson(html, kind) {
  const jsonText = extractNextDataJson(html);
  if (!jsonText) return [];

  try {
    const data = JSON.parse(decodeHtmlEntities(jsonText));
    const terms = [];
    walkPowerJson(data, kind, terms);
    return terms;
  } catch {
    return [];
  }
}

function walkPowerJson(value, kind, terms) {
  if (!value || terms.length >= 80) return;

  if (Array.isArray(value)) {
    for (const item of value) walkPowerJson(item, kind, terms);
    return;
  }

  if (typeof value !== "object") return;

  const term = normalizePowerTerm(value, kind);
  if (term) terms.push(term);

  for (const next of Object.values(value)) {
    walkPowerJson(next, kind, terms);
  }
}

function extractPowerTermsFromHtml(html, kind) {
  const terms = [];
  const itemPattern =
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = itemPattern.exec(html)) && terms.length < 80) {
    const href = decodeHtmlEntities(match[1]);
    const text = cleanHtmlText(match[2]);
    if (!text || text.length > 64) continue;
    if (!isLikelyPowerTermUrl(href, kind, text)) continue;

    terms.push(
      normalizePowerTerm(
        {
          word: text,
          url: href.startsWith("http")
            ? href
            : `${POWER_THESAURUS_WEB_URL}${href.startsWith("/") ? "" : "/"}${href}`,
        },
        kind,
      ),
    );
  }

  return terms;
}

function normalizePowerTerm(value, kind) {
  if (!value) return null;

  const targetTerm = value.targetTerm || value.term || value.target || {};
  const word = cleanRelatedWord(
    targetTerm.name || value.word || value.name || value.title,
  );
  if (!word) return null;

  const relations = value.relations || {};
  const slug = targetTerm.slug || value.slug || slugifyPowerTerm(word);
  const rating = finiteNumber(value.rating ?? value.votes ?? value.score);
  const partsOfSpeech = normalizePowerParts(
    relations.parts_of_speech ||
      relations.partsOfSpeech ||
      value.parts_of_speech ||
      value.partsOfSpeech ||
      value.parts,
  );
  const tags = normalizeStringList(
    relations.tags || value.tags || value.topics || value.subjects,
  );

  return {
    word,
    rating,
    partsOfSpeech,
    tags,
    url: sanitizePowerUrl(value.url) || buildPowerTermUrl(slug, kind),
  };
}

function makeSimpleRelatedTerm(word, kind) {
  return {
    word,
    rating: null,
    partsOfSpeech: [],
    tags: [],
    url: buildPowerTermUrl(word, kind),
  };
}

function mergeRelatedTerms(primaryTerms, fallbackTerms, kind) {
  const primary = Array.isArray(primaryTerms) ? primaryTerms : [];
  const fallback = Array.isArray(fallbackTerms) ? fallbackTerms : [];
  return dedupePowerTerms([
    ...primary,
    ...fallback.map((term) =>
      typeof term === "string" ? makeSimpleRelatedTerm(term, kind) : term,
    ),
  ]);
}

function dedupePowerTerms(terms) {
  const seen = new Set();
  const deduped = [];

  for (const term of terms) {
    const normalized = normalizePowerTerm(term, "synonym");
    if (!normalized) continue;
    const key = normalizeTermKey(normalized.word);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(normalized);
  }

  return deduped.sort(comparePowerTerms);
}

function comparePowerTerms(a, b) {
  const aRating = Number.isFinite(a.rating) ? a.rating : -Infinity;
  const bRating = Number.isFinite(b.rating) ? b.rating : -Infinity;
  if (bRating !== aRating) return bRating - aRating;
  return a.word.localeCompare(b.word);
}

function normalizePowerParts(value) {
  return normalizeStringList(value)
    .map((part) => {
      const numeric = Number.parseInt(part, 10);
      if (POWER_PARTS_OF_SPEECH.has(numeric)) {
        return POWER_PARTS_OF_SPEECH.get(numeric);
      }
      return part;
    })
    .filter(Boolean)
    .slice(0, 3);
}

function normalizeStringList(value) {
  if (!Array.isArray(value)) return [];

  const seen = new Set();
  const list = [];
  for (const item of value) {
    const text = cleanRelatedMeta(
      typeof item === "object"
        ? item?.name || item?.title || item?.slug || item?.label
        : item,
    );
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(text);
  }
  return list;
}

function cleanRelatedWord(value) {
  const word = String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .slice(0, 80);
  return /[A-Za-z]/.test(word) ? word : "";
}

function cleanRelatedMeta(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^#+/, "")
    .slice(0, 36);
}

function normalizeTermKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function buildPowerTermUrl(slugOrWord, kind) {
  const list = kind === "antonym" ? "antonyms" : "synonyms";
  const slug = slugifyPowerTerm(slugOrWord);
  return `${POWER_THESAURUS_WEB_URL}/${encodeURIComponent(slug)}/${list}`;
}

function slugifyPowerTerm(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function sanitizePowerUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  try {
    const url = new URL(raw, POWER_THESAURUS_WEB_URL);
    if (url.protocol !== "https:") return "";
    if (url.hostname !== "www.powerthesaurus.org") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function extractNextDataJson(html) {
  const match = String(html || "").match(
    /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  return match?.[1] || "";
}

function isCloudflareChallenge(html) {
  const text = String(html || "").toLowerCase();
  return text.includes("cf_chl") || text.includes("just a moment...");
}

function isLikelyPowerTermUrl(href, kind, text) {
  const normalizedHref = String(href || "").toLowerCase();
  if (!normalizedHref.includes(kind === "antonym" ? "antonym" : "synonym")) {
    return false;
  }
  const slug = slugifyPowerTerm(text);
  return slug && normalizedHref.includes(slug);
}

function hasRenderableEntry(entry) {
  return Boolean(
    entry.definitions.length ||
      entry.synonyms.length ||
      entry.antonyms.length ||
      entry.origin ||
      entry.phonetic,
  );
}

function hasIntentContent(entry, intent) {
  if (intent === "synonym") return entry.synonyms.length > 0;
  if (intent === "antonym") return entry.antonyms.length > 0;
  if (intent === "pronunciation") return Boolean(entry.phonetic || entry.audioUrl);
  if (intent === "origin") return Boolean(entry.origin);
  return entry.definitions.length > 0;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function firstString(values) {
  for (const value of values) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return "";
}

function collectTerms(target, terms) {
  for (const term of asArray(terms)) {
    const normalized = String(term || "").trim().replace(/\s+/g, " ");
    if (!normalized || normalized.length > 64) continue;
    const key = normalized.toLowerCase();
    if (!target.has(key)) target.set(key, normalized);
  }
}

function firstValidAudioUrl(phonetics) {
  for (const item of phonetics) {
    const url = normalizeAudioUrl(item?.audio);
    if (url) return url;
  }
  return "";
}

function normalizeAudioUrl(value) {
  let raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.startsWith("//")) raw = `https:${raw}`;
  if (raw.startsWith("/")) raw = `https://api.dictionaryapi.dev${raw}`;

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!AUDIO_HOSTS.has(url.hostname)) return "";

    const path = url.pathname.toLowerCase();
    const isKnownAudioPath =
      path.includes("/media/pronunciations/") ||
      path.includes("/dictionary/static/sounds/") ||
      /\.(?:mp3|wav|ogg)$/.test(path);

    return isKnownAudioPath ? url.toString() : "";
  } catch {
    return "";
  }
}

const loggedAt = new Map();

// The limit runs until the answer has been read, not only until it starts.
async function fetchWithTimeout(fetcher, url, init = {}) {
  const failed = (why) => {
    // Power Thesaurus often turns servers away, and one line an hour says so.
    const line = `[define-slot] ${new URL(url).hostname} did not answer: ${why}`;
    if (Date.now() - (loggedAt.get(line) || 0) < 60 * 60 * 1000) return;
    loggedAt.set(line, Date.now());
    console.warn(line);
  };
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response && !response.ok && response.status !== 404) failed(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${FETCH_TIMEOUT_MS / 1000} s` : error?.message || error);
    throw error;
  }
}

async function fetchDictionaryJson(fetcher, url, init) {
  const response = await fetchWithTimeout(fetcher, url, init);
  const data = response.ok ? await response.json() : null;
  if (!response.ok) await response.body?.cancel();
  return { ok: response.ok, status: response.status, data };
}

function renderEntry(entry, intent, definitionStatus, language = "") {
  const audioRoute = entry.audioUrl
    ? `${basePath()}${pluginRouteBase}/audio?src=${encodeURIComponent(encodeAudioUrl(entry.audioUrl))}`
    : "";

  // The part the search asks for stays in the short version; the rest folds.
  const asked = {
    synonym: entry.synonyms.length ? "related" : "",
    antonym: entry.antonyms.length ? "related" : "",
    origin: entry.origin ? "origin" : "",
  }[intent] || "definitions";
  const more = (part) => (part === asked ? "" : " data-compact-more");

  return applyTemplate({
    word: esc(entry.word),
    language: language ? ` · ${esc(language)}` : "",
    related_source: entry.lang ? "" : RELATED_SOURCE,
    phonetic_html: entry.phonetic
      ? `<span class="dslot-phonetic">${esc(entry.phonetic)}</span>`
      : "",
    audio_button: audioRoute ? renderAudioButton(audioRoute, entry.word) : "",
    body_html: entry.definitions.length
      ? renderDefinitions(entry.definitions, more("definitions"))
      : intent === "definition" ? renderDefinitionNotice(definitionStatus) : "",
    related_html: renderRelated(entry.synonyms, entry.antonyms, intent, more("related")),
    origin_html: entry.origin ? renderOrigin(entry.origin, more("origin")) : "",
    dictionary_source: renderDictionarySource(entry.title || entry.word, entry.source, entry.lang),
  });
}

const RELATED_SOURCE = ' · Related: <a href="https://www.powerthesaurus.org/" target="_blank" rel="noopener">Power Thesaurus</a>';

function renderDictionarySource(word, source, lang = "en") {
  if (source === "wiktionary") {
    const url = `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}#${SECTIONS[lang]}`;
    return `<a href="${escAttr(url)}" target="_blank" rel="noopener">Wiktionary</a> ` +
      '(<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>; text adapted)';
  }
  return '<a href="https://dictionaryapi.dev/" target="_blank" rel="noopener">dictionaryapi.dev</a>';
}

function renderDefinitionNotice(status) {
  const key = status === "not-found" ? "noDefinition" : "definitionUnavailable";
  return `<div class="dslot-empty" role="status">${t(key)}</div>`;
}

function renderEmpty(word, status, source) {
  return applyTemplate({
    word: esc(word),
    language: "",
    related_source: RELATED_SOURCE,
    phonetic_html: "",
    audio_button: "",
    body_html: renderDefinitionNotice(status),
    related_html: "",
    origin_html: "",
    dictionary_source: renderDictionarySource(word, source),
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

// Quotations can run to a paragraph and carry citation links
// ("http//arxiv.org/pdf/..."). Links are dropped; a quote that is still long
// is left out rather than clamped mid-sentence.
const MAX_EXAMPLE_LENGTH = 160;
const URL_LIKE_RE = /(?:\bhttps?:?\/\/|\bwww\.|\b[\w.-]+\.(?:com|org|net|edu|gov|io)\/)\S*?(?=[.,;:!?)\]]*(?:\s|$))/gi;

function stripUrls(value) {
  return String(value || "")
    .replace(URL_LIKE_RE, "")
    .replace(/[([]\s*(?:(?:see|at|via|from)\s*)?[)\]]/gi, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function usableExample(value) {
  const text = stripUrls(value);
  return text.length > MAX_EXAMPLE_LENGTH ? "" : text;
}

// One sense per part of speech comes first, starting with the part of speech
// that has the most senses (usually the word's main use: "happy" is an
// adjective before it is a noun), then the remaining senses fill the list.
function pickDefinitions(definitions, max) {
  const groups = new Map();
  definitions.forEach((item, index) => {
    const key = item.partOfSpeech.toLowerCase();
    if (!groups.has(key)) groups.set(key, { first: index, items: [] });
    groups.get(key).items.push(item);
  });
  const order = [...groups.values()].sort((a, b) =>
    b.items.length - a.items.length || a.first - b.first);
  const picked = new Set(order.map(group => group.items[0]).slice(0, max));
  for (const group of order) {
    for (const item of group.items) {
      if (picked.size >= max) break;
      picked.add(item);
    }
  }
  return order.flatMap(group => group.items.filter(item => picked.has(item)));
}

function renderDefinitions(definitions, more = "") {
  const visibleDefinitions = pickDefinitions(definitions, settings.maxDefinitions);
  const rows = visibleDefinitions
    .map((item, index) => {
      const partOfSpeech = item.partOfSpeech
        ? `<span class="dslot-pos">${esc(item.partOfSpeech)}</span>`
        : "";
      const exampleText = usableExample(item.example);
      const example = exampleText
        ? `<div class="dslot-example">${esc(exampleText)}</div>`
        : "";

      return `<li class="dslot-def">
        <span class="dslot-def-num">${index + 1}</span>
        <div class="dslot-def-copy">
          <div class="dslot-def-line">${partOfSpeech}<span class="dslot-def-text">${esc(stripUrls(item.definition))}</span></div>
          ${example}
        </div>
      </li>`;
    })
    .join("");

  return `<ol class="dslot-definitions"${more}>${rows}</ol>`;
}

function renderRelated(synonyms, antonyms, intent, more = "") {
  const groups = [];
  const synonymGroup = renderRelatedGroup(t("synonyms"), synonyms, "synonym", intent);
  const antonymGroup = renderRelatedGroup(t("antonyms"), antonyms, "antonym", intent);

  if (intent === "antonym") {
    if (antonymGroup) groups.push(antonymGroup);
    if (synonymGroup) groups.push(synonymGroup);
  } else {
    if (synonymGroup) groups.push(synonymGroup);
    if (antonymGroup) groups.push(antonymGroup);
  }

  if (!groups.length) return "";
  return `<div class="dslot-related"${more}>${groups.join("")}</div>`;
}

function renderRelatedGroup(label, terms, kind, intent) {
  // Words from Wiktionary have no longer list behind "more", so the ones asked for show in full.
  const isWiktionary = Boolean(terms[0]?.search);
  const visibleTerms = terms.slice(0, isWiktionary && kind === intent ? 12 : settings.maxRelatedTerms);
  if (!visibleTerms.length) return "";

  const remaining = isWiktionary ? 0 : Math.max(0, terms.length - visibleTerms.length);
  const tags = visibleTerms.map((term) => renderTerm(term, kind)).join("");
  const serializedTerms = escAttr(JSON.stringify(terms));
  const more = remaining
    ? `<button class="dslot-more" type="button" data-dslot-more-kind="${escAttr(kind)}" data-dslot-more-terms="${serializedTerms}">+${remaining} ${t("moreFromPower")}</button>`
    : "";

  return `<div class="dslot-related-group">
    <div class="dslot-label">${esc(label)}</div>
    <div class="dslot-tags">${tags}${more}</div>
  </div>`;
}

function renderTerm(term, kind) {
  const item =
    typeof term === "string" ? makeSimpleRelatedTerm(term, kind) : term;
  // Another language's word is looked up with the question it was found by.
  const word = item?.search ? item.word : cleanRelatedWord(item?.word);
  if (!word) return "";

  const lookupWord = item?.search ? word : cleanLookupWord(word);
  const rating =
    Number.isFinite(item.rating) && item.rating !== 0
      ? `<span class="dslot-rating" title="${t("powerRating")}">${esc(item.rating)}</span>`
      : "";
  const parts = item.partsOfSpeech?.length
    ? `<span class="dslot-term-meta">${esc(item.partsOfSpeech.join(", "))}</span>`
    : "";
  const tags = item.tags?.length
    ? `<span class="dslot-term-tags">${item.tags
        .slice(0, 3)
        .map((tag) => `<span>#${esc(tag)}</span>`)
        .join("")}</span>`
    : "";
  const wordControl = lookupWord
    ? `<button class="dslot-term-word dslot-tag-button" type="button" data-dslot-lookup="${escAttr(lookupWord)}"${item.search ? ` data-dslot-search="${escAttr(item.search)}"` : ""} aria-label="${t("lookUp")} ${escAttr(word)}">${esc(word)}</button>`
    : `<span class="dslot-term-word">${esc(word)}</span>`;

  return `<span class="dslot-term">
    <span class="dslot-term-main">${wordControl}${rating}</span>
    ${parts || tags ? `<span class="dslot-term-detail">${parts}${tags}</span>` : ""}
  </span>`;
}

function renderOrigin(origin, more = "") {
  return `<div class="dslot-origin"${more}>
    <div class="dslot-label">${esc(t("origin"))}</div>
    <p>${esc(origin)}</p>
  </div>`;
}

function encodeAudioUrl(url) {
  return Buffer.from(String(url), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeAudioUrl(value) {
  const raw = String(value || "");
  if (!raw) return "";
  const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "";
  }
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
