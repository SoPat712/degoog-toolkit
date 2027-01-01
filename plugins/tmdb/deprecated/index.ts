import { readSearchPhrases } from "../search-phrases.ts";
import { nameCandidates } from "../nominative.ts";
import { filmSiteLanguage, isSlip, mediaTerm, termCandidates, titleAndName, withoutEnglish } from "../other-languages.ts";

// ── State ─────────────────────────────────────────────────────────────────────
let tmdbApiKey = "";
let omdbApiKey = "";
let jellyfinUrl = "";
let jellyfinExternalUrl = "";
let jellyfinApiKey = "";
let seerrUrl = "";
let seerrApiKey = "";
let tmdbLanguage = "auto";
let youtubeBaseUrl = "https://www.youtube.com";
let template = "";
let pluginRuntimeContext = null;
let localeBanks = {};
let readings = () => [];

// Caching State & Helpers
let tmdbCache = null;
const CACHE_TTL_24H = 24 * 60 * 60 * 1000;
const CACHE_TTL_1H = 60 * 60 * 1000;
const CACHE_TTL_15M = 15 * 60 * 1000;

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

const ROUTE_FALLBACK_STRINGS = {
  overview: "Overview",
  cast: "Cast",
  seasons: "Seasons",
  season: "Season",
  episodes: "episodes",
  episode: "episode",
  movies: "Movies",
  tvShows: "TV Shows",
  filmsTv: "Films & TV",
  knownFor: "Known For",
  birthday: "Birthday",
  deathday: "Died",
  birthplace: "Birthplace",
  biography: "Biography",
  photos: "Photos",
  credits: "Credits",
  viewImage: "View image",
  personProfile: "Person",
  person: "person",
  people: "people",
  noEpisodes: "No episodes listed.",
  tmdbVotes: "TMDB votes",
  trailer: "Trailer",
  watchTrailer: "Watch trailer",
  openWith: "Open with",
  openTitle: "Choose where to open",
};

function _localeTag(context) {
  const requested = String(context?.locale || context?.lang || (tmdbLanguage !== "auto" ? tmdbLanguage : "en-US"))
    .split(",")[0]
    .split(";")[0]
    .trim();
  try {
    return Intl.getCanonicalLocales(requested)[0] || "en-US";
  } catch {
    return "en-US";
  }
}

function _routeTranslation(key, context) {
  const tag = _localeTag(context).toLowerCase();
  const base = tag.split("-")[0];
  const bank =
    localeBanks[tag] ||
    localeBanks[base] ||
    localeBanks.en ||
    {};
  return bank[key] || localeBanks.en?.[key] || ROUTE_FALLBACK_STRINGS[key] || key;
}

function t(key, context) {
  if (context?.resolveTranslations) {
    return _routeTranslation(key, context);
  }
  return `{{ t:plugin-tmdb.${key} }}`;
}
function text(key, context, values = {}) {
  return _routeTranslation(key, context).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

function contentLanguage(context) {
  return tmdbLanguage === "auto" ? _localeTag(context) : tmdbLanguage;
}

const CLIENT_KEYS = ["back", "backTo", "navigationError", "retry", "imagePreview", "closeImage", "close", "openWith", "loadingEpisodes", "episodesError", "episode", "episodes"];
function clientLabels(ctx) {
  return ` data-tmdb-i18n="${_esc(JSON.stringify(Object.fromEntries(CLIENT_KEYS.map(key => [key, text(key, ctx)]))))}"`;
}

const DEPARTMENTS = ["Acting", "Directing", "Writing", "Production", "Camera", "Editing", "Sound", "Art", "Costume & Make-Up", "Visual Effects", "Lighting", "Crew"];
function departmentLabel(value, ctx) {
  const index = DEPARTMENTS.indexOf(value);
  return index < 0 ? value : text(`department${index}`, ctx);
}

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

// ── Constants ─────────────────────────────────────────────────────────────────
const IMAGE_BASE = "https://image.tmdb.org/t/p";
const LOCAL_BRAND_ICON_PREFIX = "tmdb-brand-icon:";
const JELLYFIN_LOGO = `${LOCAL_BRAND_ICON_PREFIX}jellyfin`;
const SEERR_LOGO = `${LOCAL_BRAND_ICON_PREFIX}seerr`;
const LOCAL_BRAND_ICON_FILES = {
  tmdb: "assets/tmdb.svg",
  imdb: "assets/imdb.svg",
  rottenTomatoes: "assets/rotten-tomatoes.svg",
  letterboxd: "assets/letterboxd.svg",
  jellyfin: "assets/jellyfin.svg",
  seerr: "assets/seerr.svg",
};
let localBrandIcons = new Map();
const TMDB_LOGO = `${LOCAL_BRAND_ICON_PREFIX}tmdb`;
const IMDB_LOGO = `${LOCAL_BRAND_ICON_PREFIX}imdb`;
const ROTTEN_TOMATOES_LOGO = `${LOCAL_BRAND_ICON_PREFIX}rottenTomatoes`;
const LETTERBOXD_LOGO = `${LOCAL_BRAND_ICON_PREFIX}letterboxd`;

const SEERR_STATUS_KEYS = {
  1: "seerrRequest",
  2: "seerrRequested",
  3: "seerrProcessing",
  4: "seerrPartially",
  5: "seerrAvailable",
};
// Brand icons are bundled under assets/ and served by the brand-icon route, so
// the asset proxy only needs raster media hosts. Never add a general-purpose
// CDN here: anything this route returns is served from the degoog origin.
const ASSET_PROXY_HOSTS = new Set([
  "image.tmdb.org",
  "i.ytimg.com",
  "img.youtube.com",
]);
// Raster types only. SVG (and anything else that can carry script) is refused
// even from allowed hosts, since the response is same-origin with degoog.
const ASSET_PROXY_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);

// ── URL Patterns ──────────────────────────────────────────────────────────────
const TMDB_PATTERN = /themoviedb\.org\/(movie|tv|person)\/(\d+)/;
const IMDB_TITLE_PATTERN = /imdb\.com\/title\/(tt\d+)/;
const IMDB_NAME_PATTERN = /imdb\.com\/name\/(nm\d+)/;
const ALLOCINE_FILM_PATTERN =
  /allocine\.fr\/film\/fichefilm[^?]*\?.*?cfilm=(\d+)|allocine\.fr\/film\/fichefilm_gen_cfilm=(\d+)/;
const ALLOCINE_SERIES_PATTERN =
  /allocine\.fr\/series\/ficheserie[^?]*\?.*?cserie=(\d+)|allocine\.fr\/series\/ficheserie_gen_cserie=(\d+)/;
const ALLOCINE_PERSON_PATTERN = /allocine\.fr\/personne\//;

// ── Natural Language Activation ───────────────────────────────────────────────
// Media-intent keywords boost confidence when the query also looks like a title.
// The French forms cover AlloCiné-style searches ("le bureau des légendes
// série"). Letter lookarounds replace \b, which ends a word at an accent.
const MEDIA_KEYWORDS =
  /(?<![\p{L}\p{N}_])(movies?|films?|series|séries?|cast|actors?|actress(?:es)?|directors?|seasons?|saisons?|[eé]pisodes?|trailers?|bandes?[-\s]annonces?|anime|tv\s+(?:shows?|series)|imdb|tmdb|screenplay|box\s?office|filmography|remake|sequels?|prequels?|dubbed|subbed|soundtrack)(?![\p{L}\p{N}_])/iu;
// Words that read as media intent only next to one of the keywords above
// ("watch dune movie"); alone they are everyday words ("dog show", "apple
// watch", "product review", "smart tv").
const WEAK_MEDIA_KEYWORDS =
  /\b(shows?|watch|reviews?|ratings?|streaming|tv|netflix|hulu|manga|ost)\b/i;
const MEDIA_KEYWORDS_ALL = new RegExp(MEDIA_KEYWORDS.source, "giu");
const WEAK_MEDIA_KEYWORDS_ALL = new RegExp(WEAK_MEDIA_KEYWORDS.source, "gi");

// Natural query of the form "<title> cast" → treat as a cast lookup for <title>.
const CAST_PATTERN = /^(.+?)\s+cast\s*$/i;

// Queries that clearly aren't about a movie/TV/person. Short-circuit early.
const NON_MEDIA_PATTERN =
  /^(how\s|what\s(is|are|does|do)\s(a|an|the)?\s?(best\s)?(way|method|difference|meaning|purpose|reason)|why\s|where\s(can|do|is)|when\s(did|does|is|was)|can\si|should\si|how\sto|define\s|weather|recipe|price\sof|buy\s|download\s|install\s|code\s|error\s|fix\s|debug\s|www\.|https?:)/i;
const OTHER_PLUGIN_QUERY_PATTERN =
  /^(?:!|about(?::|%3a)|atomic\s+number\b|book\b|days?\s+(?:since|until)|element\s+\w+\b|flip\s+(?:a\s+)?coin\b|heads\s+or\s+tails\b|hello\s+world\b|metronome\b|periodic\s+table\b|play\s+(?:minesweeper|snake|tic[\s-]?tac[\s-]?toe)\b|random\s+number\b|study\b|time\s+(?:at|for|in)\b|translate\b|what(?:'s|s|\s+is)?\s+(?:the\s+)?time\b|yes\s+or\s+no\b)|^(?:minesweeper|tic[\s-]?tac[\s-]?toe)\s*[?!.,;:]*$|^(?:black|blue|gold|green|orange|pink|purple|red|silver|white|yellow)\s*[?!.,;:]*$|\b(?:discography|doi|isbn|research\s+paper|academic\s+paper|score|standings|weather|forecast|temperature)\b|\b(?:albums?|books?|novels?|songs?|tracks?)\s*[?!.,;:]*$|\b(?:clock|time|time\s*zone|timezone)\s*[?!.,;:]*$|^-?\d[\d\s.,]*\s*(?:%|percent\b)|^-?\d[\d\s.,]*\s*\S+\s+(?:in|into|to|=)\s+\S+/i;

// "plaster cast" and "manic episode" use a film word for something else, and what is left of them
// ("Plaster", "Manic") happens to be a title.
const OTHER_MEANING_PATTERN =
  /\b(?:(?:plaster|arm|leg|foot|wrist|ankle|walking|sand|die)\s+cast|cast\s+iron|(?:manic|psychotic|depressive|hypomanic|bipolar)\s+episodes?|(?:flu|fire|hurricane|tornado|hunting|fishing|deer|allergy|tax|rainy|mating|holiday|baseball|football|basketball|hockey)\s+season|(?:world|taylor|fourier|time|harmonic|geometric|bmw|xbox|web)\s+series|(?:travel|horse|utility|cargo|boat|camper|dump|flatbed|tractor|semi|stock)\s+trailers?|(?:creative|funeral|executive|managing|medical|athletic|art)\s+directors?|(?:window|plastic|cling|camera|stretch)\s+films?)\b/i;

const _hasMediaIntent = (query) => {
  const rest = String(query).replace(OTHER_MEANING_PATTERN, " ");
  return MEDIA_KEYWORDS.test(rest) || CAST_PATTERN.test(rest);
};
const _isClearlyNonMediaQuery = (query) =>
  !_hasMediaIntent(query) &&
  (NON_MEDIA_PATTERN.test(query) || OTHER_PLUGIN_QUERY_PATTERN.test(query));
// Bangs, addresses and bare colors are never meant as a title.
const NEVER_A_TITLE_PATTERN =
  /^(?:!|about(?::|%3a)|https?:|www\.)|^(?:black|blue|gold|green|orange|pink|purple|red|silver|white|yellow)\s*[?!.,;:]*$/i;

const YEAR_WORD = /^(?:18|19|20)\d{2}$/;

// Lower-case words with accents, apostrophes and punctuation folded away, so
// "alien romulus" matches "Alien: Romulus" and "oceans eleven" "Ocean's Eleven".
const _titleWords = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['\u2019`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

// Similarity between user query and a candidate title (0..1), on whole words.
const _titleSimilarity = (query, title) => {
  const qWords = _titleWords(query);
  const tWords = _titleWords(title);
  if (!qWords.length || !tWords.length) return 0;
  if (qWords.join(" ") === tWords.join(" ")) return 1;
  // "汤姆汉克斯" is typed without the dot of "汤姆·汉克斯".
  if (/^\p{Script=Han}+$/u.test(qWords.join("")) && qWords.join("") === tWords.join("")) return 1;
  // A whole-word prefix only counts when the leftover words are a release year
  // ("inception 2010") or the shorter side still covers most of the longer
  // one ("the truman" ~ "The Truman Show"); "apple" is not "Apple Cider Vinegar".
  const [shorter, longer] =
    qWords.length <= tWords.length ? [qWords, tWords] : [tWords, qWords];
  if (shorter.every((word, i) => longer[i] === word)) {
    const rest = longer.slice(shorter.length);
    if (rest.every((word) => YEAR_WORD.test(word))) return 0.9;
    if (shorter.length >= 2 && shorter.length / longer.length >= 2 / 3) return 0.9;
  }
  const matches = qWords.filter((w) => tWords.includes(w)).length;
  return matches / Math.max(qWords.length, tWords.length);
};

// Confidence gate so we don't show random stuff for ambiguous queries.
// `terms` is one search term or several spellings of it; the best one counts.
// A search for a list ("time travel movies") only gets a title or person it names in full.
const _isConfidentMatch = (terms, result, mediaIntent, isList = false) => {
  if (!result) return false;
  // The original title counts too: with a TMDB language override, "le bureau
  // des légendes" comes back titled "The Bureau".
  const titles = [result.title || result.name, result.original_title || result.original_name, ...(result.other_names || [])].filter(Boolean);
  const sim = Math.max(
    0,
    ...(Array.isArray(terms) ? terms : [terms]).flatMap((term) =>
      titles.map((title) => _titleSimilarity(term, title)),
    ),
  );
  const pop = Number(result.popularity) || 0;
  const votes = Number(result.vote_count) || 0;

  if (isList && sim < 1) return false;
  if (sim >= 1 && pop >= 5) return true;
  if (sim >= 0.9 && pop >= 15) return true;
  if (sim >= 0.7 && pop >= 40) return true;
  // Media intent relaxes the popularity bar but never drops it: an exact title
  // still needs some audience, and a partial one a real one.
  if (mediaIntent && sim >= 1 && (pop >= 1 || votes >= 10)) return true;
  if (mediaIntent && sim >= 0.9 && (pop >= 5 || votes >= 50)) return true;
  if (mediaIntent && sim >= 0.7 && pop >= 10) return true;
  return false;
};

const _collapseSpaces = (value) => value.replace(/\s{2,}/g, " ").trim();

// Every media keyword is removed ("watch dune movie" → "dune").
const _stripMediaKeywords = (query) =>
  _collapseSpaces(
    query
      .replace(MEDIA_KEYWORDS_ALL, " ")
      .replace(WEAK_MEDIA_KEYWORDS_ALL, " "),
  );

// Only the strong keywords are removed, keeping titles that contain a weak one
// ("the truman show movie" → "the truman show").
const _stripStrongMediaKeywords = (query) =>
  _collapseSpaces(query.replace(MEDIA_KEYWORDS_ALL, " "));

// "tom hanks movies" is about that person and "star wars movies" about that film; the plural otherwise
// asks for a list no single title answers.
const LIST_PATTERN = /\b(?:movies|films|shows|trailers|actors|actresses|directors)\b/i;
const NO_TITLE_WORDS = new Set(
  "new best good great free latest recent upcoming popular worst nouveaux nouvelles meilleurs meilleures".split(" "),
);
const NO_TITLE_LIST_WORDS = new Set(
  ("a about all and at for from in me my near now of on out playing right the this to today tonight top watch with " +
    "action adult animated animation black christmas classic comedy crime disaster drama family fantasy foreign " +
    "funny holiday horror indie kids kung fu martial arts musical mystery old romance romantic sad " +
    "scary short silent spy sports superhero teen thriller time travel vampire war western zombie").split(" "),
);

// Nothing in "soundtrack", "new movies" or "100 best movies" names a title.
const _namesNoTitle = (query) => {
  const isList = LIST_PATTERN.test(query);
  return _titleWords(_stripMediaKeywords(query)).every(
    (word) => NO_TITLE_WORDS.has(word) || (isList && (NO_TITLE_LIST_WORDS.has(word) || /^\d+$/.test(word))),
  );
};

const _parseQuery = (query) => {
  const q = (query || "").trim();
  const castMatch = q.match(CAST_PATTERN);
  if (castMatch) return { intent: "cast", term: castMatch[1].trim() };
  return { intent: "search", term: q };
};

// ── Utilities ─────────────────────────────────────────────────────────────────

// Generous soft timeout for external service calls (Jellyfin, Seerr, OMDb).
// Resolves with `fallback` instead of rejecting, so Promise.all never blows up
// and the TMDB card still renders even when an external service is unreachable.
const EXTERNAL_TIMEOUT_MS = 2500;
const TMDB_TIMEOUT_MS = 5000;
export const _withTimeout = async (
  task,
  ms = EXTERNAL_TIMEOUT_MS,
  label = "external call",
  fallback = null,
) => {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException(`${label} timed out`, "TimeoutError"));
  }, ms);
  try {
    return await task(controller.signal);
  } catch (error) {
    if (!timedOut) throw error;
    console.warn(`[tmdb] ${label} timed out after ${ms}ms — skipping`);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
};
const _esc = (s) => {
  if (typeof s !== "string") return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const _ctx = (ctx) => ctx || pluginRuntimeContext || null;

const _normalizeBaseUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
};

/** Accept a trailer site's base URL, without credentials or URL parameters. */
const _normalizeYoutubeBaseUrl = (value) => {
  const normalized = _normalizeBaseUrl(value);
  if (!normalized) return "https://www.youtube.com";
  const parsed = new URL(normalized);
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return "https://www.youtube.com";
  }
  return normalized;
};

