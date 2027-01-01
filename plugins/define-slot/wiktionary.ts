// Entries for words of other languages. English Wiktionary explains them in English, grouped by language, so the
// one asked for can be told from words that are spelled the same: "Gift" is poison in German.

const DEFINITION_API = "https://en.wiktionary.org/api/rest_v1/page/definition";
const PAGE_API = "https://en.wiktionary.org/api/rest_v1/page/html";
const SEARCH_API = "https://en.wiktionary.org/w/api.php";
export const WIKTIONARY_USER_AGENT =
  "Degoog-Toolkit-Dictionary/1.0 (https://github.com/SoPat712/degoog-toolkit)";

// The heading each language has on a Wiktionary page.
export const SECTIONS = {
  en: "English", de: "German", es: "Spanish", fr: "French", it: "Italian", pt: "Portuguese",
  ru: "Russian", uk: "Ukrainian", zh: "Chinese",
};

// Core drops a slot after ten seconds, and one card can take several requests.
const BUDGET_MS = 8500;
const FOUND_TTL_MS = 6 * 60 * 60 * 1000;
const MISSING_TTL_MS = 30 * 60 * 1000;
const NAME_RE = /\b(?:given name|surname)\b/i;

export function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#x22;/gi, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function cleanHtmlText(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanWiktionaryText(value) {
  return cleanHtmlText(value)
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (entity, code) => {
      const point = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : parseInt(code, 10);
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : entity;
    })
    .replace(/&(nbsp|ndash|mdash|hellip|lsquo|rsquo|ldquo|rdquo);/g, (_, name) => ({
      nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
    })[name]).replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

// Inline markup without the spaces that keep block elements apart: "( poison )" is "(poison)".
const inlineText = (html) => cleanWiktionaryText(String(html || "").replace(/<\/?(?:a|abbr|b|bdi|em|i|small|span|strong|sub|sup)\b[^>]*>/gi, ""));

/** Spellings with other accents, which a page lists at its top: "felicità" on the one for "felicita". */
function otherAccents(html, word) {
  const top = html.slice(0, 30000).replace(/ data-mw='[^']*'/g, "");
  const note = top.match(/class="disambig-see-also"[\s\S]*?<\/div>/)?.[0] || "";
  return [...note.matchAll(/title="([^"]+)"/g)].map((match) => decodeHtmlEntities(match[1]))
    .filter((title) => title !== word && plain(title) === plain(word) && (title === title.toLowerCase()) === (word === word.toLowerCase()));
}

const plain = (word) => word.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");
const capitalized = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** The page titles a typed word may have. German nouns are capitalized, and people type "entropie". */
function spellings(word, langs) {
  const lower = word.toLowerCase();
  const typed = word === word.toUpperCase() && [...word].length > 1 ? lower : word;
  return [...new Set([typed, lower, ...(langs.includes("de") ? [capitalized(lower)] : [])])];
}

