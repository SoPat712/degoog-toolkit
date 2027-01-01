import { compilePhrases, matchPhrase, PHRASE_LANGUAGES } from "../phrases.ts";

let template = "";
let phrases = null;
let externalFetch = (...args) => fetch(...args);
let cache = null;
function t(key) {
  return `{{ t:plugin-translate-slot.${key} }}`;
}

const PLUGIN_NAME = "Translate";
const PLUGIN_DESCRIPTION =
  "Translate text with no-key server-side providers and natural language query matching.";
const MAX_TEXT_LENGTH = 5000;
const MAX_TTS_TEXT_LENGTH = 300;
// degoog drops a card after 10 s. A provider that hangs leaves the next one time to answer.
const ALL_PROVIDERS_MS = 9000;
const NEXT_PROVIDER_AFTER_MS = 4000;
// A server of one's own can be slow, and is often picked so that text stays there.
const OWN_SERVER_MS = 6000;
const DEFAULT_LIBRETRANSLATE_URL = "https://libretranslate.de";
const DEFAULT_PROVIDER = "google-unofficial";
const GOOGLE_TTS_URL = "https://translate.google.com/translate_tts";
const TRANSLATION_CACHE_TTL_MS = 5 * 60 * 1000;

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

async function cacheSet(cache, key, value) {
  if (cache) await cache.set(key, value);
}

const settings = {
  defaultTarget: "en",
  preferredProvider: DEFAULT_PROVIDER,
  libreTranslateUrl: DEFAULT_LIBRETRANSLATE_URL,
};

const PROVIDER_IDS = ["google-unofficial", "mymemory", "libretranslate"];
const PROVIDERS = {
  "google-unofficial": {
    id: "google-unofficial",
    name: "Google Translate (unofficial no-key)",
    description: "Unofficial no-key Google Translate endpoint, fetched server-side",
  },
  mymemory: {
    id: "mymemory",
    name: "MyMemory",
    description: "No-key public translation memory API",
  },
  libretranslate: {
    id: "libretranslate",
    name: "LibreTranslate (public/self-hosted)",
    description: "No-key LibreTranslate endpoint from plugin settings",
  },
};

const LANGUAGE_DEFS = [
  { code: "en", name: "English", aliases: ["eng", "anglais"] },
  {
    code: "es",
    name: "Spanish",
    aliases: ["espanol", "español", "castilian", "castellano"],
  },
  { code: "fr", name: "French", aliases: ["francais", "français"] },
  { code: "de", name: "German", aliases: ["deutsch"] },
  { code: "ru", name: "Russian", aliases: ["russian"] },
  { code: "uk", name: "Ukrainian", aliases: ["ukrainian", "ukrainian language"] },
  { code: "zh-CN", name: "Chinese", aliases: ["zh", "chinese", "mandarin", "simplified chinese", "chinese simplified"] },
  { code: "zh-TW", name: "Chinese (Traditional)", aliases: ["traditional chinese", "taiwanese"] },
  { code: "ja", name: "Japanese", aliases: ["japanese", "nihongo"] },
  { code: "ko", name: "Korean", aliases: ["korean"] },
  { code: "ar", name: "Arabic", aliases: ["arabic"] },
  { code: "hi", name: "Hindi", aliases: ["hindi"] },
  { code: "bn", name: "Bengali", aliases: ["bengali", "bangla"] },
  { code: "pt", name: "Portuguese", aliases: ["portuguese", "portugues", "português"] },
  { code: "it", name: "Italian", aliases: ["italian", "italiano"] },
  { code: "nl", name: "Dutch", aliases: ["dutch", "nederlands"] },
  { code: "tr", name: "Turkish", aliases: ["turkish", "turkce", "türkçe"] },
  { code: "pl", name: "Polish", aliases: ["polish", "polski"] },
  { code: "vi", name: "Vietnamese", aliases: ["vietnamese", "viet"] },
  { code: "id", name: "Indonesian", aliases: ["indonesian", "bahasa indonesia"] },
  { code: "ms", name: "Malay", aliases: ["malay", "bahasa melayu"] },
  { code: "th", name: "Thai", aliases: ["thai"] },
  { code: "el", name: "Greek", aliases: ["greek"] },
  { code: "he", name: "Hebrew", aliases: ["hebrew", "ivrit"] },
  { code: "fa", name: "Persian", aliases: ["persian", "farsi"] },
  { code: "ur", name: "Urdu", aliases: ["urdu"] },
  { code: "ta", name: "Tamil", aliases: ["tamil"] },
  { code: "te", name: "Telugu", aliases: ["telugu"] },
  { code: "mr", name: "Marathi", aliases: ["marathi"] },
  { code: "gu", name: "Gujarati", aliases: ["gujarati"] },
  { code: "pa", name: "Punjabi", aliases: ["punjabi", "panjabi"] },
  { code: "kn", name: "Kannada", aliases: ["kannada"] },
  { code: "ml", name: "Malayalam", aliases: ["malayalam"] },
  { code: "ne", name: "Nepali", aliases: ["nepali"] },
  { code: "si", name: "Sinhala", aliases: ["sinhala", "sinhalese"] },
  { code: "sv", name: "Swedish", aliases: ["swedish", "svenska"] },
  { code: "no", name: "Norwegian", aliases: ["norwegian", "norsk"] },
  { code: "da", name: "Danish", aliases: ["danish", "dansk"] },
  { code: "fi", name: "Finnish", aliases: ["finnish", "suomi"] },
  { code: "cs", name: "Czech", aliases: ["czech", "cesky", "česky"] },
  { code: "sk", name: "Slovak", aliases: ["slovak", "slovakian"] },
  { code: "sl", name: "Slovenian", aliases: ["slovenian", "slovene"] },
  { code: "hr", name: "Croatian", aliases: ["croatian", "hrvatski"] },
  { code: "sr", name: "Serbian", aliases: ["serbian", "srpski"] },
  { code: "ro", name: "Romanian", aliases: ["romanian", "romana", "română"] },
  { code: "hu", name: "Hungarian", aliases: ["hungarian", "magyar"] },
  { code: "bg", name: "Bulgarian", aliases: ["bulgarian"] },
  { code: "ca", name: "Catalan", aliases: ["catalan"] },
  { code: "af", name: "Afrikaans", aliases: ["afrikaans"] },
  { code: "sw", name: "Swahili", aliases: ["swahili", "kiswahili"] },
  { code: "la", name: "Latin", aliases: ["latin", "latina"] },
  { code: "is", name: "Icelandic", aliases: ["icelandic", "islenska", "íslenska"] },
  { code: "lv", name: "Latvian", aliases: ["latvian", "latviesu", "latviešu"] },
  { code: "lt", name: "Lithuanian", aliases: ["lithuanian", "lietuviu", "lietuvių"] },
  { code: "et", name: "Estonian", aliases: ["estonian", "eesti"] },
  { code: "ga", name: "Irish", aliases: ["irish", "gaeilge"] },
  { code: "cy", name: "Welsh", aliases: ["welsh", "cymraeg"] },
  { code: "gd", name: "Scottish Gaelic", aliases: ["scottish gaelic", "gaelic", "gàidhlig"] },
  { code: "eo", name: "Esperanto", aliases: ["esperanto"] },
  { code: "eu", name: "Basque", aliases: ["basque", "euskara"] },
  { code: "gl", name: "Galician", aliases: ["galician", "galego"] },
  { code: "sq", name: "Albanian", aliases: ["albanian", "shqip"] },
  { code: "bs", name: "Bosnian", aliases: ["bosnian", "bosanski"] },
  { code: "mk", name: "Macedonian", aliases: ["macedonian", "makedonski"] },
  { code: "be", name: "Belarusian", aliases: ["belarusian", "bielarusian", "belarussian"] },
  { code: "ka", name: "Georgian", aliases: ["georgian", "kartuli"] },
  { code: "hy", name: "Armenian", aliases: ["armenian", "hayeren"] },
  { code: "az", name: "Azerbaijani", aliases: ["azerbaijani", "azeri"] },
  { code: "tl", name: "Tagalog", aliases: ["tagalog", "filipino"] },
  { code: "jv", name: "Javanese", aliases: ["javanese", "jawa"] },
  { code: "su", name: "Sundanese", aliases: ["sundanese"] },
  { code: "lo", name: "Lao", aliases: ["lao", "laotian"] },
  { code: "km", name: "Khmer", aliases: ["khmer", "cambodian"] },
  { code: "my", name: "Burmese", aliases: ["burmese", "myanmar"] },
  { code: "mn", name: "Mongolian", aliases: ["mongolian", "halh"] },
  { code: "kk", name: "Kazakh", aliases: ["kazakh", "qazaq"] },
  { code: "uz", name: "Uzbek", aliases: ["uzbek", "ozbek"] },
  { code: "so", name: "Somali", aliases: ["somali", "soomaali"] },
  { code: "am", name: "Amharic", aliases: ["amharic"] },
  { code: "mg", name: "Malagasy", aliases: ["malagasy"] },
  { code: "mt", name: "Maltese", aliases: ["maltese", "malti"] },
  { code: "yi", name: "Yiddish", aliases: ["yiddish", "jiddisch"] },
  { code: "ku", name: "Kurdish", aliases: ["kurdish", "kurmanji"] },
  { code: "ps", name: "Pashto", aliases: ["pashto", "pushto"] },
  { code: "sd", name: "Sindhi", aliases: ["sindhi"] },
  { code: "sa", name: "Sanskrit", aliases: ["sanskrit"] },
  { code: "yo", name: "Yoruba", aliases: ["yoruba"] },
  { code: "ig", name: "Igbo", aliases: ["igbo"] },
  { code: "zu", name: "Zulu", aliases: ["zulu", "isizulu"] },
  { code: "mi", name: "Maori", aliases: ["maori", "māori"] },
  { code: "haw", name: "Hawaiian", aliases: ["hawaiian", "olelo hawaii"] },
];

