import { parseBookResultHint, selectHintedBook, shouldConsiderBookResults } from "../result-hints.ts";
import { bookSubjects, editionDates, plainDescription, selectAuthorBooks } from "../catalog.ts";
import { createHardcoverClient } from "../hardcover.ts";
import { readSearchPhrases } from "../search-phrases.ts";
import { findTranslated, hasArticleOf } from "../translated.ts";

let template = '<article class="books-card" data-theme-panel-title="{{ t:plugin-books.name }}" data-compact-label="{{ t:plugin-books.compactMore }}" aria-label="{{ t:plugin-books.information }}">{{CONTENT}}</article>';
let pluginFetch = (...args) => fetch(...args);
let bookCache = null;
let proxyCover = null;
let inOtherLanguages = () => [];
const hardcover = createHardcoverClient();

const OPEN_LIBRARY_SEARCH = "https://openlibrary.org/search.json";
const SEARCH_FIELDS =
  "key,title,subtitle,author_name,first_publish_year,publish_date,edition_count,isbn,subject,cover_i,public_scan_b,ebook_access,ratings_average,ratings_count,number_of_pages_median";
const USER_AGENT =
  "degoog-toolkit/1.0 (https://github.com/SoPat712/degoog-toolkit)";
const CACHE_TTL_MS = 6 * 60 * 60_000;
const DESCRIPTION_TTL_MS = 7 * 24 * 60 * 60_000;
const FETCH_TIMEOUT_MS = 6_000;
// "book" as a verb: "book a cheap flight", "book train tickets", "book doctor appointment".
const BOOKING_LEAD_RX =
  /^(?:a|an|my|our|your|cheap|cheapest|last[\s-]minute|online|now|direct|same[\s-]day)\b/i;
const BOOKING_TARGETS = new Set([
  "appointment", "appointments", "bus", "buses", "cab", "cabs", "campsite", "car", "cars",
  "coach", "consultation", "court", "cruise", "cruises", "dentist", "doctor", "ferry",
  "flight", "flights", "haircut", "holiday", "hostel", "hotel", "hotels", "lesson",
  "lessons", "lyft", "massage", "meeting", "motel", "parking", "reservation",
  "reservations", "restaurant", "ride", "room", "rooms", "seat", "seats", "session",
  "spa", "stay", "table", "taxi", "test", "ticket", "tickets", "tour", "tours", "train",
  "trains", "trip", "trips", "uber", "vacation", "venue",
]);
const BOOKING_LAST_TARGETS = new Set([
  "appointment", "appointments", "flight", "flights", "lesson", "lessons", "rental",
  "reservation", "reservations", "ride", "room", "rooms", "session", "stay", "table",
  "ticket", "tickets", "tour", "tours", "trip",
]);
// "book club", "book cover maker", "book report": the noun "book" plus a topic.
const BOOK_PREFIX_COMPOUNDS = new Set([
  "bag", "bags", "binding", "box", "case", "cases", "club", "clubs", "cover", "covers", "deals",
  "depository", "end", "ends", "fair", "festival", "holder", "jacket", "keeper", "keeping", "lamp",
  "lamps", "launch", "light", "lights", "list", "lists", "mark", "marks", "nook", "of", "publisher",
  "publishers", "rack", "racks", "recommendations", "report", "reports", "review", "reviews",
  "sale", "sales", "shelf", "shelves", "shop", "signing", "stand", "store", "stores", "summary",
  "swap", "tabs", "tok", "tracker", "trailer", "value", "worm",
]);
// "address book", "graphic novel", "write a book": a compound or a generic object.
const BOOK_SUFFIX_STOPS = new Set([
  "a", "an", "another", "any", "each", "every", "her", "his", "my", "one", "our", "some",
  "that", "the", "their", "these", "this", "those", "your",
  "audio", "best", "e", "favorite", "favourite", "first", "free", "good", "great",
  "kindle", "latest", "new", "next",
  "account", "activity", "blue", "address", "appointment", "bank", "board", "check", "cheque",
  "club", "coloring", "colouring", "comic", "cook", "coupon", "date", "exercise", "face",
  "guest", "guide", "hand", "hymn", "log", "note", "pass", "phone", "photo", "picture",
  "prayer", "recipe", "reservation", "rule", "scrap", "sketch", "song", "sticker",
  "story", "telephone", "text", "visitor", "visitors", "work", "year",
  "debut", "graphic", "light", "visual", "web",
]);
const HOW_TO_RX = /^how\s+(?:to|do|does|did|can|could|should|would|many|much|long|often)\b/i;
const GENERIC_BOOK_REQUEST_RX =
  /^(?:a|an|the|this|that|best|good|new|(?:i|we)\s+(?:need|want)(?:\s+(?:a|an|the))?|(?:find|recommend|show|suggest)(?:\s+me)?(?:\s+(?:a|an|the))?|looking\s+for(?:\s+(?:a|an|the))?)$/i;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Ten digits set out like a telephone number; an ISBN's last group is a single check digit.