/** One language's meanings on a page, and the word they lead to when it is only a form of that one ("energías"). */
function readEntries(entries) {
  const meanings = [];
  let formOf = "";
  let isOnlyForm = true;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const definitions = [];
    for (const sense of Array.isArray(entry?.definitions) ? entry.definitions : []) {
      // Senses below this one are listed on their own as well.
      const html = String(sense?.definition || "").split(/<(?:ol|ul|dl)\b/)[0];
      const definition = inlineText(html);
      if (!definition || NAME_RE.test(definition)) continue;
      // Some pages list the word's synonyms as if they were meanings.
      if (/^\s*<span class="[A-Z][a-z]{3}\b[^>]* lang="(?!en")/.test(html)) continue;
      if (html.includes("form-of-definition")) {
        const target = html.match(/form-of-definition-link[\s\S]*?href="\/wiki\/([^"#]+)/)?.[1];
        if (target) formOf ||= decodeURIComponent(target).replace(/_/g, " ");
      } else isOnlyForm = false;
      const example = (Array.isArray(sense.examples) ? sense.examples : []).find((value) => typeof value === "string");
      definitions.push({ definition, example: example ? inlineText(example) : "" });
    }
    if (definitions.length) meanings.push({ partOfSpeech: inlineText(entry.partOfSpeech), definitions });
  }
  return { meanings, formOf: isOnlyForm ? formOf : "" };
}

function section(html, lang) {
  // Template arguments sit in data-mw='...' and look like text and links of their own.
  const page = html.replace(/ data-mw='[^']*'/g, "");
  const start = page.search(new RegExp(`<h2[^>]* id="${SECTIONS[lang]}"`));
  if (start < 0) return "";
  const end = page.indexOf("<h2", start + 3);
  return page.slice(start, end < 0 ? undefined : end);
}

/** What the page has besides the meanings: how the word sounds, where it comes from and related words. */
export function readDetails(html, lang, word, title = word) {
  const part = section(html, lang);
  // Chinese lists words in both scripts; keep to the one that was typed.
  const otherScript = title === word && part.includes("pinyin-t-form-of") ? "Hans" : "Hant";
  const under = (heading) => [...part.matchAll(new RegExp(`<h[3-6][^>]* id="${heading}(?:_[\\d_]+)?"[^>]*>[\\s\\S]*?</h[3-6]>([\\s\\S]*?)(?=<h[2-6]|</section>|$)`, "g"))].map((match) => match[1]);
  const related = (kind, heading) => {
    const inline = [...part.matchAll(new RegExp(`<span class="nyms ${kind}"[^>]*>([\\s\\S]*?)</span></(?:dd|li)>`, "g"))].map((match) => match[1]);
    const markup = [...under(heading), ...inline].join("\n");
    const links = [...markup.matchAll(/<span class="(\w+)"[^>]*><a [^>]*href="[^"]*#[^"]*"[^>]*title="([^"]+)"/g)];
    return [...new Set(links.filter(([, name]) => name !== otherScript).map((match) => decodeHtmlEntities(match[2])))]
      .filter((term) => term !== word && !term.includes(":"));
  };
  const sound = lang === "zh"
    ? part.match(/<span class="Latn" lang="cmn"><a [^>]*>([^<]+)</)?.[1]
    : [...part.matchAll(/<span class="IPA[^"]*"[^>]*>([^<]+)</g)].map((match) => match[1]).find((text) => /^[[/]/.test(text));
  const origin = under("Etymology").map((block) => block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)?.[1] || "")
    .map((text) => inlineText(text.replace(/<sup[\s\S]*?<\/sup>/g, ""))).find(Boolean) || "";
  const audio = part.match(/<source src="((?:https:)?\/\/upload\.wikimedia\.org\/[^"]+\.mp3)"/)?.[1] || "";
  return {
    phonetic: sound ? decodeHtmlEntities(sound) : "",
    origin,
    audio: decodeHtmlEntities(audio),
    synonyms: related("synonym", "Synonyms"),
    antonyms: related("antonym", "Antonyms"),
  };
}

/**
 * Looks a word up in the first of `langs` that has it; `home` (the page's language) comes before the others, then the
 * language with the most to say. Returns { status: "ok", lang, word, meanings, ...details }, "missing" when Wiktionary
 * has no such word in these languages, or "error".
 */
export async function findWord(word, langs, { fetcher, cache = null, home = "" }) {
  const cacheKey = `wiktionary:v2:${[...langs].sort().join("+")}:${home}:${word}`;
  const cached = cache ? await cache.get(cacheKey) : null;
  if (cached) return cached;
  const deadline = Date.now() + BUDGET_MS;
  let failed = false;

  // null for a page that doesn't exist.
  const get = async (url, type) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(0, deadline - Date.now()));
    try {
      const response = await fetcher(url, {
        headers: { Accept: type === "json" ? "application/json" : "text/html", "User-Agent": WIKTIONARY_USER_AGENT },
        signal: controller.signal,
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Wiktionary returned ${response.status}`);
      return await response[type]();
    } catch {
      failed = true;
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let isPage = false;
  const lookUp = async (titles) => {
    const pages = await Promise.all(titles.map((title) => get(`${DEFINITION_API}/${encodeURIComponent(title)}`, "json")));
    isPage ||= Boolean(pages[titles.indexOf(word)]);
    const found = pages.flatMap((page, index) => langs
      .map((lang) => ({ lang, word: titles[index], ...readEntries(page?.[lang]) }))
      .filter(({ meanings }) => meanings.length));
    const senses = ({ meanings }) => meanings.reduce((sum, { definitions }) => sum + definitions.length, 0);
    return found.sort((a, b) =>
      Number(b.lang === home) - Number(a.lang === home) || Number(Boolean(a.formOf)) - Number(Boolean(b.formOf)) ||
      (a.lang === b.lang ? 0 : senses(b) - senses(a)))[0] || null;
  };

  const tried = spellings(word, langs);
  let entry = await lookUp(tried);
  if (!entry && langs.includes("zh") && /\p{Script=Han}/u.test(word)) {
    // A page in simplified characters only points to the traditional one.
    const page = section(await get(`${PAGE_API}/${encodeURIComponent(word)}`, "text") || "", "zh");
    const target = page.match(/zh-see[\s\S]*? – see <span[^>]*><a [^>]*title="([^"]+)"/)?.[1];
    if (target) entry = await lookUp([decodeHtmlEntities(target)]);
    if (entry) entry = { ...entry, word, title: entry.word };
  } else if (isPage && !failed && (!entry || entry.formOf) && plain(word) === word.toLowerCase()) {
    // "felicita" is a form of a verb, but whoever leaves out accents means "felicità".
    const others = otherAccents(await get(`${PAGE_API}/${encodeURIComponent(word)}`, "text") || "", word);
    const accented = others.length ? await lookUp(others.slice(0, 5)) : null;
    if (accented && !accented.formOf && (!entry || accented.lang === entry.lang)) entry = accented;
  } else if (!entry && !failed) {
    // Typed without its accents, or with "ue" for "ü".
    const search = new URLSearchParams({ action: "query", list: "search", srsearch: word, srlimit: "8", srprop: "", format: "json" });
    const umlauts = langs.includes("de") ? word.replace(/ae/gi, "ä").replace(/oe/gi, "ö").replace(/ue/gi, "ü") : word;
    const hits = (await get(`${SEARCH_API}?${search}`, "json"))?.query?.search;
    const titles = (Array.isArray(hits) ? hits : []).map((hit) => String(hit?.title || "")).filter((title) => plain(title) === plain(word));
    const others = [...titles, ...(umlauts === word ? [] : spellings(umlauts, langs))].filter((title) => !tried.includes(title));
    if (others.length) entry = await lookUp([...new Set(others)].slice(0, 4));
  }
  if (entry?.formOf && entry.formOf !== entry.word) {
    const base = await lookUp([entry.formOf]);
    if (base?.lang === entry.lang && !base.formOf) entry = base;
  }

  if (!entry) {
    const result = { status: failed ? "error" : "missing" };
    if (cache && !failed) await cache.set(cacheKey, result, MISSING_TTL_MS);
    return result;
  }
  failed = false;
  const { lang, word: name, meanings, title = name } = entry;
  const page = await get(`${PAGE_API}/${encodeURIComponent(title)}`, "text");
  const result = { status: "ok", lang, word: name, title, meanings, ...readDetails(page || "", lang, name, title) };
  if (cache && !failed) await cache.set(cacheKey, result, FOUND_TTL_MS);
  return result;
}