const _fetchFor = (ctx) => {
  if (typeof ctx?.fetch === "function") {
    return (...args) => ctx.fetch(...args);
  }
  if (typeof pluginRuntimeContext?.fetch === "function") {
    return (...args) => pluginRuntimeContext.fetch(...args);
  }
  return fetch;
};

const _setPluginRouteBase = (ctx) => {
  if (ctx?.apiBase) {
    pluginRouteBase = ctx.apiBase;
  } else if (typeof ctx?.routeUrl === "function") {
    pluginRouteBase = ctx.routeUrl();
  } else {
    const dir = typeof ctx?.dir === "string" ? ctx.dir : "";
    const folder = dir.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop();
    const prefix = ["", "api", "plugin"].join("/");
    pluginRouteBase = folder ? `${prefix}/${encodeURIComponent(folder)}` : `${prefix}/tmdb`;
  }
};

const _encodeAssetUrl = (url) =>
  Buffer.from(String(url), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

const _decodeAssetUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "";
  }
};

const _isConfiguredJellyfinAsset = (url) => {
  try {
    const parsed = new URL(url);
    if (jellyfinUrl && parsed.origin === new URL(jellyfinUrl).origin) return true;
    if (jellyfinExternalUrl && parsed.origin === new URL(jellyfinExternalUrl).origin) return true;
  } catch {
    // Ignore invalid url or missing jellyfinUrl/jellyfinExternalUrl
  }
  return false;
};

const _normalizeAssetUrl = (url) => {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === "https:";
    const isJellyfin = _isConfiguredJellyfinAsset(parsed.toString());
    if (!isHttps && !(isJellyfin && parsed.protocol === "http:")) return "";
    if (ASSET_PROXY_HOSTS.has(parsed.hostname) || isJellyfin) {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
};

const _localAssetProxyUrl = (url) =>
  `${basePath()}${pluginRouteBase}/asset?u=${encodeURIComponent(_encodeAssetUrl(url))}`;

const _proxiedAssetUrl = (url, ctx) => {
  if (url?.startsWith(LOCAL_BRAND_ICON_PREFIX)) {
    const name = url.slice(LOCAL_BRAND_ICON_PREFIX.length);
    return localBrandIcons.has(name)
      ? `${basePath()}${pluginRouteBase}/brand-icon?name=${encodeURIComponent(name)}`
      : "";
  }
  const clean = _normalizeAssetUrl(url);
  if (!clean) return "";
  const signerCtx =
    typeof ctx?.signProxyUrl === "function" ? ctx : pluginRuntimeContext;
  if (typeof signerCtx?.signProxyUrl === "function") {
    try {
      const signed = signerCtx.signProxyUrl(clean);
      if (typeof signed === "string" && signed.trim()) return signed;
    } catch {
      // Fall through to the plugin-local proxy route.
    }
  }
  return _localAssetProxyUrl(clean);
};

const _imgUrl = (path, size, ctx) => {
  if (!path || typeof path !== "string") return "";
  const p = path.trim();
  if (!p) return "";
  return _proxiedAssetUrl(
    `${IMAGE_BASE}/${size}${p.startsWith("/") ? p : "/" + p}`,
    ctx,
  );
};

// Use callback replacement to avoid issues with $ in content (lyrics-style)
const _render = (data) => {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key] ?? "");
};

const _formatRuntime = (mins, ctx) => {
  if (!mins) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return text(h > 0 ? "runtimeHoursMinutes" : "runtimeMinutes", ctx, { hours: h, minutes: m });
};

/** TMDB `YYYY-MM-DD` → e.g. Sep 19, 2016 */
const _formatMediumDate = (iso, context) => {
  if (!iso || typeof iso !== "string") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (Number.isNaN(dt.getTime())) return "";
  const lang = _localeTag(context);
  return dt.toLocaleDateString(lang, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/** One-line facts for the rail: episodes · total runtime · air-date span (server + client). */
const _seasonFactsLine = (facts, ctx) => {
  if (!facts || typeof facts !== "object") return "";
  const ep =
    facts.episodeCount > 0
      ? `${facts.episodeCount} ${text(facts.episodeCount === 1 ? "episode" : "episodes", ctx)}`
      : "";
  const rt =
    typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
  const dr = typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
  return [dr, rt, ep].filter(Boolean).join(" \u00B7 ");
};

/** Bidi-safe markup: DOM order date → runtime → episodes (same as on-screen order in LTR). */
const _seasonFactsHtml = (facts, context) => {
  if (!facts || typeof facts !== "object") return "";
  const ep =
    facts.episodeCount > 0
      ? `${facts.episodeCount} ${facts.episodeCount !== 1 ? t("episodes", context) : t("episode", context)}`
      : "";
  const rt =
    typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
  const dr = typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
  const seg = (t) =>
    `<span class="tmdb-season-facts__seg" dir="ltr">${_esc(t)}</span>`;
  const parts = [];
  if (dr) parts.push(seg(dr));
  if (rt) parts.push(seg(rt));
  if (ep) parts.push(seg(ep));
  if (parts.length === 0) {
    return `<span class="tmdb-season-facts__seg" dir="ltr">\u2014</span>`;
  }
  return parts.join(
    `<span class="tmdb-season-facts__sep" aria-hidden="true">\u00B7</span>`,
  );
};

const _seasonFactsFromTvSeasonSummary = (season, context) => {
  const episodeCount = Number(season?.episode_count) || 0;
  const air =
    typeof season?.air_date === "string" ? season.air_date.trim() : "";
  const dateRange = air ? _formatMediumDate(air, context) : "";
  return {
    episodeCount,
    dateRange,
    runtimeTotal: "",
  };
};

const _seasonFactsFromSeasonApi = (seasonData, ctx) => {
  const episodes = Array.isArray(seasonData?.episodes)
    ? seasonData.episodes
    : [];
  const episodeCount =
    episodes.length > 0
      ? episodes.length
      : Number(seasonData?.episode_count) || 0;
  const dates = episodes
    .map((e) => (e.air_date || "").trim())
    .filter(Boolean)
    .sort();
  let dateRange = "";
  if (dates.length > 0) {
    const first = _formatMediumDate(dates[0], ctx);
    const last = _formatMediumDate(dates[dates.length - 1], ctx);
    dateRange =
      first && last && dates[0] !== dates[dates.length - 1]
        ? `${first} \u2013 ${last}`
        : first || last;
  } else {
    const air =
      typeof seasonData?.air_date === "string"
        ? seasonData.air_date.trim()
        : "";
    dateRange = air ? _formatMediumDate(air, ctx) : "";
  }
  let runtimeSum = 0;
  for (const ep of episodes) {
    const r = ep.runtime;
    if (typeof r === "number" && r > 0) runtimeSum += r;
  }
  const runtimeTotal = runtimeSum > 0 ? _formatRuntime(runtimeSum, ctx) : "";
  return {
    episodeCount,
    dateRange,
    runtimeTotal,
  };
};

const _ratingStr = (vote) => {
  if (!vote) return "";
  return `${Math.round(vote * 10) / 10}\u202F/\u202F10`;
};

// ── TMDB API ──────────────────────────────────────────────────────────────────
const _tmdb = async (path, ctx, language = contentLanguage(ctx)) => {
  const cacheKey = `tmdb:${path}:${language}`;
  const cached = await cacheGet(tmdbCache, cacheKey);
  if (cached) return cached;

  const base = "https://api.themoviedb.org/3";
  const sep = path.includes("?") ? "&" : "?";
  const url = `${base}/${path}${sep}api_key=${encodeURIComponent(tmdbApiKey)}&language=${encodeURIComponent(language)}`;
  const fetchFn = _fetchFor(ctx);
  // The address holds the key, so only the path is logged.
  const failed = (why) => console.warn(`[tmdb] TMDB did not answer ${path.split("?")[0]}: ${why}`);
  let data;
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) });
    if (!res.ok) {
      if (res.status !== 404) failed(res.status === 401 ? "the API key was refused" : `HTTP ${res.status}`);
      return null;
    }
    data = await res.json();
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${TMDB_TIMEOUT_MS / 1000} s` : error?.message || error);
    return null;
  }
  // TMDB can return empty translated text; fill only missing descriptive fields.
  if (data && !language.toLowerCase().startsWith("en") && /^(movie|tv|person)\/\d+(?:\/season\/\d+)?$/.test(path)) {
    const fields = path.startsWith("person/") ? ["biography"] : ["overview", "tagline"];
    const missing = fields.filter(key => !data[key]?.trim());
    const missingEpisodes = data.episodes?.some(ep => !ep.overview?.trim());
    if (missing.length || missingEpisodes) {
      try {
        const fallback = await _tmdb(path, ctx, "en-US");
        for (const key of missing) if (fallback?.[key]) data[key] = fallback[key];
        for (const episode of data.episodes || []) {
          const original = fallback?.episodes?.find(ep => ep.id === episode.id);
          if (!episode.overview?.trim() && original?.overview) episode.overview = original.overview;
        }
      } catch { /* Localized content is still useful when fallback is unavailable. */ }
    }
  }
  if (data) {
    const ttl = path.includes("search/") ? CACHE_TTL_1H : CACHE_TTL_24H;
    await cacheSet(tmdbCache, cacheKey, data, ttl);
  }
  return data;
};

// OMDb (Open Movie Database) — optional; IMDb + Rotten Tomatoes (movies) via TMDB IMDb id.
const _omdbFetch = async (query, ctx, signal) => {
  if (!omdbApiKey) return null;
  const cacheKey = `omdb:${query.i || ""}:${query.t || ""}:${query.y || ""}:${query.type || ""}`;
  const cached = await cacheGet(tmdbCache, cacheKey);
  if (cached) return cached;

  try {
    const fetchFn = _fetchFor(ctx);
    const u = new URL("https://www.omdbapi.com/");
    u.searchParams.set("apikey", omdbApiKey);
    u.searchParams.set("r", "json");
    if (query.i) {
      u.searchParams.set("i", String(query.i));
    } else if (query.t) {
      u.searchParams.set("t", String(query.t));
      if (query.y) u.searchParams.set("y", String(query.y));
      if (query.type) u.searchParams.set("type", String(query.type));
    } else {
      return null;
    }
    const res = await fetchFn(u.toString(), { signal });
    if (!res.ok) {
      console.warn(`[tmdb] OMDb fetch failed: HTTP ${res.status} for ${query.i || query.t}`);
      return null;
    }
    const json = await res.json();
    if (!json || json.Response === "False") return null;

    await cacheSet(tmdbCache, cacheKey, json, CACHE_TTL_24H);
    return json;
  } catch (err) {
    console.warn(`[tmdb] OMDb fetch error for ${query.i || query.t}:`, err?.message || err);
    return null;
  }
};

const _rottenTomatoesSearchHref = (data) => {
  const title = (data?.Title || "").trim();
  if (!title) return null;
  const year = (data?.Year || "").trim();
  const query = year && year !== "N/A" ? `${title} ${year}` : title;
  return `https://www.rottentomatoes.com/search?search=${encodeURIComponent(query)}`;
};

const _parseOmdbRatings = (data) => {
  if (!data || !Array.isArray(data.Ratings)) return null;
  let imdb = null;
  let rottenTomatoes = null;
  for (const r of data.Ratings) {
    if (r.Source === "Internet Movie Database") imdb = r.Value || null;
    if (r.Source === "Rotten Tomatoes") rottenTomatoes = r.Value || null;
  }
  if (!imdb && !rottenTomatoes) return null;
  return {
    imdb,
    rottenTomatoes,
    rottenTomatoesHref: rottenTomatoes ? _rottenTomatoesSearchHref(data) : null,
    imdbId: data.imdbID || null,
  };
};

const _loadOmdbRatings = async (details, ext, mediaType, ctx, signal) => {
  if (!omdbApiKey) return null;

  let raw = null;
  if (ext?.imdb_id) {
    raw = await _omdbFetch({ i: ext.imdb_id }, ctx, signal);
  }

  if (!raw && mediaType === "movie") {
    const title = details.title || details.original_title;
    const year = (details.release_date || "").slice(0, 4);
    if (title) {
      raw = await _omdbFetch({ t: title, y: year, type: "movie" }, ctx, signal);
    }
  }

  if (!raw && mediaType === "tv") {
    const title = details.name || details.original_name;
    const year = (details.first_air_date || "").slice(0, 4);
    if (title) {
      raw = await _omdbFetch({ t: title, y: year, type: "series" }, ctx, signal);
    }
  }

  return _parseOmdbRatings(raw);
};

