import { readSearchPhrases } from "./search-phrases.ts";
import { nameCandidates } from "./nominative.ts";
import { filmSiteLanguage, isSlip, mediaTerm, termCandidates, titleAndName, withoutEnglish } from "./other-languages.ts";

// Reads a search for a film, series or person, finds it on TMDB, and asks the services that know more about it.

// ── State ─────────────────────────────────────────────────────────────────────
export let tmdbApiKey = "";
let omdbApiKey = "";
export let jellyfinUrl = "";
export let jellyfinExternalUrl = "";
let jellyfinApiKey = "";
let seerrUrl = "";
let seerrApiKey = "";
export let tmdbLanguage = "auto";
export let youtubeBaseUrl = "https://www.youtube.com";
export let pluginRuntimeContext = null;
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

export function _localeTag(context) {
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

function contentLanguage(context) {
  return tmdbLanguage === "auto" ? _localeTag(context) : tmdbLanguage;
}

const SEERR_STATUS_KEYS = {
  1: "seerrRequest",
  2: "seerrRequested",
  3: "seerrProcessing",
  4: "seerrPartially",
  5: "seerrAvailable",
};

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

export const _fetchFor = (ctx) => {
  if (typeof ctx?.fetch === "function") {
    return (...args) => ctx.fetch(...args);
  }
  if (typeof pluginRuntimeContext?.fetch === "function") {
    return (...args) => pluginRuntimeContext.fetch(...args);
  }
  return fetch;
};

// Jellyfin and Seerr are the owner's own servers, which an outside proxy can't reach.
let fetchOwn = null;
export const _ownFetchFor = (ctx) => fetchOwn || _fetchFor(ctx);

// ── TMDB API ──────────────────────────────────────────────────────────────────
export const _tmdb = async (path, ctx, language = contentLanguage(ctx)) => {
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
    const fetchFn = _ownFetchFor(ctx);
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

const _seerrLookup = async (mediaType, tmdbId, ctx, signal) => {
  if (!seerrUrl || !seerrApiKey || !tmdbId) return null;
  const cacheKey = `seerr:${mediaType}:${tmdbId}`;
  const cached = await cacheGet(tmdbCache, cacheKey);
  if (cached) return cached;

  try {
    const fetchFn = _ownFetchFor(ctx);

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

// ── What a panel shows ────────────────────────────────────────────────────────
// Starts several lookups now and hands them over later. One that fails before
// anyone waits for it must not count as an unhandled error.
const _together = (lookups) => {
  const all = Promise.all(lookups);
  all.catch(() => {});
  return all;
};

// Everyone who appeared in a show, most episodes first, plus the crew.
export const _tvCredits = async (id, ctx) => {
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
/** OMDb's ratings with what Seerr knows, and its status for the card's button. */
const _withSeerr = (omdbRatings, seerrData, ext) => {
  if (!seerrData) return omdbRatings;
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
  return omdbRatings;
};

const _seerr = (type, id, ctx) => (seerrUrl && seerrApiKey
  ? _withTimeout((signal) => _seerrLookup(type, id, ctx, signal), EXTERNAL_TIMEOUT_MS, `Seerr lookup for ${type}/${id} at ${seerrUrl}`)
  : null);

const _jellyfin = (mediaType, tmdbId, title, date, ctx) => ((jellyfinUrl || jellyfinExternalUrl) && jellyfinApiKey
  ? _withTimeout(
    (signal) => _jellyfinSearch({ mediaType, tmdbId, title, year: (date || "").slice(0, 4) }, ctx, signal),
    EXTERNAL_TIMEOUT_MS, `Jellyfin search for "${title}" at ${jellyfinUrl || jellyfinExternalUrl}`,
  )
  : null);

const _omdb = (type, details, ids, ctx) =>
  _withTimeout(async (signal) => _loadOmdbRatings(details, await ids, type, ctx, signal), EXTERNAL_TIMEOUT_MS, "OMDb ratings");

const _images = (type, id, ctx) =>
  _tmdb(`${type}/${id}/images?include_image_language=${encodeURIComponent(contentLanguage(ctx))},en,null`, ctx);

/** Everything the panel of a film shows, or null when TMDB doesn't know it. */
export async function loadFilm(id, ctx) {
  // Whatever needs only the id starts together with the details.
  const ids = _tmdb(`movie/${id}/external_ids`, ctx);
  const early = _together([_tmdb(`movie/${id}/credits`, ctx), _images("movie", id, ctx), ids, _seerr("movie", id, ctx)]);
  const details = await _tmdb(`movie/${id}`, ctx);
  if (!details) return null;
  const languages = _trailerLanguages(ctx, details.original_language);
  const [[credits, images, ext, seerrData], jellyfinItem, videos, omdb] = await Promise.all([
    early,
    _jellyfin("movie", id, details.title || details.original_title || "", details.release_date, ctx),
    _tmdb(`movie/${id}/videos?include_video_language=${languages.join(",")}`, ctx),
    _omdb("movie", details, ids, ctx),
  ]);
  const omdbRatings = _withSeerr(omdb, seerrData, ext);
  const imdbId = ext?.imdb_id || omdbRatings?.imdbId || null;
  return { details, credits, images, jellyfinItem, omdbRatings, trailerVideo: _pickTrailerVideo(videos, languages), imdbId };
}

/** Everything the panel of a series shows, or null. */
export async function loadShow(id, ctx) {
  const ids = _tmdb(`tv/${id}/external_ids`, ctx);
  const early = _together([_tvCredits(id, ctx), _images("tv", id, ctx), ids, _seerr("tv", id, ctx)]);
  const details = await _tmdb(`tv/${id}`, ctx);
  if (!details) return null;
  const [[credits, images, ext, seerrData], jellyfinItem, omdb] = await Promise.all([
    early,
    _jellyfin("tv", id, details.name || details.original_name || "", details.first_air_date, ctx),
    _omdb("tv", details, ids, ctx),
  ]);
  const omdbRatings = _withSeerr(omdb, seerrData, ext);
  return { details, credits, images, jellyfinItem, omdbRatings, imdbId: ext?.imdb_id || omdbRatings?.imdbId || null };
}

/** Everything the panel of a person shows, or null. */
export async function loadPerson(id, ctx) {
  const [details, images, credits, ext] = await Promise.all([
    _tmdb(`person/${id}`, ctx),
    _tmdb(`person/${id}/images`, ctx),
    _tmdb(`person/${id}/combined_credits`, ctx),
    _tmdb(`person/${id}/external_ids`, ctx),
  ]);
  return details && { details, images, credits, imdbId: ext?.imdb_id || null };
}

/** Keeps what the lookups need, and reads the phrases of the other languages. */
export async function loadTitles(ctx) {
  pluginRuntimeContext = ctx || null;
  fetchOwn = ctx?.fetchOwn || null;
  readings = () => [];
  tmdbCache = createExtensionCache(ctx, "ext-tmdb", CACHE_TTL_24H);
  readings = await readSearchPhrases(ctx);
}

export function configure(settings) {
  tmdbApiKey = (settings?.apiKey || "").trim();
  omdbApiKey = (settings?.omdbApiKey || "").trim();
  jellyfinUrl = _normalizeBaseUrl(settings?.jellyfinUrl);
  jellyfinExternalUrl = _normalizeBaseUrl(settings?.jellyfinExternalUrl);
  jellyfinApiKey = (settings?.jellyfinApiKey || "").trim();
  seerrUrl = _normalizeBaseUrl(settings?.seerrUrl);
  seerrApiKey = (settings?.seerrApiKey || "").trim();
  tmdbLanguage = (settings?.language || "auto").trim() || "auto";
  youtubeBaseUrl = _normalizeYoutubeBaseUrl(settings?.youtubeBaseUrl);
}

export function asksForTitle(query) {
  const q = (query || "").trim();
  return q.length >= 2 && q.length <= 150 && !NEVER_A_TITLE_PATTERN.test(q);
}
/** The film, series or person a search is about: { type, id }, or null. */
export async function findTitle(query, ctx) {
  const q = (query || "").trim();
  if (q.length < 2 || q.length > 150) return null;
  if (!tmdbApiKey) return null;
  if (NEVER_A_TITLE_PATTERN.test(q)) return null;
  let results = ctx?.results;
  // "der pate buch", "filme auf netflix": another kind of search, or one that names no title.
  const asked = OTHER_MEANING_PATTERN.test(q) ? [] : withoutEnglish(readings(q), q, _localeTag(ctx).split("-")[0].toLowerCase());
  // "un film intitolato quasi amici" is a title in Italian, whatever another language makes of "un film".
  const namesNothing = asked.some((reading) => !mediaTerm(reading)) && !asked.some(({ search }) => search.startsWith("a film called "));
  // English puts the kind first ("horror film"), so "film horror" isn't English.
  const hasEnglishIntent = _hasMediaIntent(q) && !(namesNothing && /^films?\s/i.test(q));
  if (_isClearlyNonMediaQuery(q) || (namesNothing && !hasEnglishIntent)) {
    const page = _findPageNamed(q, results);
    if (!page) return null;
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

    // Without a page of a film site in the results, or a search that asks for a film and passes TMDB's
    // confidence checks, this stays null.
    return entity;
  } catch {
    return null;
  }
}
