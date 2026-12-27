// Reads the per-language phrase files in phrases/. Each file lists whole phrases people type when they want
// something translated, such as "traduire {text} en {language}". docs/plugin-translations.md explains the format.

// English first: several files accept "translate" and "translator" too.
export const PHRASE_LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];

// How sure a phrase is, most certain first. "unsure" phrases also match searches for content in a language
// ("films en espagnol"), so they give way to the files' search words.
// "beforeColon" phrases only count in front of a colon: "in spanish please: where is the station".
const KINDS = ["beforeColon", "translator", "clear", "meaning", "unsure"];

const OWN_GROUPS = ["translate", "translation", "translator", "translated", "say", "means", "write", "after"];

const SEPARATOR_RE = /[\s'’‘`´"“”„«»‹›「」『』()[\]{}<>…。，、？！：；·|/\\=→⇒⇄↔~_.,:;!?¿¡\-‐‑–—]/u;
const MARKS_RE = /[\u0300-\u036f]/g;
const SCRIPTS = { ru: /\p{Script=Cyrillic}/u, uk: /\p{Script=Cyrillic}/u, zh: /\p{Script=Han}/u };
const LATIN_RE = /\p{Script=Latin}/u;
const PLACEHOLDER_RE = /^\{([a-z]+)([?*]?)(?::([^}]+))?\}/u;

const foldLetter = (letter) => letter.normalize("NFKD").replace(MARKS_RE, "").toLowerCase().replace(/ß/g, "ss");

// Lower case, no accents, and every run of spaces or punctuation as one space. `at[i]` is where letter i of the
// folded text sits in the original, so the words to translate can be handed on exactly as typed.
export function fold(value) {
  let text = "";
  const at = [];
  let index = 0;
  for (const letter of value) {
    if (SEPARATOR_RE.test(letter)) {
      if (text && !text.endsWith(" ")) {
        text += " ";
        at.push(index);
      }
    } else {
      for (const folded of foldLetter(letter)) {
        text += folded;
        for (let unit = 0; unit < folded.length; unit += 1) at.push(index);
      }
    }
    index += letter.length;
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    at.pop();
  }
  return { text, at };
}

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function languageNames(lang, rules, codes) {
  const names = new Map();
  const add = (name, code) => {
    const forms = [name];
    for (const [ending, others] of Object.entries(rules.nameEndings || {})) {
      if (name.endsWith(ending)) forms.push(...others.map((other) => name.slice(0, -ending.length) + other));
    }
    for (const form of forms) if (!names.has(form)) names.set(form, code);
  };
  // The file's own names first: they win when a word could mean two languages.
  for (const [code, list] of Object.entries(rules.names || {})) for (const name of list) add(name.toLowerCase(), code);
  let known = null;
  try { known = new Intl.DisplayNames([lang], { type: "language", fallback: "none" }); } catch {}
  for (const code of codes) {
    let name;
    try { name = known?.of(code === "zh-CN" ? "zh" : code === "zh-TW" ? "zh-Hant" : code); } catch {}
    if (name) add(name.toLowerCase(), code);
  }
  return names;
}