// ── URL Detection ─────────────────────────────────────────────────────────────
const _detectFromResults = (results) => {
  if (!Array.isArray(results)) return null;
  const topResults = results.slice(0, 10);
  let allocinePerson = false;

  // The first supported link in result order wins: a TMDB link at #10 must not
  // override the IMDb page the engines ranked #1.
  for (const r of topResults) {
    const url = typeof r?.url === "string" ? r.url : "";

    const tmdbMatch = url.match(TMDB_PATTERN);
    if (tmdbMatch) {
      return { source: "tmdb", type: tmdbMatch[1], id: tmdbMatch[2] };
    }
    const imdbTitle = url.match(IMDB_TITLE_PATTERN);
    if (imdbTitle) return { source: "imdb_title", imdbId: imdbTitle[1] };
    const imdbName = url.match(IMDB_NAME_PATTERN);
    if (imdbName) return { source: "imdb_name", imdbId: imdbName[1] };
    const allocineFilm = url.match(ALLOCINE_FILM_PATTERN);
    if (allocineFilm) {
      return {
        source: "allocine_film",
        allocineId: allocineFilm[1] || allocineFilm[2],
      };
    }
    const allocineSeries = url.match(ALLOCINE_SERIES_PATTERN);
    if (allocineSeries) {
      return {
        source: "allocine_series",
        allocineId: allocineSeries[1] || allocineSeries[2],
      };
    }
    if (ALLOCINE_PERSON_PATTERN.test(url)) allocinePerson = true;
  }

  // An Allocine person page carries no id, so it only falls back to a search.
  if (allocinePerson) return { source: "allocine_person" };

  return null;
};

// "green book", "about time" and "how i met your mother" read like a search for a book, the clock or
// advice. They are a title when a film site's page with exactly that name is among the first results.
const TITLE_PAGE_PATTERNS = [TMDB_PATTERN, IMDB_TITLE_PATTERN, ALLOCINE_FILM_PATTERN, ALLOCINE_SERIES_PATTERN];
const _titleKey = (value) => _titleWords(value).join(" ").replace(/^(?:the|an?) (?=.)/, "");
const _isTitlePage = (url) => TITLE_PAGE_PATTERNS.some((pattern) => pattern.test(url));
const _findPageNamed = (query, results, isPage = _isTitlePage) => {
  const wanted = _titleKey(query);
  if (!wanted || !Array.isArray(results)) return null;
  return results.slice(0, 5).find(
    (result) =>
      isPage(result?.url || "") &&
      // "Green Book (2018) - IMDb", "Green Book (2018) ⭐ 8.2 | Biography"
      _titleKey(String(result.title || "").split(/\s*[(|⭐]|\s[-–—]\s/u)[0]) === wanted,
  ) || null;
};

// ── Entity Resolution ─────────────────────────────────────────────────────────
const _resolveEntity = async (detected, query, ctx) => {
  try {
    // Direct TMDB URL
    if (detected.source === "tmdb") {
      return { type: detected.type, id: parseInt(detected.id, 10) };
    }

    // IMDB title → find movie or TV
    if (detected.source === "imdb_title") {
      const data = await _tmdb(
        `find/${encodeURIComponent(detected.imdbId)}?external_source=imdb_id`,
        ctx,
      );
      const movie = (data?.movie_results || [])[0];
      const tv = (data?.tv_results || [])[0];
      const result = movie || tv;
      if (!result) return null;
      return { type: movie ? "movie" : "tv", id: result.id };
    }

    // IMDB name → find person
    if (detected.source === "imdb_name") {
      const data = await _tmdb(
        `find/${encodeURIComponent(detected.imdbId)}?external_source=imdb_id`,
        ctx,
      );
      const person = (data?.person_results || [])[0];
      if (!person) return null;
      return { type: "person", id: person.id };
    }

    // Allocine film — try allocine_id lookup, then fall back to query search
    if (detected.source === "allocine_film") {
      if (detected.allocineId) {
        const data = await _tmdb(
          `find/${encodeURIComponent(detected.allocineId)}?external_source=allocine_id`,
          ctx,
        );
        const movie = (data?.movie_results || [])[0];
        const tv = (data?.tv_results || [])[0];
        const result = movie || tv;
        if (result) return { type: movie ? "movie" : "tv", id: result.id };
      }
      // Fallback to query search
      const multi = await _tmdb(
        `search/multi?query=${encodeURIComponent(query)}`,
        ctx,
      );
      const item = (multi?.results || []).find(
        (r) => r.media_type === "movie" || r.media_type === "tv",
      );
      if (!item) return null;
      return { type: item.media_type, id: item.id };
    }

    // Allocine series — same pattern
    if (detected.source === "allocine_series") {
      if (detected.allocineId) {
        const data = await _tmdb(
          `find/${encodeURIComponent(detected.allocineId)}?external_source=allocine_id`,
          ctx,
        );
        const tv = (data?.tv_results || [])[0];
        const movie = (data?.movie_results || [])[0];
        const result = tv || movie;
        if (result) return { type: tv ? "tv" : "movie", id: result.id };
      }
      const multi = await _tmdb(
        `search/multi?query=${encodeURIComponent(query)}`,
        ctx,
      );
      const item = (multi?.results || []).find(
        (r) => r.media_type === "tv" || r.media_type === "movie",
      );
      if (!item) return null;
      return { type: item.media_type, id: item.id };
    }

    // Allocine person page or generic fallback — query search
    const multi = await _tmdb(
      `search/multi?query=${encodeURIComponent(query)}`,
      ctx,
    );
    const results = multi?.results || [];
    const person = results.find((r) => r.media_type === "person");
    const media = results.find(
      (r) => r.media_type === "movie" || r.media_type === "tv",
    );
    const first = person || media;
    if (!first) return null;
    return { type: first.media_type, id: first.id };
  } catch {
    return null;
  }
};

// Fallback: resolve an entity directly from the natural-language query by
// querying TMDB's multi-search and applying a confidence gate.
const _resolveFromQuery = async (query, ctx) => {
  const { intent, term } = _parseQuery(query);
  if (!term || _namesNoTitle(query)) return null;

  const searchTerm = _stripMediaKeywords(term) || term;
  const matchTerms = [searchTerm, _stripStrongMediaKeywords(term)].filter(Boolean);
  const mediaIntent = _hasMediaIntent(query);
  const isList = LIST_PATTERN.test(query);
  const path = `search/multi?query=${encodeURIComponent(searchTerm)}`;

  // TMDB returns titles in the language it is asked for. People search in
  // the interface language, so when a TMDB language override differs, a miss
  // is retried there ("les dents de la mer" is only Jaws's French title).
  try {
    const found = _pickFromSearch(await _tmdb(path, ctx), intent, matchTerms, mediaIntent, isList);
    if (found) return found;
    const interfaceLanguage = _localeTag(ctx);
    if (interfaceLanguage.toLowerCase() === contentLanguage(ctx).toLowerCase()) return null;
    return _pickFromSearch(await _tmdb(path, ctx, interfaceLanguage), intent, matchTerms, mediaIntent, isList);
  } catch {
    return null;
  }
};

const _pickFromSearch = (multi, intent, matchTerms, mediaIntent, isList) => {
  try {
    const results = (multi?.results || []).filter(
      (r) =>
        r &&
        (r.media_type === "movie" ||
          r.media_type === "tv" ||
          r.media_type === "person"),
    );
    if (results.length === 0) return null;

    // "X cast" → prefer a movie/tv match for X.
    if (intent === "cast") {
      const item = results.find(
        (r) => r.media_type === "movie" || r.media_type === "tv",
      );
      if (item && _isConfidentMatch(matchTerms, item, true)) {
        return { type: item.media_type, id: item.id };
      }
    }

    // Person match (e.g. "emma stone").
    const person = results.find((r) => r.media_type === "person");
    if (person && _isConfidentMatch(matchTerms, person, mediaIntent, isList)) {
      return { type: "person", id: person.id };
    }

    // Movie / TV match (e.g. "la la land").
    const media = results.find(
      (r) => r.media_type === "movie" || r.media_type === "tv",
    );
    if (media && _isConfidentMatch(matchTerms, media, mediaIntent, isList)) {
      return { type: media.media_type, id: media.id };
    }

    return null;
  } catch {
    return null;
  }
};

// TMDB finds "der pate" and "том хэнкс" in any language, but answers with the name in the page's language only.
// Adds the names a film or series has in the search's own languages, and a person's in another script.
const _withOtherNames = async (item, langs, ctx) => {
  if (!item) return null;
  const { media_type: type, id } = item;
  const details = await _tmdb(type === "person" ? `person/${id}` : `${type}/${id}/translations`, ctx);
  const other_names = type === "person"
    ? (details?.also_known_as || []).filter((name) => !/\p{Script=Latin}/u.test(name))
    : (details?.translations || []).filter(({ iso_639_1 }) => langs.includes(iso_639_1)).map(({ data }) => data?.title || data?.name).filter(Boolean);
  return other_names.length ? { ...item, other_names } : null;
};

/** The entity a title or name stands for in one of `langs`. */
const _resolveTerm = async (asked, ctx) => {
  const { person, kind, isCast, langs = [asked.lang] } = asked;
  const intent = isCast ? "cast" : "search";
  for (const name of termCandidates(asked)) {
    const all = ((await _tmdb(`search/multi?query=${encodeURIComponent(name)}`, ctx))?.results || [])
      .filter((item) => (asked.how === "with" ? item?.media_type === "person" : item));
    const pick = (results) => _pickFromSearch({ results }, intent, [name], true, person);
    // "serie fargo" is the series before it is the film.
    const ofKind = kind ? all.filter((item) => item.media_type === kind) : [];
    const found = pick(ofKind) || pick(all);
    if (found) return found;
    const known = await Promise.all(
      [...new Set([all.find((item) => item.media_type === "person"), ofKind[0], all.find((item) => /^(?:movie|tv)$/.test(item.media_type))])]
        .map((item) => _withOtherNames(item, langs, ctx)),
    );
    const named = pick(known.filter(Boolean));
    if (named) return named;
    // TMDB found it in spite of a slip.
    const [first] = ofKind.length ? ofKind : all;
    if (first && Number(first.popularity) >= 5 && [first.title || first.name, first.original_title || first.original_name].some((title) => isSlip(name, title))) {
      return { type: first.media_type, id: first.id };
    }
  }
  return null;
};

// "filme a origem christopher nolan": the title alone counts when that person made it or plays in it.
const _resolveTitleAndName = async (asked, ctx) => {
  for (const [title, name] of titleAndName(asked.term, asked.lang)) {
    const found = await _resolveTerm({ ...asked, term: title }, ctx);
    if (!found || found.type === "person") continue;
    const credits = await _tmdb(`${found.type}/${found.id}/credits`, ctx);
    const people = [...(credits?.crew || []), ...(credits?.cast || [])];
    const wanted = _titleWords(name);
    if (people.some((one) => {
      const theirs = _titleWords(one.name);
      return wanted.length > 1 ? wanted.every((word) => theirs.includes(word)) : theirs.length > 1 && theirs.at(-1) === wanted[0];
    })) return found;
    if (!/\p{Script=Cyrillic}/u.test(name)) continue;
    for (const candidate of nameCandidates(name, asked.lang).slice(0, 2)) {
      const known = (await _tmdb(`search/person?query=${encodeURIComponent(candidate)}`, ctx))?.results || [];
      if (known.slice(0, 5).some(({ id }) => people.some((one) => one.id === id))) return found;
    }
  }
  return null;
};

// Several languages may read the same search ("serie dark"). The one that leaves the shortest title understood
// the most of it.
const _resolveFromReadings = async (asked, ctx) => {
  const terms = asked.map(mediaTerm).filter(Boolean).sort((a, b) => a.term.length - b.term.length);
  const distinct = terms.filter((one, index) => terms.findIndex(({ term }) => term === one.term) === index)
    .map((one) => ({ ...one, langs: terms.filter(({ term }) => term === one.term).map(({ lang }) => lang) }));
  for (const one of distinct.slice(0, 2)) {
    const found = await _resolveTerm(one, ctx);
    if (found) return found;
  }
  const title = terms.find(({ person }) => !person);
  return title ? _resolveTitleAndName(title, ctx) : null;
};

// ── Jellyfin ──────────────────────────────────────────────────────────────────
// Jellyfin's SearchTerm is fuzzy ("Dune" also returns "Dune: Part Two"), so a
// hit only counts when its TMDB provider id matches, or, for items without
// one, when the title and release year match exactly.
const _pickJellyfinItem = (items, { tmdbId, title, year }) => {
  const wantedId = String(tmdbId);
  const providerId = (item) => {
    const ids = item?.ProviderIds || {};
    const value = ids.Tmdb ?? ids.tmdb ?? ids.TMDB;
    return value == null || value === "" ? "" : String(value);
  };
  const byId = items.find((item) => providerId(item) === wantedId);
  if (byId) return byId;

  const wantedTitle = _titleWords(title).join(" ");
  const wantedYear = Number(year) || 0;
  if (!wantedTitle) return null;
  return (
    items.find((item) => {
      if (providerId(item)) return false;
      if (_titleWords(item?.Name).join(" ") !== wantedTitle) return false;
      const itemYear = Number(item?.ProductionYear) || 0;
      return !wantedYear || !itemYear || itemYear === wantedYear;
    }) || null
  );
};

const _jellyfinSearch = async ({ mediaType, tmdbId, title, year }, ctx, signal) => {
  const apiUrl = jellyfinUrl || jellyfinExternalUrl;
  if (!apiUrl || !jellyfinApiKey || !title || !tmdbId) return null;
  const itemType = mediaType === "tv" ? "Series" : "Movie";
  const cacheKey = `jellyfin:${mediaType}:${tmdbId}`;
  const cached = await cacheGet(tmdbCache, cacheKey);
  if (cached) return cached;

  try {
    const fetchFn = _fetchFor(ctx);
    const url =
      `${apiUrl}/Items` +
      `?SearchTerm=${encodeURIComponent(title)}` +
      `&Recursive=true&Limit=20&IncludeItemTypes=${itemType}&Fields=ProviderIds,ProductionYear`;
    const res = await fetchFn(url, {
      // Newer Jellyfin servers only accept the Authorization header; older
      // servers still read the token header, so both go out, as in degoog's
      // own Jellyfin plugin.
      headers: {
        Authorization: `MediaBrowser Token="${jellyfinApiKey}"`,
        "X-Emby-Token": jellyfinApiKey,
      },
      signal,
    });
    if (!res.ok) {
      console.warn(`[tmdb] Jellyfin search failed: HTTP ${res.status} for "${title}" at ${apiUrl}`);
      return null;
    }
    const data = await res.json();
    const items = Array.isArray(data?.Items) ? data.Items : [];
    const result = _pickJellyfinItem(items, { tmdbId, title, year });
    await cacheSet(tmdbCache, cacheKey, result, CACHE_TTL_15M);
    return result;
  } catch (err) {
    console.warn(`[tmdb] Jellyfin search error for "${title}" at ${apiUrl}:`, err?.message || err);
    return null;
  }
};

/** Jellyfin web UI URL for a library item (movies + TV). */
const _jellyfinHrefForItem = (item) => {
  if (!item?.Id) return "";
  const base = jellyfinExternalUrl || jellyfinUrl;
  if (!base) return "";
  return `${base}/web/index.html#!/details?id=${item.Id}`;
};

/** Fetch availability status and ratings from Seerr (Overseerr/Jellyseerr). */
const _seerrLookup = async (mediaType, tmdbId, ctx, signal) => {
  if (!seerrUrl || !seerrApiKey || !tmdbId) return null;
  const cacheKey = `seerr:${mediaType}:${tmdbId}`;
  const cached = await cacheGet(tmdbCache, cacheKey);
  if (cached) return cached;

  try {
    const fetchFn = _fetchFor(ctx);

    // 1) Fetch media status
    const statusUrl = `${seerrUrl}/api/v1/${mediaType}/${tmdbId}`;
    const statusRes = await fetchFn(statusUrl, {
      headers: { "X-Api-Key": seerrApiKey },
      signal,
    });

    let status = 1;
    if (statusRes.ok) {
      const statusData = await statusRes.json();
      const media = statusData?.mediaInfo || statusData?.media;
      if (media && typeof media.status === "number") {
        status = media.status;
      }
    } else {
      console.warn(`[tmdb] Seerr status fetch failed: HTTP ${statusRes.status} for ${mediaType}/${tmdbId} at ${seerrUrl}`);
    }

    // 2) Fetch ratings
    let ratings = null;
    const ratingsEndpoint = mediaType === "movie" ? "ratingscombined" : "ratings";
    const ratingsUrl = `${seerrUrl}/api/v1/${mediaType}/${tmdbId}/${ratingsEndpoint}`;
    const ratingsRes = await fetchFn(ratingsUrl, {
      headers: { "X-Api-Key": seerrApiKey },
      signal,
    });
    if (ratingsRes.ok) {
      ratings = await ratingsRes.json();
    }

    const rtCritic = ratings?.rt?.criticsScore || ratings?.rtCriticsScore || null;
    const rtAudience = ratings?.rt?.audienceScore || ratings?.rtAudienceScore || null;
    const rtUrl = ratings?.rt?.url || ratings?.rtUrl || null;
    const imdbRating = ratings?.imdb?.rating || ratings?.imdb?.score || ratings?.imdbRating || null;

    const result = {
      href: `${seerrUrl}/${mediaType}/${tmdbId}`,
      statusKey: SEERR_STATUS_KEYS[status] || "seerrRequest",
      rtCritic,
      rtAudience,
      rtUrl,
      imdbRating,
    };
    await cacheSet(tmdbCache, cacheKey, result, CACHE_TTL_15M);
    return result;
  } catch (err) {
    console.warn(`[tmdb] Seerr lookup error for ${mediaType}/${tmdbId} at ${seerrUrl}:`, err?.message || err);
    return null;
  }
};

/** Languages to ask TMDB for trailers in, best first: the viewer's, English,
 * then the film's own; "null" adds clips TMDB lists without a language. */
const _trailerLanguages = (ctx, originalLanguage) => [
  ...new Set(
    [String(contentLanguage(ctx) || "").split("-")[0], "en", originalLanguage]
      .map((code) => String(code || "").trim().toLowerCase())
      .filter((code) => /^[a-z]{2,3}$/.test(code)),
  ),
  "null",
];

/** Best YouTube clip for the hero card (TMDB `/videos` result item). A real
 * trailer or teaser always beats a clip; among those the viewer's language
 * wins, then English, then any other. */
const _pickTrailerVideo = (videos, languages = []) => {
  const list = Array.isArray(videos?.results) ? videos.results : [];
  if (!list.length) return null;
  const youtube = list.filter((v) => v && v.site === "YouTube" && v.key);
  if (!youtube.length) return null;
  const kind = (v) => {
    const type = String(v.type || "").toLowerCase();
    const name = String(v.name || "").toLowerCase();
    if (type === "trailer" && v.official) return 0;
    if (type === "trailer") return 1;
    if (type === "teaser") return 2;
    if (name.includes("trailer")) return 3;
    return 4;
  };
  const language = (v) => {
    const index = languages.indexOf(String(v.iso_639_1 || "").toLowerCase());
    return index < 0 ? languages.length : index;
  };
  const rank = (v) => [kind(v) === 4 ? 1 : 0, language(v), kind(v)];
  const compare = (a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
  };
  return [...youtube].sort(compare)[0];
};

const _youtubeKey = (key) => {
  const clean = String(key || "").trim();
  return /^[A-Za-z0-9_-]{6,}$/.test(clean) ? clean : "";
};

/** Trailer callout linking to YouTube or a configured compatible frontend. */
const _buildTrailerLink = (video, movieTitle, ctx) => {
  if (!video || !video.key) return "";
  const key = _youtubeKey(video.key);
  if (!key) return "";
  const fallbackTitle = String(movieTitle || t("trailer", ctx)).trim() || t("trailer", ctx);
  const clipName =
    String(video.name || "").trim() || `${fallbackTitle} ${t("trailer", ctx).toLowerCase()}`;
  const safeTitle = _esc(clipName);
  const href = _esc(
    `${youtubeBaseUrl}/watch?v=${encodeURIComponent(key)}`,
  );
  const thumb = _proxiedAssetUrl(
    `https://i.ytimg.com/vi/${key}/hqdefault.jpg`,
    ctx,
  );
  const thumbHtml = thumb
    ? `<img src="${_esc(thumb)}" alt="" loading="lazy" style="display:block;width:100%;height:100%;object-fit:cover;">`
    : `<span aria-hidden="true" style="font-size:2rem;line-height:1;">&#9658;</span>`;
  return (
    `<div class="tmdb-trailer tmdb-trailer--hero">` +
    `<a class="tmdb-trailer-frame tmdb-trailer-frame--hero tmdb-trailer-link" href="${href}" ` +
    `target="_blank" rel="noopener noreferrer" title="${safeTitle}" aria-label="${_esc(t("watchTrailer", ctx))}: ${safeTitle}" ` +
    `style="position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;color:var(--text-primary);text-decoration:none;background:var(--bg-light, rgba(255,255,255,0.04));">` +
    thumbHtml +
    `<span style="position:absolute;inset:auto 0 0 0;padding:0.65rem 0.8rem;background:linear-gradient(180deg, transparent, rgba(0,0,0,0.72));color:white;font-weight:700;">${_esc(t("watchTrailer", ctx))} &#8599;</span>` +
    `</a>` +
    `</div>`
  );
};

// Sits where a trailer would, so it shares the trailer's frame and sizing.
const _buildHeroBackdrop = (src, ctx) => {
  const clean = (src && String(src).trim()) || "";
  if (!clean) return "";
  return (
    `<div class="tmdb-trailer tmdb-hero-backdrop">` +
    `<img class="tmdb-trailer-frame" src="${_esc(clean)}" alt="" loading="lazy" ` +
    `data-tmdb-modal-src="${_esc(clean)}" data-tmdb-image-fallback="combo" ` +
    `role="button" tabindex="0" aria-label="${_esc(t("viewImage", ctx))}">` +
    `</div>`
  );
};

// ── HTML Builders ─────────────────────────────────────────────────────────────



const _buildImageCombo = (poster, bd1, bd2, ctx) => {
  const posterClean = (poster && String(poster).trim()) || "";
  const bdList = [bd1, bd2]
    .map((b) => (b && String(b).trim()) || "")
    .filter(Boolean);
  const imgs = posterClean ? [posterClean, ...bdList] : [...bdList];

  const imgHtml = (src, cls) => {
    if (!src || !String(src).trim()) return "";
    return (
      `<img src="${_esc(src)}" alt="" loading="lazy" ` +
      `class="tmdb-combo-img ${cls}" data-tmdb-modal-src="${_esc(src)}" ` +
      `data-tmdb-image-fallback="combo" role="button" tabindex="0" ` +
      `aria-label="${_esc(t("viewImage", ctx))}">`
    );
  };

  const wrapTile = (inner) =>
    inner ? `<div class="tmdb-combo-tile-wrap">${inner}</div>` : "";

  if (imgs.length === 0) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--empty">` +
      `<div class="tmdb-combo-placeholder"></div>` +
      `</div>`
    );
  }

  const n = imgs.length;

  if (n === 1) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--single" data-tmdb-img-count="1">` +
      imgHtml(imgs[0], "tmdb-combo-poster") +
      `</div>`
    );
  }

  if (n === 2) {
    const posterFirst = posterClean ? " tmdb-img-combo--poster-first" : "";
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--double${posterFirst}" data-tmdb-img-count="2">` +
      wrapTile(imgHtml(imgs[0], "tmdb-combo-poster")) +
      wrapTile(imgHtml(imgs[1], "tmdb-combo-backdrop")) +
      `</div>`
    );
  }

  if (n === 3 && posterClean) {
    const sideImgs = imgs
      .slice(1)
      .map((b) => wrapTile(imgHtml(b, "tmdb-combo-backdrop")))
      .join("");
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--triple tmdb-img-combo--poster-first" data-tmdb-img-count="3">` +
      `<div class="tmdb-img-main">${imgHtml(posterClean, "tmdb-combo-poster")}</div>` +
      `<div class="tmdb-img-side">${sideImgs}</div>` +
      `</div>`
    );
  }

  if (n === 3) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--triple tmdb-img-combo--triple-no-poster" data-tmdb-img-count="3">` +
      imgs
        .map((s, i) =>
          wrapTile(
            imgHtml(s, i === 0 ? "tmdb-combo-poster" : "tmdb-combo-backdrop"),
          ),
        )
        .join("") +
      `</div>`
    );
  }

  return (
    `<div class="tmdb-img-combo tmdb-img-combo--single" data-tmdb-img-count="1">` +
    imgHtml(imgs[0], "tmdb-combo-poster") +
    `</div>`
  );
};

