// Searches in other languages. A translated book is listed under its first title, with the others in its editions, so
// it takes a wider search than an English title and then a stricter choice among what comes back.
import { nameCandidates } from "./nominative.mjs";

const ARTICLES = {
  de: "der die das den dem ein eine", es: "el la los las un una", fr: "le la les un une", it: "il lo la i gli le un uno una",
  pt: "o a os as um uma",
};
// "der prozess von kafka", "cien años de soledad de garcía márquez".
const BY_AUTHOR = new Set("von de del di du da do by автор автора роман".split(" "));

const words = (value, lang = "") => {
  const skip = new Set(["a", "an", "the", ...(ARTICLES[lang] || "").split(" ")]);
  const all = String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss")
    .replace(/(^|[^\p{L}])[ld]['’]\s?/gu, "$1").replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) || [];
  const kept = all.filter((word) => !skip.has(word));
  return kept.length ? kept : all;
};
/** "il piccolo principe" is Italian, whatever "libro" is. */
export const hasArticleOf = (lang, term) => (ARTICLES[lang] || "").split(" ").includes(term.toLowerCase().split(/[\s'’]/)[0]);
const startsWith = (list, start) => start.length > 0 && start.every((word, index) => list[index] === word);
const names = (doc) => [...(Array.isArray(doc.author_name) ? doc.author_name : []),
  ...(Array.isArray(doc.author_alternative_name) ? doc.author_alternative_name : [])].filter((name) => typeof name === "string");

function titlesOf(doc) {
  const editions = Array.isArray(doc?.editions?.docs) ? doc.editions.docs : [];
  return [doc?.title, ...editions.map((edition) => edition?.title)].filter((title) => typeof title === "string")
    .flatMap((title) => [title, ...title.split(" / ")]).map((title) => title.trim()).filter(Boolean);
}

/** Whether the search spells out this title, with or without the author ("only" when it must name the author too). */
function namesTitle(term, title, authors, lang, withAuthor = "") {
  const forms = [title, title.split(/[:([]/)[0]].map((form) => words(form, lang)).filter((form) => form.length);
  return forms.some((form) => {
    const rest = startsWith(term, form) ? term.slice(form.length)
      : startsWith([...term].reverse(), [...form].reverse()) ? term.slice(0, -form.length) : null;
    if (!rest) return false;
    if (rest.length > 1 && BY_AUTHOR.has(rest[0])) rest.shift();
    if (withAuthor === "only" && !rest.length) return false;
    return rest.every((word) => authors.has(word) || nameCandidates(word, lang).some((name) => authors.has(words(name)[0])));
  });
}

/** The best known book that is called what was typed. `query` still has the word for "book" in it. */
export function selectTranslatedBook(docs, { kind, term, lang, isBoth, isLoose, isStrict }, query, results) {
  const wanted = words(term, lang);
  // "百年孤独" before the shop's "百年孤独(精)".
  const isExact = ({ title }) => Number(words(title, lang).join(" ") === wanted.join(" "));
  const candidates = (Array.isArray(docs) ? docs : []).flatMap((doc) => {
    const authors = new Set(names(doc).flatMap((name) => words(name)));
    return titlesOf(doc).map((title) => ({ doc, title, authors }));
  }).sort((a, b) => (Number(b.doc.edition_count) || 0) - (Number(a.doc.edition_count) || 0) || isExact(b) - isExact(a));
  const whole = words(query, lang).join(" ");
  const seen = (Array.isArray(results) ? results : []).slice(0, 8).map((result) => ` ${words(result?.title, lang).join(" ")} `);
  // "el libro de la selva" is a title of its own before it is a book called "La selva". Without a book of that name,
  // two words may start a title ("harry potter buch"), or a search result has to name the book.
  const isWhole = candidates.find(({ title }) => words(title, lang).join(" ") === whole);
  const withAuthor = () => candidates.find(({ title, authors }) => namesTitle(wanted, title, authors, lang, "only"));
  const found = isWhole || kind === "either" || isBoth ? isWhole || withAuthor() :
    candidates.find(({ title, authors }) => namesTitle(wanted, title, authors, lang)) || (!isStrict && (
    (wanted.length > 1 && candidates.find(({ title }) => startsWith(words(title, lang), wanted))) ||
    candidates.find(({ title }) => {
      const key = words(title, lang);
      return key.length > 1 && wanted.every((word) => key.includes(word)) && seen.some((text) => text.includes(` ${key.join(" ")} `));
    })));
  if (found && isLoose && !(Number(found.doc.edition_count) >= 30 || Number(found.doc._readers) >= 50) && !isOneBook(found.title, candidates, lang) && !isAboutBook(found.title, results, lang)) return null;
  return found ? { ...found.doc, title: found.title } : null;
}

/** Whether several entries have this very title and all are by one author. */
function isOneBook(title, candidates, lang) {
  const key = words(title, lang).join(" ");
  const authors = new Map(candidates.filter((one) => words(one.title, lang).join(" ") === key && one.doc.author_name?.length).map(({ doc }) => [doc.key || doc, words(doc.author_name[0]).join(" ")]));
  return authors.size >= 2 && new Set(authors.values()).size === 1;
}

const BOOK_WORD_RE = /\b(?:book|buch|roman|novel|novella|novela|libro|livre|livro|romanzo|romance)\b|книг|роман|повест|повіст|рассказ|小说|小說|书|書|著/iu;
const textOf = (result) => `${result?.title || ""} ${result?.snippet || ""}`;
function isAboutBook(title, results, lang) {
  const key = words(title, lang).join(" ");
  return (Array.isArray(results) ? results : []).slice(0, 8)
    .some((result) => BOOK_WORD_RE.test(textOf(result)) && ` ${words(textOf(result), lang).join(" ")} `.includes(/\p{Script=Han}/u.test(key) ? key : ` ${key} `));
}

// "«Десять негритят» (англ. And Then There Were None)", "《百年孤独》（西班牙语：Cien años de soledad）": search results
// give the first title of a book whose translation the catalog doesn't list.
export function originalTitles(term, results) {
  const wanted = words(term).join(" ");
  const found = new Set();
  for (const result of (Array.isArray(results) ? results : []).slice(0, 8)) {
    for (const text of [result?.title, result?.snippet]) {
      for (const { 1: inside, index } of String(text || "").matchAll(/[(（]([^()（）]{3,160})[)）]/gu)) {
        const before = words(text.slice(Math.max(0, index - 90), index)).join(" ");
        if (!before.endsWith(wanted)) continue;
        const isLatin = /\p{Script=Latin}/u.test(wanted);
        const name = (isLatin ? inside.match(/[:：]\s*(.+)$/u)?.[1] : inside.match(/\p{Lu}?[\p{Script=Latin}][\p{Script=Latin}\p{N}\s'’!?&.:-]{2,}/u)?.[0]) || "";
        const title = name.split(/[,，;；/]/)[0].trim();
        if (words(title).join("").length >= 3) found.add(title);
      }
    }
  }
  return [...found].slice(0, 2);
}

/** The author two search results name next to the title: "Десять негритят — Агата Кристи", "余华《活着》". */
export function authorInResults(term, results) {
  const wanted = words(term);
  const isHan = /\p{Script=Han}/u.test(term);
  const counts = new Map();
  for (const result of (Array.isArray(results) ? results : []).slice(0, 8)) {
    const title = String(result?.title || "");
    const names = new Set();
    if (isHan) {
      const text = title.replace(/\s+/g, "");
      const key = term.replace(/\s+/g, "");
      for (const name of [text.match(/作者[:：是]?([\p{Script=Han}·]{2,10})/u)?.[1], text.split(new RegExp(`《?${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}》?`))[0]?.match(/^([\p{Script=Han}·]{2,8})[:：]?$/u)?.[1],
        text.match(/[(（]([\p{Script=Han}·]{2,8}?)(?:的)?(?:小说|小說|著|所著|作品)[)）]/u)?.[1]]) if (name) names.add(name);
    } else {
      const parts = title.split(/\s+[-–—|]\s+|[«»"“”„.,(]\s*/u).map((part) => part.trim()).filter(Boolean);
      const at = parts.findIndex((part) => words(part).join(" ") === wanted.join(" "));
      if (at >= 0) for (const part of [parts[at - 1], parts[at + 1]]) if (/^\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){1,2}$/u.test(part || "")) names.add(part);
    }
    for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

/** The author meant, as the catalog spells the name. */
export function selectAuthorName(docs, term) {
  const wanted = words(term);
  const joined = wanted.join("");
  for (const doc of Array.isArray(docs) ? docs : []) {
    const authors = Array.isArray(doc?.author_name) ? doc.author_name : [];
    // Other spellings aren't tied to one of several authors.
    const spellings = [...authors.map((name) => [name, name]),
      ...(authors.length === 1 ? names(doc).map((name) => [name, authors[0]]) : [])];
    const match = spellings.find(([spelling]) => {
      const name = words(spelling);
      if (name.length > 6) return false;
      if (/\p{Script=Han}/u.test(joined)) return name.join("") === joined;
      // A lone word has to be the surname: "libros de amor" isn't about Amor Towles.
      if (wanted.length === 1) return name[name.length - 1] === wanted[0] || (spelling.includes(",") && name[0] === wanted[0]);
      return wanted.every((word) => name.includes(word));
    });
    // "libros de harry potter" are books about him. Someone with that name wrote one that nobody reprinted.
    const isKnown = !/\p{Script=Latin}/u.test(joined) || Number(doc.edition_count) >= 10 || Number(doc._readers) >= 50;
    if (match && isKnown) return match[1];
  }
  return "";
}

// "o alquimista do paulo coelho", "der vorleser von bernhard schlink"
const JOINED_RX = /\s+(?:(?:von|vom|del?|di|do|da|du|des|dei|dell[aeo]|dos|das|par|by|от|від)(?=\s)|d['’](?=\p{L}))/giu;

/** The ways a search may name a title and then its author, the last joining word first. Russian, Ukrainian and Chinese need no such word, in either order. */
export function titlesAndAuthors(term, lang) {
  const splits = [...term.matchAll(JOINED_RX)].reverse().slice(0, 2).map(({ 0: joint, index }) => ({ title: term.slice(0, index), author: term.slice(index + joint.length) }));
  // 余华的活着
  const at = lang === "zh" ? term.indexOf("的") : -1;
  if (at > 0) splits.push({ title: term.slice(at + 1), author: term.slice(0, at) });
  const parts = /^(?:ru|uk|zh)$/.test(lang) ? term.split(/\s+/) : [];
  for (const count of [1, 2]) {
    if (parts.length > count) splits.push({ title: parts.slice(0, -count).join(" "), author: parts.slice(-count).join(" ") }, { title: parts.slice(count).join(" "), author: parts.slice(0, count).join(" ") });
  }
  return splits.map(({ title, author }) => ({ title: title.trim(), author: author.trim() })).filter(({ title, author }) => title && author);
}

// The catalog has many names in Latin letters only. Their consonants are enough to tell "оруэлл" is Orwell once the title fits.
const LATIN = new Map(Object.entries({ а: "a", б: "b", в: "v", г: "g", ґ: "g", д: "d", е: "e", є: "e", ж: "zh", з: "z", и: "i", і: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "u", я: "a" }));
const soundOf = (word) => {
  const latin = [...word].map((letter) => LATIN.get(letter) ?? letter).join("").replace(/d?zh/g, "j").replace(/ph/g, "f").replace(/ch(?=r)|ck|qu?/g, "k").replace(/ch/g, "C").replace(/sh/g, "S")
    .replace(/c(?=[eiy])|z/g, "s").replace(/c/g, "k").replace(/x/g, "ks").replace(/k?h/g, "g");
  return latin.slice(0, 1).replace(/[uvw]/, "v") + latin.slice(1).replace(/[aeiouyvw]/g, "").replace(/(.)\1+/g, "$1");
};
function isWrittenBy(typed, doc, lang) {
  const wanted = words(typed, lang);
  const isCyrillic = /\p{Script=Cyrillic}/u.test(typed);
  if (/\p{Script=Han}/u.test(typed)) return names(doc).some((name) => words(name).join("") === wanted.join(""));
  const forms = new Map(wanted.map((word) => [word, isCyrillic ? nameCandidates(word, lang).flatMap((one) => words(one)) : [word]]));
  const sounds = (word, own) => isCyrillic && /\p{Script=Latin}/u.test(own) && forms.get(word).some((one) => soundOf(one) === soundOf(own));
  return names(doc).some((name) => {
    const all = words(name);
    // "джордж" and George don't sound alike, but the last name does.
    return wanted.every((word) => all.some((own) => forms.get(word).includes(own) || (wanted.length > 1 && sounds(word, own)))) ||
      wanted.some((word) => soundOf(all[all.length - 1]).length > 1 && sounds(word, all[all.length - 1]));
  });
}

/** The best known book with one of these titles by the author next to it. */
export function selectByHalves(docs, splits, lang) {
  const isCalled = (title, wanted) => [title, title.split(/[:([]/)[0]].some((form) => words(form, lang).join(" ") === words(wanted, lang).join(" "));
  return docs.flatMap((doc) => splits.map((split) => ({ doc, split, title: titlesOf(doc).find((title) => isCalled(title, split.title)) })))
    .filter(({ doc, split, title }) => title && isWrittenBy(split.author, doc, lang))
    .sort((a, b) => (Number(b.doc.edition_count) || 0) - (Number(a.doc.edition_count) || 0))
    .map(({ doc, title }) => ({ ...doc, title }))[0] || null;
}

// "raeuber hotzenplotz", but not "neue" or "quelle"
const withUmlauts = (text) => text.replace(/ae/gi, "ä").replace(/oe/gi, "ö").replace(/(?<![aeq])ue/gi, "ü");

const LOOK_UPS = 5;

/**
 * Finds what a search in another language asks for. `search(kind, term, lang)` returns a catalog's books. The kind
 * "halves" takes a list of titles and authors. Returns { parsed, docs } or null.
 */
export async function findTranslated(asked, query, results, search) {
  let error = null;
  let answered = false;
  let left = LOOK_UPS;
  const seen = new Map();
  const lookUp = (kind, term, lang) => {
    const key = `${kind}:${JSON.stringify(term).toLowerCase()}`;
    if (!seen.has(key)) {
      if (left <= 0) return Promise.resolve([]);
      left -= 1;
      seen.set(key, search(kind, term, lang).then((docs) => { answered = true; return docs; }, (reason) => { error = reason; return []; }));
    }
    return seen.get(key);
  };
  const findAuthor = async (terms, lang) => {
    for (const term of terms) {
      const docs = await lookUp("author", term, lang);
      const author = selectAuthorName(docs, term);
      if (author) return { parsed: { kind: "author", term: author }, docs };
    }
    return null;
  };
  for (const one of asked) {
    const { term, lang } = one;
    if (one.kind !== "author") {
      const book = (doc, called = term) => ({ parsed: { kind: "title", term: called }, docs: [doc] });
      const leads = !query.trim().toLowerCase().startsWith(term.toLowerCase());
      const docs = (await Promise.all([
        ...(one.kind === "title" && !one.isBoth ? [lookUp("title", term, lang)] : []), lookUp("q", term, lang),
        ...(leads ? [lookUp("q", query, lang)] : []),
      ])).flat();
      const doc = selectTranslatedBook(docs, one, query, results);
      if (doc) return book(doc);
      const splits = [...(one.halves ? [one.halves] : []), ...titlesAndAuthors(term, lang)];
      const originals = one.kind === "title" && !one.isBoth ? originalTitles(term, results) : [];
      for (const original of originals) {
        const same = (await Promise.all([lookUp("title", original, "en"), ...(originals.length === 1 ? [lookUp("q", original, "en")] : [])])).flat()
          .filter((found) => titlesOf(found).some((name) => words(name).join(" ") === words(original).join(" ")))
          .sort((a, b) => (Number(b.edition_count) || 0) - (Number(a.edition_count) || 0))[0];
        if (Number(same?.edition_count) >= 5 || Number(same?._readers) >= 50) return book(same, original);
      }
      const written = splits.length ? selectByHalves(await lookUp("halves", splits, lang), splits, lang) : null;
      if (written) return book(written);
      const spelled = withUmlauts(term);
      if (lang === "de" && spelled !== term) {
        const umlauts = selectTranslatedBook(await lookUp("q", spelled, lang), { ...one, term: spelled }, withUmlauts(query), results);
        if (umlauts) return book(umlauts, spelled);
      }
    }
    const named = one.kind === "title" && !one.isBoth && !/\p{Script=Latin}/u.test(term) ? authorInResults(term, results) : "";
    // "книга булгакова" and "金庸小说" have no word for "by".
    if (named || one.kind !== "title" || (/^(?:ru|uk|zh)$/.test(lang) && term.split(/\s+/).length <= 3)) {
      const found = await findAuthor(named ? [named] : nameCandidates(term, lang), lang);
      if (found) return found;
    }
  }
  if (error && !answered) throw error;
  return null;
}