const LANGUAGE_BY_CODE = new Map(LANGUAGE_DEFS.map((lang) => [lang.code, lang]));
const TARGET_LANGUAGE_CODES = LANGUAGE_DEFS.map((lang) => lang.code);
const SOURCE_LANGUAGE_CODES = ["auto", ...TARGET_LANGUAGE_CODES];
const ALIASES = buildAliasTable();

// Without an explicit "translate"/"how do you say" lead, only full language
// names count. Bare codes collide with ordinary words and places ("weather in
// la", "sold as is", "to be or not to be"), and these aliases double as
// countries or abbreviations ("flights to myanmar", "jobs in eng").
const CODE_ALIASES = new Set([
  ...TARGET_LANGUAGE_CODES.map(normaliseAlias),
  "zh",
]);
const NAME_ONLY_EXCLUDED_ALIASES = new Set(["eng", "myanmar"]);
const NAME_ALIASES = ALIASES.filter(
  (entry) =>
    !CODE_ALIASES.has(entry.alias) &&
    !NAME_ONLY_EXCLUDED_ALIASES.has(entry.alias),
);

// "<these> in <language>" is usually a search for content in that language,
// not a phrase to translate ("movies in english", "songs in spanish").
// Singular nouns stay translatable ("movie in spanish").
const IMPLICIT_SEARCH_WORDS = new Set([
  "movies", "films", "shows", "series", "episodes", "anime", "cartoons",
  "songs", "music", "lyrics", "albums", "podcasts", "videos", "channels",
  "books", "audiobooks", "novels", "comics", "manga", "news", "newspapers",
  "magazines", "radio", "tv", "netflix", "youtube", "subtitles", "subtitle",
  "subtitled", "dubbed", "dub", "games", "apps", "websites", "sites",
  "courses", "classes", "lessons", "tutors", "tutoring", "schools", "jobs",
  "careers", "teachers", "translator", "translators", "interpreters",
  "dictionary", "keyboard", "typing", "fonts", "fluent", "fluently",
  "learning", "speaking", "available", "version", "switch", "convert",
  "quotes", "poems", "poetry", "jokes", "stories", "prayers", "rosary", "bible",
  "alphabet", "numbers", "verbs", "tattoos",
]);
const IMPLICIT_SEARCH_LEAD_RE = /^how\s+to\s+/i;

const SETTINGS_SCHEMA = [
  {
    key: "defaultTarget",
    label: "Default target language",
    type: "select",
    options: TARGET_LANGUAGE_CODES,
    default: "en",
    description: "Used when a bang command does not name a target language.",
  },
  {
    key: "preferredProvider",
    label: "Preferred provider",
    type: "select",
    options: PROVIDER_IDS,
    default: DEFAULT_PROVIDER,
    description:
      "Initial provider to try. Failed initial requests fall back to the other no-key providers.",
  },
  {
    key: "libreTranslateUrl",
    label: "LibreTranslate endpoint",
    type: "url",
    default: DEFAULT_LIBRETRANSLATE_URL,
    placeholder: DEFAULT_LIBRETRANSLATE_URL,
    description:
      "Public or self-hosted LibreTranslate base URL. Leave blank to disable that provider.",
  },
];