const _formatCastCountLabel = (n, context) => `${n} ${n === 1 ? t("person", context) : t("people", context)}`;

const _buildCastStrip = (cast, ctx) => {
  if (!Array.isArray(cast) || cast.length === 0) return "";
  return cast
    .map((c) => {
      const name = _esc(c.name || "");
      const character = c.character ? _esc(c.character) : "";
      const photoUrl = _imgUrl(c.profile_path, "w185", ctx);
      const imgHtml = photoUrl
        ? `<img src="${_esc(photoUrl)}" alt="" loading="lazy" class="tmdb-cast-photo" data-tmdb-image-fallback="cast">`
        : "";
      const initial = _esc((c.name || "").trim().charAt(0).toUpperCase());
      const fallback = `<span class="tmdb-cast-initial"${imgHtml ? ' style="display:none"' : ""}>${initial}</span>`;
      // Clickable when we have a TMDB person id — script.js handles the nav.
      const clickable = typeof c.id === "number" && c.id > 0;
      const navAttrs = clickable
        ? ` data-tmdb-nav="person" data-tmdb-id="${c.id}" data-tmdb-name="${name}" role="button" tabindex="0"`
        : "";
      const cls = clickable
        ? "tmdb-cast-card tmdb-cast-card--clickable"
        : "tmdb-cast-card";
      return (
        `<div class="${cls}"${navAttrs}>` +
        `<div class="tmdb-cast-photo-wrap">${imgHtml}${fallback}</div>` +
        `<span class="tmdb-cast-name">${name}</span>` +
        (character ? `<span class="tmdb-cast-char">${character}</span>` : "") +
        `</div>`
      );
    })
    .join("");
};

/** Horizontal cast strip + overlay carousel arrows (see script.js + style.css). */
const _buildCastCarousel = (stripHtml, ctx, moreAttrs = "") => {
  if (!stripHtml) return "";
  return (
    `<div class="tmdb-cast-carousel"${moreAttrs}>` +
    `<button type="button" class="tmdb-cast-nav tmdb-cast-nav--prev" data-tmdb-cast-nav="prev" aria-label="${_esc(t("previousCast", ctx))}">` +
    `<span class="tmdb-cast-nav-icon" aria-hidden="true">\u2039</span>` +
    `</button>` +
    `<button type="button" class="tmdb-cast-nav tmdb-cast-nav--next" data-tmdb-cast-nav="next" aria-label="${_esc(t("nextCast", ctx))}">` +
    `<span class="tmdb-cast-nav-icon" aria-hidden="true">\u203A</span>` +
    `</button>` +
    `<div class="tmdb-cast-scroll"><div class="tmdb-cast-strip">${stripHtml}</div></div>` +
    `</div>`
  );
};

// A long-running show lists everyone who ever appeared, 800 people and more.
// Laying them all out takes phones seconds, so a panel starts with the first
// ones and card.js asks for the next batch as the strip is swiped.
const CAST_FIRST = 24;
const CAST_BATCH = 60;

/** Cast heading + horizontal carousel in a rounded panel. */
const _buildCastSection = (cast, ctx, source = null) => {
  const batched = source && cast.length > CAST_FIRST + 6;
  const castStrip = _buildCastStrip(batched ? cast.slice(0, CAST_FIRST) : cast, ctx);
  if (!castStrip) return "";
  const castCountLabel = _formatCastCountLabel(cast.length, ctx);
  return (
    `<div class="tmdb-section tmdb-section--cast">` +
    `<div class="tmdb-cast-panel">` +
    `<div class="tmdb-section-heading">${_esc(t("cast", ctx))}` +
    ` <span class="tmdb-section-count">${castCountLabel}</span>` +
    `</div>` +
    _buildCastCarousel(
      castStrip,
      ctx,
      batched
        ? ` data-tmdb-cast-type="${source.type}" data-tmdb-cast-id="${_esc(source.id)}" data-tmdb-cast-next="${CAST_FIRST}"`
        : "",
    ) +
    `</div>` +
    `</div>`
  );
};



// Renders the episode list for a season. Returned by the `season` route and
// injected into the right-column TV panel episodes slot.
// CSS grid: still | title/meta/synopsis; synopsis clamped (~2 lines) — full text on TMDB via card links.
const _renderEpisodes = (seasonData, tvId, ctx) => {
  const episodes = Array.isArray(seasonData?.episodes)
    ? seasonData.episodes
    : [];
  if (episodes.length === 0) {
    return `<p class="tmdb-episodes-empty">${_esc(t("noEpisodes", ctx))}</p>`;
  }
  const resolvedTvId =
    tvId != null && tvId !== "" ? tvId : seasonData?.show_id || "";
  const items = episodes
    .map((ep) => {
      const num = ep.episode_number;
      const seasonNum =
        ep.season_number != null ? ep.season_number : seasonData?.season_number;
      const name = _esc(
        ep.name || (num != null ? `${t("episode", ctx)} ${num}` : t("episode", ctx)),
      );
      const air = _formatMediumDate(ep.air_date, ctx) || ep.air_date || "";
      const runtime = ep.runtime ? _formatRuntime(ep.runtime, ctx) : "";
      const rating = ep.vote_average ? _ratingStr(ep.vote_average) : "";
      const stillUrl = _imgUrl(ep.still_path, "w300", ctx);
      const stillHtml = stillUrl
        ? `<img src="${_esc(stillUrl)}" alt="" loading="lazy" class="tmdb-episode-still">`
        : "";
      const overviewRaw = ep.overview ? String(ep.overview).trim() : "";
      const overviewEscaped = overviewRaw ? _esc(overviewRaw) : "";
      const overviewHtml = overviewEscaped
        ? `<p class="tmdb-episode-overview">${overviewEscaped}</p>`
        : "";
      const meta = [air, runtime, rating].filter(Boolean).join(" \u00B7 ");
      const numLabel = num != null ? `E${num}` : "";
      const canLink = resolvedTvId && seasonNum != null && num != null;
      const href = canLink
        ? _esc(
            `https://www.themoviedb.org/tv/${resolvedTvId}/season/${seasonNum}/episode/${num}`,
          )
        : "";
      const thumbOpen = canLink
        ? `<a href="${href}" target="_blank" rel="noopener" class="tmdb-episode-thumb tmdb-episode-thumb--link">`
        : `<div class="tmdb-episode-thumb">`;
      const thumbClose = canLink ? `</a>` : `</div>`;
      const headOpen = canLink
        ? `<a href="${href}" target="_blank" rel="noopener" class="tmdb-episode-head tmdb-episode-head--link">`
        : `<div class="tmdb-episode-head">`;
      const headClose = canLink ? `</a>` : `</div>`;
      return (
        `<div class="tmdb-episode${canLink ? " tmdb-episode--clickable" : ""}">` +
        `<div class="tmdb-episode-flow">` +
        thumbOpen +
        stillHtml +
        thumbClose +
        `<div class="tmdb-episode-copy">` +
        headOpen +
        `<div class="tmdb-episode-header">` +
        (numLabel
          ? `<span class="tmdb-episode-num">${_esc(numLabel)}</span>`
          : "") +
        `<span class="tmdb-episode-title">${name}</span>` +
        `</div>` +
        (meta ? `<div class="tmdb-episode-meta">${_esc(meta)}</div>` : "") +
        headClose +
        overviewHtml +
        `</div>` +
        `</div>` +
        `</div>`
      );
    })
    .join("");
  return `<div class="tmdb-episodes-list">${items}</div>`;
};

