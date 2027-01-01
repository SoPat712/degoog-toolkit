import { cachedSearch, findLyrics, findLyricsRecord, lyricsIdentity, lyricsSectionHtml } from "../lyrics.ts";
import { artistSearch, selectNamedArtist, songIdentity, songInResults, startsWithBy, termVariants, withPoliteWords } from "../other-languages.ts";
import {
  artistKey, BRACKETED, isTitleWithArtist, nameKey, normalizeMusicText, resultsNameAlbum, resultsNameArtist,
  streamingRecordingHint, titleKeys,
} from "../result-hints.ts";
import { readSearchPhrases } from "../search-phrases.ts";

const MUSICBRAINZ_BASE = "https://musicbrainz.org/ws/2";
// Songs and albums hardly change, and MusicBrainz is often too busy to answer
// twice, so an answer is kept for a week.
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// "Nothing found" is asked again soon: a new song may have been added.
const NOTHING_TTL_MS = 60 * 60 * 1000;
const DISCOGRAPHY_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8 * 1000;
const MIN_REQUEST_INTERVAL_MS = 1000;
// Core drops a slot that runs past DEGOOG_SLOT_TIMEOUT_MS (10 s by default), so
// every request of one card shares this budget instead of stacking timeouts.
const SLOT_BUDGET_MS = 8500;
// A lyrics card keeps this much of the budget for LRCLIB when MusicBrainz is slow.
const LYRICS_RESERVE_MS = 2000;
// A busy MusicBrainz turns most requests away. Its allowance for everyone
// starts again at one moment of each second and is gone soon after, so a retry
// exactly a second later meets the same closed door. Each retry comes a little
// later in the second than the one before.
const MUSICBRAINZ_TRIES = 6;
const RETRY_SHIFT_MS = 300;
const MUSICBRAINZ_RETRY_STATUSES = new Set([429, 502, 503, 504]);
const USER_AGENT =
  "degoog-toolkit/1.0 (https://github.com/SoPat712/degoog-toolkit)";
const REQUEST_HEADERS = Object.freeze({
  Accept: "application/json",
  "User-Agent": USER_AGENT,
});

let template = "";
let runtimeFetch = (...args) => fetch(...args);
let runtimeContext = null;
let musicCache = null;
let lyricsRoute = "";
let nextMusicBrainzRequestAt = 0;
let musicBrainzQueue = Promise.resolve();
let inOtherLanguages = () => [];

const STOP_TERMS = new Set([
  "album",
  "albums",
  "artist",
  "artists",
  "discography",
  "music",
  "record",
  "records",
  "song",
  "songs",
  "track",
  "tracks",
]);

// Words that form everyday compounds with a keyword: "world record", "photo album",
// "race track". They block the whole term and, for that keyword, its last word.
const RECORD_COMPOUNDS = new Set([
  "academic", "arrest", "birth", "court", "criminal", "death", "dental", "driving",
  "employment", "financial", "guinness", "health", "hospital", "marriage", "medical",
  "military", "patient", "personal", "police", "public", "school", "student", "tax",
  "track", "vital", "world",
]);
const ALBUM_COMPOUNDS = new Set([
  "baby", "camera", "digital", "family", "memory", "photo", "photos", "picture",
  "pictures", "scrapbook", "shared", "stamp", "sticker", "wedding",
]);
const TRACK_COMPOUNDS = new Set([
  "bike", "bmx", "dirt", "fast", "fitness", "habit", "kart", "period", "race", "racing",
  "rail", "railroad", "running", "ski", "sleep", "train", "ups",
]);
// A whole term that is a topic rather than a name: "record player", "music theory",
// "love songs".
const NON_MUSIC_TERMS = new Set([
  ...RECORD_COMPOUNDS, ...ALBUM_COMPOUNDS, ...TRACK_COMPOUNDS,
  "app", "apps", "box", "classes", "degree", "download", "education", "festival",
  "festivals", "flight", "history", "industry", "label", "labels", "lesson", "lessons",
  "license", "licensing", "lighting", "management", "notation", "order", "pants",
  "player", "players", "portfolio", "production", "residency", "saw", "screen", "shop",
  "stand", "statement", "store", "streaming", "studio", "suit", "teacher", "theory",
  "therapy", "video", "videos",
  "best", "birthday", "christmas", "funny", "greatest", "happy", "high", "kids", "latest",
  "love", "low", "new", "party", "popular", "sad", "top", "workout",
]);
// Words that make the rest of a prefix query a topic, not a name: "songs about rain".
const NON_MUSIC_LEADS = new Set([
  "about", "by", "for", "from", "like", "of", "that", "to", "with", "without",
]);
// After "track" or "record" used as a verb: "track my package", "record a call".
const NON_MUSIC_VERB_LEADS = new Set([
  "a", "an", "and", "android", "audio", "call", "calls", "changes", "expenses", "flight",
  "flights", "gameplay", "her", "his", "iphone", "it", "location", "mac", "me", "meeting",
  "my", "order", "orders", "our", "pc", "phone", "podcast", "screen", "someone",
  "spending", "steps", "their", "this", "video", "voice", "webcam", "windows", "your",
  "zoom",
]);
// A trailing term that ends mid-phrase: "off the record", "back on track".
const NON_MUSIC_TAILS = new Set([
  "a", "an", "and", "back", "keep", "lose", "my", "of", "off", "on", "the", "your",
]);
const NON_MUSIC_TOKENS =
  /\b(?:packages?|parcels?|shipments?|fedex|usps|dhl|tracking|delivery)\b/i;

// `verb` marks keywords that are also everyday verbs ("track my order").
const PREFIX_PATTERNS = [
  { kind: "artist", pattern: /^!?\s*music\b\s+(.+)$/i },
  { kind: "artist", pattern: /^!?\s*artist\b\s+(.+)$/i },
  { kind: "artist", pattern: /^!?\s*discography\b\s+(.+)$/i },
  { kind: "release-group", pattern: /^!?\s*albums?\b\s+(.+)$/i },
  { kind: "release-group", pattern: /^!?\s*records?\b\s+(.+)$/i, verb: true },
  { kind: "recording", pattern: /^!?\s*tracks?\b\s+(.+)$/i, verb: true },
  { kind: "recording", pattern: /^!?\s*songs?\b\s+(.+)$/i },
];

const TRAILING_PATTERNS = [
  { kind: "artist", pattern: /^(.+?)\s+discography\s*[?!.,;:]*$/i },
  // "taylor swift songs" asks for an artist's work, so it only shows that exact artist.
  { kind: "artist", pattern: /^(.+?)\s+songs\s*[?!.,;:]*$/i, exactArtist: true },
  // "adele albums" means that artist's albums, like "adele songs"; "folklore album" names one.
  { kind: "artist", pattern: /^(.+?)\s+albums\s*[?!.,;:]*$/i, compounds: ALBUM_COMPOUNDS, exactArtist: true },
  { kind: "release-group", pattern: /^(.+?)\s+album\s*[?!.,;:]*$/i, compounds: ALBUM_COMPOUNDS },
  { kind: "release-group", pattern: /^(.+?)\s+records?\s*[?!.,;:]*$/i, compounds: RECORD_COMPOUNDS },
  { kind: "recording", pattern: /^(.+?)\s+tracks?\s*[?!.,;:]*$/i, compounds: TRACK_COMPOUNDS },
  { kind: "recording", pattern: /^(.+?)\s+song\s*[?!.,;:]*$/i },
];
// Words that make "<term> songs" a topic, not an artist: "80s rock songs", "disney songs".
const SONG_TOPIC_WORDS = new Set([
  "acoustic", "classic", "country", "dance", "disney", "easy", "famous", "folk", "gospel",
  "hip", "hop", "indie", "jazz", "karaoke", "old", "pop", "rap", "rock", "slow", "summer",
  "wedding", "worship",
]);