const PHONE_NUMBER_RX = /^\d{3}[\s-]\d{3}[\s-]\d{4}$/;

const bookWords = (value) => String(value).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

function isBookingRequest(term) {
  const words = bookWords(term);
  const first = words[0] === "the" ? words[1] : words[0];
  return BOOKING_LEAD_RX.test(term) || BOOKING_TARGETS.has(first) ||
    BOOK_PREFIX_COMPOUNDS.has(first) || BOOKING_LAST_TARGETS.has(words[words.length - 1]);
}

function validIsbn(value) {
  const isbn = String(value || "").replace(/[^\dX]/gi, "").toUpperCase();
  if (isbn.length === 10) {
    return (
      isbn.split("").reduce((sum, digit, index) => {
        const number = digit === "X" && index === 9 ? 10 : Number(digit);
        return sum + number * (10 - index);
      }, 0) % 11 ===
      0
    );
  }
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  const sum = isbn
    .slice(0, 12)
    .split("")
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(isbn[12]);
}

export function parseBookQuery(query) {
  const raw = String(query || "").trim();
  if (!raw || raw.length > 180) return null;

  const isbnCandidate = raw
    .replace(/^isbn(?:-1[03])?\s*:?\s*/i, "")
    .trim();
  if (/^[\dXx\s-]+$/.test(isbnCandidate) && validIsbn(isbnCandidate) && !PHONE_NUMBER_RX.test(raw)) {
    return {
      kind: "isbn",
      term: isbnCandidate.replace(/[^\dX]/gi, "").toUpperCase(),
    };
  }

  const author = raw.match(/^books?\s+by\s+(.+)$/i);
  if (author?.[1]?.trim().length >= 2) {
    return { kind: "author", term: author[1].trim() };
  }

  if (HOW_TO_RX.test(raw)) return null;

  // Without a colon, "novel X" is the adjective ("novel coronavirus").
  const prefixed = raw.match(/^(book|novel)(\s*:)?\s+(.+)$/i);
  const suffixed = raw.match(/^(.+?)\s+(?:book|novel)$/i);
  if (prefixed) {
    const term = prefixed[3].trim();
    if (!prefixed[2] && (/^novel$/i.test(prefixed[1]) || isBookingRequest(term))) return null;
    return term.length >= 2 ? { kind: "title", term } : null;
  }

  const term = (suffixed?.[1] || "").trim();
  const words = bookWords(term);
  if (GENERIC_BOOK_REQUEST_RX.test(term) || BOOK_SUFFIX_STOPS.has(words[words.length - 1])) return null;
  return term.length >= 2 ? { kind: "title", term } : null;
}