const _buildSeasonsRail = (details, ctx) => {
  const seasons = details?.seasons;
  if (!Array.isArray(seasons) || seasons.length === 0) return "";
  const relevant = seasons.filter((s) => s.season_number > 0);
  if (relevant.length === 0) return "";
  const firstSeason = relevant[0];
  const tabs = relevant
    .map((season, idx) => {
      const seasonNum = season.season_number;
      const label = _esc(season.name || `${t("season", ctx)} ${seasonNum}`);
      const epCount = season.episode_count || 0;
      const overviewRaw = String(season.overview || "")
        .replace(/\s+/g, " ")
        .trim();
      const overviewAttr = encodeURIComponent(overviewRaw);
      const airDateRaw = String(season.air_date || "").trim();
      return (
        `<button type="button" class="tmdb-season-tab${idx === 0 ? " is-active" : ""}" ` +
        `data-tmdb-season-tab data-tmdb-season-tv="${details.id}" ` +
        `data-tmdb-season-number="${seasonNum}" data-tmdb-season-overview-uri="${overviewAttr}" ` +
        `data-tmdb-season-episode-count="${epCount}" ` +
        `data-tmdb-season-air-date="${_esc(airDateRaw)}" ` +
        `aria-selected="${idx === 0 ? "true" : "false"}">` +
        `<span class="tmdb-season-tab-label">${label}</span>` +
        `</button>`
      );
    })
    .join("");
  const initialOverview = _esc(
    String(firstSeason.overview || "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const initialFactsObj = _seasonFactsFromTvSeasonSummary(firstSeason, ctx);
  const initialFactsLine = _seasonFactsLine(initialFactsObj, ctx);
  const initialFactsHtml = _seasonFactsHtml(initialFactsObj, ctx);
  const count = relevant.length;
  return (
    `<div class="tmdb-seasons-rail" data-tmdb-seasons-rail data-tmdb-season-tv="${details.id}">` +
    `<div class="tmdb-seasons-carousel">` +
    `<button type="button" class="tmdb-season-nav tmdb-season-nav--prev" data-tmdb-season-scroll="left" aria-label="${_esc(t("previousSeasons", ctx))}">` +
    `<span class="tmdb-season-nav-icon" aria-hidden="true">\u2039</span>` +
    `</button>` +
    `<button type="button" class="tmdb-season-nav tmdb-season-nav--next" data-tmdb-season-scroll="right" aria-label="${_esc(t("nextSeasons", ctx))}">` +
    `<span class="tmdb-season-nav-icon" aria-hidden="true">\u203A</span>` +
    `</button>` +
    `<div class="tmdb-seasons-scroll">` +
    `<div class="tmdb-seasons-strip" data-tmdb-seasons-strip role="tablist" aria-label="${_esc(t("seasonsEpisodes", ctx))}, ${count} ${count !== 1 ? t("seasons", ctx) : t("season", ctx)}">` +
    tabs +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div class="tmdb-season-detail">` +
    `<p class="tmdb-season-facts" data-tmdb-season-facts aria-label="${_esc(initialFactsLine || "\u2014")}">${initialFactsHtml}</p>` +
    `<p class="tmdb-season-overview${initialOverview ? "" : " tmdb-season-overview--empty"}" data-tmdb-season-overview>${initialOverview}</p>` +
    `<div class="tmdb-episodes" data-tmdb-episodes data-tmdb-season-tv="${details.id}" data-tmdb-season-active="${firstSeason.season_number}" aria-live="polite"></div>` +
    `</div>` +
    `</div>`
  );
};

const _buildFilmStrip = (items, ctx) => {
  if (!items || items.length === 0) return "";
  return items
    .slice(0, 24)
    .map((m) => {
      const title = _esc(m.title || m.name || "");
      const year = (m.release_date || m.first_air_date || "").slice(0, 4);
      const role = _esc(m.character || m.job || "");
      const rating =
        Number.isFinite(Number(m.vote_average)) && Number(m.vote_average) > 0
          ? Number(m.vote_average).toFixed(1)
          : "";
      const posterUrl = _imgUrl(m.poster_path, "w185", ctx);
      const posterHtml = posterUrl
        ? `<img src="${_esc(posterUrl)}" alt="" loading="lazy" class="tmdb-film-img">`
        : `<span class="tmdb-film-placeholder">${_esc((title || "?").charAt(0))}</span>`;
      const valid = Number.isSafeInteger(m.id) && m.id > 0 && ["movie", "tv"].includes(m.media_type);
      const nav = valid ? ` data-tmdb-nav="${m.media_type}" data-tmdb-id="${m.id}" data-tmdb-name="${title}"` : " disabled";
      return (
        `<button type="button"${nav} class="tmdb-film-card">` +
        `<div class="tmdb-film-poster">${posterHtml}</div>` +
        `<span class="tmdb-film-copy">` +
        `<span class="tmdb-film-title">${title}</span>` +
        (role ? `<span class="tmdb-film-role">${role}</span>` : "") +
        `<span class="tmdb-film-meta">` +
        (year ? `<span class="tmdb-film-year">${_esc(year)}</span>` : "") +
        (rating
          ? `<span class="tmdb-film-rating" aria-label="${_esc(text("outOfTen", ctx, { rating }))}"><span aria-hidden="true">&#9733;</span>${rating}</span>`
          : "") +
        `</span>` +
        `</span>` +
        `</button>`
      );
    })
    .join("");
};

const _buildFilmographySection = (label, items, ctx) => {
  if (!items || items.length === 0) return "";
  return (
    `<h4 class="tmdb-section-heading">${_esc(label)}</h4>` +
    `<div class="tmdb-filmography-scroll">` +
    `<div class="tmdb-filmography-strip">${_buildFilmStrip(items, ctx)}</div>` +
    `</div>`
  );
};

// ── Tab Wrapper ───────────────────────────────────────────────────────────────
const _wrapTabs = (tabs) => {
  if (tabs.length === 1) return tabs[0].panel;
  const tabButtons = tabs
    .map(
      (t, i) =>
        `<button type="button" role="tab" ` +
        `class="tmdb-tab-btn${i === 0 ? " tmdb-tab-btn--active" : ""}" ` +
        `data-tmdb-tab-index="${i}" aria-selected="${i === 0 ? "true" : "false"}">` +
        `${_esc(t.label)}</button>`,
    )
    .join("");
  const tabPanels = tabs
    .map(
      (t, i) =>
        `<div class="tmdb-tab-panel" role="tabpanel"${i !== 0 ? " hidden" : ""}>${t.panel}</div>`,
    )
    .join("");
  return `<div class="tmdb-tabs"><div class="tmdb-tab-bar" role="tablist">${tabButtons}</div>${tabPanels}</div>`;
};

export const testWrapTabs = _wrapTabs;

const _buildServiceChoices = (services, ctx) =>
  services
    .filter((service) => service?.href)
    .map((service) => ({
      id: service.id,
      name: service.name,
      href: service.href,
      icon: _proxiedAssetUrl(service.icon, ctx),
    }));

const _buildTitleButton = (titleHtml, titleText, services, ctx) => {
  const choices = _buildServiceChoices(services, ctx);
  const serializedChoices = _esc(JSON.stringify(choices));
  return (
    `<button type="button" class="tmdb-title-link" data-tmdb-service-picker ` +
    `data-tmdb-services="${serializedChoices}" ` +
    `data-tmdb-picker-title="${_esc(titleText)}" ` +
    `data-tmdb-picker-heading="${_esc(t("openWith", ctx))}" ` +
    `aria-haspopup="dialog" aria-label="${_esc(`${t("openTitle", ctx)} ${titleText}`)}">` +
    titleHtml +
    `<svg class="tmdb-title-picker-icon" viewBox="0 0 20 20" aria-hidden="true">` +
    `<path d="m7 5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>` +
    `</svg>` +
    `</button>`
  );
};

export const testBuildServiceChoices = _buildServiceChoices;

// ── Entity Renderers ──────────────────────────────────────────────────────────

const PERSON_FACT_ICONS = {
  department:
    '<path d="M7 3.75h10A2.25 2.25 0 0 1 19.25 6v10A2.25 2.25 0 0 1 17 18.25H7A2.25 2.25 0 0 1 4.75 16V6A2.25 2.25 0 0 1 7 3.75Zm2 0v14.5m6-14.5v14.5M4.75 9h14.5m-14.5 6h14.5"/>',
  birthday:
    '<path d="M7 3v3m10-3v3M4.75 8.25h14.5M6.5 5h11A1.75 1.75 0 0 1 19.25 6.75v11A1.75 1.75 0 0 1 17.5 19.5h-11a1.75 1.75 0 0 1-1.75-1.75v-11A1.75 1.75 0 0 1 6.5 5Z"/>',
  birthplace:
    '<path d="M12 20s6-5.25 6-11a6 6 0 1 0-12 0c0 5.75 6 11 6 11Zm0-8.25A2.75 2.75 0 1 0 12 6.25a2.75 2.75 0 0 0 0 5.5Z"/>',
  credits:
    '<path d="M7 4.75h10A2.25 2.25 0 0 1 19.25 7v10A2.25 2.25 0 0 1 17 19.25H7A2.25 2.25 0 0 1 4.75 17V7A2.25 2.25 0 0 1 7 4.75Zm2-2v4m6-4v4M8.25 11h7.5m-7.5 4h5"/>',
};

const _personFact = (icon, label, value) => {
  if (!value) return "";
  return (
    `<div class="tmdb-person-fact">` +
    `<svg class="tmdb-person-fact-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PERSON_FACT_ICONS[icon] || ""}</svg>` +
    `<span class="tmdb-person-fact-copy">` +
    `<span class="tmdb-person-fact-label">${_esc(label)}</span>` +
    `<strong class="tmdb-person-fact-value">${_esc(value)}</strong>` +
    `</span>` +
    `</div>`
  );
};

const _ageOnDate = (birthday, endDate = new Date()) => {
  const match = String(birthday || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match || Number.isNaN(endDate?.getTime?.())) return null;

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);
  const endYear = endDate.getUTCFullYear();
  const endMonth = endDate.getUTCMonth() + 1;
  const endDay = endDate.getUTCDate();
  let age = endYear - birthYear;
  if (endMonth < birthMonth || (endMonth === birthMonth && endDay < birthDay)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
};

const _dedupePersonCredits = (items, mediaType) => {
  const bestById = new Map();
  for (const item of items || []) {
    if (
      item?.media_type !== mediaType ||
      !item.id ||
      !(item.title || item.name)
    ) {
      continue;
    }
    const key = `${mediaType}:${item.id}`;
    const current = bestById.get(key);
    if (!current || Number(item.popularity || 0) > Number(current.popularity || 0)) {
      bestById.set(key, item);
    }
  }
  return [...bestById.values()].sort((a, b) => {
    const aDate = a.release_date || a.first_air_date || "";
    const bDate = b.release_date || b.first_air_date || "";
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return Number(b.popularity || 0) - Number(a.popularity || 0);
  });
};

const _renderPerson = (details, images, credits, imdbId, ctx) => {
  const name = _esc(details.name || "");
  const knownFor = departmentLabel(String(details.known_for_department || ""), ctx);
  const formattedBirthday = _formatMediumDate(details.birthday, ctx);
  const age = details.deathday ? null : _ageOnDate(details.birthday);
  const birthday = formattedBirthday && age != null
    ? `${formattedBirthday} (${text("age", ctx, { age })})`
    : formattedBirthday;
  const deathday = _formatMediumDate(details.deathday, ctx);
  const birthplace = String(details.place_of_birth || "");
  const profiles = (images?.profiles || [])
    .filter((img) => img?.file_path)
    .slice(0, 6);
  const primaryProfile = profiles[0] || null;
  const viewImageLabel = t("viewImage", ctx);
  const portraitSrc = primaryProfile
    ? _esc(_imgUrl(primaryProfile.file_path, "w500", ctx))
    : "";
  const portraitFullSrc = primaryProfile
    ? _esc(_imgUrl(primaryProfile.file_path, "original", ctx))
    : "";
  const portraitHtml = portraitSrc
    ? `<button type="button" class="tmdb-person-portrait-button" data-tmdb-modal-src="${portraitFullSrc}" aria-label="${_esc(`${viewImageLabel}: ${details.name || ""}`)}">` +
      `<img src="${portraitSrc}" alt="${name}" loading="lazy" class="tmdb-person-portrait-img" data-tmdb-image-fallback="person">` +
      `<span class="tmdb-person-photo-action" aria-hidden="true">` +
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4.75 7.5A2.75 2.75 0 0 1 7.5 4.75h9A2.75 2.75 0 0 1 19.25 7.5v9a2.75 2.75 0 0 1-2.75 2.75h-9a2.75 2.75 0 0 1-2.75-2.75v-9Z"/><path d="m6.5 16 3.25-3.25 2.25 2 2.25-2.25L17.5 16M15.75 9h.01"/></svg>` +
      `</span>` +
      `</button>`
    : `<div class="tmdb-person-portrait-placeholder" aria-hidden="true">${_esc((details.name || "?").trim().charAt(0).toUpperCase())}</div>`;

  const galleryHtml = profiles.length > 1
    ? (
        `<section class="tmdb-person-gallery" aria-label="${_esc(t("photos", ctx))}">` +
        `<h4 class="tmdb-person-section-heading">${_esc(t("photos", ctx))}</h4>` +
        `<div class="tmdb-person-gallery-strip">` +
        profiles
          .slice(1)
          .map((img, index) => {
            const src = _esc(_imgUrl(img.file_path, "w185", ctx));
            const fullSrc = _esc(_imgUrl(img.file_path, "original", ctx));
            return (
              `<button type="button" class="tmdb-person-gallery-item" data-tmdb-modal-src="${fullSrc}" aria-label="${_esc(`${viewImageLabel} ${index + 2}`)}">` +
              `<img src="${src}" alt="" loading="lazy" class="tmdb-person-gallery-img" data-tmdb-image-fallback="person">` +
              `</button>`
            );
          })
          .join("") +
        `</div>` +
        `</section>`
      )
    : "";

  const bio = typeof details.biography === "string" ? details.biography : "";
  const bioExcerpt =
    bio.length > 1200
      ? bio.slice(0, 1200).replace(/\s\S+$/, "") + "\u2026"
      : bio;
  const bioHtml = bioExcerpt
    ? (
        `<section class="tmdb-person-biography">` +
        `<h4 class="tmdb-person-section-heading">${_esc(t("biography", ctx))}</h4>` +
        `<p class="tmdb-person-biography-text">${_esc(bioExcerpt)}</p>` +
        `</section>`
      )
    : "";
  const tmdbHref = `https://www.themoviedb.org/person/${details.id}`;

  // Filmography tab: separate movies and TV by media_type
  const allCast = credits?.cast || [];
  const movieCast = _dedupePersonCredits(allCast, "movie");
  const tvCast = _dedupePersonCredits(allCast, "tv");
  const creditCount = movieCast.length + tvCast.length;

  const filmographyPanel =
    _buildFilmographySection(t("movies", ctx), movieCast, ctx) +
    _buildFilmographySection(t("tvShows", ctx), tvCast, ctx);

  const overviewPanel =
    `<div class="tmdb-person-overview-panel">` +
    bioHtml +
    galleryHtml +
    `</div>`;
  const tabs = [{ label: t("overview", ctx), panel: overviewPanel }];
  if (filmographyPanel)
    tabs.push({ label: t("filmsTv", ctx), panel: filmographyPanel });

  const factsHtml =
    `<div class="tmdb-person-facts">` +
    _personFact("department", t("knownFor", ctx), knownFor) +
    _personFact("birthday", t("birthday", ctx), birthday) +
    _personFact("birthday", t("deathday", ctx), deathday) +
    _personFact("birthplace", t("birthplace", ctx), birthplace) +
    _personFact(
      "credits",
      t("credits", ctx),
      creditCount ? creditCount.toLocaleString(_localeTag(ctx)) : "",
    ) +
    `</div>`;

  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${name}</span>`,
    details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: imdbId ? `https://www.imdb.com/name/${imdbId}/` : null,
        icon: IMDB_LOGO,
      },
    ],
    ctx,
  );

  const nameHeader =
    `<div class="tmdb-person-heading">` +
    `<span class="tmdb-person-eyebrow">${_esc(knownFor || t("personProfile", ctx))}</span>` +
    `<h3 class="tmdb-title">${titleButton}</h3>` +
    `</div>`;

  return (
    `<div class="tmdb-panel tmdb-panel--person" data-tmdb-label="${name}" data-compact-label="${_esc(t("compactPerson", ctx))}"${clientLabels(ctx)}>` +
    _buildShort(
      {
        picture: primaryProfile?.file_path,
        titleHtml: titleButton,
        line: _joinLine([knownFor, birthday]),
        plot: bio,
      },
      ctx,
    ) +
    `<div class="tmdb-person-hero" data-compact-more>` +
    `<div class="tmdb-person-portrait">${portraitHtml}</div>` +
    `<div class="tmdb-person-content">` +
    nameHeader +
    factsHtml +
    _wrapTabs(tabs) +
    `</div>` +
    `</div>` +
    `</div>`
  );
};

