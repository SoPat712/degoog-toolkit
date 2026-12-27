// Turns a search in another language into the English one the plugin already understands: "wie spät ist es in rom"
// becomes "time in rom". Each language has a file in phrases/; docs/plugin-translations.md explains the format.
// Store plugins install one by one, so every plugin that uses this file has its own identical copy.

const SCRIPTS = { cyrillic: /\p{Script=Cyrillic}/u, han: /\p{Script=Han}/u, latin: /\p{Script=Latin}/u };

// What holds for a language in every plugin. Polite words are cut off both ends before a phrase is compared.
const LANGUAGES = {
  de: { script: "latin", spellings: { ä: "ae", ö: "oe", ü: "ue" }, polite: ["bitte", "hallo", "hey", "ok google", "sag mir", "sag mir bitte", "sag mal", "kannst du mir sagen", "können sie mir sagen", "weißt du", "ich möchte wissen", "ich will wissen", "mal", "nochmal", "noch mal", "eigentlich", "danke"] },
  es: { script: "latin", polite: ["por favor", "porfavor", "porfa", "hola", "oye", "ok google", "dime", "me puedes decir", "puedes decirme", "sabes", "quiero saber", "quisiera saber", "a ver", "gracias"] },
  fr: { script: "latin", polite: ["s'il te plaît", "s'il vous plaît", "stp", "svp", "bonjour", "salut", "ok google", "dis-moi", "dites-moi", "peux-tu me dire", "pouvez-vous me dire", "tu peux me dire", "sais-tu", "je veux savoir", "je voudrais savoir", "j'aimerais savoir", "au fait", "du coup", "en fait", "merci"] },
  it: { script: "latin", polite: ["per favore", "per piacere", "ciao", "ehi", "ok google", "dimmi", "mi puoi dire", "puoi dirmi", "sai dirmi", "mi sai dire", "sai", "vorrei sapere", "voglio sapere", "senti", "scusa", "scusi", "grazie"] },
  pt: { script: "latin", polite: ["por favor", "porfavor", "pfv", "pf", "olá", "oi", "ok google", "diz-me", "me diz", "me diga", "diga-me", "pode me dizer", "podes dizer-me", "você sabe", "sabes", "quero saber", "queria saber", "gostaria de saber", "obrigado", "obrigada"] },
  ru: { script: "cyrillic", spellings: { ё: "е" }, polite: ["пожалуйста", "привет", "окей гугл", "ок гугл", "скажи", "скажите", "скажи мне", "подскажи", "подскажите", "подскажите пожалуйста", "можешь сказать", "хочу знать", "хочу узнать", "слушай", "спасибо"] },
  uk: { script: "cyrillic", polite: ["будь ласка", "привіт", "окей гугл", "ок гугл", "скажи", "скажіть", "скажи мені", "підкажи", "підкажіть", "підкажіть будь ласка", "можеш сказати", "хочу знати", "хочу дізнатися", "слухай", "дякую"] },
  zh: { script: "han", spaces: false, polite: ["请问一下", "請問一下", "问一下", "問一下", "请问", "請問", "请", "請", "你好", "麻烦", "麻煩", "告诉我", "告訴我", "帮我", "幫我", "我想知道", "想知道", "谢谢", "謝謝"] },
};