const COMMAND_PREFIX_RE = /^!(translate|tr|translation|tl|trans)\b\s*/i;
const POLITE_PREFIX_PATTERNS = [
  /^please\s+/i,
  /^could\s+you\s+/i,
  /^can\s+you\s+/i,
];
const LEADING_INTENT_PATTERNS = [
  /^translate(?:\s+this|\s+text)?(?:\s+[:\-–—]?\s*|\s*[:\-–—]\s*)/i,
  /^translation\s+of\s+/i,
  /^how\s+(?:do|would|can)\s+(?:you|i|we)\s+say\s+/i,
  /^how\s+to\s+say\s+/i,
  /^(?:what\s+is|what's)\s+(?:the\s+)?translation\s+of\s+/i,
];

function buildAliasTable() {
  const entries = [
    ["auto", "auto"],
    ["autodetect", "auto"],
    ["auto detect", "auto"],
    ["auto-detect", "auto"],
    ["automatic", "auto"],
    ["detect", "auto"],
  ];

  for (const lang of LANGUAGE_DEFS) {
    entries.push([lang.code, lang.code]);
    entries.push([lang.code.toLowerCase(), lang.code]);
    entries.push([lang.name, lang.code]);
    if (lang.code === "zh-CN") entries.push(["zh", lang.code]);
    for (const alias of lang.aliases || []) entries.push([alias, lang.code]);
  }

  return entries
    .map(([alias, code]) => ({ alias: normaliseAlias(alias), code }))
    .filter((entry) => entry.alias)
    .sort((a, b) => b.alias.length - a.alias.length);
}

async function initPlugin(ctx) {
  template = ctx?.template || "";
  if (!template && typeof ctx?.readFile === "function") {
    template = await ctx.readFile("template.html");
  }
  if (typeof ctx?.fetch === "function") {
    externalFetch = (...args) => ctx.fetch(...args);
  }
  phrases = await readPhrases(ctx);
  cache = createExtensionCache(
    ctx,
    "ext:translate-slot:translations",
    TRANSLATION_CACHE_TTL_MS,
  );
}

async function readPhrases(ctx) {
  if (typeof ctx?.readFile !== "function") return null;
  const skip = (lang, error) => console.warn(`[translate-slot] phrases/${lang}.json was skipped: ${error?.message || error}`);
  const files = {};
  await Promise.all(PHRASE_LANGUAGES.map(async (lang) => {
    try { files[lang] = JSON.parse(await ctx.readFile(`phrases/${lang}.json`)); } catch (error) { skip(lang, error); }
  }));
  return compilePhrases(files, { codes: TARGET_LANGUAGE_CODES, searchWords: [...IMPLICIT_SEARCH_WORDS], reportSkipped: skip });
}

function configurePlugin(saved) {
  settings.defaultTarget =
    normaliseLanguageCode(saved?.defaultTarget, { allowAuto: false }) || "en";
  settings.preferredProvider =
    normaliseProviderId(saved?.preferredProvider) || DEFAULT_PROVIDER;
  settings.libreTranslateUrl = normaliseLibreUrl(
    saved?.libreTranslateUrl ?? DEFAULT_LIBRETRANSLATE_URL,
  );
}

const BANG_PREFIX_RE_SLOT = /^!(translate|tr|translation|tl|trans)\b\s*/i;

const TRANSLATOR_LAUNCHER_RE =
  /^(?:(?:google|online|language)\s+)?translat(?:e|or)(?:\s+online)?(?:\s+(?:(?:this|a|my)\s+)?(?:app|document|documents|file|image|images|page|pdf|photo|picture|text|website|webpage|video|voice))?\s*[?!.]*$/i;
const SLOT_TRIGGER_PHRASES = [
  "translate",
  "translate to",
  "translation of",
];
// "how to say no" asks for advice until it names a language. "no" and "hi" are also language codes, so a
// code counts only at the end, after "in".
const SAY_RE = /^how\s+(?:(?:do|would|can)\s+(?:you|i|we)|to)\s+say\b\s*(.*?)[?!.\s]*$/i;

function isUnitConversion(q) {
  const value = q.replace(/^(?:translate|translation\s+of)\s+/i, "").trim();
  return /^-?[\d][\d\s.,]*\s*\S.*?\b(?:to|into)\s+[a-z0-9°µ]{1,8}\s*$/i.test(value);
}

function isCurrencyConversion(q) {
  const value = q.replace(/^(?:translate|translation\s+of)\s+/i, "").trim();
  return /^-?[\d][\d\s.,]*\s*[a-z]{3}\s+\b(?:to|into|in|=)\s+[a-z]{3}\s*$/i.test(value);
}

export const slot = {
  id: "translate",
  name: PLUGIN_NAME,
  description: PLUGIN_DESCRIPTION,
  isClientExposed: false,
  position: "above-results",
  settingsSchema: SETTINGS_SCHEMA,

  async init(ctx) {
    await initPlugin(ctx);
  },

  configure(saved) {
    configurePlugin(saved);
  },

  trigger(query) {
    const q = String(query || "").trim();
    if (q.length < 2 || q.length > 500) return false;
    if (BANG_PREFIX_RE_SLOT.test(q)) return true;
    if (isUnitConversion(q) || isCurrencyConversion(q)) return false;
    // CSS has a translate() too.
    if (/^translate(?:[xyz]|3d)?\b.*\b(?:css|transform|svg|keyframes?)\b/i.test(q)) return false;

    if (TRANSLATOR_LAUNCHER_RE.test(q)) return true;
    const lower = q.toLowerCase();
    for (const phrase of SLOT_TRIGGER_PHRASES) {
      if (lower === phrase || lower.startsWith(phrase + " ")) return true;
    }
    const said = q.match(SAY_RE)?.[1];
    if (said !== undefined) {
      const inLanguage = said.match(/\S\s+(?:in|into)\s+(.+)$/i)?.[1];
      return Boolean(inLanguage && resolveLanguage(inLanguage)) || Boolean(parseTranslationQuery(said).text);
    }
    return Boolean(readQuery(q));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    // Strip bang prefix if present
    const cleaned = String(query || "").replace(BANG_PREFIX_RE_SLOT, "").trim();
    // These ask for a translator; the words themselves are not the text.
    if (TRANSLATOR_LAUNCHER_RE.test(cleaned)) {
      return renderExecution(emptyParsed(true), context, { allowEmpty: true });
    }
    // Read it the way trigger() did first, so a query matched on a full language
    // name is not reinterpreted with the looser bare-code rules.
    const parsed = readQuery(cleaned) || parseTranslationQuery(cleaned, { forceIntent: true });
    return renderExecution(parsed, context, { allowEmpty: true });
  },
};

export const slotPlugin = slot;

export default slot;

export const routes = [
  {
    method: "post",
    path: "translate",
    rateLimit: true,
    handler: handleTranslateRoute,
  },
  {
    method: "get",
    path: "tts",
    rateLimit: true,
    handler: handleTtsRoute,
  },
];

async function renderExecution(parsed, context, options = {}) {
  if (!parsed.text && !options.allowEmpty) return { html: "" };

  const base = {
    text: parsed.text || "",
    source: parsed.source || "auto",
    target: parsed.target || settings.defaultTarget,
  };

  const translation = base.text ? await findTranslation(base, parsed) : null;

  const html = renderCard({
    text: base.text,
    source: base.source,
    target: base.target,
    translatedText: translation?.result?.translatedText || "",
    sourceRomanization: translation?.result?.sourceRomanization || "",
    targetRomanization: translation?.result?.targetRomanization || "",
    detectedSource: translation?.result?.detectedSource || "",
    activeProvider: translation?.result?.provider?.id || settings.preferredProvider,
    providerState:
      translation?.ok === false && base.text
        ? "failed"
        : translation?.ok
          ? "success"
          : "available",
    providerStatus:
      translation?.ok === false && base.text
        ? translation.error || "Translation unavailable"
        : translation?.result?.provider?.name || providerMeta(settings.preferredProvider).name,
    providers: translation?.providers || providerData(settings.preferredProvider),
  }, context);

  return { title: "", html };
}

const homeScript = (home) => ({ ru: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, "zh-CN": /\p{Script=Han}/u })[home] ||
  /\p{Script=Latin}/u;

// Asks for the translation, and asks again when the answer is only the same words back. `base` ends up holding the
// languages that gave the answer.
async function findTranslation(base, parsed) {
  const ask = (changes, options) => translateWithFallback({ ...base, ...changes }, settings.preferredProvider, options)
    .catch(() => ({ ok: false }));
  const isUnchanged = (outcome) => outcome.ok &&
    outcome.result.translatedText.trim().toLowerCase() === base.text.trim().toLowerCase();
  const isAnswer = (outcome) => outcome.ok && !isUnchanged(outcome);

  const likelySources = parsed.likelySources || [];
  // Between two likely languages, the detected one decides.
  const detected = likelySources.length > 1 ? await ask({}, { fallback: true }) : null;
  if (detected && isAnswer(detected) && likelySources.includes(detected.result.detectedSource)) return detected;
  for (const source of likelySources) {
    const likely = await ask({ source }, { fallback: true });
    if (isAnswer(likely)) {
      base.source = source;
      return likely;
    }
  }

  const translation = await ask({}, { fallback: true });
  if (isAnswer(translation)) return translation;

  // "traduis bonjour", "que veut dire en anglais below" and "谢谢 перевод с китайского" are already in the language
  // asked for, so the other one is wanted. A word like "table" is the same in both, and stays.
  const isForeign = parsed.home && (base.text.trim().split(/\s+/).length > 2 || !homeScript(parsed.home).test(base.text));
  if (parsed.home && isUnchanged(translation) && (parsed.asksMeaning || !parsed.explicitTarget || isForeign)) {
    const other = base.target !== parsed.home
      ? { source: base.source, target: parsed.home }
      : { source: parsed.home, target: settings.defaultTarget !== parsed.home ? settings.defaultTarget : "en" };
    const answer = await ask(other, { fallback: true });
    if (isAnswer(answer)) {
      Object.assign(base, other);
      return answer;
    }
  }

  // A borrowed word is often detected as the target language, so "merci" comes
  // back as "merci". Ask again as if it were from the languages English borrows from.
  if (translation.ok && base.source === "auto" && base.text.split(/\s+/).length <= 2) {
    const guesses = ["fr", "es", "it", "de"].filter((code) => code !== base.target && !likelySources.includes(code));
    const outcomes = await Promise.all(guesses.map((source) => ask({ source }, { fallback: false })));
    const found = outcomes.findIndex(isAnswer);
    if (found >= 0) {
      base.source = guesses[found];
      return outcomes[found];
    }
  }
  // "translate good morning" names no language, and the default target may be
  // the one it is already in. Try another before reporting a failure.
  if (!parsed.explicitTarget) {
    const target = base.target === "en" ? "es" : "en";
    const other = await ask({ target }, { fallback: true });
    if (other.ok) {
      base.target = target;
      return other;
    }
  }
  return translation;
}

async function handleTranslateRoute(request) {
  try {
    const payload = await readRoutePayload(request);
    const text = String(payload.text || "").trim().slice(0, MAX_TEXT_LENGTH);
    const source =
      normaliseLanguageCode(payload.source, { allowAuto: true }) || "auto";
    const target =
      normaliseLanguageCode(payload.target, { allowAuto: false }) ||
      settings.defaultTarget;
    const provider = normaliseProviderId(payload.provider) || settings.preferredProvider;

    if (!text) {
      return jsonResponse(
        {
          ok: false,
          error: "No text to translate",
          providers: providerData(provider),
        },
        400,
      );
    }

    const translation = await translateWithFallback(
      { text, source, target },
      provider,
      { fallback: false },
    );

    if (!translation.ok) {
      return jsonResponse(
        {
          ok: false,
          error: translation.error || "Translation unavailable",
          source,
          target,
          providers: translation.providers,
          provider: providerPayload(provider, "failed", translation.error),
        },
        502,
      );
    }

    return jsonResponse({
      ok: true,
      text,
      source,
      target,
      detectedSource: translation.result.detectedSource || "",
      translatedText: translation.result.translatedText,
      sourceRomanization: translation.result.sourceRomanization || "",
      targetRomanization: translation.result.targetRomanization || "",
      provider: translation.result.provider,
      providers: translation.providers,
    });
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "Translation route failed",
        providers: providerData(settings.preferredProvider),
      },
      500,
    );
  }
}

