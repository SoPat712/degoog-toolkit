// Which headlines of a news search the block shows, and how it writes them.

const MIN_STORIES = 3;
const MAX_LIST = 3;
// The news search must be mostly fresh at the top unless the query asked
// for news: evergreen topics ("python") always have a few fresh articles.
const MIN_FRESH_SHARE = 0.5;
const SHARE_SAMPLE = 20;
const THIN_RESULTS = 6;
const DAY_MS = 86_400_000;
const FUTURE_SKEW_MS = 10 * 60_000;
const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
  "in", "is", "it", "its", "of", "on", "or", "over", "says", "the", "to", "was",
  "were", "will", "with",
]);
// A question needs more than a fresh topic: "is coffee bad for you" has
// fresh coffee news, but the headlines that ask it are old explainers.
const QUESTION_FRESH_SHARE = 0.75;
const QUESTION_WORDS = new Set([
  "can", "could", "currently", "did", "do", "does", "how", "many", "me", "much", "my", "now",
  "our", "really", "right", "should", "still", "today", "we", "what", "whats", "when", "where",
  "which", "who", "whom", "whose", "why", "would", "you", "your",
]);
const OTHER_QUESTION_WORDS = new Set([
  "das", "der", "die", "es", "gibt", "ist", "kann", "man", "sind", "soll", "wann", "warum", "wer", "wie", "wird", "wo",
  "como", "cual", "cuando", "cuanto", "donde", "el", "esta", "la", "las", "los", "por", "que", "quien", "se", "son",
  "comment", "est", "le", "les", "ou", "pourquoi", "quand", "quel", "quelle", "qui", "sont",
  "che", "chi", "come", "cosa", "dove", "gli", "il", "perche", "quale", "quando", "sono",
  "onde", "os", "porque", "qual", "quem", "где", "как", "какой", "когда", "кто", "ли", "почему", "сколько", "что",
  "де", "коли", "скільки", "хто", "чи", "чому", "що", "як", "який",
].map((word) => word.normalize("NFKD").replace(/\p{M}/gu, "")));
const DATE_ONLY_RX = /^(\d{4})-(\d{2})-(\d{2})$/;

function safeLink(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Core keeps publish dates as "YYYY-MM-DD". Noon UTC is the day's midpoint;
// a story dated today never counts as being from the future.
export function publishedTime(value, now) {
  const text = String(value || "").trim();
  const day = text.match(DATE_ONLY_RX);
  if (day) {
    const noon = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12);
    return Number.isFinite(noon) && noon - now < DAY_MS ? Math.min(noon, now) : 0;
  }
  const time = Date.parse(text);
  return Number.isFinite(time) && time <= now + FUTURE_SKEW_MS ? Math.min(time, now) : 0;
}

export const isFresh = (story, now, windowMs) => story.published > 0 && now - story.published <= windowMs;

export function freshShare(stories, now, windowMs) {
  const ranked = stories.slice(0, SHARE_SAMPLE);
  if (!ranked.length) return 0;
  return ranked.filter((story) => isFresh(story, now, windowMs)).length / ranked.length;
}