function phraseCompiler(lang, rules, names) {
  const spaced = rules.spaces !== false;
  const script = SCRIPTS[lang] || LATIN_RE;
  const spellings = rules.spellings || {};

  const letters = (value) => {
    let out = "";
    for (const letter of value.normalize("NFC")) {
      if (SEPARATOR_RE.test(letter)) {
        if (!out.endsWith(" ")) out += " ";
        continue;
      }
      const options = [...new Set([letter, ...(spellings[letter.toLowerCase()] || [])].map(foldLetter))];
      out += options.length > 1 ? `(?:${options.map(escapeRe).join("|")})` : escapeRe(options[0]);
    }
    return spaced ? out : out.replace(/ /g, "");
  };
  const choice = (list) => {
    if (!list.length) throw new Error(`${lang}: nothing to choose from`);
    return [...list].sort((a, b) => b.length - a.length).map((item) => letters(item).trim()).join("|");
  };
  const nameLists = new Map();
  const nameChoice = (ending) => {
    if (!nameLists.has(ending)) {
      const endings = ending.split(",");
      nameLists.set(ending, choice([...names.keys()].filter((name) => endings.some((end) => name.endsWith(end)))));
    }
    return nameLists.get(ending);
  };
  const amount = (count) => (spaced ? `\\S+(?: \\S+){0,${count - 1}}?` : `\\S.{0,${count - 1}}?`);

  const groupSources = new Map();
  const groupSource = (name, phrase) => {
    if (!rules.groups?.[name]) throw new Error(`${lang}: no group called {${name}} for "${phrase}"`);
    if (!groupSources.has(name)) {
      groupSources.set(name, null);
      groupSources.set(name, phraseChoice(rules.groups[name]));
    }
    const source = groupSources.get(name);
    if (source === null) throw new Error(`${lang}: {${name}} contains itself`);
    return source;
  };
  // Like choice(), for a list whose entries can use groups: "comment {someone?} {says}".
  const phraseChoice = (list) => {
    if (!list.length) throw new Error(`${lang}: nothing to choose from`);
    return [...list].sort((a, b) => b.length - a.length)
      .map((item) => (/[{(]/.test(item) ? build(item) : letters(item).trim())).join("|");
  };

  // Pieces are joined by one space (or by nothing much in languages written without spaces), and a piece that may
  // be left out takes its space with it.
  const build = (phrase, captures = null) => {
    const capture = (name) => {
      if (!captures) throw new Error(`${lang}: {${name}} can't be used inside a group, in "${phrase}"`);
      captures.push(name);
    };
    const pieces = [];
    let rest = phrase;
    let gap = false;
    while (rest) {
      if (rest[0] === " ") {
        gap = true;
        rest = rest.slice(1);
        continue;
      }
      let source;
      let repeat = "";
      const placeholder = rest.match(PLACEHOLDER_RE);
      const group = rest.match(/^\(([^)]*)\)(\?)?/);
      if (placeholder) {
        const [whole, name, times, detail = ""] = placeholder;
        rest = rest.slice(whole.length);
        repeat = times;
        if (name === "any") {
          source = amount(Number(detail) || 1);
        } else if (name === "language" || name === "from") {
          capture(name);
          source = `(${nameChoice(detail)})`;
        } else if (name === "short" || name === "shortfrom") {
          capture(name);
          source = `(${choice(Object.keys(rules.shortNames || {}))})`;
        } else if (name === "text" || name === "foreign" || name === "said") {
          capture(name);
          source = `(${detail ? amount(Number(detail)) : "\\S.*?"})`;
        } else {
          source = `(?:${groupSource(name, phrase)})`;
        }
      } else if (group) {
        rest = rest.slice(group[0].length);
        repeat = group[2] || "";
        source = `(?:${choice(group[1].split("|"))})`;
      } else {
        const literal = rest.match(/^[^ ({]+/)?.[0];
        if (!literal) throw new Error(`${lang}: can't read "${phrase}"`);
        rest = rest.slice(literal.length);
        source = letters(literal).trim();
      }
      pieces.push({ source, repeat, gap });
      gap = false;
    }
    // Without spaces in the language, a space in the phrase means one was typed: "谢谢 英语".
    const joint = (piece) => (spaced ? (piece.gap ? " " : "") : piece.gap ? " " : " ?");
    // Optional pieces at the front carry the space after them, all others the space before.
    const first = pieces.findIndex((piece) => !piece.repeat);
    if (first < 0) throw new Error(`${lang}: every part of "${phrase}" can be left out`);
    return pieces.map((piece, index) => {
      if (index < first) return `(?:${piece.source}${joint(pieces[index + 1])})${piece.repeat}`;
      if (piece.repeat) return `(?:${joint(piece)}${piece.source})${piece.repeat}`;
      return `${index === first ? "" : joint(piece)}${piece.source}`;
    }).join("");
  };
  const compile = (phrase) => {
    const captures = [];
    const regex = new RegExp(`^${build(phrase, captures)}$`, "du");
    return { regex, captures, needs: ["language", "from", "short", "shortfrom"].filter((name) => captures.includes(name)) };
  };

  const anyOf = (list) => {
    // "*" stands for any letters and "…" for any words in between.
    const wild = (word) => word.split(/ ?… ?/).map((part) => part.split("*").map(letters).join("[^ ]*")).join(" (?:.* )?");
    const words = (list || []).map(wild);
    if (!words.length) return "";
    // Chinese words are found anywhere; a Latin one in that list ("app") must still be a whole word ("appetit").
    return spaced
      ? `(?:^| )(?:${words.join("|")})(?= |$)`
      : `(?:${words.map((word) => (/^[a-z]+$/.test(word) ? `(?:^|[^a-z])${word}(?![a-z])` : word)).join("|")})`;
  };
  const space = spaced ? " " : " ?";
  const atStart = (list) => (list?.length ? new RegExp(`^(?:(?:${phraseChoice(list)})${space})+`, "u") : null);
  const atEnd = (list) => (list?.length ? new RegExp(`(?:${space}(?:${phraseChoice(list)}))+$`, "u") : null);
  const mentions = (list) => (list.length ? new RegExp(spaced ? `(?:^| )(?:${choice(list)})(?= |$)` : choice(list), "u") : null);
  const ownWords = [...OWN_GROUPS, "nottext"].filter((name) => rules.groups?.[name]).map((name) => groupSource(name, name));
  return {
    compile,
    polite: rules.polite?.length ? [atStart(rules.polite), atEnd(rules.polite)] : null,
    before: atStart(rules.before),
    behind: atEnd(rules.behind),
    saying: atStart(rules.saying),
    searchSource: anyOf(rules.searchWords),
    otherMeanings: anyOf(rules.otherMeanings),
    // "en allemand traduction" asks for a translator, not for the German word for "traduction".
    ownWordRe: ownWords.length ? new RegExp(`^(?:${ownWords.join("|")})$`, "u") : null,
    script,
    foreignRe: anyOf(rules.foreignWords) ? new RegExp(anyOf(rules.foreignWords), "u") : null,
    nameRe: mentions([...names.keys()]),
    shortRe: mentions(Object.keys(rules.shortNames || {})),
    commonWords: new Set((rules.commonWords || []).map((word) => fold(word).text)),
  };
}

// Whether the words are clearly not in the reader's own language: another alphabet, or more everyday words of
// another language than of this one ("better late than never tradução").
function looksForeign(value, reader, readers) {
  if (!/\p{L}/u.test(value)) return false;
  // Japanese and Korean, also when mixed with characters that Chinese shares.
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value)) return true;
  if (!reader.script.test(value)) {
    // "yyds" and "gta" are abbreviations people look up, not words of another language.
    return !/^[a-z]+$/.test(value) || /[aeiou]|^[a-z]{1,3}y$/.test(value);
  }
  if (reader.script !== LATIN_RE) return false;
  const words = value.split(" ");
  const own = words.filter((word) => reader.commonWords.has(word)).length;
  if (!own && words.some((word) => reader.foreignRe?.test(word))) return true;
  // One word more than its own language is chance ("sirene de três toques" has the French "très"), unless it is all
  // there is. Spanish and Portuguese share too many words, and questions, to be evidence against each other.
  const enough = own ? own + 2 : 1;
  return readers.some((other) => other !== reader && other.script === LATIN_RE && !reader.closeTo.includes(other.lang) &&
    words.filter((word) => other.commonWords.has(word)).length >= enough);
}

// "dove posso comprare i biglietti перевод" is Italian to translate, although "comprare" is also a search word.
function isForeignSentence(value, reader, readers) {
  const words = value.split(" ");
  return words.length > 3 && readers.some((other) => other !== reader && other.lang !== "en" &&
    words.filter((word) => other.commonWords.has(word)).length > 1);
}

function compileLanguage(lang, rules, codes) {
  const names = languageNames(lang, rules, codes);
  const { compile, searchSource, otherMeanings, ...compiled } = phraseCompiler(lang, rules, names);
  const lookup = new Map();
  for (const [name, code] of names) {
    // One name can be spelled several ways, so find it again by testing rather than by its letters.
    const key = fold(name).text;
    if (!lookup.has(key)) lookup.set(key, code);
  }
  const reader = {
    ...compiled,
    lang,
    // Without a named language, English leaves the choice to the plugin's own default.
    home: lang === "en" ? "" : lang === "zh" ? "zh-CN" : lang,
    kinds: KINDS.map((kind) => [kind, (rules[kind] || []).map(compile)]),
    closeTo: rules.closeTo || [],
    codeFor: (found) => lookup.get(found) || namedCode(names, rules, found),
    shortNames: rules.shortNames || {},
  };
  return { reader, searchSource, otherMeanings };
}

export function compilePhrases(files, { codes, searchWords = [], reportSkipped = null }) {
  const readers = [];
  const others = [];
  // Every language's words count for every language: "película en hindi" fits the French phrase as well.
  const searches = searchWords.length ? [`(?:^| )(?:${searchWords.map(escapeRe).join("|")})(?= |$)`] : [];
  for (const lang of PHRASE_LANGUAGES) {
    if (!files[lang]) continue;
    // One language's file with a mistake in it must not take the others down.
    try {
      const { reader, searchSource, otherMeanings } = compileLanguage(lang, files[lang], codes);
      readers.push(reader);
      if (searchSource) searches.push(searchSource);
      if (otherMeanings) others.push(otherMeanings);
    } catch (error) {
      if (!reportSkipped) throw error;
      reportSkipped(lang, error);
    }
  }
  const oneOf = (sources) => (sources.length ? new RegExp(sources.join("|"), "u") : null);
  return { readers, searchRe: oneOf(searches), otherRe: oneOf(others) };
}

// "franzoesisch" and "英語" are spellings the plain list doesn't have.
function namedCode(names, rules, found) {
  const plain = (value) => {
    let out = rules.spaces === false ? value.replace(/ /g, "") : value;
    for (const [letter, others] of Object.entries(rules.spellings || {})) {
      for (const other of others) out = out.replaceAll(foldLetter(other), foldLetter(letter));
    }
    return out;
  };
  for (const [name, code] of names) if (plain(fold(name).text) === plain(found)) return code;
  return "";
}

const EDGE_RE = /^[\s"'`“”„‘’«»‹›「」『』：:，,=\-–—]+|[\s"'`“”„‘’«»‹›「」『』：:，,=\-–—]+$/gu;

// Returns what the search asks for, or null: `text`, `source`, `target` ("" when none was named), `home` (the
// language the phrase itself is in), `likelySources` for short texts, and `kind`. A result with only `isSearch` means
// the words fit, but look for content in a language.
export function matchPhrase(typed, phrases) {
  if (!phrases?.readers.length) return null;
  const query = String(typed || "").normalize("NFC");
  return readColon(query, phrases) || readQuery(query, phrases);
}

// "peux-tu traduire ceci en anglais : je suis en retard" is a request, a colon and the words.
function readColon(query, phrases) {
  const [, request, words] = query.match(/^([^:：]{2,80}?)\s*(?::\s+|：\s*)(.+)$/su) || [];
  if (!words || !/\p{L}/u.test(words)) return null;
  // "Hello, could you translate this into Polish: …"
  const requests = [request, request.slice(request.lastIndexOf(",") + 1)];
  const found = requests.map((part) => readQuery(part, phrases, true)).find((part) => part && !part.isSearch && !part.text);
  if (!found) return null;
  const text = words.replace(EDGE_RE, "");
  return text ? { ...found, text, kind: "clear" } : null;
}

function readQuery(query, phrases, beforeColon = false) {
  const { text, at } = fold(query);
  if (!text || phrases.otherRe?.test(text)) return null;
  const whole = { text, from: 0 };
  // Most searches name no language. Ruling those phrases out first keeps every search fast.
  const seen = new Map();
  const mentioned = (reader, name) => {
    const re = name.startsWith("short") ? reader.shortRe : reader.nameRe;
    if (!seen.has(re)) seen.set(re, Boolean(re?.test(text)));
    return seen.get(re);
  };
  let isSearch = false;
  // The languages that ask it the same way, about words of their own.
  const ownIn = new Set();
  const readAs = (reader, kindIndex) => {
    const [kind, all] = reader.kinds[kindIndex];
    const patterns = all.filter(({ needs }) => needs.every((name) => mentioned(reader, name)));
    if (!patterns.length) return null;
    // Polite words come off the front first. Off the end only when nothing else fits: "comment dire en anglais
    // s'il te plaît" asks about the polite words themselves.
    for (const view of [withoutPolite(text, reader.polite, false), whole, withoutPolite(text, reader.polite, true)]) {
      const found = view && readView(view, { text, at, query, beforeColon, ownIn }, { kind, patterns }, reader, phrases);
      if (found?.isSearch) isSearch = true;
      else if (found) return found;
    }
    return null;
  };
  for (const kindIndex of KINDS.keys()) {
    if (KINDS[kindIndex] === "beforeColon" && !beforeColon) continue;
    for (const [index, reader] of phrases.readers.entries()) {
      const found = readAs(reader, kindIndex);
      if (!found) continue;
      if (!found.likelySources) return found;
      // "ковдра на англ" is worded the same in Russian and in Ukrainian, so both are likely.
      const also = phrases.readers.slice(index + 1).map((other) => readAs(other, kindIndex))
        .filter((other) => other?.likelySources && other.text === found.text && other.target === found.target);
      return { ...found, likelySources: [found, ...also].flatMap((one) => one.likelySources) };
    }
  }
  return isSearch ? { isSearch } : null;
}

function withoutPolite(text, polite, atEnd) {
  if (!polite) return null;
  const start = text.match(polite[0])?.[0].length || 0;
  const end = atEnd ? text.slice(start).match(polite[1])?.[0].length || 0 : 0;
  return (atEnd ? end : start) ? { text: text.slice(start, text.length - end), from: start } : null;
}

function readView(view, { text, at, query, beforeColon, ownIn }, { kind, patterns }, reader, { readers, searchRe }) {
  for (const { regex, captures } of patterns) {
    const match = view.text.match(regex);
    if (!match || (kind === "unsure" && view.from && captures[0] === "language")) continue;
    const result = { text: "", source: "auto", target: "", home: reader.home, kind };
    let valid = true;
    let isSearch = false;
    captures.forEach((name, index) => {
      const value = match[index + 1];
      if (name === "language") result.target = reader.codeFor(value);
      else if (name === "from") result.source = reader.codeFor(value);
      else if (name === "short") result.target = reader.shortNames[value];
      else if (name === "shortfrom") result.source = reader.shortNames[value];
      else {
        let [start, end] = match.indices[index + 1].map((position) => position + view.from);
        // "mot pour cerise en japonais" asks for "cerise". Behind an opening such as "comment dit-on", though, the
        // first words belong to the text.
        const lead = (match.indices[index + 1][0] === 0 && reader.before && value.match(reader.before)?.[0].length) || 0;
        const tail = (reader.behind && value.slice(lead).match(reader.behind)?.[0].length) || 0;
        const isRequest = reader.ownWordRe?.test(value);
        if (!isRequest && lead + tail < value.length) {
          start += lead;
          end -= tail;
        }
        const said = text.slice(start, end);
        // Up to the next matched piece, so a question mark inside the words stays with them. At the end of the
        // search it belongs to the question.
        const next = text[end] === " " ? end + 1 : end;
        const last = at[end - 1];
        const stop = end - view.from < view.text.length ? at[next] : last + String.fromCodePoint(query.codePointAt(last)).length;
        result.text = query.slice(at[start], stop).replace(EDGE_RE, "");
        // "Significado de la vida" is a Spanish question about Spanish words, though Portuguese asks it the same way.
        if (name === "foreign" && !looksForeign(said, reader, readers)) {
          ownIn.add(reader.lang);
          valid = false;
        } else if (name === "foreign" && reader.closeTo.some((lang) => ownIn.has(lang))) valid = false;
        // {said} is text that starts the way people talk ("I have", "where is"), not the way they search.
        if (name === "said" && !(said.includes(" ") && reader.saying?.test(said))) valid = false;
        if (kind === "unsure" && !(isRequest && beforeColon) && searchRe?.test(said) && !(name === "foreign" && isForeignSentence(said, reader, readers))) {
          isSearch = true;
        }
        if (!/[\p{L}\p{N}]/u.test(value)) valid = false;
      }
    });
    if (isSearch) return { isSearch };
    if (!valid || (result.target && result.source === result.target)) continue;
    if (result.text && (kind !== "unsure" || captures[0] === "language" || beforeColon) && reader.ownWordRe?.test(fold(result.text).text)) result.text = "";
    // "traduire 100 dollars" is about money, not words.
    if (!result.target && /^\d/.test(result.text)) continue;
    const words = fold(result.text).text;
    // A word or two on their own are guessed to be English, but "pain en espagnol" is French bread, not pain.
    if (reader.home && kind !== "meaning" && result.source === "auto" && result.target && result.target !== reader.home &&
      words && words.split(" ").length <= 3 && !looksForeign(words, reader, readers)) result.likelySources = [reader.home];
    return result;
  }
  return null;
}