const SEPARATOR_RE = /[\s'’‘`´"“”„«»‹›「」『』《》()[\]{}<>…。，、？！：；·|\\_.,:;!?¿¡\-‐‑–—]/u;
const SYMBOL_RE = /[%€$£¥₽₴₹°²³+*/=×÷√^#&@]/u;
const MARKS_RE = /[\u0300-\u036f]/g;
const PIECE_RE = /^\{([a-z]+\d?)(\??)(?::(\d+))?\}/u;
const NUMBER_RE = /[-+]?\d(?:[\d.,]*\d)?/uy;
// Letters and spaces only, which is nearly every phrase: nothing to split.
const LETTERS_RE = /^[\p{L}\p{M} ]+$/u;
// Longer texts are pasted pages, not questions.
const MAX_LENGTH = 200;
// Shorter words are too often one letter away from another real word.
const TYPO_LENGTH = 7;

const foldLetter = (letter) => letter.normalize("NFKD").replace(MARKS_RE, "").toLowerCase()
  .replace(/[ßœæ]/g, (one) => ({ ß: "ss", œ: "oe", æ: "ae" })[one]);

// Lower case, no accents, punctuation as one space, and numbers and signs as words of their own ("20%" is "20 %").
// `at[i]` is where letter i of the folded text sits in the original, so a place or title is handed on as typed.
export function fold(value) {
  const letters = [...value];
  let text = "";
  let index = 0;
  const at = [];
  const space = () => {
    if (text && !text.endsWith(" ")) { text += " "; at.push(index); }
  };
  letters.forEach((letter, position) => {
    const before = letters[position - 1] || "";
    const next = letters[position + 1] || "";
    const isDigit = /\d/.test(letter);
    const inNumber = /[.,]/.test(letter) && /\d/.test(before) && /\d/.test(next);
    const isSign = letter === "-" && /\d/.test(next) && (!before || /\s/.test(before));
    if (!inNumber && !isSign && SEPARATOR_RE.test(letter)) {
      space();
    } else {
      if (SYMBOL_RE.test(letter) || SYMBOL_RE.test(before)) space();
      // "10km" and "10公里" are a number and a unit; "mp3" stays one word.
      if (!isDigit && !inNumber && /(?:^| )[-+]?[\d.,]*\d$/.test(text)) space();
      if (isDigit && /\p{Script=Han}/u.test(before)) space();
      for (const folded of foldLetter(letter)) {
        text += folded;
        for (let unit = 0; unit < folded.length; unit += 1) at.push(index);
      }
    }
    index += letter.length;
  });
  if (text.endsWith(" ")) { text = text.slice(0, -1); at.pop(); }
  return { text, at };
}

// "1.234,5" and "1 234.5" are the same amount. A lone comma or point with three digits behind it groups thousands.
export function plainNumber(typed) {
  const value = typed.replace(/\s/g, "");
  const last = Math.max(value.lastIndexOf(","), value.lastIndexOf("."));
  if (last < 0) return value;
  const mark = value[last];
  const digits = (part) => part.replace(/[.,]/g, "");
  const isGrouped = value.split(mark).length > 2 || (/^[-+]?[1-9]\d{0,2}[.,]\d{3}$/.test(value));
  return isGrouped ? digits(value) : `${digits(value.slice(0, last))}.${value.slice(last + 1)}`;
}

// One letter missing, added, wrong, or swapped with its neighbour.
function isTypo(typed, word) {
  if (Math.abs(typed.length - word.length) > 1) return false;
  let start = 0;
  while (start < typed.length && typed[start] === word[start]) start += 1;
  let end = 0;
  while (end < typed.length - start && end < word.length - start && typed[typed.length - 1 - end] === word[word.length - 1 - end]) end += 1;
  const [left, right] = [typed.slice(start, typed.length - end), word.slice(start, word.length - end)];
  return (left.length <= 1 && right.length <= 1) || (left.length === 2 && left === right[1] + right[0]);
}

function compileLanguage(lang, rules, extraWords) {
  const { spaces = true, spellings = {}, polite } = LANGUAGES[lang];
  const fail = (problem) => { throw new Error(`${lang}: ${problem}`); };
  const lists = { ...extraWords, ...rules.words };
  for (const name of Object.keys(lists)) {
    lists[name] = {};
    // The file's own words first: they win when one could mean two things.
    for (const list of [rules.words?.[name], extraWords?.[name]]) {
      for (const [english, typed] of Object.entries(list || {})) lists[name][english] = [...(lists[name][english] || []), ...typed];
    }
  }

  // Every way a fixed text may be typed: "zurück" also as "zurueck".
  const foldForm = (value) => {
    const text = LETTERS_RE.test(value) ? foldLetter(value).replace(/ {2,}/g, " ").trim() : fold(value).text;
    return spaces ? text : text.replace(/ /g, "");
  };
  const forms = (value) => {
    const plain = value.normalize("NFC");
    const spelled = [...plain].map((letter) => spellings[letter.toLowerCase()] || letter).join("");
    return (spelled === plain ? [plain] : [plain, spelled]).map(foldForm).filter(Boolean);
  };
  // The texts that may stand in one place, with what each one means. Phrases share them, so a list of a thousand
  // names is kept once, however many phrases it is part of. `longest` is in words, or in characters without spaces.
  const choices = new Map();
  const choice = (key, fill) => {
    if (!choices.has(key)) {
      const meanings = new Map();
      fill((text, meaning) => {
        for (const form of forms(text)) if (!meanings.has(form)) meanings.set(form, meaning);
      });
      if (!meanings.size) fail(`${key} is empty`);
      let [longest, shortest] = [0, Infinity];
      for (const text of meanings.keys()) {
        longest = Math.max(longest, spaces ? text.split(" ").length : text.length);
        shortest = Math.min(shortest, text.length);
      }
      choices.set(key, { meanings, longest, shortest, isWording: false, entries: [] });
    }
    return choices.get(key);
  };
  const addGroup = (name, add) => rules.groups[name].forEach((text) => add(text, ""));
  const group = (name) => choice(`{${name}}`, (add) => addGroup(name, add));
  const wordList = (name) => choice(`words {${name}}`, (add) => {
    for (const [english, typed] of Object.entries(lists[name])) for (const word of typed) add(word, english);
  });

  const readPhrase = (phrase) => {
    const pieces = [];
    let rest = phrase.trim();
    while (rest) {
      if (rest[0] === " ") { rest = rest.slice(1); continue; }
      const gap = rest.match(PIECE_RE);
      const either = rest.match(/^\(([^)]*)\)(\??)/);
      if (gap) {
        const [whole, name, optional, most] = gap;
        rest = rest.slice(whole.length);
        const list = name.replace(/\d$/, "");
        if (rules.groups?.[name]) pieces.push({ texts: group(name), optional });
        else if (lists[list]) pieces.push({ name, texts: wordList(list), optional });
        else pieces.push({ name, free: list === "number" ? "number" : "text", most: Number(most) || 0, optional });
      } else if (either) {
        rest = rest.slice(either[0].length);
        if (either[1].includes("(")) fail(`"${phrase}" has brackets inside brackets`);
        const texts = choice(either[0].replace(/\?$/, ""), (add) => {
          for (const part of either[1].split("|")) {
            const name = part.match(/^\{([a-z]+\d?)\}$/)?.[1];
            if (name && rules.groups?.[name]) addGroup(name, add);
            else if (part.includes("{")) fail(`"${phrase}" can only have words and groups inside ( | )`);
            else add(part, "");
          }
        });
        pieces.push({ texts, optional: either[2] });
      } else {
        const literal = rest.match(spaces ? /^[^ ({]+/ : /^[^({]+/)?.[0] || fail(`can't read "${phrase}"`);
        rest = rest.slice(literal.length);
        if (forms(literal).length) pieces.push({ texts: choice(literal.trim(), (add) => add(literal, "")), optional: "" });
      }
    }
    if (!pieces.some((piece) => piece.texts && !piece.optional)) fail(`"${phrase}" needs a word that is always there`);
    return pieces;
  };

  // Phrases are filed under a piece they can't do without, so a search only meets the phrases that share a word
  // with it.
  const byWord = new Map();
  const wording = new Set();
  let count = 0;
  for (const [english, phrases] of Object.entries(rules.asks || {})) {
    for (const phrase of phrases) {
      const pieces = readPhrase(phrase);
      for (const [, name] of english.matchAll(/\{([a-z]+\d?)\}/g)) {
        if (!pieces.some((piece) => piece.name === name)) fail(`"${phrase}" has no {${name}} for "${english}"`);
      }
      // {x} stands for words that don't matter. A longer name is more likely a slip in the name of a group.
      const unknown = pieces.find(({ free, name }) => free === "text" && !/^(.|text)\d?$/.test(name) && !english.includes(`{${name}}`));
      if (unknown) fail(`"${phrase}" has {${unknown.name}}, which is no group, no list and not in "${english}"`);
      const key = pieces.filter((piece) => piece.texts && !piece.optional).sort((a, b) => b.texts.shortest - a.texts.shortest)[0];
      for (const piece of pieces) if (piece.texts && !piece.name) piece.texts.isWording = true;
      key.texts.entries.push({ english, pieces, order: count });
      count += 1;
    }
  }
  let longestKey = 0;
  for (const texts of choices.values()) {
    const alone = [texts];
    if (texts.isWording) for (const text of texts.meanings.keys()) text.split(" ").forEach((word) => wording.add(word));
    if (!texts.entries.length) continue;
    for (const text of texts.meanings.keys()) {
      const word = spaces ? text.split(" ").sort((a, b) => b.length - a.length)[0] : text;
      longestKey = Math.max(longestKey, word.length);
      const filed = byWord.get(word);
      if (!filed) byWord.set(word, alone);
      else if (!filed.includes(texts)) byWord.set(word, [...filed, texts]);
    }
  }
  const politeForms = polite.flatMap(forms).sort((a, b) => b.length - a.length);
  const gap = spaces ? " " : "";
  // "*" at the end of a word stands for any ending.
  const stops = (rules.not || []).flatMap((word) => {
    const after = !spaces || word.endsWith("*") ? "" : gap;
    return forms(word.replace(/\*$/, "")).map((form) => gap + form + after);
  });
  // Where the words (or characters) after `start` end, up to `most` of them.
  const endsAfter = (text, start, most) => {
    const ends = [];
    for (let end = start; end < text.length && ends.length < most;) {
      const space = spaces ? text.indexOf(" ", end + 1) : end + 1;
      end = space < 0 ? text.length : space;
      ends.push(end);
    }
    return ends;
  };
  // Words that add nothing to a question ("online", "for free") and may stand anywhere in it. A text of the phrases
  // that contains one stays whole: "per" adds nothing to "how many euros per 10 dollars", but belongs to "miles per
  // hour".
  const extra = new Set((rules.extra ? [...rules.extra, ...polite] : []).flatMap(forms));
  const kept = new Set();
  const hasExtra = (text) => {
    for (let start = 0; start < text.length; start = endsAfter(text, start, 1)[0] + gap.length) {
      if (endsAfter(text, start, Infinity).some((end) => extra.has(text.slice(start, end)))) return true;
    }
    return false;
  };
  for (const [key, texts] of extra.size ? choices : []) {
    for (const text of texts.meanings.keys()) if ((key.startsWith("words ") || !extra.has(text)) && hasExtra(text)) kept.add(text);
  }
  const longestExtra = Math.max(0, ...[...extra, ...kept].map((text) => (spaces ? text.split(" ").length : text.length)));
  // The long words of the questions by first letter, to recognise a mistyped one. Words from lists stay as typed:
  // "франция" is France, not a slip in "франций", the element.
  const longWords = new Map();
  if (spaces) {
    for (const word of wording) {
      if (word.length < TYPO_LENGTH) continue;
      if (!longWords.has(word[0])) longWords.set(word[0], []);
      longWords.get(word[0]).push(word);
    }
  }
  // What this returns keeps every variable up here in memory, so what it doesn't need is let go.
  rules = null;
  choices.clear();
  for (const name of Object.keys(lists)) delete lists[name];
  return {
    lang,
    // The folded text with mistyped words put right and where those start, or null when there are none.
    corrected({ text, at }) {
      // A word that means something else is never a slip.
      if (this.isStopped(text)) return null;
      let fixed = "";
      const places = [];
      const slips = new Set();
      let index = 0;
      for (const typed of text.split(" ")) {
        const known = typed.length < TYPO_LENGTH - 1 || byWord.has(typed) || wording.has(typed) ? [] : longWords.get(typed[0]) || [];
        const word = known.find((one) => isTypo(typed, one)) || typed;
        if (index) { fixed += " "; places.push(at[index - 1]); }
        if (word !== typed) slips.add(fixed.length);
        // A corrected word still points at the letters that were typed.
        for (let letter = 0; letter < word.length; letter += 1) {
          places.push(at[index + (letter === word.length - 1 ? typed.length - 1 : Math.min(letter, typed.length - 1))]);
        }
        fixed += word;
        index += typed.length + 1;
      }
      return slips.size ? { text: fixed, at: places, slips } : null;
    },
    // The folded text as this language compares it. Folding puts spaces around signs and numbers, and people type
    // some too; in a language without them only the one between two numbers means something.
    prepare(folded) {
      if (spaces) return folded;
      const at = [];
      let text = "";
      for (let index = 0; index < folded.text.length; index += 1) {
        const isLoose = folded.text[index] === " " && !(/\d/.test(folded.text[index - 1]) && /\d/.test(folded.text[index + 1]));
        if (!isLoose) { text += folded.text[index]; at.push(folded.at[index]); }
      }
      return { text, at };
    },
    // The same text without its extra words, or null when it has none.
    withoutExtra({ text, at, slips = new Set() }) {
      let left = "";
      const places = [];
      const moved = new Set();
      for (let start = 0; extra.size && start < text.length;) {
        const ends = endsAfter(text, start, longestExtra);
        const known = ends.findLast((end) => kept.has(text.slice(start, end)) || extra.has(text.slice(start, end)));
        const end = known || ends[0];
        // A word that was put right counts for the question, so it is no extra word.
        for (let index = start; index < end; index += 1) if (slips.has(index) && !kept.has(text.slice(start, end)) && known) return null;
        if (!known || kept.has(text.slice(start, end))) {
          if (left && spaces) { left += " "; places.push(at[start - 1]); }
          if (slips.has(start)) moved.add(left.length);
          left += text.slice(start, end);
          places.push(...at.slice(start, end));
        }
        start = end + gap.length;
      }
      return left && left.length < text.length ? { text: left, at: places, slips: moved.size ? moved : undefined } : null;
    },
    isStopped(text) {
      const padded = gap + text + gap;
      return stops.some((stop) => padded.includes(stop));
    },
    // Where the search starts and ends without its polite words.
    withoutPolite(text) {
      let [start, end] = [0, text.length];
      const first = () => politeForms.find((form) => start + form.length + gap.length < end && text.startsWith(form + gap, start));
      const last = () => politeForms.find((form) => end - form.length - gap.length > start && text.endsWith(gap + form, end));
      for (let form = first(); form; form = first()) start += form.length + gap.length;
      for (let form = last(); form; form = last()) end -= form.length + gap.length;
      return [start, end];
    },
    find(text) {
      const found = new Set();
      const look = (word) => byWord.get(word)?.forEach((texts) => found.add(texts));
      if (spaces) text.split(" ").forEach(look);
      else {
        for (let from = 0; from < text.length; from += 1) {
          for (let to = from + 1; to <= Math.min(text.length, from + longestKey); to += 1) look(text.slice(from, to));
        }
      }
      return [...found].flatMap((texts) => texts.entries).sort((a, b) => a.order - b.order);
    },
    match: (pieces, text, from, to) => matchPieces(pieces, text, from, to, spaces),
  };
}

// Fits the pieces of a phrase to text[from..to] from left to right and returns where each one stands, or null: the
// longest text of a list first, a free gap as short as possible, and optional pieces wherever they fit.
function matchPieces(pieces, text, from, to, spaces) {
  const places = [];
  // Pieces and positions that led nowhere, so that a phrase with several gaps stays quick.
  const failed = new Set();
  const nextEnd = (position) => {
    if (!spaces) return position + 1;
    const space = text.indexOf(" ", position + 1);
    return space < 0 || space > to ? to : space;
  };
  const endsOf = (piece, start) => {
    if (piece.free === "number") {
      NUMBER_RE.lastIndex = start;
      const end = start + (NUMBER_RE.exec(text)?.[0].length || 0);
      return end > start && end <= to && (!spaces || end === to || text[end] === " ") ? [end] : [];
    }
    const ends = [];
    const most = piece.texts ? piece.texts.longest : piece.most || Infinity;
    for (let end = start; end < to && ends.length < most;) {
      end = nextEnd(end);
      ends.push(end);
    }
    return piece.texts ? ends.filter((end) => piece.texts.meanings.has(text.slice(start, end))).reverse() : ends;
  };
  const fits = (index, start) => {
    if (index === pieces.length) return start >= to;
    const state = index * 1000 + start;
    if (failed.has(state)) return false;
    for (const end of start < to ? endsOf(pieces[index], start) : []) {
      places[index] = [start, end];
      if (fits(index + 1, spaces && end < to ? end + 1 : end)) return true;
    }
    places[index] = null;
    if (pieces[index].optional && fits(index + 1, start)) return true;
    failed.add(state);
    return false;
  };
  return fits(0, from) ? places : null;
}

// Many English words are one letter away from a foreign one: "dog trainer" doesn't ask for a trailer. So in Latin
// letters a corrected word needs another word of the question beside it, or has to be a long one asked for on its own.
function isLikelySlip(pieces, places, slips, text) {
  if (!SCRIPTS.latin.test(text)) return true;
  const isTyped = (piece, index) => places[index] && piece.texts && !piece.name && !slips.has(places[index][0]);
  const isOpen = (piece, index) => places[index] && piece.free === "text";
  return pieces.some(isTyped) || (!pieces.some(isOpen) && [...slips].every((start) => text.slice(start).split(" ")[0].length > TYPO_LENGTH));
}

function readAs(language, query, folded) {
  const typed = language.prepare(folded);
  if (language.isStopped(typed.text)) return null;
  const exact = readText(language, query, typed, () => true);
  if (exact) return exact;
  // What stands in a free gap is anybody's guess, so extra words are only skipped in phrases without one.
  const rest = language.withoutExtra(typed);
  return rest && readText(language, query, rest, (pieces) => pieces.every((piece) => piece.free !== "text"));
}

function readText(language, query, folded, accepts) {
  const { text, at, slips } = folded;
  const candidates = language.find(text).filter(({ pieces }) => accepts(pieces));
  if (!candidates.length) return null;
  const [start, end] = language.withoutPolite(text);
  const views = [[start, end], [start, text.length], [0, end], [0, text.length]]
    .filter(([from, to], index, all) => all.findIndex((one) => one[0] === from && one[1] === to) === index);
  const isLikely = (pieces, places) => places && (!slips || isLikelySlip(pieces, places, slips, text));
  const firstMatch = (some, accepts) => {
    for (const { english, pieces } of candidates) {
      for (const [from, to] of some) {
        const places = language.match(pieces, text, from, to);
        if (isLikely(pieces, places) && accepts(pieces, places)) return { english, pieces, places };
      }
    }
    return null;
  };
  let found = firstMatch(views, () => true);
  if (!found) return null;
  // "The origin of the word thanks" asks about a polite word: the phrase that explains more of the search wins.
  if (end < text.length) {
    const explained = (pieces, places) => pieces.reduce((sum, piece, index) => sum + (places[index] && piece.texts ? places[index][1] - places[index][0] : 0), 0);
    const least = explained(found.pieces, found.places);
    const isAskedAbout = (pieces, places) => explained(pieces, places) > least
      && pieces.some((piece, index) => piece.free === "text" && places[index] && text.slice(places[index][0]).trim() === text.slice(end).trim());
    found = firstMatch([[start, text.length]], isAskedAbout) || found;
  }
  const values = {};
  found.pieces.forEach((piece, index) => {
    if (!piece.name || !found.places[index]) return;
    const [first, last] = found.places[index];
    const typed = text.slice(first, last);
    if (piece.texts) values[piece.name] = piece.texts.meanings.get(typed);
    else if (piece.free === "number") values[piece.name] = plainNumber(typed);
    else {
      const stopAt = at[last - 1];
      values[piece.name] = query.slice(at[first], stopAt + String.fromCodePoint(query.codePointAt(stopAt)).length);
    }
  });
  const search = found.english.replace(/\{([a-z]+\d?)\}/g, (whole, name) => values[name]);
  return { search, lang: language.lang, values };
}

// `files` maps a language to its phrase file, `words` a language to word lists made in code (country names, say).
// The returned function gives the best reading of a search in each language: { search, lang, values }.
// Every server runs all languages, and most never see a Cyrillic or Chinese search, so those are only prepared when
// the first one comes in.
export function compileSearchPhrases(files, { words = () => ({}), reportSkipped = null } = {}) {
  const compiled = new Map();
  const compile = (lang) => {
    if (!compiled.has(lang)) {
      // One language's file with a mistake in it must not take the others down.
      try {
        compiled.set(lang, compileLanguage(lang, files[lang], words(lang)));
      } catch (error) {
        if (!reportSkipped) throw error;
        compiled.set(lang, null);
        reportSkipped(lang, error);
      }
      // The compiled language holds all that is needed from here on.
      files[lang] = null;
    }
    return compiled.get(lang);
  };
  const known = Object.keys(LANGUAGES).filter((lang) => files[lang]);
  files = { ...files };
  for (const lang of known) if (!reportSkipped || LANGUAGES[lang].script === "latin") compile(lang);
  return (query) => {
    const typed = String(query || "").normalize("NFC").trim();
    if (!typed || typed.length > MAX_LENGTH || typed.startsWith("!")) return [];
    // Without any letters ("20 %") it could be any language, so the first ones do.
    const isWritten = (script) => SCRIPTS[script].test(typed) || (script === "latin" && /\d/.test(typed));
    const languages = known.filter((lang) => isWritten(LANGUAGES[lang].script)).map(compile).filter(Boolean);
    if (!languages.length) return [];
    const folded = fold(typed);
    const exact = languages.map((language) => readAs(language, typed, folded)).filter(Boolean);
    if (exact.length) return exact;
    return languages.map((language) => {
      const corrected = language.corrected(folded);
      return corrected && readAs(language, typed, corrected);
    }).filter(Boolean);
  };
}

// For a plugin's init(). Without readable files the plugin still answers English searches.
export async function readSearchPhrases(ctx, options = {}) {
  const files = {};
  await Promise.all(Object.keys(LANGUAGES).map(async (lang) => {
    try {
      files[lang] = JSON.parse(await ctx.readFile(`phrases/${lang}.json`));
    } catch (error) {
      if (ctx?.readFile) console.warn(`[${ctx.pluginId || "plugin"}] phrases/${lang}.json was skipped: ${error.message}`);
    }
  }));
  return compileSearchPhrases(files, {
    ...options,
    reportSkipped: (lang, error) => console.warn(`[${ctx.pluginId || "plugin"}] phrases/${lang}.json was skipped: ${error.message}`),
  });
}

// The English search to answer: the query itself when the plugin understands it, else its first reading that fits.
export function pickSearch(query, readings, understands) {
  if (understands(query)) return { search: query, lang: "", values: {} };
  return readings(query).find(({ search }) => understands(search)) || null;
}