const headlineWord = (word) => word.toLowerCase().replace(/['’]s$/, "").replace(/s$/, "");

// A lone search word is either a name ("NASA", "Ukraine") or an everyday
// word ("coffee"). Both have fresh news, but only names stay capitalized
// mid-sentence. Title Case headlines capitalize everything, so only
// sentence-case headlines count.
export function looksLikeName(word, stories) {
  const target = headlineWord(word);
  let named = 0;
  let plain = 0;
  for (const story of stories) {
    const words = String(story.title).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
    const long = words.filter((value) => value.length > 3);
    const capitals = long.filter((value) => /^\p{Lu}/u.test(value)).length;
    if (!long.length || capitals / long.length > 0.5) continue;
    words.forEach((value, index) => {
      if (index === 0 || headlineWord(value) !== target) return;
      if (/\p{Lu}/u.test(value)) named += 1;
      else plain += 1;
    });
  }
  return named >= 2 && named >= plain * 3;
}

// German capitalizes every noun ("Kaffee"), so a capital says nothing in its headlines.
const GERMAN_RX = /(?:^|\s)(?:der|die|das|und|mit|für|ist|ein|eine|im|auf|nach|wird|nicht)(?=\s|$)/;
const areGerman = (stories) => stories.filter((story) => GERMAN_RX.test(story.title)).length * 2 > stories.length;

// Chinese has no spaces: "美国大选" is two words, as "us election" is.
const isOneWord = (query) =>
  !query.includes(" ") && !(/^\p{Script=Han}+$/u.test(query) && [...query].length >= 4);

function titleTokens(title) {
  return new Set(
    String(title)
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((word) => word.length > 1 && !STOPWORDS.has(word)) || [],
  );
}

export function similarTitles(a, b) {
  const left = titleTokens(a);
  const right = titleTokens(b);
  if (!left.size || !right.size) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  // A syndicated rewrite often adds words, so containment also counts.
  return shared / (left.size + right.size - shared) >= 0.6 ||
    shared / Math.min(left.size, right.size) >= 0.85;
}

const wordStem = (word) => word.replace(/(?:ments?|ings?|ed|es|s)$/, "");

// "win" matches "wins" and "winning", "impeached" matches "impeachment",
// and "down" never matches "download". Shorter words must match exactly.
export function sameWord(a, b) {
  const [short, long] = [wordStem(a), wordStem(b)].sort((x, y) => x.length - y.length);
  if (short.length < 3) return a === b;
  return long.startsWith(short) && long.length - short.length <= 1;
}

function urlKey(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url;
  }
}

// Results list both the engines that found a story and, from news engines,
// its publisher. Engine labels ("Brave", "SearXNG:brave.news",
// "RSS News · NYT") are skipped; the address names the rest.
export function publisherName(result, engines, href) {
  const isEngine = (name) =>
    engines.some((engine) =>
      name === engine || name.startsWith(`${engine} ·`) || name.startsWith(`${engine.split(" ")[0]}:`));
  const names = Array.isArray(result.sources) ? result.sources : [result.source];
  for (const value of names) {
    const name = typeof value === "string" ? value.trim() : "";
    if (name && name.length <= 60 && !isEngine(name)) return name;
  }
  return hostname(href);
}

// Headlines often end with the publisher ("… - The New York Times",
// "… | Fortune"). Google drops that tail, so it goes when it names the
// publisher or the site, including by initials ("NYT" for nytimes.com).
export function stripPublisher(title, source, href) {
  const match = title.match(/^(.{12,}?)\s+[-–—|]\s+([^-–—|]{2,40})$/);
  if (!match || match[2].trim().split(/\s+/).length > 5) return title;
  const squash = (text) => String(text).toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]/gu, "");
  const tail = squash(match[2]);
  const initials = match[2].trim().split(/\s+/)
    .filter((word) => !/^(?:the|of|and)$/i.test(word))
    .map((word) => word[0])
    .join("")
    .toLowerCase();
  const labels = hostname(href).split(".").slice(0, -1).filter((label) => label.length > 2);
  const names = [squash(source), ...labels].filter((name) => name.length > 2);
  const named = names.some((name) =>
    tail.startsWith(name) || name.includes(tail) || (initials.length > 1 && name.startsWith(initials)));
  return named ? match[1].trim() : title;
}

// `proxied` keeps only same-origin signed proxy URLs; the page supplies it.
function toStory(result, engines, proxied, now) {
  if (!result || typeof result !== "object") return null;
  const href = safeLink(result.url);
  const rawTitle = String(result.title || "").replace(/\s+/g, " ").trim();
  if (!href || !rawTitle) return null;
  const source = publisherName(result, engines, href);
  const thumb = proxied(result.thumbnail) || proxied(result.imageUrl);
  return {
    title: stripPublisher(rawTitle, source, href),
    url: href,
    source,
    published: publishedTime(result.publishedAt, now),
    dateOnly: DATE_ONLY_RX.test(String(result.publishedAt || "").trim()),
    // The featured story shows a large image; imageUrl is usually bigger.
    image: proxied(result.imageUrl) || thumb,
    thumb,
    favicon: proxied(result.favicon),
  };
}