/** Books asked for in another language: [{ kind, term, lang }], the page's language first. */
function readOtherLanguages(query, context) {
  const home = String(context?.locale || context?.lang || "").split(/[-_]/)[0].toLowerCase();
  const readings = inOtherLanguages(query);
  // "libro de recetas" is no title in Spanish, so it isn't an Italian one either.
  if (readings.some(({ values }) => !values.author && !values.title)) return [];
  return readings.flatMap(({ search, lang, values }) => {
    const isBoth = Boolean(values.author && values.title);
    const term = isBoth ? `${values.title} ${values.author}`.trim() : String(values.author || values.title).trim();
    // "roman" is a first name too: "roman polanski".
    if (term.length < 2 || (search.startsWith("novel ") && !term.includes(" "))) return [];
    // "summer romance" and "korean drama" are English.
    const isStory = search.startsWith("story ") || (search.startsWith("novel ") && /\bromance\b/i.test(query));
    if (isStory && lang !== home && !/\p{Script=Cyrillic}/u.test(term) && !hasArticleOf(lang, term)) return [];
    // One book "of" something may be called that: "livro do desassossego".
    // "quién escribió imagine" may be about a song, and "nouvelle star" about a show.
    return [{ kind: values.title ? "title" : search.startsWith("book ") ? "either" : "author", term, lang, isBoth, halves: isBoth ? { title: values.title, author: values.author } : null, isLoose: search.startsWith("who wrote ") || (isStory && !/\p{Script=Cyrillic}/u.test(term)), isStrict: isStory || search.startsWith("who wrote ") }];
  }).sort((a, b) => Number(b.lang === home) - Number(a.lang === home) ||
    Number(hasArticleOf(b.lang, b.term)) - Number(hasArticleOf(a.lang, a.term))).slice(0, 2);
}