// "mirrors lyrics", "lyrics to bohemian rhapsody", "hello adele song lyrics".
const LYRICS_PATTERNS = [
  /^!?\s*lyrics\s+(?:(?:to|for|of|from)\s+)?(?:the\s+song\s+)?(.+)$/i,
  /^(.+?)\s+(?:song\s+)?lyrics\s*[?!.,;:]*$/i,
];
// Lyrics in general, lyric sites and tools rather than one song.
const NON_SONG_LYRICS =
  /\b(?:apps?|azlyrics|chords?|download|finder|generator|genius|ideas?|lyrics?|maker|meanings?|musixmatch|pdf|printable|prompts?|quiz|rap|rhymes?|search|sheet|sites?|songs|tabs|template|translations?|translator|videos?|websites?|writers?|writing|write)\b/i;

const NON_MUSIC_INTENT =
  /\b(?:books?|isbn|doi|papers?|weather|forecast|temperature|stocks?|prices?|maps?|near\s+me|movies?|tv|recipes?|translate|calculator|convert|define|definition)\b/i;
const NON_MUSIC_QUERY =
  /^(?:about:|atomic\s+number\b|days?\s+(?:since|until)|element\s+\w+\b|flip\s+(?:a\s+)?coin\b|heads\s+or\s+tails\b|hello\s+world\b|how\s+to\b|metronome\b|periodic\s+table\b|play\s+(?:minesweeper|snake|tic[\s-]?tac[\s-]?toe)\b|random\s+number\b|study\b|time\s+(?:at|for|in)\b|what(?:'s|s|\s+is)?\s+(?:the\s+)?time\b|yes\s+or\s+no\b)|^(?:minesweeper|tic[\s-]?tac[\s-]?toe)\s*[?!.,;:]*$|\b(?:algorithm|api|documentation|javascript|python|score|standings|tutorial)\b|\b(?:clock|time|time\s*zone|timezone)\s*[?!.,;:]*$|^-?\d[\d\s.,]*\s*(?:%|percent\b)|^-?\d[\d\s.,]*\s*\S+\s+(?:in|into|to|=)\s+\S+/i;

function isNonMusicTerm(term, { compounds, trailing = false, verb = false } = {}) {
  const words = normalizeMusicText(term).split(/\s+/).filter(Boolean);
  if (!words.length || NON_MUSIC_TERMS.has(words.join(" "))) return true;
  if (NON_MUSIC_TOKENS.test(term)) return true;
  // "track 1Z5R89390357567127" is a parcel: ten or more characters, eight of them digits.
  const compact = term.replace(/[\s-]+/g, "");
  if (/^[a-z0-9]{10,}$/i.test(compact) && (compact.match(/\d/g) || []).length >= 8) return true;
  const last = words[words.length - 1];
  if (trailing) return NON_MUSIC_TAILS.has(last) || Boolean(compounds?.has(last));
  return NON_MUSIC_LEADS.has(words[0]) || (verb && NON_MUSIC_VERB_LEADS.has(words[0]));
}

const ARTIST_FILLER = new Set(["a", "an", "and", "the"]);

const RECORDING_RESULT_HOSTS = new Set([
  "azlyrics.com",
  "genius.com",
  "music.youtube.com",
  "musixmatch.com",
  "songlyrics.com",
  "youtube.com",
]);

function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") return ctx.useCache(namespace, ttlMs);
  return typeof ctx?.createCache === "function" ? ctx.createCache(ttlMs) : null;
}

async function cacheGet(cache, key) {
  return cache ? cache.get(key) : null;
}

async function cacheSet(cache, key, value, ttlMs) {
  if (cache) await cache.set(key, value, ttlMs);
}

function cleanTerm(value) {
  const term = String(value || "")
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (term.length < 2 || term.length > 120) return "";
  if (/^(?:https?:\/\/|www\.)/i.test(term)) return "";
  if (/^[?!.,;:]+$/.test(term)) return "";
  if (STOP_TERMS.has(term.toLowerCase())) return "";
  return term;
}

/** Parse only explicit music intent. Returns { kind, term } or null. */
export function parseMusicQuery(value) {
  const raw = String(value || "").trim();
  if (raw.length < 3 || raw.length > 160) return null;
  if (/^(?:https?:\/\/|www\.)/i.test(raw)) return null;
  if (NON_MUSIC_INTENT.test(raw) || NON_MUSIC_QUERY.test(raw)) return null;

  for (const pattern of LYRICS_PATTERNS) {
    const match = raw.match(pattern);
    if (match) {
      const term = cleanTerm(match[1]);
      return term && !NON_SONG_LYRICS.test(term) && !isNonMusicTerm(term)
        ? { kind: "recording", term, lyrics: true }
        : null;
    }
  }

  for (const { kind, pattern, verb } of PREFIX_PATTERNS) {
    const match = raw.match(pattern);
    if (match) {
      const term = cleanTerm(match[1]);
      return term && !isNonMusicTerm(term, { verb }) ? { kind, term } : null;
    }
  }

  for (const { kind, pattern, compounds, exactArtist } of TRAILING_PATTERNS) {
    const match = raw.match(pattern);
    if (match) {
      const term = cleanTerm(match[1]);
      if (!term || isNonMusicTerm(term, { compounds, trailing: true })) return null;
      if (!exactArtist) return { kind, term };
      const words = normalizeMusicText(term).split(/\s+/);
      return words.some((word) => NON_MUSIC_TERMS.has(word) || SONG_TOPIC_WORDS.has(word) ||
        /^(?:\d0s|(?:19|20)\d{2})$/.test(word))
        ? null
        : { kind, term, exactArtist };
    }
  }

  return null;
}

/** What a search in another language asks for, the page's language first. English searches have none. */
function readOtherLanguages(query, context) {
  const readings = inOtherLanguages(query);
  if (!readings.length || readings.some(({ values }) => !values.title && !values.artist)) return [];
  // "album" is a word in many languages. "album de stromae" isn't one called "de stromae".
  const english = parseMusicQuery(query);
  // Nor is "stromae tous les albums" by "stromae tous les".
  const isShorter = ({ values }) => values.artist && values.artist.length < english.term.length && english.term.toLowerCase().includes(values.artist.toLowerCase());
  if (english && !startsWithBy(english.term) && !readings.some(isShorter)) return [];
  const home = String(context?.locale || context?.lang || "").split(/[-_]/)[0].toLowerCase();
  // "life without parole" is only a song to an Italian.
  if (/\bparole$/i.test(String(query).trim()) && home !== "it") return [];
  // Nor is "bold text" a song, unless the page is German or the results are lyrics.
  if (/\stext$/i.test(String(query).trim()) && home !== "de" &&
    !(context?.results || []).some((result) => /song-?text|liedtext|\blyrics\b/i.test(result?.title || ""))) return [];
  const asked = readings.flatMap(({ search, lang, values }) => {
    const term = cleanTerm(values.title || values.artist);
    const words = normalizeMusicText(term).split(" ");
    const isArtist = Boolean(values.artist);
    if (!term || (startsWithBy(term) && !(isArtist && /^d['’]/i.test(term))) || words.some((word) => /^(?:\d0s|\d0|(?:19|20)\d{2})$/.test(word))) return [];
    // "discographie d'angelo" may be D'Angelo's.
    if (isArtist) {
      const also = /[\s](d['’])$/i.test(query.slice(0, query.toLowerCase().lastIndexOf(term.toLowerCase()))) ? [`d'${term}`] : [];
      return words.some((word) => NON_MUSIC_TERMS.has(word) || SONG_TOPIC_WORDS.has(word)) ? [] : [{ kind: "artist", term, lang, also }];
    }
    const whole = withPoliteWords(term, query);
    return [...(whole ? [whole] : []), term].map((name) => ({
      kind: search.startsWith("album ") ? "release-group" : "recording", term: name, lang, query, isWhole: Boolean(whole) && name === whole,
      ...(search.endsWith(" lyrics") ? { lyrics: true } : {}),
    }));
    // The language that knows more of the words leaves the shorter term: "текст песни кукушка" isn't Ukrainian.
  }).sort((a, b) => Number(Boolean(b.isWhole)) - Number(Boolean(a.isWhole)) || a.term.length - b.term.length || Number(b.lang === home) - Number(a.lang === home));
  return asked.filter((one, index) => asked.findIndex(({ kind, term }) => kind === one.kind && term === one.term) === index).slice(0, 2);
}

function shouldConsiderMusicResults(value) {
  const raw = String(value || "").trim();
  if (raw.length < 3 || raw.length > 120) return false;
  // Sums and bare numbers ("2+2", "1984") are never a song.
  if (
    !/\p{L}/u.test(raw) ||
    /\d\s*[-+*/x×÷^]\s*\d/i.test(raw) ||
    /^(?:!|[a-z][a-z0-9+.-]*:|www\.)|[%#{}[\]<>/=\\]/i.test(raw) ||
    NON_MUSIC_INTENT.test(raw) ||
    NON_MUSIC_QUERY.test(raw)
  ) {
    return false;
  }
  const words = normalizeMusicText(raw).split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 12;
}

// `titleOnly` (lyrics queries) accepts a result whose song title is the whole
// query; otherwise the query must also name one of the artist's words.
function recordingHintFromResult(result, query, { titleOnly = false } = {}) {
  const streaming = streamingRecordingHint(result, query);
  if (streaming) return streaming;
  let host = "";
  try {
    host = new URL(String(result?.url || ""))
      .hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!RECORDING_RESULT_HOSTS.has(host)) return null;

  const title = String(result?.title || "")
    .replace(/\s*[([](?:official\b[^)\]]*|(?:music\s+|lyric\s+)?(?:audio|video|lyrics?|visuali[sz]er))[)\]]/gi, "")
    .replace(/\s+(?:[-|]\s*)?(?:lyrics?(?:\s*&\s*meaning)?|official\s+(?:audio|video)|audio|video)(?:\s*[-|].*)?$/i, "")
    .replace(/\s+[-|]\s+(?:Genius|AZLyrics(?:\.com)?|YouTube(?: Music)?|Musixmatch|SongLyrics).*$/i, "")
    .trim();
  const match = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (!match) return null;

  const artist = match[1].trim();
  const recordingTitle = match[2].trim();
  const normalizedQuery = ` ${normalizeMusicText(query)} `;
  const normalizedTitle = normalizeMusicText(recordingTitle);
  // "The" alone never names an artist: "the blinding lights" is not The Weeknd.
  const artistWords = normalizeMusicText(artist).split(/\s+/).filter((word) => word && !ARTIST_FILLER.has(word));
  if (titleOnly) {
    if (!normalizedTitle || !artistWords.length || normalizedTitle !== normalizeMusicText(query)) return null;
  } else if (
    !normalizedTitle ||
    !normalizedQuery.includes(` ${normalizedTitle} `) ||
    !artistWords.some((word) => normalizedQuery.includes(` ${word} `))
  ) {
    return null;
  }

  return {
    kind: "recording",
    term: `${recordingTitle} ${artist}`,
    recordingTitle,
    artist,
  };
}

/** The songs the top results name, most-cited first, with each one's first rank. */
function resultIdentities(value, results, { depth = 8, ...options } = {}) {
  const identities = new Map();
  results.slice(0, depth).forEach((result, index) => {
    const hint = recordingHintFromResult(result, value, options);
    if (!hint) return;
    const identity = JSON.stringify([normalizeMusicText(hint.recordingTitle), normalizeMusicText(hint.artist)]);
    const entry = identities.get(identity) || { count: 0, first: index, hint };
    entry.count += 1;
    if (hint.fromStreamingResult && !entry.hint.fromStreamingResult) entry.hint = hint;
    identities.set(identity, entry);
  });
  return [...identities.values()].sort((a, b) => b.count - a.count);
}

export function parseMusicResultHint(value, results, options = {}) {
  if (!shouldConsiderMusicResults(value) || !Array.isArray(results)) return null;
  const identities = resultIdentities(value, results, options);
  // The query is this title and this artist, so a misspelled upload or another
  // credit ("Mark Ronson ft. Amy Winehouse") doesn't make it unclear.
  const named = identities.find(({ hint }) => isTitleWithArtist(value, hint.recordingTitle, hint.artist));
  if (named) return named.hint;
  const [top, second] = identities;
  if (!top) return null;
  if (!second) return top.hint;
  // A lyrics query names only a title, and real results list covers and
  // same-named songs too ("mirrors": Justin Timberlake and Niall Horan). Lyric
  // sites that clearly agree on one artist win, like LRCLIB's dominance rule.
  return options.titleOnly && top.count >= 3 && top.count >= 3 * second.count ? top.hint : null;
}

function topResultsNameSong(hint, results) {
  const title = ` ${normalizeMusicText(hint.recordingTitle)} `;
  const artist = ` ${normalizeMusicText(hint.artist)} `;
  const top = results.slice(0, 3);
  return top.length === 3 && top.every((result) => {
    const text = ` ${normalizeMusicText(result?.title)} `;
    return text.includes(title) && text.includes(artist);
  });
}

/**
 * The song a query with no music keyword names, read from its results. A query
 * that names the artist too needs one agreeing result. A bare title is usually
 * something else ("hello", "good morning"), so the results must agree on one
 * song: for one word, each of the top three titles names the song and its
 * artist; for a longer title, three lyric, video or streaming results do, one
 * of them in the top three.
 */
export function implicitMusicHint(value, results) {
  const hint = parseMusicResultHint(value, results);
  const query = normalizeMusicText(value);
  if (hint && normalizeMusicText(hint.recordingTitle) !== query) return hint;
  if (!shouldConsiderMusicResults(value) || !Array.isArray(results)) return null;
  // The whole first page: film and encyclopedia pages share a famous title.
  const [top, second] = resultIdentities(value, results, { titleOnly: true, depth: 10 });
  if (!top || (second && top.count < 3 * second.count)) return null;
  if (!query.includes(" ")) return topResultsNameSong(top.hint, results) ? top.hint : null;
  return top.count >= 3 && top.first < 3 ? top.hint : null;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function validMbid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(value || ""),
  );
}

function artistPageUrl(id) {
  return validMbid(id)
    ? `https://musicbrainz.org/artist/${id}/discography`
    : "";
}

function entityPageUrl(kind, id) {
  if (!validMbid(id)) return "";
  const path = kind === "recording" ? "recording" : "release-group";
  return `https://musicbrainz.org/${path}/${id}`;
}

function signedCoverUrl(groupId, context) {
  if (!validMbid(groupId)) return "";
  const source = `https://coverartarchive.org/release-group/${groupId}/front-250`;
  const signer =
    typeof context?.signProxyUrl === "function"
      ? context
      : runtimeContext && typeof runtimeContext.signProxyUrl === "function"
        ? runtimeContext
        : null;
  if (!signer) return "";
  try {
    const signed = signer.signProxyUrl(source);
    return typeof signed === "string" ? signed : "";
  } catch {
    return "";
  }
}

function musicBrainzPhrase(value) {
  return `"${String(value || "").replace(/([\\"])/g, "\\$1")}"`;
}

// MusicBrainz scores every copy of a title alike: 12,000 recordings fit "Hurt",
// and 400 albums are called "Folklore". These signs of a well-known one add a
// little to the score each, so the famous version is among the few candidates
// the card asks for, and a song with none of the signs is still found.
const KNOWN_RECORDING =
  "tag:*^=2 isrc:*^=1 status:official^=1 primarytype:single^=1 secondarytype:compilation^=1";
const KNOWN_ALBUM =
  "tag:*^=1 status:official^=1 primarytype:album^=1 releases:[5 TO *]^=2 releases:[15 TO *]^=2";
const CANDIDATES = 25;

/** Each word in the title or the artist, so "hello adele" finds Adele's "Hello"; the words as one title count extra. */
function titleOrArtist(field, term) {
  const phrase = musicBrainzPhrase(term);
  const words = term.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word) && !LINK_WORDS.has(word.toLowerCase()));
  if (words.length < 2) return `+${field}:${phrase}`;
  const each = words.map(musicBrainzPhrase).map((word) => `+(${field}:${word} artist:${word})`);
  return `${each.join(" ")} ${field}:${phrase}^=3`;
}

function searchQuery({ kind, term, recordingTitle, artist }) {
  if (kind === "artist") return `artist:${musicBrainzPhrase(term)}`;
  if (kind === "release-group") return `${titleOrArtist("releasegroup", term)} ${KNOWN_ALBUM}`;
  const wanted = recordingTitle && artist
    ? `+recording:${musicBrainzPhrase(recordingTitle)} +artist:${musicBrainzPhrase(artist)}`
    : titleOrArtist("recording", term);
  return `${wanted} ${KNOWN_RECORDING}`;
}

function buildSearchUrl(parsed) {
  const url = new URL(`${MUSICBRAINZ_BASE}/${parsed.kind}`);
  url.searchParams.set("query", searchQuery(parsed));
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", String(parsed.kind === "artist" ? 5 : CANDIDATES));
  return url.toString();
}

const ALBUMS_SHOWN = 8;

// Words people leave out or add between a title and its artist.
const LINK_WORDS = new Set(["&", "a", "an", "and", "by", "the"]);

/** Every name an artist credit answers to: each artist, all together, and "Bob Marley" for "Bob Marley & The Wailers". */
function creditNames(entity) {
  const credits = Array.isArray(entity?.["artist-credit"]) ? entity["artist-credit"] : [];
  const names = credits.map((credit) => credit?.name || credit?.artist?.name || "").filter(Boolean);
  const leads = names.map((name) => name.split(/\s(?:&|\+|and)\s/i)[0]);
  return [...new Set([...names, names.join(" "), ...leads])].filter(Boolean);
}

/** What a term says about a song or album: its "title", its title and "artist", or "" for something else. */
function termMatch(entity, term) {
  if (titleKeys(entity?.title).includes(nameKey(term))) return "title";
  return creditNames(entity).some((name) => isTitleWithArtist(term, entity?.title, name)) ? "artist" : "";
}

const editions = (entity) => Number(entity?.count) || 0;

/** The albums a term names, most editions first, then the nearest others. With an artist in the term, only theirs. */
function rankReleaseGroups(payload, { term }) {
  const groups = Array.isArray(payload?.["release-groups"]) ? payload["release-groups"] : [];
  const named = groups.filter((group) => termMatch(group, term)).sort((a, b) => editions(b) - editions(a));
  const ranked = termMatch(named[0], term) === "artist"
    ? named.filter((group) => termMatch(group, term) === "artist")
    : [...named, ...groups.filter((group) => !named.includes(group))];
  return { ...payload, "release-groups": ranked.slice(0, ALBUMS_SHOWN) };
}

// Artist search results carry no release groups, so browse them by MBID.
function buildReleaseGroupsUrl(artistId) {
  const url = new URL(`${MUSICBRAINZ_BASE}/release-group`);
  url.searchParams.set("artist", artistId);
  url.searchParams.set("type", "album|ep");
  url.searchParams.set("release-group-status", "website-default");
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", "100");
  return url.toString();
}

/** A fetch whose requests all abort at `deadline`, so one card never outlives its budget. */
function withDeadline(fetcher, deadline) {
  return (url, init = {}) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return Promise.reject(new Error("music card budget spent"));
    const timeout = AbortSignal.timeout(remaining);
    const signal = init.signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([init.signal, timeout])
      : init.signal || timeout;
    return fetcher(url, { ...init, signal });
  };
}

function fetchMusicBrainz(fetcher, url, deadline = Infinity, shift = 0) {
  // ponytail: process-local queue; use a shared Valkey lease if this plugin is
  // ever deployed across multiple replicas behind one outbound IP.
  const request = musicBrainzQueue.then(async () => {
    const delay = Math.max(0, nextMusicBrainzRequestAt + shift - Date.now());
    if (Date.now() + delay >= deadline) throw new Error("MusicBrainz budget spent");
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    nextMusicBrainzRequestAt = Date.now() + MIN_REQUEST_INTERVAL_MS;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(FETCH_TIMEOUT_MS, deadline - Date.now()));
    try {
      return await fetcher(url, {
        headers: REQUEST_HEADERS,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  });
  musicBrainzQueue = request.then(
    () => undefined,
    () => undefined,
  );
  return request;
}

async function cachedMusicBrainz(fetcher, key, url, { ttlMs = CACHE_TTL_MS, deadline = Infinity, tries = MUSICBRAINZ_TRIES, onBusy, select = (payload) => payload } = {}) {
  const cached = await cacheGet(musicCache, key);
  if (cached) return cached;
  let response = null;
  for (let left = tries; left > 0; left--) {
    const mayRetry = () => left > 1 && deadline - Date.now() > MIN_REQUEST_INTERVAL_MS + RETRY_SHIFT_MS * 2;
    try {
      response = await fetchMusicBrainz(fetcher, url, deadline, left < tries ? RETRY_SHIFT_MS : 0);
      if (!MUSICBRAINZ_RETRY_STATUSES.has(response?.status) || !mayRetry()) break;
    } catch (error) {
      if (!mayRetry()) {
        console.warn(`[music] MusicBrainz did not answer: ${error?.message || error}`);
        throw error;
      }
    }
    onBusy?.();
  }
  if (!response?.ok) {
    console.warn(`[music] MusicBrainz did not answer: HTTP ${response?.status}`);
    return null;
  }
  const raw = await response.json();
  if (!raw || typeof raw !== "object") return null;
  const payload = select(raw);
  const found = Object.values(payload).some((list) => Array.isArray(list) && list.length);
  await cacheSet(musicCache, key, payload, found ? ttlMs : Math.min(ttlMs, NOTHING_TTL_MS));
  return payload;
}

/** Studio albums first, then EPs, newest first; live and compilation sets only as a fallback. */
function selectDiscography(groups) {
  const list = (Array.isArray(groups) ? groups : []).filter((group) => validMbid(group?.id));
  const studio = list.filter((group) => !(group["secondary-types"] || []).length);
  const rank = (group) => ({ Album: 0, EP: 1 })[group["primary-type"]] ?? 2;
  return (studio.length ? studio : list)
    .sort((a, b) => rank(a) - rank(b) ||
      String(b["first-release-date"] || "").localeCompare(String(a["first-release-date"] || "")))
    .slice(0, 8);
}

async function artistDiscography(artist, fetcher, deadline) {
  const id = artist?.id;
  if (!validMbid(id)) return [];
  try {
    const browse = await cachedMusicBrainz(
      fetcher, `release-groups:${id}`, buildReleaseGroupsUrl(id), {
        ttlMs: DISCOGRAPHY_TTL_MS,
        deadline,
        // The artist card waits for this; without albums it is still a card.
        tries: 4,
      },
    );
    return selectDiscography(browse?.["release-groups"]);
  } catch {
    return [];
  }
}

function artistCreditHtml(credit) {
  const entries = Array.isArray(credit) ? credit : [];
  const names = entries
    .map((entry) => {
      const artist = entry?.artist || {};
      const name = entry?.name || artist?.name;
      if (!name) return "";
      const href = artistPageUrl(artist.id);
      return href
        ? `<a class="music-artist-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`
        : escapeHtml(name);
    })
    .filter(Boolean);
  return names.join(", ");
}

function formatYear(value) {
  const match = String(value || "").match(/\b(\d{4})\b/);
  return match ? match[1] : "";
}

function formatLength(value) {
  const milliseconds = Number(value);
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return "";
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function platformLinks(term) {
  const encoded = encodeURIComponent(term);
  return `<div class="music-links" data-compact-more aria-label="{{ t:plugin-music.services }}">
    <a class="music-pill" href="https://open.spotify.com/search/${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-spotify" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg><span>Spotify</span></a>
    <a class="music-pill" href="https://music.apple.com/us/search?term=${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-apple" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/></svg><span>Apple Music</span></a>
    <a class="music-pill" href="https://www.deezer.com/search/${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-deezer" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M.693 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807C.312 4.41 0 5.666 0 7.217s.312 2.808.693 2.808ZM21.038 1.56c-.364 0-.684.805-.91 2.096C19.765 1.446 19.184 0 18.526 0c-.78 0-1.464 2.036-1.784 5-.312-2.158-.788-3.536-1.325-3.536-.745 0-1.386 2.704-1.62 6.472-.442-1.932-1.083-3.145-1.793-3.145s-1.35 1.213-1.793 3.145c-.242-3.76-.874-6.463-1.628-6.463-.537 0-1.013 1.378-1.325 3.535C6.938 2.036 6.262 0 5.474 0c-.658 0-1.247 1.447-1.602 3.665-.217-1.291-.546-2.105-.91-2.105-.675 0-1.221 2.807-1.221 6.272 0 3.466.546 6.273 1.221 6.273.277 0 .537-.476.736-1.273.32 2.928.996 4.938 1.776 4.938.606 0 1.143-1.204 1.507-3.11.251 3.622.875 6.195 1.602 6.195.46 0 .875-1.023 1.187-2.677C10.142 21.6 11 24 12.004 24c1.005 0 1.863-2.4 2.235-5.822.312 1.654.727 2.677 1.186 2.677.728 0 1.352-2.573 1.603-6.195.364 1.906.9 3.11 1.507 3.11.78 0 1.455-2.01 1.775-4.938.208.797.46 1.273.737 1.273.675 0 1.22-2.807 1.22-6.273-.008-3.457-.553-6.272-1.23-6.272ZM23.307 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807-.381 0-.693 1.256-.693 2.807s.312 2.808.693 2.808Z"/></svg><span>Deezer</span></a>
    <a class="music-pill" href="https://music.youtube.com/search?q=${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-youtube" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="12"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="1.25"/><path fill="#fff" d="m10.2 8.7 5.1 3.3-5.1 3.3z"/></svg><span>YouTube Music</span></a>
  </div>`;
}

function coverHtml(group, context) {
  const imageUrl = signedCoverUrl(group?.id, context);
  if (!imageUrl) return `<div class="music-cover music-cover-empty" aria-hidden="true"></div>`;
  return `<div class="music-cover"><img src="${escapeHtml(imageUrl)}" alt="{{ t:plugin-music.cover }} ${escapeHtml(group?.title || "{{ t:plugin-music.release }}")}" loading="lazy"></div>`;
}

function releaseGroupHtml(group, context, extra = false) {
  const title = group?.title || "{{ t:plugin-music.untitled }}";
  const href = entityPageUrl("release-group", group?.id);
  const titleHtml = href
    ? `<a class="music-release-title" href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(title)}</a>`
    : `<span class="music-release-title">${escapeHtml(title)}</span>`;
  const year = formatYear(group?.["first-release-date"]);
  const type = group?.["primary-type"] || "{{ t:plugin-music.release }}";
  const artists = artistCreditHtml(group?.["artist-credit"]);
  return `<article class="music-release${extra ? " music-release-extra" : ""}">
    ${coverHtml(group, context)}
    <div class="music-release-copy">
      <div class="music-release-name">${titleHtml}</div>
      <div class="music-meta">${escapeHtml([year, type].filter(Boolean).join(" · "))}</div>
      ${artists ? `<div class="music-byline">${artists}</div>` : ""}
    </div>
  </article>`;
}

// Phones show this many releases and a "Show more" pill; wider cards show all.
const PHONE_RELEASES = 4;

// The newest covers in one line, for the short version.
function shortCoversHtml(groups, context) {
  const covers = groups
    .filter((group) => signedCoverUrl(group?.id, context))
    .slice(0, PHONE_RELEASES)
    .map((group) => {
      const href = entityPageUrl("release-group", group.id);
      return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${coverHtml(group, context)}</a>` : coverHtml(group, context);
    });
  return covers.length ? `<div class="music-short-covers" data-compact-only hidden>${covers.join("")}</div>` : "";
}

function releasesHtml(groups, context) {
  const tiles = groups.map((group, index) => releaseGroupHtml(group, context, index >= PHONE_RELEASES)).join("");
  const more = groups.length > PHONE_RELEASES
    ? `<button type="button" class="music-toggle music-releases-toggle" data-music-releases-toggle aria-expanded="false" data-more="{{ t:plugin-music.showMore }}" data-less="{{ t:plugin-music.showLess }}">{{ t:plugin-music.showMore }}</button>`
    : "";
  return `<div class="music-release-list"><div class="music-releases">${tiles}</div>${more}</div>`;
}

/**
 * The artist a card shows. "<artist> songs" needs MusicBrainz's top artist to
 * carry that exact name; a bare name read from the results also needs a close
 * person or group match, so a same-named label or character never shows.
 */
function selectArtist(payload, parsed) {
  const artists = Array.isArray(payload?.artists) ? payload.artists : [];
  const exact = (artist) => artistKey(artist?.name) === artistKey(parsed.term);
  if (parsed.fromResults) {
    return artists.find((artist) => exact(artist) && Number(artist.score) >= 90 &&
      (artist.type === "Person" || artist.type === "Group")) || null;
  }
  return !parsed.exactArtist || exact(artists[0]) ? artists[0] || null : null;
}

function renderArtist(artist, parsed, context, groups) {
  if (!artist) return "";
  const name = artist.name || parsed.term;
  const href = artistPageUrl(artist.id);
  const titleHtml = href
    ? `<a class="music-title-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`
    : escapeHtml(name);
  const details = [artist.type, artist.country, artist.disambiguation]
    .filter(Boolean)
    .join(" · ");
  const discography = groups.length ? releasesHtml(groups, context) : "";
  return `<div class="music-heading">
    <div class="music-kicker">{{ t:plugin-music.artist }}</div>
    <h2 class="music-title">${titleHtml}</h2>
    ${details ? `<div class="music-meta">${escapeHtml(details)}</div>` : ""}
  </div>
  ${shortCoversHtml(groups, context)}
  ${discography ? `<section class="music-section" data-compact-more><h3>{{ t:plugin-music.discography }}</h3>${discography}</section>` : ""}
  ${platformLinks(name)}`;
}

function renderReleaseGroups(payload, parsed, context) {
  const groups = Array.isArray(payload?.["release-groups"]) ? payload["release-groups"] : [];
  if (!groups.length) return "";
  // Without the word "album", only the album by the artist the search names.
  if (parsed.fromResults && termMatch(groups[0], parsed.term) !== "artist") return "";
  // A list of releases has no single answer: one header label line names it.
  const label = groups.length === 1 ? "{{ t:plugin-music.album }}" : "{{ t:plugin-music.albums }}";
  return `<div class="music-heading"><h2 class="music-kicker">${label}</h2></div>
    ${shortCoversHtml(groups, context)}
    <div data-compact-more>${releasesHtml(groups.slice(0, 8), context)}</div>
    ${platformLinks([groups[0]?.title, creditNames(groups[0])[0]].filter(Boolean).join(" "))}`;
}

const OTHER_TAKES =
  /\b(?:live|remix|demo|acoustic|instrumental|karaoke|cover|rehearsal|session|a cappella|dj[‐-]mix)\b/i;

/** 2 when a recording is by the asked artist, 1 when their name is part of a longer one ("The Jimi Hendrix Experience"). */
function artistMatch(recording, parsed) {
  if (!titleKeys(recording?.title).includes(nameKey(parsed.recordingTitle || parsed.term))) return 0;
  const names = creditNames(recording).map(nameKey);
  const asked = nameKey(parsed.artist);
  if (names.includes(asked)) return 2;
  return !parsed.fromStreamingResult && names.some((name) => ` ${name} `.includes(` ${asked} `)) ? 1 : 0;
}

const releaseCount = (recording) => Number(recording?.releaseCount) || recording?.releases?.length || 0;

/**
 * How well known a take is: on how many releases, times how many listeners
 * tagged it. A live, remixed or karaoke take counts for a third: it is rarely
 * the one people mean, but the "No Woman, No Cry" they know is live.
 */
function popularity(recording) {
  const tags = Array.isArray(recording?.tags) ? recording.tags : [];
  const votes = tags.reduce((sum, tag) => sum + (Number(tag?.count) || 0), 0);
  const notes = [recording?.disambiguation, ...(String(recording?.title || "").match(BRACKETED) || [])].join(" ");
  return (releaseCount(recording) + 1) * (votes + 1) / (OTHER_TAKES.test(notes) ? 3 : 1);
}

/** The well-known take, by the asked artist when there is one. */
function selectRecording(recordings, parsed) {
  const match = (recording) => parsed.artist ? artistMatch(recording, parsed) : termMatch(recording, parsed.term) ? 2 : 0;
  return recordings.filter(match).sort((a, b) => match(b) - match(a) || popularity(b) - popularity(a))[0] || null;
}

const isByVariousArtists = (release) =>
  (release?.["artist-credit"] || []).some((credit) => credit?.name === "Various Artists");

/** An album a song comes from, soundtracks and live albums included, not a compilation that collects it. */
function isOwnAlbum(release) {
  const group = release?.["release-group"];
  const kinds = group?.["secondary-types"] || [];
  return release?.status === "Official" && group?.["primary-type"] === "Album" &&
    kinds.every((kind) => kind === "Soundtrack" || kind === "Live") && (kinds.length > 0 || !isByVariousArtists(release));
}

/** The release with the most editions, which is the one a song is known from: its own album, else anything by the artist. */
function recordingRelease(recording) {
  const releases = (Array.isArray(recording?.releases) ? recording.releases : [])
    .filter((release) => release?.["release-group"]);
  const own = releases.filter(isOwnAlbum);
  const byArtist = releases.filter((release) => release.status === "Official" && !isByVariousArtists(release));
  const pool = own.length ? own : byArtist.length ? byArtist : releases;
  const editionsOf = new Map();
  for (const { "release-group": { id } } of pool) editionsOf.set(id, (editionsOf.get(id) || 0) + 1);
  return pool.sort((a, b) => editionsOf.get(b["release-group"].id) - editionsOf.get(a["release-group"].id))[0] || null;
}

/** What the card needs of each candidate: a famous song lists hundreds of releases, too much to keep. */
function trimRecordings(payload) {
  const recordings = Array.isArray(payload?.recordings) ? payload.recordings : [];
  return {
    recordings: recordings.map((recording) => ({
      id: recording?.id,
      title: recording?.title,
      length: recording?.length,
      disambiguation: recording?.disambiguation,
      "first-release-date": recording?.["first-release-date"],
      "artist-credit": recording?.["artist-credit"],
      tags: recording?.tags,
      releaseCount: releaseCount(recording),
      releases: [recordingRelease(recording)].filter(Boolean),
    })),
  };
}

function songCoverHtml(group, title, context) {
  const imageUrl = signedCoverUrl(group?.id, context);
  if (!imageUrl) {
    return `<div class="music-song-cover music-song-cover-empty" aria-hidden="true"><span>♪</span></div>`;
  }
  return `<div class="music-song-cover"><img src="${escapeHtml(imageUrl)}" alt="{{ t:plugin-music.cover }} ${escapeHtml(title)}" loading="lazy"></div>`;
}

function songFact(label, value) {
  return value
    ? `<div class="music-fact"><span class="music-fact-label">${escapeHtml(label)}</span><span class="music-fact-value">${value}</span></div>`
    : "";
}

/** What LRCLIB needs to match this recording: title, lead artist, album, seconds. */
function lyricsSignature(recording, parsed) {
  const credit = Array.isArray(recording?.["artist-credit"]) ? recording["artist-credit"][0] : null;
  const release = recordingRelease(recording);
  return {
    title: recording?.title || parsed.recordingTitle || parsed.term,
    artist: credit?.name || credit?.artist?.name || parsed.artist || "",
    album: release?.["release-group"]?.title || release?.title || "",
    duration: Number(recording?.length) > 0 ? Math.round(Number(recording.length) / 1000) : 0,
  };
}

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

function lyricsRouteSrc(signature) {
  if (!lyricsRoute || !signature.title || !signature.artist) return "";
  const params = new URLSearchParams({ track: signature.title, artist: signature.artist });
  if (signature.album) params.set("album", signature.album);
  if (signature.duration) params.set("duration", String(signature.duration));
  return `${basePath()}${lyricsRoute}?${params}`;
}

// Lyrics queries embed the lyrics; other song cards load them from the plugin
// route after the card shows, so LRCLIB never delays the card. Both start as a
// preview with "Show more".
function lyricsHtml(recording, parsed, lyrics) {
  const id = `music-lyrics-${validMbid(recording?.id) ? recording.id : "song"}`;
  if (parsed.lyrics) return lyrics?.length ? lyricsSectionHtml(lyrics, { id }) : "";
  const src = lyricsRouteSrc(lyricsSignature(recording, parsed));
  return src ? lyricsSectionHtml([], { id, src }) : "";
}

function renderRecordings(payload, parsed, context, lyrics) {
  const recordings = Array.isArray(payload?.recordings) ? payload.recordings : [];
  if (!recordings.length) return "";
  const recording = selectRecording(recordings, parsed);
  return recording ? renderSong(recording, parsed, context, lyrics) : "";
}

/**
 * A lyrics card when MusicBrainz is throttled, down, out of time or has no exact
 * match: LRCLIB's record of the named song stands in for the recording. It has
 * no MusicBrainz links or cover art, only what LRCLIB knows.
 */
function lrclibSong(found) {
  const album = found.album
    ? [{ title: found.album, status: "Official", "release-group": { title: found.album, "primary-type": "Album" } }]
    : [];
  return {
    title: found.title,
    length: found.duration * 1000,
    "artist-credit": [{ name: found.artist }],
    releases: album,
  };
}

function renderSong(recording, parsed, context, lyrics) {
  const title = recording?.title || parsed.recordingTitle || parsed.term;
  const artists = artistCreditHtml(recording?.["artist-credit"])
    || escapeHtml(parsed.artist || "");
  const release = recordingRelease(recording);
  const group = release?.["release-group"] || null;
  const albumTitle = group?.title || release?.title || "";
  const albumHref = entityPageUrl("release-group", group?.id);
  const albumHtml = albumHref
    ? `<a class="music-release-title" href="${escapeHtml(albumHref)}" target="_blank" rel="noopener">${escapeHtml(albumTitle)}</a>`
    : escapeHtml(albumTitle);
  const year = formatYear(recording?.["first-release-date"] || release?.date);
  const length = formatLength(recording?.length);
  const tags = (Array.isArray(recording?.tags) ? recording.tags : [])
    .map((tag) => tag?.name)
    .filter(Boolean)
    .slice(0, 3);
  const serviceTerm = [title, parsed.artist || creditNames(recording)[0]].filter(Boolean).join(" ");

  const cover = songCoverHtml(group, albumTitle || title, context);
  const line = [albumTitle ? albumHtml : "", escapeHtml(year), escapeHtml(length)].filter(Boolean).join(" · ");

  const words = lyricsHtml(recording, parsed, lyrics);
  // A lyrics query is answered by the words, so the short version starts them:
  // the first verse, up to four lines.
  const verse = parsed.lyrics && lyrics?.length ? lyrics.slice(0, 4) : [];
  const firstLines = verse.includes("") ? verse.slice(0, verse.indexOf("")) : verse;

  return `<div class="music-short" data-compact-only hidden>
    ${cover}
    <div class="music-short-copy">
      <strong>${escapeHtml(title)}</strong>
      ${artists ? `<span>${artists}</span>` : ""}
      ${line ? `<span>${line}</span>` : ""}
    </div>
  </div>
  ${firstLines.length ? `<p class="music-short-lyrics" data-compact-only hidden>${firstLines.map(escapeHtml).join("<br>")}</p>` : ""}
  <article class="music-song" data-compact-more>
    ${cover}
    <div class="music-song-content">
      <div class="music-kicker">{{ t:plugin-music.song }}</div>
      <h2 class="music-song-title">${escapeHtml(title)}</h2>
      ${artists ? `<div class="music-song-subtitle">{{ t:plugin-music.songBy }} ${artists}</div>` : ""}
      <div class="music-facts">
        ${songFact("{{ t:plugin-music.artist }}", artists)}
        ${songFact("{{ t:plugin-music.album }}", albumTitle ? albumHtml : "")}
        ${songFact("{{ t:plugin-music.released }}", year ? escapeHtml(year) : "")}
        ${songFact("{{ t:plugin-music.duration }}", length ? escapeHtml(length) : "")}
      </div>
      ${tags.length ? `<div class="music-tags" aria-label="{{ t:plugin-music.genres }}">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
      ${platformLinks(serviceTerm)}
    </div>
  </article>
  ${parsed.lyrics && words ? `<div class="music-lyrics-asked" data-compact-more>${words}</div>` : words}`;
}

function renderPayload(payload, parsed, context, groups, lyrics) {
  if (parsed.kind === "artist") return renderArtist(selectArtist(payload, parsed), parsed, context, groups);
  if (parsed.kind === "release-group") return renderReleaseGroups(payload, parsed, context);
  return renderRecordings(payload, parsed, context, lyrics);
}

/** For a lyrics query without an artist: "song by artist", lyric-site results, then LRCLIB. */
async function lyricsQueryIdentity(parsed, results, fetcher) {
  const byArtist = parsed.term.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byArtist) return { recordingTitle: byArtist[1].trim(), artist: byArtist[2].trim() };
  const hint = parseMusicResultHint(parsed.term, results, { titleOnly: true });
  if (hint) return hint;
  return lyricsIdentity(parsed.term, fetcher, musicCache);
}

// "known" keeps these apart from answers kept before the well-known version came first.
function musicBrainzKey(parsed) {
  return [parsed.kind, parsed.kind !== "artist" && "known", parsed.recordingTitle || parsed.term, parsed.artist]
    .filter(Boolean).join(":").toLowerCase();
}

/** Trims an answer to the candidates worth keeping. */
function candidates(parsed) {
  if (parsed.kind === "recording") return trimRecordings;
  return parsed.kind === "release-group" ? (payload) => rankReleaseGroups(payload, parsed) : (payload) => payload;
}

/**
 * "<song> lyrics": name the song, then show it with its lyrics open. MusicBrainz
 * supplies the card when it answers in time; a throttled (503), slow or missing
 * MusicBrainz match falls back to LRCLIB's record so the lyrics still show.
 */
async function renderLyricsQuery(parsed, context, doFetch, deadline) {
  const empty = { title: "", html: "" };
  if (!(parsed.recordingTitle && parsed.artist)) {
    const identity = await lyricsQueryIdentity(parsed, context?.results, doFetch);
    if (!identity) return empty;
    parsed = { ...parsed, ...identity };
  }
  let byName = null;
  const recordByName = () => (byName ??= findLyricsRecord(
    { title: parsed.recordingTitle, artist: parsed.artist }, doFetch, musicCache,
  ).catch(() => null));
  const payload = await cachedMusicBrainz(doFetch, musicBrainzKey(parsed), buildSearchUrl(parsed), {
    deadline: deadline - LYRICS_RESERVE_MS,
    tries: 2,
    select: candidates(parsed),
    // The words arrive while MusicBrainz is asked again.
    onBusy: recordByName,
  }).catch(() => null);
  const recording = selectRecording(Array.isArray(payload?.recordings) ? payload.recordings : [], parsed);
  if (recording) {
    let lyrics = await findLyrics(lyricsSignature(recording, parsed), doFetch, musicCache).catch(() => null);
    // MusicBrainz may add a translation to the title: 晴天 (Sunny Day).
    if (!lyrics?.length && parsed.lang) lyrics = (await recordByName())?.lines;
    return { title: "", html: wrapTemplate(renderSong(recording, parsed, context, lyrics), parsed) };
  }
  const found = await recordByName();
  if (!found) return empty;
  const song = { ...parsed, recordingTitle: found.title, artist: found.artist };
  return { title: "", html: wrapTemplate(renderSong(lrclibSong(found), song, context, found.lines), parsed) };
}

// Words that can only mean a song. "Letra", "testo" and "текст" are letters and other texts too.
const SONG_WORD_RX = /canci[oó]n|chanson|paroles|songtext|liedtext|\blyrics\b|\blied\b|canzone|m[uú]sica|песн|пісн|поет|поёт|співає|歌|唱/iu;
const LOOK_UPS = 4;

/** What finding out which song is meant may ask, and it never asks twice or more than a few times. */
function songLookUp(doFetch, deadline) {
  const seen = new Map();
  let left = LOOK_UPS;
  const once = (key, ask) => {
    if (!seen.has(key)) seen.set(key, left-- > 0 ? ask().catch(() => []) : []);
    return seen.get(key);
  };
  return {
    search: async (params) => once(JSON.stringify(params), () => cachedSearch(doFetch, musicCache, params)),
    known: async (title) => once(`known:${title}`, async () => {
      const url = new URL(`${MUSICBRAINZ_BASE}/recording`);
      url.search = new URLSearchParams({ query: `+recording:${musicBrainzPhrase(title)} ${KNOWN_RECORDING}`, fmt: "json", limit: String(CANDIDATES) });
      const payload = await cachedMusicBrainz(doFetch, `recording:titled:${title.toLowerCase()}`, url.toString(), { deadline: deadline - LYRICS_RESERVE_MS, tries: 2, select: trimRecordings });
      return (payload?.recordings || []).filter((recording) => titleKeys(recording.title).includes(nameKey(title)))
        .map((recording) => ({ names: creditNames(recording), weight: popularity(recording) })).filter(({ names }) => names.length);
    }),
  };
}

/** The card for a song in another language, or null when it isn't clear which one is meant. */
async function answerSong(one, context, lookUp, doFetch, deadline) {
  const isClear = !one.lyrics || SONG_WORD_RX.test(one.query);
  const show = async (parsed) => {
    if (one.lyrics) return renderLyricsQuery(parsed, context, doFetch, deadline);
    const payload = await cachedMusicBrainz(doFetch, musicBrainzKey(parsed), buildSearchUrl(parsed), { deadline, select: candidates(parsed) });
    const content = payload && (!one.isWhole || termMatch(payload.recordings?.[0], parsed.term)) && renderPayload(payload, parsed, context, [], null);
    return { title: "", html: content ? wrapTemplate(content, parsed) : "" };
  };
  for (const results of [context?.results, []]) {
    const { isGuess = false, ...named } = await songIdentity(one, results, { ...lookUp, isClear }) || {};
    if (named.artist) {
      const answer = await show({ ...one, ...named });
      if (answer.html) return answer;
    }
    // Only the results named that artist, so without them someone else may fit.
    if (!isGuess) break;
  }
  const hint = parseMusicResultHint(one.term, context?.results, { titleOnly: Boolean(one.lyrics) });
  if (one.lyrics && !hint) return null;
  const answer = await show({ ...one, ...hint });
  return answer.html ? answer : null;
}

/** The card for a search in another language. Unlike the English ones, it always needs the name or title to match. */
async function answerInLanguage(asked, context) {
  const baseFetch = typeof context?.fetch === "function" ? context.fetch.bind(context) : runtimeFetch;
  const deadline = Date.now() + SLOT_BUDGET_MS;
  const doFetch = withDeadline(baseFetch, deadline);
  const empty = { title: "", html: "" };
  const lookUp = songLookUp(doFetch, deadline);
  try {
    for (const one of asked) {
      if (one.kind === "artist") {
        const url = new URL(buildSearchUrl(one));
        url.searchParams.set("query", artistSearch(one));
        // Someone better known may be further down.
        url.searchParams.set("limit", "25");
        const payload = await cachedMusicBrainz(doFetch, `artist-known:${one.lang}:${[...(one.also || []), one.term].join("|").toLowerCase()}`, url.toString(), { deadline });
        const artist = selectNamedArtist(payload, one);
        if (artist) return { title: "", html: wrapTemplate(renderArtist(artist, one, context, await artistDiscography(artist, doFetch, deadline)), one) };
        continue;
      }
      if (one.kind === "recording") {
        const answer = await answerSong(one, context, lookUp, doFetch, deadline);
        if (answer) return answer;
        continue;
      }
      for (const term of termVariants(one.term, one.lang)) {
        const parsed = { ...one, term };
        const payload = await cachedMusicBrainz(doFetch, musicBrainzKey(parsed), buildSearchUrl(parsed), { deadline, select: candidates(parsed) });
        if (!termMatch(payload?.["release-groups"]?.[0], term)) continue;
        const content = renderPayload(payload, parsed, context, [], null);
        if (content) return { title: "", html: wrapTemplate(content, parsed) };
      }
    }
  } catch {
    return empty;
  }
  return empty;
}

function wrapTemplate(content, parsed) {
  const source = template || '<div class="music-card">{{content}}</div>';
  const label = parsed?.kind === "artist" || parsed?.kind === "release-group" ? "compactAlbums" : "compactSong";
  return source.replace("{{compact_label}}", label).replace(/\{\{content\}\}/g, () => content);
}

export const slot = {
  id: "music",
  name: "Music / Discography",
  description: "Shows song, artist, and album information from MusicBrainz.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  waitForResults: true,

  async init(ctx) {
    runtimeContext = ctx || null;
    template = ctx?.template || "";
    if (typeof ctx?.fetch === "function") runtimeFetch = ctx.fetch.bind(ctx);
    musicCache = createExtensionCache(ctx, "music", CACHE_TTL_MS);
    lyricsRoute = typeof ctx?.routeUrl === "function" ? ctx.routeUrl("lyrics") : "";
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  trigger(query) {
    return Boolean(parseMusicQuery(query)) || shouldConsiderMusicResults(query) || readOtherLanguages(query).length > 0;
  },

  async execute(query, context) {
    const asked = readOtherLanguages(query, context);
    if (asked.length) return answerInLanguage(asked, context);
    const explicit = parseMusicQuery(query);
    const resultHint = !explicit
      ? implicitMusicHint(query, context?.results)
      : explicit.kind === "recording"
        ? parseMusicResultHint(explicit.term, context?.results)
        : null;
    // A bare name the results agree is a musician: "radiohead", "taylor swift".
    const artistHint = !explicit && !resultHint && shouldConsiderMusicResults(query) &&
      resultsNameArtist(query, context?.results)
      ? { kind: "artist", term: String(query).trim(), exactArtist: true, fromResults: true }
      : null;
    // A title and artist the results have an album page for: "adele 21".
    const albumHint = !explicit && !resultHint && shouldConsiderMusicResults(query) &&
      resultsNameAlbum(query, context?.results)
      ? { kind: "release-group", term: String(query).trim(), fromResults: true }
      : null;
    let parsed =
      explicit?.kind === "recording" && resultHint
        ? { ...explicit, ...resultHint }
        : explicit || resultHint || albumHint || artistHint;
    if (!parsed && shouldConsiderMusicResults(query)) {
      const song = songInResults(query, context?.results);
      if (song) parsed = { kind: "recording", term: String(query).trim(), ...song };
    }
    if (!parsed) return { title: "", html: "" };

    const baseFetch =
      typeof context?.fetch === "function" ? context.fetch.bind(context) : runtimeFetch;
    if (typeof baseFetch !== "function") return { title: "", html: "" };
    const deadline = Date.now() + SLOT_BUDGET_MS;
    const doFetch = withDeadline(baseFetch, deadline);

    // Result titles alone are not evidence of a song: render only a MusicBrainz
    // match, or for a lyrics query the LRCLIB record of the song it named.
    try {
      if (parsed.lyrics) return await renderLyricsQuery(parsed, context, doFetch, deadline);
      const key = musicBrainzKey(parsed);
      const payload = await cachedMusicBrainz(doFetch, key, buildSearchUrl(parsed), {
        deadline,
        select: candidates(parsed),
      });
      if (!payload) return { title: "", html: "" };
      const groups = parsed.kind === "artist"
        ? await artistDiscography(selectArtist(payload, parsed), doFetch, deadline)
        : [];
      const content = renderPayload(payload, parsed, context, groups, null);
      return content ? { title: "", html: wrapTemplate(content, parsed) } : { title: "", html: "" };
    } catch {
      return { title: "", html: "" };
    }
  },
};

const jsonResponse = (body, status, cacheControl = "no-store") => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cacheControl },
});

// Song cards fetch their lyrics here after rendering; only LRCLIB is contacted.
export const routes = [
  {
    method: "get",
    path: "lyrics",
    rateLimit: true,
    handler: async (request) => {
      const params = new URL(request.url).searchParams;
      const read = (name) => String(params.get(name) || "").trim().slice(0, 200);
      const signature = { title: read("track"), artist: read("artist"), album: read("album"), duration: Number(params.get("duration")) || 0 };
      if (!signature.title || !signature.artist) return jsonResponse({ lines: [] }, 400);
      try {
        const lines = await findLyrics(signature, runtimeFetch, musicCache);
        return lines ? jsonResponse({ lines }, 200, "public, max-age=86400") : jsonResponse({ lines: [] }, 404);
      } catch {
        return jsonResponse({ lines: [] }, 502);
      }
    },
  },
];

export default slot;