// Distinct top headlines that carry most of the question's topic words,
// for "is outlook down": at least three, and mostly fresh.
function echoesAreFresh(ranked, words, now, windowMs) {
  const need = Math.ceil((words.length * 2) / 3);
  const echoes = [];
  for (const story of ranked.slice(0, SHARE_SAMPLE)) {
    const title = [...titleTokens(story.title)];
    if (words.filter((word) => title.some((token) => sameWord(word, token))).length < need) continue;
    if (echoes.some((kept) => urlKey(kept.url) === urlKey(story.url) || similarTitles(kept.title, story.title))) continue;
    echoes.push(story);
  }
  const fresh = echoes.filter((story) => isFresh(story, now, windowMs)).length;
  return fresh >= MIN_STORIES && fresh / echoes.length >= MIN_FRESH_SHARE;
}

// "die" and "come" only ask something in a question that begins in German or Italian. "was" could be English.
function questionWords(query) {
  const [first, second] = query.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/);
  return OTHER_QUESTION_WORDS.has(first === "was" ? second : first) ? OTHER_QUESTION_WORDS : QUESTION_WORDS;
}

function questionHasNews(ranked, query, share, now, windowMs) {
  const asking = questionWords(query);
  const words = [...titleTokens(query)].filter((word) => !asking.has(word));
  // One topic word ("what is inflation") asks for a definition.
  if (words.length < 2) return false;
  return share >= QUESTION_FRESH_SHARE || echoesAreFresh(ranked, words, now, windowMs);
}

// Applies the gates and picks a featured story plus a short list, or
// returns null. Explicit news searches skip the share and name checks.
export function pickStories(results, { query, explicit, question, windowMs, engines = [], proxied, now }) {
  const ranked = (Array.isArray(results) ? results : [])
    .map((result) => toStory(result, engines, proxied, now))
    .filter(Boolean);
  if (!explicit) {
    const share = ranked.length >= THIN_RESULTS ? freshShare(ranked, now, windowMs) : 0;
    if (share < MIN_FRESH_SHARE) return null;
    const fresh = ranked.filter((story) => isFresh(story, now, windowMs));
    if (isOneWord(query) && (!looksLikeName(query, fresh) || (share < QUESTION_FRESH_SHARE && areGerman(fresh)))) return null;
    if (question && !questionHasNews(ranked, query, share, now, windowMs)) return null;
  }
  const picked = [];
  const urls = new Set();
  for (const story of ranked) {
    if (picked.length >= MAX_LIST + 3) break;
    if (!isFresh(story, now, windowMs) || urls.has(urlKey(story.url))) continue;
    if (picked.some((kept) => similarTitles(kept.title, story.title))) continue;
    urls.add(urlKey(story.url));
    picked.push(story);
  }
  if (picked.length < MIN_STORIES) return null;
  return { ...splitLead(picked), pool: picked };
}

// Google's featured story always has a picture. With none to show, every
// story goes in the list instead of a text-only lead beside it.
export function splitLead(pool) {
  const lead = pool.find((story) => story.image);
  if (!lead) return { lead: null, list: pool.slice(0, MAX_LIST + 1) };
  return { lead, list: pool.filter((story) => story !== lead).slice(0, MAX_LIST) };
}

export function relativeTime(story, now, locale) {
  let value;
  let unit;
  if (story.dateOnly) {
    // Whole days, so "today" and "yesterday" rather than a made-up hour.
    value = Math.min(0, Math.floor(story.published / DAY_MS) - Math.floor(now / DAY_MS));
    unit = "day";
  } else {
    const minutes = Math.max(1, Math.floor((now - story.published) / 60_000));
    [value, unit] = minutes < 60 ? [-minutes, "minute"]
      : minutes < 1440 ? [-Math.floor(minutes / 60), "hour"]
        : [-Math.floor(minutes / 1440), "day"];
  }
  for (const tag of [locale, undefined]) {
    try {
      const text = new Intl.RelativeTimeFormat(tag, { numeric: "auto" }).format(value, unit);
      return text.charAt(0).toLocaleUpperCase(tag) + text.slice(1);
    } catch {
      // Invalid or unsupported locale tag; fall back to the browser's.
    }
  }
  return "";
}