const titleWords = (value) =>
  bookWords(String(value ?? "").normalize("NFKD").replace(/[\p{M}'\u2019]/gu, "")).filter((word) => !/^(?:a|an|the)$/.test(word));

// Catalogs rank by popularity, so the first hit for "green book" is Anne of Green Gables. A hit counts when
// the search spells out its title, or starts it with two words ("harry potter book"). A looser one ("gatsby
// book") needs a search result that names the book.
function matchesTitle(title, doc, parsed, results) {
  const key = titleWords(title).join(" ");
  const term = titleWords(parsed.term);
  const authors = new Set(titleWords((doc.author_name || []).join(" ")));
  const withoutAuthor = term.filter((word) => !authors.has(word)).join(" ");
  if (!key) return false;
  if ([key, titleWords(String(title).split(/[:(]/)[0]).join(" ")].some((name) => name === term.join(" ") || name === withoutAuthor)) return true;
  // "stephen king book" names the author, and a boxed set called after him is no answer.
  if (!withoutAuthor) return false;
  if (term.length > 1 && key.startsWith(`${term.join(" ")} `)) return true;
  return key.includes(" ") && (Array.isArray(results) ? results : []).slice(0, 8)
    .some((result) => ` ${titleWords(result?.title).join(" ")} `.includes(` ${key} `));
}

function selectTitledBook(docs, parsed, query, results) {
  // A translated work is listed under its first title; an edition carries the one people search.
  const candidates = (Array.isArray(docs) ? docs : []).slice(0, 5).flatMap((doc) =>
    [doc?.title, ...(doc?.editions?.docs || []).map((edition) => edition?.title)]
      .filter((title) => typeof title === "string")
      .flatMap((title) => [title, ...title.split(" / ")])
      .map((title) => ({ ...doc, title })));
  // "the jungle book" is a title of its own before it is a book called "The Jungle".
  const whole = bookWords(query).join(" ");
  return candidates.find((doc) => bookWords(doc.title).join(" ") === whole) ||
    candidates.find((doc) => matchesTitle(doc.title, doc, parsed, results)) || null;
}

function createCache(ctx) {
  if (typeof ctx?.useCache === "function") {
    return ctx.useCache("ext:books:open-library", CACHE_TTL_MS);
  }
  return typeof ctx?.createCache === "function"
    ? ctx.createCache(CACHE_TTL_MS)
    : null;
}

async function fetchJson(url, fetcher) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetcher(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Open Library returned ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const searchWords = (term) => term.replace(/[^\p{L}\p{M}\p{N}'’.-]+/gu, " ").trim();

async function searchTranslated(kind, term, lang, fetcher) {
  const params = new URLSearchParams({
    limit: kind === "author" ? "16" : kind === "q" || kind === "halves" ? "10" : "5",
    fields: `${SEARCH_FIELDS},author_alternative_name${kind === "author" ? "" : ",work.description,editions,editions.title"}`,
    // Colons and quotes are search commands there. One command asks for every way of telling the title from the author,
    // whose name the catalog may have in Latin letters only.
    ...(kind === "halves" ? { q: term.map(({ title, author }) => /\p{Script=Latin}/u.test(author)
      ? `(title:"${searchWords(title)}" AND author:"${searchWords(author)}")` : `title:"${searchWords(title)}"`).join(" OR ") } : { [kind]: searchWords(term) }),
    lang,
  });
  if (kind === "author") params.set("sort", "readinglog");
  const data = await cachedJson(params.toString(), `${OPEN_LIBRARY_SEARCH}?${params}`, fetcher);
  return Array.isArray(data?.docs) ? data.docs : [];
}

function safeWorkKey(value) {
  return /^\/works\/OL\d+W$/i.test(String(value || "")) ? value : "";
}

async function cachedJson(key, url, fetcher, ttl = CACHE_TTL_MS, prefetched = null) {
  const cached = bookCache ? await bookCache.get(key) : null;
  if (cached) return cached;
  const data = prefetched || await fetchJson(url, fetcher);
  if (bookCache) await bookCache.set(key, data, ttl);
  return data;
}

function proxiedCover(doc, context) {
  const coverId = Number(doc.cover_i);
  const imageUrl = doc._coverUrl || (Number.isInteger(coverId) && coverId > 0
    ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : "");
  if (!imageUrl) return "";
  const sign = typeof context?.signProxyUrl === "function"
    ? (url) => context.signProxyUrl(url) : proxyCover;
  if (!sign) return "";
  try {
    const signed = sign(imageUrl);
    return typeof signed === "string" ? signed : "";
  } catch {
    return "";
  }
}

function bookUrl(doc, term) {
  if (doc._source === "Hardcover") return doc._url || `https://hardcover.app/search?q=${encodeURIComponent(term)}`;
  const workKey = safeWorkKey(doc.key);
  return workKey ? `https://openlibrary.org${workKey}`
    : `https://openlibrary.org/search?q=${encodeURIComponent(term)}`;
}

function renderBook(doc, parsed, context, description = "") {
  const title = String(doc.title || "").trim();
  if (!title) return "";

  const primaryUrl = bookUrl(doc, parsed.term);
  const accessUrl = doc._accessUrl || (doc._source === "Hardcover" ? "" : primaryUrl);
  const source = doc._source === "Hardcover" ? "Hardcover" : "Open Library";
  const authors = Array.isArray(doc.author_name)
    ? doc.author_name.filter(Boolean).slice(0, 4)
    : [];
  const subjects = bookSubjects(doc.subject);
  const dates = editionDates(doc.publish_date, context?.locale || context?.lang);
  const isbns = Array.isArray(doc.isbn)
    ? doc.isbn.filter(validIsbn)
    : [];
  const primaryIsbn = parsed.kind === "isbn" ? parsed.term
    : isbns.find((isbn) => String(isbn).length === 13) || isbns[0] || "";
  const editionCount = Number(doc.edition_count) || 0;
  const cover = proxiedCover(doc, context);
  const access = doc.ebook_access === "printdisabled" ? ""
    : doc.public_scan_b === true || doc.ebook_access === "public" ? "readFree"
    : doc.ebook_access === "borrowable" ? "borrow" : "";
  const pages = Number(doc.number_of_pages_median);
  const rating = Number(doc.ratings_average);
  const ratingsCount = Number(doc.ratings_count);
  const ratingMarkup = Number.isFinite(rating) && rating > 0 && rating <= 5
    ? `<p class="books-card__rating"><span aria-hidden="true">★</span> ${rating.toFixed(1)} / 5${Number.isInteger(ratingsCount) && ratingsCount > 0 ? ` <span>(${ratingsCount} {{ t:plugin-books.ratings }})</span>` : ""}</p>`
    : "";

  const coverMarkup = cover
    ? `<img class="books-card__cover" src="${escapeHtml(cover)}" alt="{{ t:plugin-books.cover }} ${escapeHtml(title)}" loading="lazy">`
    : '<div class="books-card__cover books-card__cover--empty" aria-hidden="true">📚</div>';
  const authorMarkup = authors.length
    ? `<p class="books-card__authors">{{ t:plugin-books.by }} ${authors.map(escapeHtml).join(", ")}</p>`
    : "";
  const metadata = [
    Number.isInteger(Number(doc.first_publish_year)) && Number(doc.first_publish_year) > 0 ? `{{ t:plugin-books.firstPublished }} ${Number(doc.first_publish_year)}` : "",
    editionCount ? `${editionCount} {{ t:plugin-books.${editionCount === 1 ? "edition" : "editions"} }}` : "",
    Number.isInteger(pages) && pages > 0 ? `${pages} {{ t:plugin-books.pages }}` : "",
    doc._series ? `${doc._series}${doc._seriesPosition ? ` #${doc._seriesPosition}` : ""}` : "",
    Number(doc._readers) > 0 ? `${Number(doc._readers)} {{ t:plugin-books.readers }}` : "",
    doc._ebook ? "{{ t:plugin-books.ebook }}" : "",
    doc._audiobook ? "{{ t:plugin-books.audiobook }}" : "",
    primaryIsbn ? `ISBN ${primaryIsbn}` : "",
  ].filter(Boolean);
  const editionMarkup = dates.length
    ? `<section class="books-card__section"><h3>{{ t:plugin-books.editions }}</h3><p>${dates
        .map(escapeHtml)
        .join(" · ")}</p></section>`
    : "";
  const subjectMarkup = subjects.length
    ? `<section class="books-card__section"><h3>{{ t:plugin-books.subjects }}</h3><div class="books-card__chips">${subjects
        .map((subject) => `<span>${escapeHtml(subject)}</span>`)
        .join("")}</div></section>`
    : "";
  const libraryQuery = parsed.kind === "isbn" ? `bn:${parsed.term}` : `${title} ${authors[0] || ""}`.trim();
  const libraryLink = `<a href="https://search.worldcat.org/search?q=${encodeURIComponent(libraryQuery)}" target="_blank" rel="noopener noreferrer">{{ t:plugin-books.libraries }}</a>`;
  const discoveryQuery = encodeURIComponent(`${title} ${authors[0] || ""}`.trim());
  const moodMarkup = Array.isArray(doc._moods) && doc._moods.length
    ? `<section class="books-card__section"><h3>{{ t:plugin-books.moods }}</h3><div class="books-card__chips">${doc._moods.slice(0, 5).map((mood) => `<span>${escapeHtml(mood)}</span>`).join("")}</div></section>` : "";
  const warningsMarkup = Array.isArray(doc._warnings) && doc._warnings.length
    ? `<details class="books-card__synopsis"><summary>{{ t:plugin-books.contentWarnings }}</summary><div class="books-card__chips">${doc._warnings.slice(0, 10).map((warning) => `<span>${escapeHtml(warning)}</span>`).join("")}</div></details>` : "";

  return `
    <div class="books-card__short" data-compact-only hidden>
      ${coverMarkup}
      <div>
        <h2>${escapeHtml(title)}</h2>
        ${authorMarkup}
        ${ratingMarkup}
        ${metadata.length ? `<p>${metadata.slice(0, 2).map(escapeHtml).join(" · ")}</p>` : ""}
      </div>
    </div>
    <div class="books-card__layout" data-compact-more>
      <div class="books-card__media">${coverMarkup}</div>
      <div class="books-card__content">
        <p class="books-card__eyebrow">${source}</p>
        <h2>${escapeHtml(title)}</h2>
        ${typeof doc.subtitle === "string" && doc.subtitle.trim() ? `<p class="books-card__subtitle">${escapeHtml(doc.subtitle)}</p>` : ""}
        ${authorMarkup}
        ${ratingMarkup}
        <div class="books-card__meta">${metadata
          .map((item) => `<span>${escapeHtml(item)}</span>`)
          .join("")}</div>
        ${editionMarkup}
        ${description ? `<details class="books-card__synopsis"><summary>{{ t:plugin-books.synopsis }}</summary><p>${escapeHtml(description)}</p></details>` : ""}
        ${subjectMarkup}
        ${moodMarkup}
        ${warningsMarkup}
        <nav class="books-card__links" aria-label="{{ t:plugin-books.links }}">
          <a class="books-card__primary" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer">{{ t:plugin-books.view }}</a>
          ${access && accessUrl ? `<a href="${escapeHtml(accessUrl)}" target="_blank" rel="noopener noreferrer">{{ t:plugin-books.${access} }}</a>` : ""}
          ${libraryLink}
        </nav>
        <nav class="books-card__discovery" aria-label="{{ t:plugin-books.findOn }}">
          <span>{{ t:plugin-books.findOn }}</span>
          <a href="https://openlibrary.org/search?q=${discoveryQuery}" target="_blank" rel="noopener noreferrer">Open Library</a>
          <a href="https://hardcover.app/search?q=${discoveryQuery}" target="_blank" rel="noopener noreferrer">Hardcover</a>
          <a href="https://www.goodreads.com/search?q=${discoveryQuery}" target="_blank" rel="noopener noreferrer">Goodreads</a>
          <a href="https://app.thestorygraph.com/browse?search_term=${discoveryQuery}" target="_blank" rel="noopener noreferrer">StoryGraph</a>
        </nav>
      </div>
    </div>`;
}

function renderAuthorBooks(docs, parsed, context) {
  const books = selectAuthorBooks(docs, parsed.term);
  if (!books.length) return "";
  const words = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const wanted = words(parsed.term);
  const author = books[0].author_name.find((name) => wanted.every((token) => words(name).includes(token)));
  const url = books[0]._source === "Hardcover" ? `https://hardcover.app/search?q=${encodeURIComponent(author)}`
    : `https://openlibrary.org/search?author=${encodeURIComponent(author)}`;
  const slides = books.map((doc) => {
    const href = bookUrl(doc, `${doc.title} ${author}`);
    const cover = proxiedCover(doc, context);
    const year = Number(doc.first_publish_year);
    return `<a class="books-card__slide" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
      ${cover ? `<img class="books-card__cover" src="${escapeHtml(cover)}" alt="" loading="lazy">` : '<span class="books-card__cover books-card__cover--empty" aria-hidden="true">📚</span>'}
      <span class="books-card__slide-title">${escapeHtml(doc.title)}</span>
      ${Number.isInteger(year) && year > 0 ? `<span class="books-card__slide-meta">${year}</span>` : ""}
    </a>`;
  }).join("");
  const covers = books.slice(0, 4).map((doc) => {
    const cover = proxiedCover(doc, context);
    return cover ? `<a href="${escapeHtml(bookUrl(doc, `${doc.title} ${author}`))}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(doc.title)}"><img class="books-card__cover" src="${escapeHtml(cover)}" alt="${escapeHtml(doc.title)}" loading="lazy"></a>` : "";
  }).join("");
  return `<p class="books-card__eyebrow">{{ t:plugin-books.author }}</p>
    <h2>${escapeHtml(author)}</h2>
    <p class="books-card__authors">{{ t:plugin-books.booksByAuthor }}</p>
    ${covers ? `<div class="books-card__short-covers" data-compact-only hidden>${covers}</div>` : ""}
    <div class="books-card__carousel"${covers ? " data-compact-more" : ""} tabindex="0" role="region" aria-label="{{ t:plugin-books.booksByAuthor }}">${slides}</div>
    <nav class="books-card__links"${covers ? " data-compact-more" : ""}><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">{{ t:plugin-books.viewAll }}</a></nav>`;
}

export const slot = {
  id: "books",
  name: "Books / ISBN",
  description: "Shows book details, ratings, synopses, author collections, and library links.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["knowledge-panel", "full-width-above-results"],
  waitForResults: true,
  settingsSchema: [{
    key: "hardcoverToken", label: "Hardcover API token", type: "password", secret: true,
    description: "Optional. Add your token from Hardcover account settings → Hardcover API. Books uses Hardcover first and falls back to Open Library. The token stays on the server. Only read:catalog:search is needed; read:catalog also includes it. Paste the complete hc_pat_ token.",
  }],

  configure(settings = {}) {
    hardcover.configure(settings.hardcoverToken);
  },

  async init(ctx) {
    if (ctx?.template) template = ctx.template;
    if (typeof ctx?.fetch === "function") {
      pluginFetch = (...args) => ctx.fetch(...args);
    }
    bookCache = createCache(ctx);
    proxyCover = typeof ctx?.signProxyUrl === "function" ? (url) => ctx.signProxyUrl(url) : null;
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  trigger(query) {
    return Boolean(parseBookQuery(query)) || shouldConsiderBookResults(query) || readOtherLanguages(query).length > 0;
  },

  async execute(query, context) {
    const explicit = parseBookQuery(query);
    const asked = explicit ? [] : readOtherLanguages(query, context);
    const hint = explicit || asked.length ? null : parseBookResultHint(query, context?.results);
    let parsed = explicit || hint || asked[0];
    if (!parsed) return { html: "" };

    const params = new URLSearchParams({
      limit: parsed.kind === "author" ? "16" : parsed.kind === "title" ? "5" : "1",
      fields:
        SEARCH_FIELDS +
        (parsed.kind === "author" ? "" : ",work.description") +
        (parsed.kind === "title" ? ",editions,editions.title" : ""),
    });
    if (hint) {
      params.set("q", hint.workKey ? `key:${hint.workKey}` : hint.term);
      if (hint.author) params.set("author", hint.author);
    } else {
      params.set(parsed.kind, parsed.term);
    }
    if (parsed.kind === "title") {
      const lang = String(context?.locale || context?.lang || "en").split(/[-_]/)[0];
      params.set("lang", /^[a-z]{2}$/i.test(lang) ? lang.toLowerCase() : "en");
    }
    if (parsed.kind === "author") params.set("sort", "readinglog");
    const cacheKey = params.toString();

    try {
      const fetcher =
          typeof context?.fetch === "function"
            ? (...args) => context.fetch(...args)
            : pluginFetch;
      let data = null;
      let note = "";
      if (hardcover.isConfigured() && (!hint || hint.author)) {
        try {
          const translated = asked.length ? await findTranslated(asked, query, context?.results, (kind, term) =>
            // One catalog search covers titles and authors alike.
            kind === "title" ? Promise.resolve([]) : hardcover.search(kind === "author" ? { kind, term } : { kind: "title", term: kind === "halves" ? term[0].title : term }, fetcher, bookCache)) : null;
          if (translated) parsed = translated.parsed;
          const docs = translated?.docs || (asked.length ? [] : await hardcover.search(parsed, fetcher, bookCache));
          const selected = asked.length ? (parsed.kind === "author" ? selectAuthorBooks(docs, parsed.term) : docs) : parsed.kind === "author" ? selectAuthorBooks(docs, parsed.term)
            : hint ? [selectHintedBook(docs, { ...hint, workKey: "" })].filter(Boolean)
            : parsed.kind === "isbn" ? docs.filter((doc) => doc.isbn?.some((isbn) => String(isbn).replace(/[\s-]/g, "").toUpperCase() === parsed.term))
            : [selectTitledBook(docs, parsed, query, context?.results)].filter(Boolean);
          if (selected.length) data = { docs: selected };
          else note = "hardcoverNoMatch";
        } catch (error) {
          note = error?.reason === "format" ? "hardcoverFormat"
            : error?.reason === "auth" ? "hardcoverAuth"
            : error?.reason === "scope" ? "hardcoverScope"
            : error?.reason === "forbidden" ? "hardcoverForbidden"
            : error?.reason === "limit" ? "hardcoverLimit" : "hardcoverUnavailable";
        }
      }
      if (!data && asked.length) {
        const found = await findTranslated(asked, query, context?.results, (kind, term, lang) => searchTranslated(kind, term, lang, fetcher));
        if (!found) return { html: "" };
        parsed = found.parsed;
        data = found;
      }
      if (!data) data = await cachedJson(cacheKey, `${OPEN_LIBRARY_SEARCH}?${params}`, fetcher);
      const cardTemplate = parsed.kind === "author" ? template.replace("books.compactMore", "books.compactAuthor") : template;
      const wrap = (content) => ({ title: "Books / ISBN", html: content ? cardTemplate.replace("{{CONTENT}}", content +
        (note ? `<p class="books-card__note">{{ t:plugin-books.${note} }}</p>` : "")) : "" });
      if (parsed.kind === "author") {
        const content = renderAuthorBooks(data?.docs, parsed, context);
        return wrap(content);
      }
      let doc = data?.docs?.[0]?._source === "Hardcover" || asked.length ? data.docs[0]
        : hint ? selectHintedBook(data?.docs, hint)
        : parsed.kind === "title" ? selectTitledBook(data?.docs, parsed, query, context?.results) : data?.docs?.[0];
      if (doc?._source === "Hardcover") {
        const isbn = Array.isArray(doc.isbn) ? doc.isbn.find(validIsbn) : "";
        if (isbn) {
          try {
            const accessParams = new URLSearchParams({ isbn, limit: "1", fields: "key,ebook_access,public_scan_b" });
            const accessData = await cachedJson(`access:${isbn}`, `${OPEN_LIBRARY_SEARCH}?${accessParams}`, fetcher, DESCRIPTION_TTL_MS);
            const access = accessData?.docs?.[0];
            const accessKey = safeWorkKey(access?.key);
            if (accessKey) doc = { ...doc, ebook_access: access.ebook_access, public_scan_b: access.public_scan_b,
              _accessUrl: `https://openlibrary.org${accessKey}` };
          } catch {}
        }
      }
      const workKey = safeWorkKey(doc?.key);
      let description = plainDescription(doc?._description);
      if (doc?.title && workKey) {
        try {
          const prefetched = typeof doc.description === "string" || typeof doc.description?.value === "string"
            ? { description: doc.description } : null;
          const work = await cachedJson(`work:${workKey}`, `https://openlibrary.org${workKey}.json`, fetcher, DESCRIPTION_TTL_MS, prefetched);
          description = plainDescription(work?.description);
        } catch {}
      }
      const content = renderBook(doc || {}, parsed, context, description);
      return wrap(content);
    } catch (error) {
      console.warn(`[books] Open Library did not answer: ${error?.name === "AbortError" ? `nothing in ${FETCH_TIMEOUT_MS / 1000} s` : error?.message || error}`);
      return { html: "" };
    }
  },
};

export const slotPlugin = slot;
export default slot;