async function handleTtsRoute(request) {
  try {
    const url = new URL(request.url);
    const text = String(url.searchParams.get("text") || "")
      .trim()
      .slice(0, MAX_TTS_TEXT_LENGTH);
    const lang = normaliseLanguageCode(url.searchParams.get("lang"), {
      allowAuto: false,
    });

    if (!text || !lang) {
      return new Response("Missing text or language", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const ttsUrl = new URL(GOOGLE_TTS_URL);
    ttsUrl.searchParams.set("ie", "UTF-8");
    ttsUrl.searchParams.set("client", "tw-ob");
    ttsUrl.searchParams.set("tl", providerLanguage(lang, "google-unofficial"));
    ttsUrl.searchParams.set("q", text);

    const response = await fetchWithTimeout(ttsUrl.toString(), {
      headers: { Accept: "audio/mpeg,audio/*;q=0.8,*/*;q=0.1" },
    });

    if (!response?.ok) {
      return new Response("Speech unavailable", {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }

    return new Response(response.body, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=86400",
        "Content-Type": response.headers.get("content-type") || "audio/mpeg",
      },
    });
  } catch {
    return new Response("Speech unavailable", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

async function readRoutePayload(request) {
  if (String(request?.method || "").toUpperCase() === "POST") {
    try {
      return await request.json();
    } catch {
      return {};
    }
  }

  const url = new URL(request.url);
  return Object.fromEntries(url.searchParams.entries());
}

async function translateWithFallback(input, selectedProvider, options = {}) {
  const preferred = normaliseProviderId(selectedProvider) || settings.preferredProvider;
  const order = options.fallback ? providerOrder(preferred) : [preferred];
  const statuses = {};
  let lastError = "Translation unavailable";
  const deadline = Date.now() + ALL_PROVIDERS_MS;

  if (input.source && input.source !== "auto" && input.source === input.target) {
    const provider = providerPayload(preferred, "success", "Source and target match");
    statuses[preferred] = provider;
    return {
      ok: true,
      result: {
        translatedText: input.text,
        detectedSource: input.source,
        provider,
      },
      providers: providerData(preferred, statuses),
    };
  }

  for (const [index, providerId] of order.entries()) {
    const availability = providerAvailability(providerId);
    if (availability.status === "disabled") {
      statuses[providerId] = availability;
      lastError = availability.message;
      continue;
    }

    try {
      const left = deadline - Date.now();
      const isLast = !order.slice(index + 1).some((id) => providerAvailability(id).status !== "disabled");
      const result = await translateWithProvider(providerId, input, isLast ? Math.max(left, 1) : Math.min(left, providerId === "libretranslate" ? OWN_SERVER_MS : NEXT_PROVIDER_AFTER_MS));
      const provider = providerPayload(providerId, "success", "Translated");
      statuses[providerId] = provider;
      return {
        ok: true,
        result: {
          ...result,
          provider,
        },
        providers: providerData(providerId, statuses),
      };
    } catch (error) {
      lastError = shortError(error);
      console.warn(`[translate-slot] ${providerId} did not answer: ${lastError}`);
      statuses[providerId] = providerPayload(providerId, "failed", lastError);
    }
  }

  return {
    ok: false,
    error: lastError,
    providers: providerData(preferred, statuses),
  };
}

async function translateWithProvider(providerId, input, timeoutMs) {
  const key = [
    providerId,
    input.source,
    input.target,
    providerId === "libretranslate" ? settings.libreTranslateUrl : "",
    input.text,
  ].join("\u001f");
  const cached = await cacheGet(cache, key);
  if (cached) return cached;

  let result;
  if (providerId === "mymemory") {
    result = await translateMyMemory(input, timeoutMs);
  } else if (providerId === "google-unofficial") {
    result = await translateGoogleUnofficial(input, timeoutMs);
  } else if (providerId === "libretranslate") {
    result = await translateLibreTranslate(input, timeoutMs);
  } else {
    throw new Error("Unknown provider");
  }

  if (!result?.translatedText) {
    throw new Error("Provider returned an empty translation");
  }

  await cacheSet(cache, key, result);
  return result;
}

async function translateMyMemory(input, timeoutMs) {
  const source = providerLanguage(input.source, "mymemory");
  const target = providerLanguage(input.target, "mymemory");
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", input.text);
  url.searchParams.set("langpair", `${source}|${target}`);

  const response = await fetchJson(url.toString(), {
    headers: { Accept: "application/json" },
  }, timeoutMs);
  const translated = decodeEntities(response?.responseData?.translatedText || "");
  const status = Number(response?.responseStatus || 200);
  if (!translated || status >= 400) {
    throw new Error(response?.responseDetails || "MyMemory request failed");
  }

  return {
    translatedText: translated,
    detectedSource: input.source === "auto" ? "" : input.source,
  };
}

async function translateGoogleUnofficial(input, timeoutMs) {
  const source = providerLanguage(input.source, "google-unofficial");
  const target = providerLanguage(input.target, "google-unofficial");
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", source);
  url.searchParams.set("tl", target);
  url.searchParams.set("dt", "t");
  url.searchParams.append("dt", "rm");
  url.searchParams.set("q", input.text);

  const data = await fetchJson(url.toString(), {
    headers: { Accept: "application/json" },
  }, timeoutMs);
  const translated = Array.isArray(data?.[0])
    ? data[0].map((part) => part?.[0] || "").join("")
    : "";
  if (!translated) throw new Error("Google unofficial request failed");

  return {
    translatedText: translated,
    detectedSource: typeof data?.[2] === "string" ? data[2] : "",
    ...extractGoogleRomanization(data),
  };
}

function extractGoogleRomanization(data) {
  const rows = Array.isArray(data?.[0]) ? data[0] : [];
  const romanizationRow = rows.find(
    (row) =>
      Array.isArray(row) &&
      typeof row[0] !== "string" &&
      typeof row[1] !== "string" &&
      (typeof row[2] === "string" || typeof row[3] === "string"),
  );

  return {
    targetRomanization:
      typeof romanizationRow?.[2] === "string" ? romanizationRow[2] : "",
    sourceRomanization:
      typeof romanizationRow?.[3] === "string" ? romanizationRow[3] : "",
  };
}

async function translateLibreTranslate(input, timeoutMs) {
  const base = settings.libreTranslateUrl;
  if (!base) throw new Error("LibreTranslate endpoint is not configured");

  const data = await fetchJson(`${base}/translate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      q: input.text,
      source: providerLanguage(input.source, "libretranslate"),
      target: providerLanguage(input.target, "libretranslate"),
      format: "text",
    }),
  }, timeoutMs);

  const translated = data?.translatedText || "";
  if (!translated) throw new Error(data?.error || "LibreTranslate request failed");

  return {
    translatedText: translated,
    detectedSource: data?.detectedLanguage?.language || "",
  };
}

async function fetchJson(url, init, timeoutMs) {
  const response = await fetchWithTimeout(url, init, timeoutMs);
  if (!response?.ok) {
    throw new Error(`HTTP ${response?.status || "error"}`);
  }
  return await response.json();
}

// The limit runs until the answer has been read, not only until it starts.
function fetchWithTimeout(url, init, timeoutMs = ALL_PROVIDERS_MS) {
  return externalFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

// The phrase files know whole sentences, so they go before the English parser's "<words> in <language>", which
// also accepts names like "italiano" and would take "cosa significa ciao in italiano" for text.
function readQuery(query) {
  const english = parseTranslationQuery(query, { forceIntent: false });
  const found = matchPhrase(query, phrases);
  const saysTranslate = stripLeadingIntent(query).hasIntent;
  if (found && !found.isSearch && (!saysTranslate || found.kind === "translator")) return parsedPhrase(found);
  if (found?.isSearch && !saysTranslate) return null;
  return english.hasIntent && (english.text || english.languagesOnly) ? english : null;
}

function parsedPhrase(found) {
  return {
    // "traduire hello" names no language: whoever types it most likely wants French.
    ...parsedResult(found.text, found.source, found.target || found.home, true),
    explicitTarget: Boolean(found.target),
    home: found.home,
    likelySources: found.likelySources,
    // "que veut dire en anglais below" quotes the English word, so its French meaning is the answer.
    asksMeaning: found.kind === "meaning",
  };
}

function parseTranslationQuery(input, options = {}) {
  const raw = String(input || "").trim();
  if (!raw) {
    return emptyParsed(options.forceIntent);
  }

  let value = raw.replace(COMMAND_PREFIX_RE, "").trim();
  let hasIntent = options.forceIntent || value !== raw;

  const stripped = stripLeadingIntent(value);
  value = stripped.value;
  hasIntent = hasIntent || stripped.hasIntent;

  const languageForm = parseLanguageForm(value, hasIntent);
  if (languageForm) {
    languageForm.explicitTarget = true;
    if (!hasIntent && looksLikeImplicitSearch(languageForm.text)) {
      return emptyParsed(false);
    }
    if (!hasIntent) languageForm.text = askedText(languageForm.text);
    return languageForm;
  }

  if (hasIntent && value) {
    return parsedResult(value, "auto", settings.defaultTarget, true);
  }

  return emptyParsed(false);
}

// "spanish to english" and "translate german to english" name the languages and
// no text: open the translator on that pair.
function parseLanguagePairOnly(value) {
  const match = value.match(/^(?:from\s+)?(.+?)\s+(?:to|into|->|=>)\s+(.+?)(?:\s+translat(?:e|ion|or))?$/i);
  if (!match) return null;
  const source = resolveLanguage(match[1], { namesOnly: true });
  const target = resolveLanguage(match[2], { namesOnly: true });
  if (!source || !target || source === target) return null;
  return { ...parsedResult("", source, target, true), languagesOnly: true };
}

// The words around the text in a question that never says "translate".
function askedText(text) {
  const meaning = text.match(/^what\s+(?:does|do)\s+(.+?)\s+mean$/i);
  // "what does it mean in english" points at something on another page.
  if (meaning) return /^(?:it|this|that)$/i.test(meaning[1]) ? "" : meaning[1];
  return text.replace(/^(?:what(?:'s|s|\s+is)\s+(?:the\s+word\s+for\s+)?|(?:the\s+)?word\s+for\s+|say\s+)(?=\S)/i, "");
}

function parseLanguageForm(value, hasIntent) {
  const namesOnly = !hasIntent;

  const pairOnly = parseLanguagePairOnly(value);
  if (pairOnly) return pairOnly;

  const directedLead = parseDirectedLeadingLanguages(value, namesOnly);
  if (directedLead) {
    return parsedResult(
      directedLead.text,
      directedLead.source,
      directedLead.target,
      true,
    );
  }

  // "say no in spanish" and "translate polish shoes to spanish" name their target at the end, so
  // the first word is text, even when it is also a language or a code ("no", "hi", "my").
  const namedAtEnd = hasIntent && findTrailingLanguagePreposition(value, ["to", "into", "in"], { namesOnly: true });

  const leadingPair = parseLeadingLanguagePair(value, namesOnly || Boolean(namedAtEnd));
  if (leadingPair) {
    return parsedResult(leadingPair.text, leadingPair.source, leadingPair.target, true);
  }

  const barePair = hasIntent && !namedAtEnd ? parseBareLanguagePair(value) : null;
  if (barePair) {
    return parsedResult(barePair.text, barePair.source, barePair.target, true);
  }

  const leadingTarget = parseLeadingTarget(value, hasIntent, namedAtEnd);
  if (leadingTarget) {
    return parsedResult(leadingTarget.text, "auto", leadingTarget.target, true);
  }

  // "as" only reads as a target with explicit intent ("sold as is").
  const targetSuffix = findTrailingLanguagePreposition(
    value,
    hasIntent ? ["to", "into", "in", "as"] : ["to", "into", "in"],
    { namesOnly },
  );
  if (targetSuffix) {
    const sourceSuffix = findTrailingLanguagePreposition(targetSuffix.before, [
      "from",
    ], {
      allowAuto: true,
      namesOnly,
    });
    return parsedResult(
      sourceSuffix?.before || targetSuffix.before,
      sourceSuffix?.code || "auto",
      targetSuffix.code,
      true,
    );
  }

  return null;
}

function looksLikeImplicitSearch(text) {
  const value = stripText(text);
  if (IMPLICIT_SEARCH_LEAD_RE.test(value)) return true;
  return normaliseAlias(value)
    .split(" ")
    .some((word) => IMPLICIT_SEARCH_WORDS.has(word));
}

function emptyParsed(hasIntent = false) {
  return {
    hasIntent,
    text: "",
    source: "auto",
    target: settings.defaultTarget,
  };
}

function parsedResult(text, source, target, hasIntent) {
  return {
    hasIntent,
    text: stripText(text),
    source: normaliseLanguageCode(source, { allowAuto: true }) || "auto",
    target:
      normaliseLanguageCode(target, { allowAuto: false }) || settings.defaultTarget,
  };
}

function stripLeadingIntent(value) {
  let next = value.trim();
  let hasIntent = false;
  let changed = true;

  while (changed) {
    changed = false;
    for (const pattern of POLITE_PREFIX_PATTERNS) {
      // After "how to say", "please" is the word being asked about.
      if (!hasIntent && pattern.test(next)) {
        next = next.replace(pattern, "").trim();
        changed = true;
      }
    }
    for (const pattern of LEADING_INTENT_PATTERNS) {
      if (pattern.test(next)) {
        next = next.replace(pattern, "").trim();
        hasIntent = true;
        changed = true;
      }
    }
  }

  return { value: next, hasIntent };
}

function parseDirectedLeadingLanguages(value, namesOnly = false) {
  const fromLead = value.match(/^from\s+(.+)$/i);
  if (fromLead) {
    const source = matchLeadingLanguage(fromLead[1], { allowAuto: true, namesOnly });
    if (source?.rest) {
      const targetPart = source.rest.match(/^(?:to|into|in|as)\s+(.+)$/i);
      if (targetPart) {
        const target = matchLeadingLanguage(targetPart[1], { allowAuto: false, namesOnly });
        if (target?.rest) {
          return {
            source: source.code,
            target: target.code,
            text: target.rest,
          };
        }
      }
    }
  }

  const toLead = value.match(/^(?:to|into|in|as)\s+(.+)$/i);
  if (toLead) {
    const target = matchLeadingLanguage(toLead[1], { allowAuto: false, namesOnly });
    const sourcePart = target?.rest?.match(/^from\s+(.+)$/i);
    if (sourcePart) {
      const source = matchLeadingLanguage(sourcePart[1], { allowAuto: true, namesOnly });
      if (source?.rest) {
        return {
          source: source.code,
          target: target.code,
          text: source.rest,
        };
      }
    }
  }

  return null;
}

function parseLeadingLanguagePair(value, namesOnly = false) {
  const first = matchLeadingLanguage(value, { allowAuto: true, namesOnly });
  if (!first?.rest) return null;

  let rest = first.rest.replace(/^(?:->|=>)\s*/, "to ");
  const separator = rest.match(/^(?:to|into|in)\s+(.+)$/i);
  if (!separator) return null;

  const second = matchLeadingLanguage(separator[1], { allowAuto: false, namesOnly });
  if (!second?.rest) return null;

  return {
    source: first.code,
    target: second.code,
    text: second.rest,
  };
}

function parseBareLanguagePair(value) {
  const first = matchLeadingLanguage(value, { allowAuto: true });
  if (!first?.rest) return null;

  const second = matchLeadingLanguage(first.rest, { allowAuto: false });
  if (!second?.rest) return null;

  return {
    source: first.code,
    target: second.code,
    text: second.rest,
  };
}

function parseLeadingTarget(value, hasIntent, namedAtEnd) {
  const explicit = value.match(/^(?:to|into|in|as)\s+(.+)$/i);
  if (explicit) {
    const target = matchLeadingLanguage(explicit[1], {
      allowAuto: false,
      namesOnly: !hasIntent,
    });
    if (target?.rest) return { target: target.code, text: target.rest };
  }

  if (hasIntent && !namedAtEnd) {
    const target = matchLeadingLanguage(value, { allowAuto: false });
    if (target?.rest) return { target: target.code, text: target.rest };
  }

  return null;
}

function findTrailingLanguagePreposition(value, prepositions, options = {}) {
  const re = /\b(to|into|in|as|from)\b/gi;
  const matches = [];
  let match;
  while ((match = re.exec(value))) {
    if (prepositions.includes(match[1].toLowerCase())) {
      matches.push({ index: match.index, end: re.lastIndex, prep: match[1] });
    }
  }

  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const item = matches[index];
    const before = value.slice(0, item.index).trim();
    const after = value.slice(item.end).trim();
    if (!before || !after) continue;

    const code = resolveLanguage(after, {
      allowAuto: options.allowAuto === true,
      namesOnly: options.namesOnly === true,
    });
    if (code) return { before, code, prep: item.prep };
  }

  return null;
}

function matchLeadingLanguage(value, options = {}) {
  const tokens = [...String(value || "").matchAll(/\S+/g)];
  const maxTokens = Math.min(4, tokens.length);

  for (let count = maxTokens; count >= 1; count -= 1) {
    const end = tokens[count - 1].index + tokens[count - 1][0].length;
    const candidate = value.slice(0, end);
    const code = resolveLanguage(candidate, options);
    if (code) {
      return {
        code,
        rest: value.slice(end).replace(/^[\s:,\-–—>]+/, "").trim(),
      };
    }
  }

  return null;
}

function resolveLanguage(value, options = {}) {
  const alias = normaliseAlias(value)
    .replace(/\b(?:the|language|lang|please)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!alias) return "";

  for (const entry of options.namesOnly ? NAME_ALIASES : ALIASES) {
    if (entry.alias !== alias) continue;
    if (entry.code === "auto" && !options.allowAuto) return "";
    return entry.code;
  }

  return "";
}

function normaliseLanguageCode(value, options = {}) {
  const input = String(value || "").trim();
  if (!input) return "";
  const direct = LANGUAGE_BY_CODE.has(input) ? input : "";
  if (direct) return direct;
  return resolveLanguage(input, options);
}

function normaliseProviderId(value) {
  const id = String(value || "").trim().toLowerCase();
  return PROVIDER_IDS.includes(id) ? id : "";
}

function normaliseAlias(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripText(value) {
  return String(value || "")
    .trim()
    .replace(/^[\s"'`“”‘’]+|[\s"'`“”‘’]+$/g, "")
    .trim();
}

function normaliseLibreUrl(value) {
  const raw = String(value || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function providerOrder(preferred) {
  return [preferred, ...PROVIDER_IDS].filter(
    (id, index, list) => id && list.indexOf(id) === index,
  );
}

function providerMeta(providerId) {
  return PROVIDERS[providerId] || PROVIDERS[DEFAULT_PROVIDER];
}

function providerAvailability(providerId) {
  if (providerId === "libretranslate" && !settings.libreTranslateUrl) {
    return providerPayload(
      providerId,
      "disabled",
      "LibreTranslate endpoint is not configured",
    );
  }
  const meta = providerMeta(providerId);
  return providerPayload(providerId, "available", meta.description);
}

function providerPayload(providerId, status, message) {
  const meta = providerMeta(providerId);
  return {
    id: meta.id,
    name: meta.name,
    status,
    message: message || meta.description,
  };
}

function providerData(activeProvider, statuses = {}) {
  return PROVIDER_IDS.map((providerId) => ({
    ...providerAvailability(providerId),
    ...(statuses[providerId] || {}),
    active: providerId === activeProvider,
  }));
}

function providerLanguage(code, providerId) {
  if (!code || code === "auto") {
    return providerId === "mymemory" ? "autodetect" : "auto";
  }
  if (code === "zh-CN") {
    return providerId === "libretranslate" ? "zh" : "zh-CN";
  }
  return code;
}

function renderCard(view, context) {
  const html = template || fallbackTemplate();
  const activeProvider = normaliseProviderId(view.activeProvider) || settings.preferredProvider;
  const providers = Array.isArray(view.providers)
    ? view.providers
    : providerData(activeProvider);
  const provider = providers.find((item) => item.id === activeProvider);
  const statusState = provider?.status || view.providerState || "available";
  const status = statusState === "success" ? provider?.name || ""
    : statusState === "disabled" ? t("providerDisabled", context)
    : statusState === "failed" ? t("translationUnavailable", context)
    : t("ready", context);

  return fillTemplate(html, {
    // With an answer there is a short version; an empty translator shows whole.
    compact_attribute: view.translatedText
      ? 'data-compact-label="{{ t:plugin-translate-slot.compactMore }}"'
      : 'data-compact="answer"',
    source_text: esc(view.text || ""),
    translated_text: esc(view.translatedText || ""),
    source_romanized: esc(view.sourceRomanization || ""),
    target_romanized: esc(view.targetRomanization || ""),
    source_options: renderLanguageOptions(SOURCE_LANGUAGE_CODES, view.source || "auto", context),
    target_options: renderLanguageOptions(
      TARGET_LANGUAGE_CODES,
      view.target || settings.defaultTarget,
      context,
    ),
    provider_options: renderProviderOptions(providers, activeProvider),
    provider_status: esc(status),
    provider_state: esc(statusState),
    active_provider: esc(activeProvider),
    detected_source: esc(view.detectedSource || ""),
  });
}

function renderLanguageOptions(codes, selectedCode, context) {
  return codes
    .map((code) => {
      const selected = code === selectedCode ? " selected" : "";
      const name = code === "auto" ? t("autoDetect", context) : languageName(code, context);
      return `<option value="${esc(code)}"${selected}>${esc(name)}</option>`;
    })
    .join("");
}

function renderProviderOptions(providers, selectedProvider) {
  return providers
    .map((provider) => {
      const selected = provider.id === selectedProvider ? " selected" : "";
      return `<option value="${esc(provider.id)}" data-status="${esc(
        provider.status,
      )}"${selected}>${esc(provider.name)}</option>`;
    })
    .join("");
}

function languageName(code, context) {
  const locale = context?.locale || context?.lang;
  if (locale) {
    try { return new Intl.DisplayNames([locale], { type: "language" }).of(code); } catch {}
  }
  return LANGUAGE_BY_CODE.get(code)?.name || code.toUpperCase();
}

function fillTemplate(html, values) {
  return Object.entries(values).reduce(
    (output, [key, value]) => output.replaceAll(`{{${key}}}`, String(value)),
    html,
  );
}

function fallbackTemplate() {
  return `<div class="trc-card" data-trc-card data-detected-source="{{detected_source}}">
    <div class="trc-toolbar">
      <div class="trc-title">{{ t:plugin-translate-slot.translate }}</div>
      <label class="trc-provider-field"><span class="trc-label">{{ t:plugin-translate-slot.provider }}</span><select class="trc-provider-select">{{provider_options}}</select></label>
    </div>
    <div class="trc-status" data-status="{{provider_state}}">{{provider_status}}</div>
    <div class="trc-language-row">
      <label class="trc-field"><span class="trc-label">{{ t:plugin-translate-slot.from }}</span><select class="trc-source-select">{{source_options}}</select></label>
      <label class="trc-field"><span class="trc-label">{{ t:plugin-translate-slot.to }}</span><select class="trc-target-select">{{target_options}}</select></label>
    </div>
    <div class="trc-text-grid">
      <div class="trc-pane"><span class="trc-label">{{ t:plugin-translate-slot.source }}</span><textarea class="trc-source-input">{{source_text}}</textarea><span class="trc-romanization trc-source-romanization">{{source_romanized}}</span><span class="trc-pane-actions"><button class="trc-icon-button trc-audio-button" type="button" data-trc-speak="source" aria-label="{{ t:plugin-translate-slot.audioSource }}">{{ t:plugin-translate-slot.audioSource }}</button></span></div>
      <div class="trc-pane"><span class="trc-label">{{ t:plugin-translate-slot.translation }}</span><textarea class="trc-output" readonly>{{translated_text}}</textarea><span class="trc-romanization trc-target-romanization">{{target_romanized}}</span><span class="trc-pane-actions"><button class="trc-icon-button trc-copy-button" type="button" aria-label="{{ t:plugin-translate-slot.copyTranslation }}">{{ t:plugin-translate-slot.copyTranslation }}</button><button class="trc-icon-button trc-audio-button" type="button" data-trc-speak="target" aria-label="{{ t:plugin-translate-slot.audioTarget }}">{{ t:plugin-translate-slot.audioTarget }}</button></span></div>
    </div>
  </div>`;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function shortError(error) {
  const message = String(error?.message || "Translation request failed");
  if (message.includes("aborted") || error?.name === "AbortError" || error?.name === "TimeoutError") {
    return "Provider timed out";
  }
  return message.slice(0, 120);
}

function decodeEntities(value) {
  return String(value || "").replace(
    /&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi,
    (match, entity) => {
      const lower = entity.toLowerCase();
      if (lower === "amp") return "&";
      if (lower === "lt") return "<";
      if (lower === "gt") return ">";
      if (lower === "quot") return '"';
      if (lower === "apos") return "'";
      if (lower.startsWith("#x")) {
        return String.fromCodePoint(parseInt(lower.slice(2), 16));
      }
      if (lower.startsWith("#")) {
        return String.fromCodePoint(parseInt(lower.slice(1), 10));
      }
      return match;
    },
  );
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