export const testRenderPerson = _renderPerson;

const _buildRatingsHtml = (opts, ctx) => {
  const {
    voteAverage,
    voteCount,
    tmdbHref,
    imdb,
    imdbHref,
    rottenTomatoes,
    rottenTomatoesHref,
    rottenTomatoesAudience,
    rottenTomatoesAudienceHref,
    jellyfinHref,
    seerrHref,
    seerrStatus,
  } = opts;

  const parts = [];
  const validScore = (value) => {
    if (value == null) return "";
    const score = String(value).trim();
    return score && score.toUpperCase() !== "N/A" ? score : "";
  };
  const logo = (source, modifier, fallback) => {
    const src = _proxiedAssetUrl(source, ctx);
    if (src) {
      return (
        `<img class="tmdb-rating-logo tmdb-rating-logo--${modifier}" ` +
        `src="${_esc(src)}" alt="" width="18" height="18" loading="lazy">`
      );
    }
    return `<span class="tmdb-rating-logo-fallback tmdb-rating-logo-fallback--${modifier}" aria-hidden="true">${_esc(fallback)}</span>`;
  };

  const wrapLink = (inner, href, extraClass, extraAttrs) => {
    if (!href) return `<div class="tmdb-rating-item${extraClass || ""}"${extraAttrs || ""}>${inner}</div>`;
    return (
      `<a href="${_esc(href)}" target="_blank" rel="noopener" ` +
      `class="tmdb-rating-item tmdb-rating-item--link${extraClass || ""}"${extraAttrs || ""}>` +
      inner +
      `</a>`
    );
  };

  if (voteAverage != null && Number(voteAverage) >= 0.1) {
    const score = parseFloat(voteAverage).toFixed(1);
    const voteTitle =
      typeof voteCount === "number" && voteCount > 0
        ? ` title="${_esc(`${voteCount.toLocaleString(_localeTag(ctx))} ${t("tmdbVotes", ctx)}`)}"`
        : "";
    const tmdbInner =
      logo(TMDB_LOGO, "tmdb", "TMDB") +
      `<span class="tmdb-rating-score">${score}</span>` +
      `<span class="tmdb-rating-unit">\u202f/10</span>`;
    parts.push(
      wrapLink(
        tmdbInner,
        tmdbHref,
        " tmdb-rating-item--tmdb",
        ` aria-label="${_esc(`TMDB ${score} / 10`)}"${voteTitle}`,
      ),
    );
  }

  const imdbScore = validScore(imdb);
  if (imdbScore) {
    const match = imdbScore.match(/^([\d.]+)\s*\/\s*10$/i);
    const displayedScore = match ? match[1] : imdbScore;
    const scoreInner =
      `<span class="tmdb-rating-score">${_esc(displayedScore)}</span>` +
      (match ? `<span class="tmdb-rating-unit">\u202f/10</span>` : "");
    parts.push(
      wrapLink(
        logo(IMDB_LOGO, "imdb", "IMDb") + scoreInner,
        imdbHref,
        " tmdb-rating-item--imdb",
        ` aria-label="${_esc(`IMDb ${imdbScore}`)}"`,
      ),
    );
  }

  const criticScore = validScore(rottenTomatoes);
  const audienceScore = validScore(rottenTomatoesAudience);
  if (criticScore || audienceScore) {
    const rtSegments = [];
    const rtLabels = [];
    if (criticScore) {
      rtSegments.push(
        `<span class="tmdb-rating-segment tmdb-rating-segment--critic">` +
          `<span class="tmdb-sr-only">${t("rtCritics", ctx)}</span>` +
          `<span class="tmdb-rating-score tmdb-rating-score--rt">${_esc(criticScore)}</span>` +
          `</span>`,
      );
      rtLabels.push(`${t("rtCritics", ctx)} ${criticScore}`);
    }
    if (criticScore && audienceScore) {
      rtSegments.push(`<span class="tmdb-rating-divider" aria-hidden="true"></span>`);
    }
    if (audienceScore) {
      rtSegments.push(
        `<span class="tmdb-rating-segment tmdb-rating-segment--audience">` +
          `<span class="tmdb-rating-audience-icon" aria-hidden="true">` +
            `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">` +
              `<path d="M5.5 8.5h9l-1 8h-7z"></path>` +
              `<path d="M7 8.5a2.25 2.25 0 1 1 3-2.12A2.25 2.25 0 1 1 13 8.5"></path>` +
            `</svg>` +
          `</span>` +
          `<span class="tmdb-sr-only">${t("rtAudience", ctx)}</span>` +
          `<span class="tmdb-rating-score tmdb-rating-score--rt-audience">${_esc(audienceScore)}</span>` +
          `</span>`,
      );
      rtLabels.push(`${t("rtAudience", ctx)} ${audienceScore}`);
    }
    parts.push(
      wrapLink(
        logo(ROTTEN_TOMATOES_LOGO, "rt", "RT") + rtSegments.join(""),
        rottenTomatoesHref || rottenTomatoesAudienceHref,
        " tmdb-rating-item--rt",
        ` aria-label="${_esc(rtLabels.join(", "))}" title="${_esc(rtLabels.join(" \u00B7 "))}"`,
      ),
    );
  }

  // Rating chips need a score. Letterboxd has no public rating API, so it is
  // offered only in the title's "Open with" chooser, not as a scoreless chip.

  if (jellyfinHref) {
    const jellyfinLogo = _proxiedAssetUrl(JELLYFIN_LOGO, ctx);
    const jellyfinIcon = jellyfinLogo
      ? `<img class="tmdb-rating-jf-icon" src="${_esc(jellyfinLogo)}" alt="" width="18" height="18" loading="lazy">`
      : "";
    parts.push(
      wrapLink(
        jellyfinIcon,
        jellyfinHref,
        " tmdb-rating-item--jellyfin",
        ` aria-label="${_esc(t("openJellyfin", ctx))}" title="Jellyfin"`,
      ),
    );
  }

  if (seerrHref) {
    const seerrLogo = _proxiedAssetUrl(SEERR_LOGO, ctx);
    const seerrIcon = seerrLogo
      ? `<img class="tmdb-rating-logo tmdb-rating-logo--seerr" src="${_esc(seerrLogo)}" alt="" width="18" height="18" loading="lazy">`
      : "";
    const statusLabel = t(seerrStatus || "seerrRequest", ctx);
    parts.push(
      wrapLink(
        seerrIcon +
          `<span class="tmdb-rating-seerr-status">${_esc(statusLabel)}</span>`,
        seerrHref,
        " tmdb-rating-item--seerr",
        ` aria-label="${_esc(`${t("seerr", ctx)} ${statusLabel}`)}" title="${_esc(t("seerr", ctx))}"`,
      ),
    );
  }

  if (parts.length === 0) return "";
  return `<div class="tmdb-ratings">${parts.join("")}</div>`;
};

export const testBuildRatingsHtml = _buildRatingsHtml;

const _imdbHref = (imdbId) =>
  imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;

const _displayLanguage = (code, ctx) => {
  if (!code) return "";
  try {
    return new Intl.DisplayNames([_localeTag(ctx)], { type: "language" }).of(code) || code;
  } catch {
    return String(code).toUpperCase();
  }
};

const _displayCountry = (code, ctx) => {
  if (!code) return "";
  try {
    return new Intl.DisplayNames([_localeTag(ctx)], { type: "region" }).of(code) || code;
  } catch {
    return String(code).toUpperCase();
  }
};

const _buildEntityFacts = (facts) => {
  const visible = facts.filter((fact) => fact?.value);
  if (!visible.length) return "";
  return (
    `<dl class="tmdb-entity-facts">` +
    visible
      .map(
        ({ label, value }) =>
          `<div class="tmdb-entity-fact"><dt>${_esc(label)}</dt><dd>${_esc(value)}</dd></div>`,
      )
      .join("") +
    `</dl>`
  );
};

// The short version for themes with a compact phone layout: hidden here, shown
// by the theme with the rest of the panel folded behind one row.
const _buildShort = ({ picture, titleHtml, line, ratingsHtml = "", plot }, ctx) => {
  const src = _imgUrl(picture, "w185", ctx);
  const pictureHtml = src
    ? `<img class="tmdb-short-picture" src="${_esc(src)}" alt="" width="88" height="132" loading="lazy" data-tmdb-image-fallback="cast">`
    : "";
  return (
    `<div class="tmdb-short" data-compact-only hidden>` +
    pictureHtml +
    `<div class="tmdb-short-copy">` +
    `<h3 class="tmdb-title">${titleHtml}</h3>` +
    (line ? `<p class="tmdb-short-line">${_esc(line)}</p>` : "") +
    ratingsHtml +
    (plot ? `<p class="tmdb-short-plot">${_esc(plot)}</p>` : "") +
    `</div>` +
    `</div>`
  );
};

const _joinLine = (parts) => parts.filter(Boolean).join(" \u00b7 ");

const _renderMovie = (
  details,
  credits,
  images,
  jellyfinItem,
  omdbRatings,
  trailerVideo,
  imdbId,
  ctx,
) => {
  const title = _esc(details.title || details.name || "");
  const year = _esc((details.release_date || "").slice(0, 4));
  const overview = details.overview || "";
  const tmdbHref = _esc(`https://www.themoviedb.org/movie/${details.id}`);

  const poster = _imgUrl(
    details.poster_path || (images?.posters || [])[0]?.file_path || "",
    "w500",
    ctx,
  );
  const imageCombo = _buildImageCombo(poster, "", "", ctx);

  const directors = (credits?.crew || [])
    .filter((c) => c.job === "Director")
    .map((c) => c.name)
    .join(", ");
  const genres = (details.genres || []).map((g) => g.name).join(", ");
  const runtime = _formatRuntime(details.runtime, ctx);
  const subtitleParts = [
    (details.release_date || "").slice(0, 4),
    genres,
    runtime,
    directors ? `${t("directedBy", ctx)} ${directors}` : "",
  ].filter(Boolean);
  const subtitleHtml = subtitleParts.length
    ? `<div class="tmdb-subtitle">${_esc(subtitleParts.join(" \u00b7 "))}</div>`
    : "";

  const createdByNames = (details.created_by || [])
    .map((c) => c.name)
    .join(", ");
  const createdByHtml = createdByNames
    ? `<div class="tmdb-created-by">${_esc(`${t("createdBy", ctx)} ${createdByNames}`)}</div>`
    : "";
  const movieFactsHtml = _buildEntityFacts([
    { label: t("releaseDate", ctx), value: _formatMediumDate(details.release_date, ctx) },
    { label: t("status", ctx), value: details.status || "" },
    {
      label: t("country", ctx),
      value: _displayCountry(details.production_countries?.[0]?.iso_3166_1, ctx),
    },
    {
      label: t("originalLanguage", ctx),
      value: _displayLanguage(details.original_language, ctx),
    },
  ]);

  const ratingsHtml = _buildRatingsHtml(
    {
      voteAverage: details.vote_average,
      voteCount: details.vote_count,
      tmdbHref: `https://www.themoviedb.org/movie/${details.id}`,
      imdb: omdbRatings?.imdb,
      imdbHref: _imdbHref(imdbId),
      rottenTomatoes: omdbRatings?.rottenTomatoes,
      rottenTomatoesHref: omdbRatings?.rottenTomatoesHref,
      rottenTomatoesAudience: omdbRatings?.rottenTomatoesAudience,
      rottenTomatoesAudienceHref: omdbRatings?.rottenTomatoesAudienceHref,
      jellyfinHref: _jellyfinHrefForItem(jellyfinItem),
      seerrHref: omdbRatings?.seerrHref,
      seerrStatus: omdbRatings?.seerrStatus,
    },
    ctx,
  );

  const plotHtml = overview ? `<p class="tmdb-plot">${_esc(overview)}</p>` : "";
  const trailerEmbed = _buildTrailerLink(
    trailerVideo,
    details.title || details.name || "",
    ctx,
  );
  const heroInfoInner = createdByHtml + ratingsHtml + movieFactsHtml + plotHtml;
  // Without a trailer, a backdrop takes its place beside the poster.
  const backdrops = images?.backdrops || [];
  const backdrop = (backdrops.find((b) => !b.iso_639_1) || backdrops[0])?.file_path;
  const sideMedia =
    trailerEmbed || _buildHeroBackdrop(backdrop ? _imgUrl(backdrop, "w780", ctx) : "", ctx);

  const heroMain = sideMedia
    ? `<div class="tmdb-hero tmdb-hero--movie tmdb-hero--movie-split" data-compact-more>` +
      `<div class="tmdb-hero-media">${imageCombo}</div>` +
      `<div class="tmdb-hero-side">` +
      `<div class="tmdb-hero-trailer">${sideMedia}</div>` +
      `<div class="tmdb-hero-info">${heroInfoInner}</div>` +
      `</div>` +
      `</div>`
    : `<div class="tmdb-hero tmdb-hero--movie" data-compact-more>` +
      `<div class="tmdb-hero-media">${imageCombo}</div>` +
      `<div class="tmdb-hero-info">${heroInfoInner}</div>` +
      `</div>`;

  const castSection = _buildCastSection(credits?.cast || [], ctx, { type: "movie", id: details.id });

  const labelText = `${title}${year ? ` (${year})` : ""}`;
  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${title}</span>`,
    details.title || details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: _imdbHref(imdbId),
        icon: IMDB_LOGO,
      },
      {
        id: "letterboxd",
        name: "Letterboxd",
        href: `https://letterboxd.com/tmdb/${details.id}/`,
        icon: LETTERBOXD_LOGO,
      },
      {
        id: "jellyfin",
        name: "Jellyfin",
        href: _jellyfinHrefForItem(jellyfinItem),
        icon: JELLYFIN_LOGO,
      },
      {
        id: "seerr",
        name: t("seerr", ctx),
        href: omdbRatings?.seerrHref,
        icon: SEERR_LOGO,
      },
    ],
    ctx,
  );

  return (
    `<div class="tmdb-panel" data-tmdb-label="${labelText}" data-compact-label="${_esc(t("compactMovie", ctx))}"${clientLabels(ctx)}>` +
    _buildShort(
      {
        picture: details.poster_path || (images?.posters || [])[0]?.file_path,
        titleHtml: titleButton,
        line: _joinLine([(details.release_date || "").slice(0, 4), details.genres?.[0]?.name, runtime]),
        ratingsHtml,
        plot: overview,
      },
      ctx,
    ) +
    `<div class="tmdb-header" data-compact-more>` +
    `<div class="tmdb-header-primary">` +
    `<div class="tmdb-header-title-row">` +
    `<h3 class="tmdb-title">` +
    titleButton +
    `</h3>` +
    `</div>` +
    subtitleHtml +
    `</div>` +
    `</div>` +
    heroMain +
    (castSection ? `<div data-compact-more>${castSection}</div>` : "") +
    `</div>`
  );
};

