// What searches in other languages need beyond the English ones: names in other scripts and cases, and a word for
// "by" between a song and its artist. Every answer is still held against MusicBrainz or LRCLIB.
import { dominantSong, lyricsLines, songWithArtist } from "./lyrics.mjs";
import { nameCandidates } from "./nominative.mjs";
import { artistKey, BRACKETED, normalizeMusicText } from "./result-hints.mjs";

const BY = "von|vom|der|de|del|di|do|da|du|des|d|dei|degli|delle|della|par|by|от|группы|группа|гурту|гурт|співака|певца|певицы|的";
const BY_RX = new RegExp(`^(?:${BY})$`, "iu");
// "la canción de cuna" is a kind of song, not a title.
export const startsWithBy = (term) => /^(?:von|vom|de|del|di|do|da|du|des|dei|degli|delle|della|par)\s|^d['’]/i.test(term);

/** The term as typed, then without the word for "by": "despacito de luis fonsi". The last one is likeliest, as titles have them too. */
export function termVariants(term, lang) {
  const words = term.split(/\s+/);
  const variants = [term];
  for (let index = words.length - 2; index > 0 && variants.length < 3; index--) {
    if (BY_RX.test(words[index])) variants.push([...words.slice(0, index), ...words.slice(index + 1)].join(" "));
  }
  // "кукушка цоя", "без бою океану ельзи"
  if ((lang === "ru" || lang === "uk") && words.length > 1) {
    for (const count of [1, 2]) {
      if (words.length <= count) continue;
      const [name] = nameCandidates(words.slice(-count).join(" "), lang);
      const rest = words.slice(0, -count).filter((word, index, all) => index < all.length - 1 || !BY_RX.test(word));
      variants.push([...rest, name].join(" "));
    }
  }
  // "текст катюши", "кто поет кукушку"
  if ((lang === "ru" || lang === "uk") && words.length <= 2) {
    variants.push(term.replace(/ую$/u, "ая").replace(/у$/u, "а").replace(/ю$/u, "я"), nameCandidates(term, lang)[0]);
  }
  return [...new Set(variants)];
}

const COUNTRIES = {
  de: "DE AT CH XG", es: "ES MX AR CO CL PE VE CU PR UY DO EC GT", fr: "FR BE CA CH", it: "IT CH", pt: "BR PT AO", ru: "RU SU BY KZ UA", uk: "UA", zh: "CN TW HK SG MY",
};

const artistNames = ({ term, lang, also = [] }) => [...also, ...nameCandidates(term, lang)];

/** MusicBrainz lists artists under one spelling and the rest as aliases: 周杰倫 for 周杰伦. */
export function artistSearch(one) {
  const names = artistNames(one).flatMap((name) => {
    const phrase = `"${name.replace(/([\\"])/g, "\\$1")}"`;
    return [`artist:${phrase}`, `alias:${phrase}`];
  }).join(" OR ");
  // Dozens may share a name ("Zoé"), so those from the language's countries come first.
  const homes = (COUNTRIES[one.lang] || "").split(" ").filter(Boolean).slice(0, 6).map((code) => `country:${code}`);
  return homes.length ? `+(${names}) ${homes.join(" ")}` : names;
}

/** The best known artist of that name: "Nena" is also a Portuguese singer. The language's own countries settle close ones. */
export function selectNamedArtist(payload, one) {
  const wanted = new Set(artistNames(one).map(artistKey).filter(Boolean));
  const homes = new Set((COUNTRIES[one.lang] || "").split(" "));
  const votes = (artist) => (Array.isArray(artist.tags) ? artist.tags : []).reduce((sum, tag) => sum + Math.max(0, Number(tag?.count) || 0), 0);
  const typed = one.term.normalize("NFC").toLowerCase();
  const known = (artist, isName) => votes(artist) + (isName ? 3 : 0) + (homes.has(artist.country) ? 5 : 0) +
    (String(artist.name).normalize("NFC").toLowerCase() === typed ? 3 : 0);
  let best = null;
  for (const artist of Array.isArray(payload?.artists) ? payload.artists : []) {
    const isName = wanted.has(artistKey(artist?.name));
    if (!isName && !(Array.isArray(artist?.aliases) ? artist.aliases : []).some((alias) => wanted.has(artistKey(alias?.name)))) continue;
    // A stage name of someone better known under another isn't who was meant, unless no one is called that.
    const rank = known(artist, isName);
    if (!best || rank > best.rank) best = { artist, rank };
  }
  return best?.artist || null;
}

// Greetings and thanks around a search aren't part of it, except in a title: "Bella ciao", "Danke".
const POLITE = new Set("ciao salut hallo hey hola olá oi danke bitte merci gracias grazie obrigado obrigada привет спасибо пожалуйста привіт дякую".split(" "));
export function withPoliteWords(term, query) {
  const at = query.toLowerCase().lastIndexOf(term.toLowerCase());
  if (at < 0) return "";
  const before = query.slice(0, at).trim().split(/\s+/).pop();
  const after = query.slice(at + term.length).trim().split(/\s+/);
  const has = (word) => POLITE.has(String(word).toLowerCase().replace(/[!?.,]/g, ""));
  return after.length === 1 && has(after[0]) ? `${term} ${after[0]}` : has(before) && !after[0] ? `${before} ${term}` : "";
}

const LYRICS_WORDS = new Set(("lyrics lyric songtext songtexte liedtext text letra letras cancion song paroles parole traduction chanson et " +
  "testo testi canzone musica letra da текст песни песня слова пісні пісня 歌词 歌詞 official video audio videoclip clip").split(" "));

/** Artists the results name next to this song title, most often named first: "Paroles La Bohème par Charles Aznavour - Paroles.net". */
export function artistsInResults(title, results) {
  const wanted = normalizeMusicText(title);
  const counts = new Map();
  for (const result of (Array.isArray(results) ? results : []).slice(0, 10)) {
    const segments = String(result?.title || "").replace(/[([][^()[\]]*[)\]]/g, " ").replace(/\s(?:ft|feat|featuring)\.?\s.*?(?=\s[-–—|]|$)/i, " ")
      .split(/\s+[-–—|·•]+\s+|\s*[:：|｜]\s*|\s*[《》「」]\s*/).map((segment) => {
        const words = normalizeMusicText(segment).split(" ").filter((word) => word && !LYRICS_WORDS.has(word));
        while (words.length > 1 && BY_RX.test(words[0])) words.shift();
        return words.join(" ");
      }).filter(Boolean);
    const at = segments.findIndex((segment) => segment === wanted || segment.startsWith(`${wanted} `));
    if (at < 0) continue;
    const rest = segments[at].slice(wanted.length).trim().split(" ");
    const names = segments[at] !== wanted
      ? (rest.length > 1 && BY_RX.test(rest[0]) ? [rest.slice(1).join(" ")] : [])
      : [segments[at - 1], segments[at + 1]].filter(Boolean);
    for (const name of new Set(names)) if (name !== wanted) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

// "la camisa negra de juanes", "dernière danse d'indila", "батарейка группы жуки"
const JOINED_RX = /\s+(?:(?:von|vom|del?|di|do|da|du|des|dei|degli|dell[aeo]|dos|das|par|by|от|від|групп[аы]|гурту?|певца|певицы|співака|співачки)(?=\s)|d['’](?=\p{L}))/giu;
const NAME_ARTICLES = new Set("the la las los el le les l il i gli o a os as die der das".split(" "));
const CYRILLIC_RX = /\p{Script=Cyrillic}/u;

/** The ways a search may name a title and then its artist, the last joining word first. Without one, a Russian or Ukrainian name is only in the genitive. */
export function titlesAndArtists(term, lang) {
  if (lang === "zh") {
    // 周杰伦的晴天
    const at = term.indexOf("的");
    return at > 0 && at < term.length - 1 ? [{ title: term.slice(at + 1).trim(), artist: term.slice(0, at).trim() }] : [];
  }
  const splits = [...term.matchAll(JOINED_RX)].reverse().map(({ 0: joint, index }) => ({ title: term.slice(0, index).trim(), artist: term.slice(index + joint.length).trim() }));
  const words = term.split(/\s+/);
  if (CYRILLIC_RX.test(term)) for (const count of [1, 2]) if (words.length > count) splits.push({ title: words.slice(0, -count).join(" "), artist: words.slice(-count).join(" ") });
  return splits.filter(({ title, artist }) => title && artist).slice(0, 2);
}

const isSameStem = (typed, name) => {
  let same = 0;
  while (same < typed.length && typed[same] === name[same]) same += 1;
  return same >= Math.max(3, Math.min(typed.length, name.length) - 2) && Math.abs(typed.length - name.length) <= 3;
};

/** Whether what was typed is this artist: the whole name or its last word at least, in any case for "жуков" and "цоя". */
const CREDIT_RX = /\s*[,&+/;]\s*|\s+(?:feat\.?|ft\.?|featuring|with|x|и|та|y|e|et|und)\s+/iu;
export function isNameOf(typed, artist, lang) {
  const all = normalizeMusicText(typed).split(" ");
  const words = all.filter((word) => !NAME_ARTICLES.has(word));
  const wanted = words.length ? words : all;
  const isCyrillic = CYRILLIC_RX.test(typed);
  const isWord = (word, name) => word === name || (isCyrillic && (nameCandidates(word, lang).some((one) => normalizeMusicText(one) === name) || isSameStem(word, name)));
  return String(artist || "").split(CREDIT_RX).concat(artist).some((one) => {
    const names = normalizeMusicText(one).split(" ").filter(Boolean);
    return names.length > 0 && wanted.every((word) => names.some((name) => isWord(word, name))) && (wanted.length > 1 || isWord(wanted[0], names[names.length - 1]));
  });
}

// Words that tell what language a text is in. Three scripts tell it by their letters.
const COMMON = new Map(Object.entries({
  de: "ich und nicht ist du die mir wir ein", es: "que y los las por una pero mi con", fr: "je les pas et des que dans est une", it: "che non di per sono gli una nel mi", pt: "que não eu uma com do você meu em",
}).map(([lang, list]) => [lang, new Set(list.split(" "))]));
function isInLanguage(lines, lang) {
  const text = lines.join(" ").toLowerCase();
  if (lang === "zh") return /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
  if (lang === "uk") return /[іїєґ]/.test(text);
  if (lang === "ru") return /[ыэъ]/.test(text);
  const words = text.match(/\p{L}+/gu) || [];
  const share = (set) => words.filter((word) => set.has(word)).length;
  const own = share(COMMON.get(lang) || new Set());
  return own > 3 && [...COMMON].every(([other, set]) => other === lang || share(set) <= own);
}

const wordsOf = (lines) => new Set(normalizeMusicText(lines.slice(0, 30).join(" ")).split(" ").filter((word) => word.length > 2));
const isSameText = (a, b) => {
  const [few, many] = a.size < b.size ? [a, b] : [b, a];
  return few.size > 2 && [...few].filter((word) => many.has(word)).length >= few.size / 2;
};

/**
 * The best known song of a title several artists have. `famous` are MusicBrainz's recordings of it: { names, weight }.
 * A title that is an everyday word has many songs. One that many sing with the same words is a song of its own.
 */
function bestKnown({ term, lang }, records, famous, isClear) {
  const wanted = normalizeMusicText(term);
  const artists = new Map();
  for (const record of records) {
    // "鄧麗君 (Teresa Teng)"
    const key = normalizeMusicText(String(record?.artistName || "").replace(BRACKETED, ""));
    const lines = lyricsLines(record);
    if (!key || !lines.length || normalizeMusicText(record.trackName) !== wanted || /^(?:various artists|various|unknown)$/.test(key)) continue;
    const one = artists.get(key) || { artist: record.artistName, title: record.trackName, count: 0, weight: 0, text: wordsOf(lines), isHome: isInLanguage(lines, lang) };
    one.count += 1;
    artists.set(key, one);
  }
  for (const { names, weight } of famous) {
    const keys = names.map(normalizeMusicText);
    const one = keys.map((key) => artists.get(key)).find(Boolean) || { artist: names[0], title: term, count: 0, weight: 0, text: new Set(), isHome: false };
    one.weight = Math.max(one.weight, weight);
    if (!artists.has(keys[0]) && !one.count) artists.set(keys[0], one);
  }
  const all = [...artists.values()];
  const singers = (list) => new Set(list.map(({ artist }) => normalizeMusicText(artist.split(CREDIT_RX)[0]))).size;
  for (const one of all) {
    one.versions = singers(all.filter((other) => isSameText(one.text, other.text)));
    one.score = (one.weight + 1) * (one.count + 1) * (one.versions || 1) * (one.isHome ? 4 : 1);
  }
  const [top] = all.sort((a, b) => b.score - a.score);
  if (!top) return null;
  const { versions } = top;
  const texts = singers(all.filter(({ text }) => text.size));
  const isKnown = /\s|\p{Script=Han}{3}/u.test(term.trim())
    ? versions >= 2 || top.weight >= 20 || top.count >= 5 || (isClear && (top.weight >= 3 || top.count >= 2))
    : (versions >= 3 && versions >= texts / 2) || (isClear && (versions >= 2 || top.weight >= 20));
  return isKnown ? { recordingTitle: top.title, artist: top.artist } : null;
}

const MUSIC_PAGE_RX = /\b(?:lyrics|letras?|paroles|songtext|testo|official (?:music )?video|v[ií]deo oficial|clip officiel|videoclip|spotify|deezer|genius)\b|текст песни|текст пісні|песня|пісня|歌词|歌詞/iu;

/** "la camisa negra de juanes" has no word for a song, so two results have to name both halves, one of them a page about music. */
export function songInResults(query, results) {
  if (!Array.isArray(results) || /\sby\s/i.test(query)) return null;
  const lang = /[іїєґ]/i.test(query) ? "uk" : "ru";
  for (const { title, artist } of titlesAndArtists(String(query).trim(), lang)) {
    const agreeing = results.slice(0, 10).map((result) => ({ result, name: artistsInResults(title, [result]).find((name) => isNameOf(artist, name, lang)) })).filter(({ name }) => name);
    if (agreeing.length >= 2 && agreeing.some(({ result }) => MUSIC_PAGE_RX.test(result?.title || ""))) return { recordingTitle: title, artist: agreeing[0].name };
  }
  return null;
}

/**
 * The song and artist a search names: spelled out in it, or else agreed on by the results, LRCLIB and MusicBrainz.
 * `search` asks LRCLIB and returns records, `known` asks MusicBrainz for a title's recordings. `isClear` when the
 * search has a word that can only mean a song.
 */
export async function songIdentity(one, results, { search, known, isClear }) {
  const { term, lang } = one;
  const isTitled = (title) => (record) => normalizeMusicText(record?.trackName) === normalizeMusicText(title) && lyricsLines(record).length > 0;
  // The artist alone comes before a remix with someone else.
  const byShortestName = (a, b) => a.artistName.length - b.artistName.length;
  const titled = (await search({ track_name: term })).filter(isTitled(term));
  // "99 luftballons bitte" isn't a title.
  if (one.isWhole && !titled.length) return null;
  const spelled = !one.isWhole && songWithArtist(await search({ q: term }), term);
  if (spelled) return spelled;
  if (titled.length < 2) {
    let isAsked = false;
    for (const { title, artist } of titlesAndArtists(term, lang)) {
      const isCyrillic = CYRILLIC_RX.test(term);
      const name = artist.split(/\s+/).filter((word) => !NAME_ARTICLES.has(word.toLowerCase())).join(" ") || artist;
      let records = await search(isCyrillic ? { track_name: title } : { track_name: title, artist_name: name });
      const fits = (record) => isTitled(title)(record) && isNameOf(artist, record.artistName, lang);
      // A list ends after twenty.
      if (isCyrillic && !isAsked && records.length >= 20 && !records.some(fits)) {
        isAsked = true;
        records = await search({ track_name: title, artist_name: nameCandidates(artist, lang)[0] });
      }
      // "atemlos von helene fischer" is short for "Atemlos durch die Nacht".
      const start = `${normalizeMusicText(title)} `;
      const [exact] = records.filter(fits).sort(byShortestName);
      const found = exact || (start.length > 5 && records.find((record) => normalizeMusicText(record.trackName).startsWith(start) &&
        lyricsLines(record).length && isNameOf(artist, record.artistName, lang)));
      if (found) return { recordingTitle: found.trackName, artist: found.artistName };
    }
  }
  // Everyone sings "Cielito lindo". The results may still name one of the artists who recorded it.
  const texts = (Array.isArray(results) ? results : []).slice(0, 10).map((result) => ` ${normalizeMusicText(`${result?.title || ""} ${result?.snippet || ""}`)} `);
  const [named] = artistsInResults(term, results);
  const inResults = titled.filter((record) => normalizeMusicText(record.artistName).length > 3)
    .map((record) => ({ record, count: (isNameOf(named || " ", record.artistName, lang) ? 20 : 0) + texts.filter((text) => text.includes(` ${normalizeMusicText(record.artistName)} `) && text.includes(` ${normalizeMusicText(term)} `)).length }))
    .sort((a, b) => b.count - a.count || byShortestName(a.record, b.record))[0];
  // With only a remix or a duet on the list, the artist the results name is asked for by name.
  const isShared = named && inResults?.count && CREDIT_RX.test(inResults.record.artistName) && normalizeMusicText(inResults.record.artistName) !== normalizeMusicText(named);
  if (inResults?.count && !isShared) return { recordingTitle: inResults.record.trackName, artist: inResults.record.artistName };
  if (named) return { recordingTitle: term, artist: named, isGuess: true };
  // "текст катюши", "кто поет кукушку"
  const [, other] = titled.length || term.includes(" ") ? [] : termVariants(term, lang);
  const title = other || term;
  const records = other ? (await search({ track_name: other })).filter(isTitled(other)) : titled;
  if (!records.length) return null;
  return dominantSong(records, title) || bestKnown({ term: title, lang }, records, await known(title), isClear);
}