// "2008–2013" once a show has ended, "2022–" while it is still running,
// otherwise just the year it started.
const _airYears = (details) => {
  const first = (details?.first_air_date || "").slice(0, 4);
  if (!first) return "";
  const last = (details?.last_air_date || "").slice(0, 4);
  if (/^(Ended|Canceled)$/.test(details?.status || "")) {
    return last && last !== first ? `${first}\u2013${last}` : first;
  }
  return details?.status === "Returning Series" ? `${first}\u2013` : first;
};

const _renderTv = (details, credits, images, jellyfinItem, omdbRatings, imdbId, ctx) => {
  const name = _esc(details.name || "");
  const year = _esc((details.first_air_date || "").slice(0, 4));
  const overview = details.overview || "";
  const tmdbHref = _esc(`https://www.themoviedb.org/tv/${details.id}`);

  const poster = _imgUrl(
    details.poster_path || (images?.posters || [])[0]?.file_path || "",
    "w500",
    ctx,
  );
  // Textless backdrops first: the collage crops them, and a cropped title logo reads badly.
  const allBackdrops = images?.backdrops || [];
  const backdrops = [
    ...allBackdrops.filter((b) => !b.iso_639_1),
    ...allBackdrops.filter((b) => b.iso_639_1),
  ]
    .slice(0, 2)
    .map((b) => _imgUrl(b.file_path, "w780", ctx));
  const imageCombo = _buildImageCombo(
    poster,
    backdrops[0] || "",
    backdrops[1] || "",
    ctx,
  );

  const createdByNames = (details.created_by || [])
    .map((c) => c.name)
    .join(", ");
  const createdByHtml = createdByNames
    ? `<div class="tmdb-created-by">${_esc(`${t("createdBy", ctx)} ${createdByNames}`)}</div>`
    : "";
  const genres = (details.genres || []).map((g) => g.name).join(", ");
  let seasons = "";
  if (details.number_of_seasons) {
    const label = details.number_of_seasons === 1 ? t("season", ctx) : t("seasons", ctx);
    seasons = `${details.number_of_seasons} ${label.toLowerCase()}`;
  }
  const status = details.status || "";
  const subtitleParts = [_airYears(details), genres, seasons, status].filter(Boolean);
  const subtitleHtml = subtitleParts.length
    ? `<div class="tmdb-subtitle">${_esc(subtitleParts.join(" \u00b7 "))}</div>`
    : "";

  const ratingsHtml = _buildRatingsHtml(
    {
      voteAverage: details.vote_average,
      voteCount: details.vote_count,
      tmdbHref: `https://www.themoviedb.org/tv/${details.id}`,
      imdb: omdbRatings?.imdb,
      imdbHref: _imdbHref(imdbId),
      rottenTomatoes: omdbRatings?.rottenTomatoes,
      rottenTomatoesHref: omdbRatings?.rottenTomatoesHref,
      rottenTomatoesAudience: omdbRatings?.rottenTomatoesAudience,
      rottenTomatoesAudienceHref: omdbRatings?.rottenTomatoesAudienceHref,
      jellyfinHref: _jellyfinHrefForItem(jellyfinItem),
      seerrHref: omdbRatings?.seerrHref,
      seerrStatus: omdbRatings?.seerrStatus,
    },
    ctx,
  );

  const plotHtml = overview ? `<p class="tmdb-plot">${_esc(overview)}</p>` : "";
  const networkNames = (details.networks || [])
    .map((network) => network?.name)
    .filter(Boolean)
    .join(", ");
  const tvFactsHtml = _buildEntityFacts([
    { label: t("firstAired", ctx), value: _formatMediumDate(details.first_air_date, ctx) },
    { label: t("network", ctx), value: networkNames },
    {
      label: t("episodes", ctx),
      value: details.number_of_episodes
        ? Number(details.number_of_episodes).toLocaleString(_localeTag(ctx))
        : "",
    },
    {
      label: t("originalLanguage", ctx),
      value: _displayLanguage(details.original_language, ctx),
    },
  ]);

  const castSection = _buildCastSection(credits?.cast || [], ctx, { type: "tv", id: details.id });

  const seasonsAccordion = _buildSeasonsRail(details, ctx);
  const seasonCount =
    details?.seasons?.filter((s) => s.season_number > 0).length || 0;
  const labelText = `${name}${year ? ` (${year})` : ""}`;

  const seasonsRail =
    seasonsAccordion && seasonCount > 0
      ? `<aside class="tmdb-tv-rail">` + seasonsAccordion + `</aside>`
      : "";

  const tvHeroBlock =
    `<div class="tmdb-hero">` +
    `<div class="tmdb-hero-media">${imageCombo}</div>` +
    `<div class="tmdb-hero-info">` +
    createdByHtml +
    ratingsHtml +
    tvFactsHtml +
    plotHtml +
    `</div>` +
    `</div>`;

  const tvMainStacked =
    `<div class="tmdb-tv-main" data-compact-more>` + tvHeroBlock + castSection + `</div>`;

  const tvMainHeroOnly = `<div class="tmdb-tv-main">` + tvHeroBlock + `</div>`;
  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${name}</span>`,
    details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: _imdbHref(imdbId),
        icon: IMDB_LOGO,
      },
      {
        id: "jellyfin",
        name: "Jellyfin",
        href: _jellyfinHrefForItem(jellyfinItem),
        icon: JELLYFIN_LOGO,
      },
      {
        id: "seerr",
        name: t("seerr", ctx),
        href: omdbRatings?.seerrHref,
        icon: SEERR_LOGO,
      },
    ],
    ctx,
  );

  const tvHeaderBlock =
    `<div class="tmdb-header" data-compact-more>` +
    `<div class="tmdb-header-primary">` +
    `<div class="tmdb-header-title-row">` +
    `<h3 class="tmdb-title">` +
    titleButton +
    `</h3>` +
    `</div>` +
    subtitleHtml +
    `</div>` +
    `</div>`;

  const tvBodyWithRail =
    `<div class="tmdb-tv-body" data-compact-more>` +
    `<div class="tmdb-tv-band tmdb-tv-band--with-head">` +
    `<div class="tmdb-tv-band-head">` +
    tvHeaderBlock +
    `</div>` +
    tvMainHeroOnly +
    seasonsRail +
    `</div>` +
    castSection +
    `</div>`;

  const short = _buildShort(
    {
      picture: details.poster_path || (images?.posters || [])[0]?.file_path,
      titleHtml: titleButton,
      line: _joinLine([_airYears(details), details.genres?.[0]?.name, seasons]),
      ratingsHtml,
      plot: overview,
    },
    ctx,
  );
  return (
    `<div class="tmdb-panel tmdb-panel--tv" data-tmdb-label="${labelText}" data-compact-label="${_esc(t("compactTv", ctx))}"${clientLabels(ctx)}>` +
    short +
    (seasonsRail ? tvBodyWithRail : tvHeaderBlock + tvMainStacked) +
    `</div>`
  );
};

// ── Panel Builders (shared between slot execute() and plugin routes) ──────────
// Starts several lookups now and hands them over later. One that fails before
// anyone waits for it must not count as an unhandled error.
const _together = (lookups) => {
  const all = Promise.all(lookups);
  all.catch(() => {});
  return all;
};

// Everyone who appeared in a show, most episodes first, plus the crew.
const _tvCredits = async (id, ctx) => {
  const [credits, aggregateCredits] = await Promise.all([
    _tmdb(`tv/${id}/credits`, ctx),
    _tmdb(`tv/${id}/aggregate_credits`, ctx),
  ]);
  return {
    cast:
      Array.isArray(aggregateCredits?.cast) && aggregateCredits.cast.length
        ? aggregateCredits.cast.map((c) => {
            const roles = Array.isArray(c.roles) ? c.roles : [];
            const firstRole = roles[0] || {};
            return {
              id: c.id,
              name: c.name,
              profile_path: c.profile_path,
              character: firstRole.character || "",
              total_episode_count: c.total_episode_count || 0,
              order: c.order,
            };
          })
        : credits?.cast || [],
    crew: credits?.crew || [],
  };
};

const _buildMoviePanel = async (id, ctx) => {
  // Whatever needs only the id starts together with the details.
  const ids = _tmdb(`movie/${id}/external_ids`, ctx);
  const early = _together([
    _tmdb(`movie/${id}/credits`, ctx),
    _tmdb(`movie/${id}/images?include_image_language=${encodeURIComponent(contentLanguage(ctx))},en,null`, ctx),
    ids,
    seerrUrl && seerrApiKey
      ? _withTimeout((signal) => _seerrLookup("movie", id, ctx, signal), EXTERNAL_TIMEOUT_MS, `Seerr lookup for movie/${id} at ${seerrUrl}`)
      : null,
  ]);
  const details = await _tmdb(`movie/${id}`, ctx);
  if (!details) return null;
  let [[credits, images, ext, seerrData], jellyfinItem, videos, omdbRatings] = await Promise.all([
    early,
    (jellyfinUrl || jellyfinExternalUrl) && jellyfinApiKey
      ? _withTimeout((signal) => _jellyfinSearch({ mediaType: "movie", tmdbId: id, title: details.title || details.original_title || "", year: (details.release_date || "").slice(0, 4) }, ctx, signal), EXTERNAL_TIMEOUT_MS, `Jellyfin search for "${details.title || details.original_title || ""}" at ${jellyfinUrl || jellyfinExternalUrl}`)
      : null,
    _tmdb(`movie/${id}/videos?include_video_language=${_trailerLanguages(ctx, details.original_language).join(",")}`, ctx),
    _withTimeout(async (signal) => _loadOmdbRatings(details, await ids, "movie", ctx, signal), EXTERNAL_TIMEOUT_MS, "OMDb ratings"),
  ]);
  if (seerrData) {
    if (!omdbRatings) {
      omdbRatings = {
        imdb: seerrData.imdbRating ? `${seerrData.imdbRating}/10` : null,
        rottenTomatoes: seerrData.rtCritic ? `${seerrData.rtCritic}%` : null,
        rottenTomatoesHref: seerrData.rtUrl || null,
        imdbId: ext?.imdb_id || null,
      };
    } else {
      if (!omdbRatings.rottenTomatoes && seerrData.rtCritic) {
        omdbRatings.rottenTomatoes = `${seerrData.rtCritic}%`;
        if (!omdbRatings.rottenTomatoesHref) {
          omdbRatings.rottenTomatoesHref = seerrData.rtUrl || null;
        }
      }
      if (!omdbRatings.imdb && seerrData.imdbRating) {
        omdbRatings.imdb = `${seerrData.imdbRating}/10`;
      }
    }
    if (seerrData.rtAudience) {
      omdbRatings.rottenTomatoesAudience = `${seerrData.rtAudience}%`;
      omdbRatings.rottenTomatoesAudienceHref = seerrData.rtUrl || omdbRatings.rottenTomatoesHref || null;
    }
    omdbRatings.seerrHref = seerrData.href;
    omdbRatings.seerrStatus = seerrData.statusKey;
  }
  const imdbId = ext?.imdb_id || omdbRatings?.imdbId || null;
  return {
    title: details.title || "Movie",
    html: _renderMovie(
      details,
      credits,
      images,
      jellyfinItem,
      omdbRatings,
      _pickTrailerVideo(videos, _trailerLanguages(ctx, details.original_language)),
      imdbId,
      ctx,
    ),
  };
};

const _buildTvPanel = async (id, ctx) => {
  const ids = _tmdb(`tv/${id}/external_ids`, ctx);
  const early = _together([
    _tvCredits(id, ctx),
    _tmdb(`tv/${id}/images?include_image_language=${encodeURIComponent(contentLanguage(ctx))},en,null`, ctx),
    ids,
    seerrUrl && seerrApiKey
      ? _withTimeout((signal) => _seerrLookup("tv", id, ctx, signal), EXTERNAL_TIMEOUT_MS, `Seerr lookup for tv/${id} at ${seerrUrl}`)
      : null,
  ]);
  const details = await _tmdb(`tv/${id}`, ctx);
  if (!details) return null;
  let [[credits, images, ext, seerrData], jellyfinItem, omdbRatings] =
    await Promise.all([
      early,
      (jellyfinUrl || jellyfinExternalUrl) && jellyfinApiKey
        ? _withTimeout((signal) => _jellyfinSearch({ mediaType: "tv", tmdbId: id, title: details.name || details.original_name || "", year: (details.first_air_date || "").slice(0, 4) }, ctx, signal), EXTERNAL_TIMEOUT_MS, `Jellyfin search for "${details.name || details.original_name || ""}" at ${jellyfinUrl || jellyfinExternalUrl}`)
        : null,
      _withTimeout(async (signal) => _loadOmdbRatings(details, await ids, "tv", ctx, signal), EXTERNAL_TIMEOUT_MS, "OMDb ratings"),
    ]);
  if (seerrData) {
    if (!omdbRatings) {
      omdbRatings = {
        imdb: seerrData.imdbRating ? `${seerrData.imdbRating}/10` : null,
        rottenTomatoes: seerrData.rtCritic ? `${seerrData.rtCritic}%` : null,
        rottenTomatoesHref: seerrData.rtUrl || null,
        imdbId: ext?.imdb_id || null,
      };
    } else {
      if (!omdbRatings.rottenTomatoes && seerrData.rtCritic) {
        omdbRatings.rottenTomatoes = `${seerrData.rtCritic}%`;
        if (!omdbRatings.rottenTomatoesHref) {
          omdbRatings.rottenTomatoesHref = seerrData.rtUrl || null;
        }
      }
      if (!omdbRatings.imdb && seerrData.imdbRating) {
        omdbRatings.imdb = `${seerrData.imdbRating}/10`;
      }
    }
    if (seerrData.rtAudience) {
      omdbRatings.rottenTomatoesAudience = `${seerrData.rtAudience}%`;
      omdbRatings.rottenTomatoesAudienceHref = seerrData.rtUrl || omdbRatings.rottenTomatoesHref || null;
    }
    omdbRatings.seerrHref = seerrData.href;
    omdbRatings.seerrStatus = seerrData.statusKey;
  }
  const imdbId = ext?.imdb_id || omdbRatings?.imdbId || null;
  return {
    title: details.name || "TV Show",
    html: _renderTv(
      details,
      credits,
      images,
      jellyfinItem,
      omdbRatings,
      imdbId,
      ctx,
    ),
  };
};

const _buildPersonPanel = async (id, ctx) => {
  const [details, images, credits, ext] = await Promise.all([
    _tmdb(`person/${id}`, ctx),
    _tmdb(`person/${id}/images`, ctx),
    _tmdb(`person/${id}/combined_credits`, ctx),
    _tmdb(`person/${id}/external_ids`, ctx),
  ]);
  if (!details) return null;
  return {
    title: details.name || "Actor",
    html: _renderPerson(details, images, credits, ext?.imdb_id || null, ctx),
  };
};

// Fetches a single TV season's episode list and renders it. Powers the
// lazy-load inside the season accordion on the TV panel.
const _buildSeasonPanel = async (tvId, seasonNumber, ctx) => {
  const data = await _tmdb(`tv/${tvId}/season/${seasonNumber}`, ctx);
  if (!data) return null;
  const seasonFacts = _seasonFactsFromSeasonApi(data, ctx);
  return {
    title: data.name || `Season ${seasonNumber}`,
    html: _renderEpisodes(data, tvId, ctx),
    seasonFacts,
  };
};

// ── Plugin Routes ─────────────────────────────────────────────────────────────
// Client-side navigation (cast card → person, etc.) fetches these routes to
// swap the slot contents without a full page reload. See script.js.
const _routeContext = (request) => {
  const base = _ctx(null) || {};
  let lang = "";
  try {
    const url = new URL(request.url);
    lang = url.searchParams.get("lang") || "";
  } catch {
    // Use the request headers or configured TMDB language below.
  }
  if (!lang) {
    lang = request.headers.get("accept-language") || (tmdbLanguage !== "auto" ? tmdbLanguage : "en-US");
  }
  return {
    ...base,
    locale: lang,
    lang,
    resolveTranslations: true,
  };
};

// The next people of a long cast strip, for card.js.
const _castHandler = async (request) => {
  try {
    const ctx = _routeContext(request);
    const params = new URL(request.url).searchParams;
    const type = params.get("type");
    const id = parseInt(params.get("id") || "", 10);
    const from = parseInt(params.get("from") || "", 10);
    if (!["movie", "tv"].includes(type) || !(id > 0) || !(from >= 0)) {
      return _jsonResponse({ error: "Missing or invalid type/id/from" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const credits = type === "tv" ? await _tvCredits(id, ctx) : await _tmdb(`movie/${id}/credits`, ctx);
    const cast = Array.isArray(credits?.cast) ? credits.cast : [];
    const next = from + CAST_BATCH;
    return _jsonResponse({
      html: _buildCastStrip(cast.slice(from, next), ctx),
      next: next < cast.length ? next : null,
    });
  } catch {
    return _jsonResponse({ error: "Internal error" }, 500);
  }
};

const _entityHandler = (builder) => async (request) => {
  try {
    const ctx = _routeContext(request);
    const url = new URL(request.url);
    const idRaw = url.searchParams.get("id") || "";
    const id = parseInt(idRaw, 10);
    if (!id || Number.isNaN(id)) {
      return _jsonResponse({ error: "Missing or invalid id" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const panel = await builder(id, ctx);
    if (!panel) {
      return _jsonResponse({ error: "Not found" }, 404);
    }
    return _jsonResponse(panel, 200);
  } catch {
    return _jsonResponse(
      { error: "Internal error" },
      500,
    );
  }
};

function _jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      // A film someone comes back to within minutes needn't be asked for again.
      "Cache-Control": status === 200 ? "private, max-age=600" : "no-store",
    },
  });
}

// Dedicated handler for the season route — it takes two query params (tv, season)
// rather than a single id, so it doesn't fit the generic _entityHandler shape.
const _seasonHandler = async (request) => {
  try {
    const ctx = _routeContext(request);
    const url = new URL(request.url);
    const tvRaw = url.searchParams.get("tv") || "";
    const seasonRaw = url.searchParams.get("season") || "";
    const tvId = parseInt(tvRaw, 10);
    const seasonNumber = parseInt(seasonRaw, 10);
    if (!tvId || Number.isNaN(tvId) || Number.isNaN(seasonNumber)) {
      return _jsonResponse({ error: "Missing or invalid tv/season" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const panel = await _buildSeasonPanel(tvId, seasonNumber, ctx);
    if (!panel) {
      return _jsonResponse({ error: "Not found" }, 404);
    }
    return _jsonResponse(panel, 200);
  } catch {
    return _jsonResponse(
      { error: "Internal error" },
      500,
    );
  }
};

const _assetHandler = async (request, routeCtx) => {
  try {
    const ctx = _ctx(routeCtx);
    const url = new URL(request.url);
    const remoteUrl = _normalizeAssetUrl(
      _decodeAssetUrl(url.searchParams.get("u")),
    );
    if (!remoteUrl) {
      return new Response("Invalid asset", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const fetchFn = _fetchFor(ctx);
    const res = await fetchFn(remoteUrl);
    if (!res.ok) {
      return new Response("Asset fetch failed", {
        status: res.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const contentType = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!ASSET_PROXY_TYPES.has(contentType)) {
      return new Response("Unsupported asset type", {
        status: 415,
        headers: { "Cache-Control": "no-store" },
      });
    }

    return new Response(res.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Asset proxy error", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
};

const _brandIconHandler = (request) => {
  const name = new URL(request.url).searchParams.get("name") || "";
  const svg = localBrandIcons.get(name);
  if (!svg) {
    return new Response("Icon not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
};

export const routes = [
  {
    path: "brand-icon",
    method: "get",
    handler: _brandIconHandler,
  },
  {
    path: "asset",
    method: "get",
    handler: _assetHandler,
  },
  {
    path: "movie",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildMoviePanel(id, ctx)),
  },
  {
    path: "tv",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildTvPanel(id, ctx)),
  },
  {
    path: "person",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildPersonPanel(id, ctx)),
  },
  {
    path: "season",
    method: "get",
    rateLimit: true,
    handler: _seasonHandler,
  },
  {
    path: "cast",
    method: "get",
    rateLimit: true,
    handler: _castHandler,
  },
];

// ── Slot Export ───────────────────────────────────────────────────────────────
export const slot = {
  id: "tmdb",
  name: "TMDB",
  description:
    "Shows rich info panels for movies, TV shows, and actors. Activates on natural-language queries (e.g. titles or actor names) and when film-site or database URLs appear in search results.",
  isClientExposed: false,
  position: "full-width-above-results",
  // Needed so ctx.results is populated for URL-based detection (TMDB/IMDB/Allocine
  // links in the organic search results). Natural-language activation still works
  // without results, but this lets the URL shortcut fire when available.
  waitForResults: true,

  settingsSchema: [
    {
      key: "apiKey",
      label: "TMDB API Key",
      fieldset: "TMDB",
      type: "password",
      required: true,
      secret: true,
      placeholder: "Get a free key at themoviedb.org/settings/api",
      description:
        "Required to fetch movie, TV, and actor information. Get a free key at https://www.themoviedb.org/settings/api",
    },
    {
      key: "language",
      label: "TMDB Language",
      fieldset: "TMDB",
      type: "select",
      required: false,
      options: [
        "auto",
        "ru-RU",
        "uk-UA",
        "en-US",
        "fr-FR",
        "es-ES",
        "de-DE",
        "it-IT",
        "pt-PT",
        "ja-JP",
        "ko-KR",
        "zh-CN",
        "ar-SA",
      ],
      optionLabels: [
        "Follow interface language",
        "Russian (ru-RU)",
        "Ukrainian (uk-UA)",
        "English (en-US)",
        "French (fr-FR)",
        "Spanish (es-ES)",
        "German (de-DE)",
        "Italian (it-IT)",
        "Portuguese (pt-PT)",
        "Japanese (ja-JP)",
        "Korean (ko-KR)",
        "Chinese (zh-CN)",
        "Arabic (ar-SA)",
      ],
      default: "auto",
      description:
        "Language for TMDB content. Follow the interface language or select an override. Missing descriptions fall back to English.",
    },
    {
      key: "youtubeBaseUrl",
      label: "YouTube / Invidious URL",
      fieldset: "TMDB",
      type: "url",
      required: false,
      placeholder: "https://invidious.example.com",
      description:
        "Optional base URL for trailer links, such as your Invidious instance. Leave blank for YouTube. Use an HTTP(S) URL without credentials, query parameters, or a fragment. Trailer thumbnails still load from YouTube through degoog's image proxy.",
    },
    {
      key: "jellyfinUrl",
      label: "Jellyfin URL (Internal)",
      fieldset: "Jellyfin",
      type: "url",
      required: false,
      placeholder: "http://172.17.0.1:8096",
      description:
        "Optional internal API address of your Jellyfin server. Use if degoog needs to query Jellyfin via a local network or Docker subnet.",
    },
    {
      key: "jellyfinExternalUrl",
      label: "Jellyfin URL (External)",
      fieldset: "Jellyfin",
      type: "url",
      required: false,
      placeholder: "https://your-jellyfin-server.com",
      description:
        "Optional public address of your Jellyfin server. Used to generate web links in the search card. Defaults to internal URL if empty.",
    },
    {
      key: "jellyfinApiKey",
      label: "Jellyfin API Key",
      fieldset: "Jellyfin",
      type: "password",
      required: false,
      secret: true,
      placeholder: "Your Jellyfin API key",
      description:
        "Optional. Required together with the Jellyfin URL to enable library integration.",
    },
    {
      key: "seerrUrl",
      label: "Seerr URL",
      fieldset: "Seerr",
      type: "url",
      required: false,
      placeholder: "https://your-seerr-server.com",
      description:
        "Optional. Base URL of your Overseerr/Jellyseerr/Seerr instance to show availability/request status.",
    },
    {
      key: "seerrApiKey",
      label: "Seerr API Key",
      fieldset: "Seerr",
      type: "password",
      required: false,
      secret: true,
      placeholder: "Your Seerr API key",
      description:
        "Optional. Required together with the Seerr URL to enable requests and RT rating fallbacks.",
    },
    {
      key: "omdbApiKey",
      label: "OMDb API key",
      fieldset: "Ratings",
      type: "password",
      required: false,
      secret: true,
      placeholder: "Free key at omdbapi.com",
      description:
        "Optional. When set, loads IMDb ratings for movies and TV, and Rotten Tomatoes Tomatometer for movies (OMDb does not supply RT scores for TV). Free key: https://www.omdbapi.com/apikey.aspx. Letterboxd links are for films only.",
    },
  ],

  async init(ctx) {
    pluginRuntimeContext = ctx || null;
    readings = () => [];
    _setPluginRouteBase(ctx);
    tmdbCache = createExtensionCache(ctx, "ext-tmdb", CACHE_TTL_24H);
    // Support both ctx.template (set by host) and manual readFile
    template = ctx.template || "";
    if (!template && ctx.readFile) {
      template = await ctx.readFile("template.html");
    }
    if (typeof ctx.readFile === "function") {
      const loadedIcons = await Promise.all(
        Object.entries(LOCAL_BRAND_ICON_FILES).map(async ([name, file]) => {
          try {
            return [name, await ctx.readFile(file)];
          } catch {
            return null;
          }
        }),
      );
      localBrandIcons = new Map(loadedIcons.filter(Boolean));
      const loadedBanks = await Promise.all(
        ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async (lang) => {
          try {
            const raw = await ctx.readFile(`locales/${lang}.json`);
            const parsed = JSON.parse(raw);
            return [lang, parsed?.["plugin-tmdb"] || {}];
          } catch {
            return [lang, {}];
          }
        }),
      );
      localeBanks = Object.fromEntries(loadedBanks);
    }
    readings = await readSearchPhrases(ctx);
  },

  configure(settings) {
    tmdbApiKey = (settings?.apiKey || "").trim();
    omdbApiKey = (settings?.omdbApiKey || "").trim();
    jellyfinUrl = _normalizeBaseUrl(settings?.jellyfinUrl);
    jellyfinExternalUrl = _normalizeBaseUrl(settings?.jellyfinExternalUrl);
    jellyfinApiKey = (settings?.jellyfinApiKey || "").trim();
    seerrUrl = _normalizeBaseUrl(settings?.seerrUrl);
    seerrApiKey = (settings?.seerrApiKey || "").trim();
    tmdbLanguage = (settings?.language || "auto").trim() || "auto";
    youtubeBaseUrl = _normalizeYoutubeBaseUrl(settings?.youtubeBaseUrl);
  },

  trigger(query) {
    const q = (query || "").trim();
    return q.length >= 2 && q.length <= 150 && !NEVER_A_TITLE_PATTERN.test(q);
  },

  async execute(query, ctx) {
    const q = (query || "").trim();
    if (q.length < 2 || q.length > 150) return { html: "" };
    if (!tmdbApiKey) return { html: "" };
    if (NEVER_A_TITLE_PATTERN.test(q)) return { html: "" };
    let results = ctx?.results;
    // "der pate buch", "filme auf netflix": another kind of search, or one that names no title.
    const asked = OTHER_MEANING_PATTERN.test(q) ? [] : withoutEnglish(readings(q), q, _localeTag(ctx).split("-")[0].toLowerCase());
    // "un film intitolato quasi amici" is a title in Italian, whatever another language makes of "un film".
    const namesNothing = asked.some((reading) => !mediaTerm(reading)) && !asked.some(({ search }) => search.startsWith("a film called "));
    // English puts the kind first ("horror film"), so "film horror" isn't English.
    const hasEnglishIntent = _hasMediaIntent(q) && !(namesNothing && /^films?\s/i.test(q));
    if (_isClearlyNonMediaQuery(q) || (namesNothing && !hasEnglishIntent)) {
      const page = _findPageNamed(q, results);
      if (!page) return { html: "" };
      results = [page];
    }

    try {
      // 1) Fast path: detect a TMDB/IMDB/Allocine URL in the organic results.
      let entity = null;
      const detected = _detectFromResults(results);
      if (detected) {
        entity = await _resolveEntity(detected, q, ctx);
      }

      if (!entity && hasEnglishIntent) {
        entity = await _resolveFromQuery(q, ctx);
      }
      if (!entity && !namesNothing) {
        entity = await _resolveFromReadings(asked, ctx);
      }
      if (!entity && !detected) {
        const page = _findPageNamed(q, results, filmSiteLanguage);
        if (page) entity = await _resolveTerm({ term: q, lang: filmSiteLanguage(page.url) }, ctx);
      }

      // 2) Strict mode: only render when result URLs contain a supported
      //    movie/TV/person source (TMDB/IMDb/Allocine), or when the query
      //    carries explicit media intent and passes TMDB confidence checks.
      if (!entity) return { html: "" };

      const { type, id } = entity;

      let panel = null;
      if (type === "person") panel = await _buildPersonPanel(id, ctx);
      else if (type === "movie") panel = await _buildMoviePanel(id, ctx);
      else if (type === "tv") panel = await _buildTvPanel(id, ctx);

      if (!panel) return { html: "" };

      return {
        html: _render({ content: panel.html }),
      };
    } catch {
      return { html: "" };
    }
  },
};

export default slot;
