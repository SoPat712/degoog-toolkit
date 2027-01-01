import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { jumpClock } from "../../scripts/jump-clock.mjs";
import { artistsInResults, songIdentity, termVariants } from "./other-languages.ts";

// MusicBrainz is asked once a second, and these are hundreds of searches.
jumpClock();

const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const fold = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// name, spellings MusicBrainz keeps as aliases
const ARTISTS = [
  ["Rammstein"], ["Adele"], ["Shakira"], ["Radiohead"], ["Stromae"], ["Édith Piaf"], ["Vasco Rossi"], ["Laura Pausini"], ["Legião Urbana"], ["Anitta"],
  ["Кино"], ["Земфира"], ["Виктор Цой"], ["Скрябін"], ["Океан Ельзи"], ["周杰倫", "周杰伦", "Jay Chou"], ["鄧麗君", "邓丽君"], ["Amor"], ["Kinder"],
  ["Guns N’ Roses"], ["Gigi D’Alessio"], ["D’Angelo"], ["Queen"], ["Pink Floyd"],
];
// Artists who share a name, in the order MusicBrainz lists them: name, country, tag votes, aliases
const NAMESAKES = [
  ["Nena", "", 2], ["Nena", "DE", 27], ["Zoe", "DE", 0], ["Zoé", "MX", 4], ["Kino", "GB", 4], ["Kino", "RU", 33, ["Кино Kino"]], ["Mango", "US", 6], ["Mango", "IT", 4],
];
// title, artist
const SONGS = [
  ["Bohemian Rhapsody", "Queen"], ["99 Luftballons", "Nena"], ["Despacito", "Luis Fonsi"], ["Hijo de la luna", "Mecano"], ["La bohème", "Charles Aznavour"],
  ["Je veux", "Zaz"], ["Albachiara", "Vasco Rossi"], ["Volare", "Domenico Modugno"], ["Evidências", "Chitãozinho & Xororó"], ["Evidencias", "Ana Gabriel"],
  ["Garota de Ipanema", "Tom Jobim"], ["Кукушка", "Виктор Цой"], ["Без бою", "Океан Ельзи"], ["Червона рута", "Софія Ротару"], ["晴天", "周杰伦"], ["Cuna", "Nobody"], ["爱情", "Nobody"], ["Bella ciao", "Modena City Ramblers"], ["Bella", "Nobody"], ["J’t’emmène au vent", "Louise Attaque"], ["Катюша", "Лидия Русланова"], ["Обійми", "Океан Ельзи"],
  // Songs that belong to no one
  ["Cielito lindo", "Pedro Infante"], ["Cielito lindo", "Los Panchos"], ["Cielito lindo", "Trío Calaveras"],
  ["Hänschen klein", "Kinderchor Berlin"], ["Hänschen klein", "Die Liedertruhe"], ["茉莉花", "宋祖英"], ["茉莉花", "黑鸭子"],
];

function response(address) {
  const url = new URL(address);
  const param = (name) => url.searchParams.get(name) || "";
  if (url.hostname === "lrclib.net") {
    const record = ([title, artist]) => ({ trackName: title, artistName: artist, albumName: "Album", duration: 200, plainLyrics: `First line of ${title} by ${artist}\nSecond line` });
    const asked = [param("track_name"), param("artist_name"), param("q")].map(fold);
    const found = SONGS.filter(([title, artist]) => asked[2]
      ? asked[2].split(" ").every((word) => ` ${fold(`${title} ${artist}`)} `.includes(` ${word} `))
      : fold(title) === asked[0] && (!asked[1] || fold(artist) === asked[1]));
    if (url.pathname.endsWith("/get")) return found.length ? Response.json(record(found[0])) : new Response("", { status: 404 });
    // A well-known song is there many times over.
    return Response.json(found.flatMap((song) => [record(song), record(song), record(song)]));
  }
  const query = param("query");
  if (url.pathname.endsWith("/artist")) {
    const names = [...query.matchAll(/"([^"]+)"/g)].map((match) => fold(match[1]));
    return Response.json({ artists: ARTISTS.flatMap(([name, ...aliases], index) => [name, ...aliases].some((one) => names.includes(fold(one)))
      ? [{ id: id(index + 1), name, score: 100, type: "Group", aliases: aliases.map((alias) => ({ name: alias })) }] : [])
      .concat(NAMESAKES.flatMap(([name, country, count], index) => names.includes(fold(name))
        ? [{ id: id(100 + index), name, country, score: 100 - index, type: "Group", disambiguation: `namesake ${country}`, tags: [{ name: "pop", count }] }] : [])) });
  }
  if (url.pathname.endsWith("/release-group") && param("artist")) {
    return Response.json({ "release-groups": [{ id: id(900), title: `Album of ${ARTISTS[Number(param("artist").slice(-12)) - 1]?.[0]}`, "primary-type": "Album", "first-release-date": "2001" }] });
  }
  const words = [...query.matchAll(/(?:recording|releasegroup):"([^"]+)"/g)].flatMap((match) => fold(match[1]).split(" "));
  const hits = SONGS.filter(([title, artist]) => words.every((word) => ` ${fold(`${title} ${artist}`)} `.includes(` ${word} `)));
  return url.pathname.endsWith("/recording")
    ? Response.json({ recordings: hits.map(([title, artist], index) => ({ id: id(500 + index), title, length: 200000, "artist-credit": [{ name: artist }], releases: [] })) })
    : Response.json({ "release-groups": [["Группа крови", "Кино"], ["Un verano sin ti", "Bad Bunny"], ["叶惠美", "周杰倫"], ["De Stromae", "Nobody"]]
      .filter(([title, artist]) => words.every((word) => ` ${fold(`${title} ${artist}`)} `.includes(` ${word} `)))
      .map(([title, artist], index) => ({ id: id(700 + index), title, count: 9, "primary-type": "Album", "artist-credit": [{ name: artist }] })) });
}

// MusicBrainz takes one request a second from each copy of the plugin, so every search gets its own.
async function show(query, locale, results = []) {
  const { slot } = await import(`./deprecated/index.ts?test=${crypto.randomUUID()}`);
  const cache = new Map();
  await slot.init({
    readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
    useCache: () => ({ get: async (key) => cache.get(key) ?? null, set: async (key, value) => { cache.set(key, value); } }),
    fetch: async (url) => response(url), routeUrl: (path) => `/api/plugin/music/${path}`,
  });
  assert.equal(slot.trigger(query), true, query);
  const { html } = await slot.execute(query, { locale, results });
  const title = html.match(/class="music-(?:song-)?title">(?:<a[^>]*>)?([^<]*)/)?.[1] ?? html.match(/class="music-release-title"[^>]*>([^<]*)/)?.[1] ?? "";
  return { html, title };
}

// [search, title or name on the card, something else on it]
const OPENS = {
  de: [
    ["songtext von queen bohemian rhapsody", "Bohemian Rhapsody", "First line of Bohemian Rhapsody by Queen"], ["99 luftballons songtext", "99 Luftballons", "by Nena"],
    ["diskografie rammstein", "Rammstein", "Album of Rammstein"], ["alben von rammstein", "Rammstein", "Album of Rammstein"], ["lieder von adele", "Adele", "Album of Adele"], ["lied 99 luftballons", "99 Luftballons", "Nena"],
  ],
  es: [
    ["letra de despacito", "Despacito", "by Luis Fonsi"], ["letra de la canción hijo de la luna de mecano", "Hijo de la luna", "by Mecano"],
    ["discografía radiohead", "Radiohead", "Album of Radiohead"], ["álbumes de shakira", "Shakira", "Album of Shakira"], ["canción despacito", "Despacito", "Luis Fonsi"],
  ],
  fr: [
    ["paroles de la bohème", "La bohème", "by Charles Aznavour"], ["paroles je veux zaz", "Je veux", "by Zaz"], ["discographie stromae", "Stromae", "Album of Stromae"],
    ["albums de stromae", "Stromae", "Album of Stromae"], ["chansons d'édith piaf", "Édith Piaf", "Album of Édith Piaf"],
  ],
  it: [
    ["testo di albachiara di vasco rossi", "Albachiara", "by Vasco Rossi"], ["albachiara testo", "Albachiara", "by Vasco Rossi"], ["canzoni di laura pausini", "Laura Pausini", "Album of Laura Pausini"],
    ["album di vasco rossi", "Vasco Rossi", "Album of Vasco Rossi"], ["canzone volare", "Volare", "Domenico Modugno"],
  ],
  pt: [
    ["letra da música evidências", "Evidências", "Chitãozinho &amp; Xororó"], ["discografia legião urbana", "Legião Urbana", "Album of Legião Urbana"],
    ["músicas da anitta", "Anitta", "Album of Anitta"], ["álbuns de anitta", "Anitta", "Album of Anitta"], ["música garota de ipanema", "Garota de Ipanema", "Tom Jobim"],
  ],
  ru: [
    ["текст песни кукушка цоя", "Кукушка", "by Виктор Цой"], ["кукушка слова", "Кукушка", "by Виктор Цой"], ["дискография группы кино", "Кино", "Album of Кино"],
    ["альбомы земфиры", "Земфира", "Album of Земфира"], ["песни виктора цоя", "Виктор Цой", "Album of Виктор Цой"], ["альбом группа крови", "Группа крови", "Кино"],
  ],
  uk: [
    ["текст пісні без бою", "Без бою", "by Океан Ельзи"], ["слова пісні червона рута", "Червона рута", "by Софія Ротару"], ["альбоми океану ельзи", "Океан Ельзи", "Album of Океан Ельзи"],
    ["пісні скрябіна", "Скрябін", "Album of Скрябін"],
  ],
  zh: [
    ["晴天歌词", "晴天", "by 周杰伦"], ["周杰伦 晴天 歌词", "晴天", "by 周杰伦"], ["周杰伦的专辑", "周杰倫", "Album of 周杰倫"], ["邓丽君的歌曲", "鄧麗君", "Album of 鄧麗君"],
    ["晴天是谁唱的", "晴天", "周杰伦"],
  ],
};
// Kinds of songs, translations, chords and the other things these words mean.
const STAYS = {
  de: ["lieder für kinder", "songtext despacito übersetzung", "songtext schreiben", "diskografie xqzband", "songtext xqzlied"],
  es: ["canciones de amor", "canción de cuna", "letra cursiva", "letra de cambio", "letra de despacito traducida", "disco duro externo"],
  fr: ["chansons de noël", "paroles de sagesse", "paroles despacito traduction", "chansons d'amour"],
  it: ["testo unico edilizia", "testo argomentativo", "canzoni di natale", "accordi albachiara testo"],
  pt: ["letra cursiva", "músicas infantis", "música de ninar", "cifra evidências letra"],
  ru: ["песни о любви", "текст на английском", "текст песни кукушка аккорды", "слова благодарности"],
  uk: ["пісні про кохання", "колискова пісня", "текст пісні без бою переклад", "слова подяки"],
  zh: ["好听的歌", "晴天歌词翻译", "爱情歌曲", "晴天吉他谱 歌词"],
};

for (const [lang, searches] of Object.entries(OPENS)) {
  test(`${lang}: songs, artists and albums are found`, async () => {
    await Promise.all(searches.map(async ([query, title, text]) => {
      const card = await show(query, lang);
      assert.equal(card.title.replace(/&amp;/g, "&"), title, query);
      assert.ok(card.html.includes(text), `${query}: ${text}`);
    }));
  });
  test(`${lang}: everything else shows nothing`, async () => {
    await Promise.all(STAYS[lang].map(async (query) => assert.equal((await show(query, lang)).html, "", query)));
  });
}

test("English searches are read as before", async () => {
  assert.equal((await show("shakira albums", "en")).title, "Shakira");
  assert.equal((await show("album un verano sin ti", "es")).title, "Un verano sin ti");
});

test("results from sites of any language name the artist", () => {
  const names = (title, ...titles) => artistsInResults(title, titles.map((one) => ({ title: one })));
  assert.equal(names("despacito", "Despacito (part. Daddy Yankee) - Luis Fonsi - LETRAS.COM", "LETRA DESPACITO - Luis Fonsi | Musica.com")[0], "luis fonsi");
  assert.equal(names("la bohème", "Paroles La Bohème par Charles Aznavour - Paroles.net (paroles officielles)")[0], "charles aznavour");
  assert.equal(names("bohemian rhapsody", "Songtext von Queen - Bohemian Rhapsody Lyrics")[0], "queen");
  assert.equal(names("кукушка", "Текст песни Кукушка - Виктор Цой")[0], "виктор цои");
  assert.equal(names("晴天", "周杰伦《晴天》歌词 - 百度知道", "晴天 - 周杰伦 - 单曲 - 网易云音乐")[0], "周杰伦");
  assert.deepEqual(names("hello", "Hello Kitty - Wikipedia"), []);
});

test("a word for \"by\" may be part of the title", () => {
  assert.deepEqual(termVariants("hijo de la luna de mecano", "es").slice(0, 2), ["hijo de la luna de mecano", "hijo de la luna mecano"]);
  assert.ok(termVariants("кукушка цоя", "ru").includes("кукушка цой"));
  assert.deepEqual(termVariants("晴天", "zh"), ["晴天"]);
});

// Whole questions, words in another order, and names with an apostrophe.
const WORDY = {
  de: [
    ["wie geht der text von 99 luftballons", "99 Luftballons", "by Nena"], ["wie lautet der text von 99 luftballons", "99 Luftballons", "by Nena"], ["99 luftballons text", "99 Luftballons", "by Nena"],
    ["songtext 99 luftballons bitte", "99 Luftballons", "by Nena"], ["rammstein alle alben", "Rammstein", "Album of Rammstein"], ["rammstein diskografie komplett", "Rammstein", "Album of Rammstein"],
    ["welche alben hat rammstein veröffentlicht", "Rammstein", "Album of Rammstein"], ["wer singt 99 luftballons", "99 Luftballons", "Nena"],
  ],
  es: [
    ["cómo va la letra de despacito", "Despacito", "by Luis Fonsi"], ["qué dice la letra de despacito", "Despacito", "by Luis Fonsi"], ["shakira todos los álbumes", "Shakira", "Album of Shakira"],
    ["discografía completa de queen", "Queen", "Album of Queen"], ["quién canta despacito", "Despacito", "Luis Fonsi"], ["canciones de guns n' roses", "Guns N’ Roses", "Album of Guns N’ Roses"],
  ],
  fr: [
    ["quelles sont les paroles de la bohème", "La bohème", "by Charles Aznavour"], ["c'est quoi les paroles de la bohème", "La bohème", "by Charles Aznavour"], ["stromae tous les albums", "Stromae", "Album of Stromae"],
    ["discographie complète de stromae", "Stromae", "Album of Stromae"], ["qui chante la bohème", "La bohème", "Charles Aznavour"], ["chansons de d'angelo", "D’Angelo", "Album of D’Angelo"],
    ["paroles de j't'emmène au vent", "J’t’emmène au vent", "by Louise Attaque"],
  ],
  it: [
    ["come fa il testo di volare", "Volare", "by Domenico Modugno"], ["quali sono le parole di albachiara", "Albachiara", "by Vasco Rossi"], ["vasco rossi tutti gli album", "Vasco Rossi", "Album of Vasco Rossi"],
    ["discografia completa vasco rossi", "Vasco Rossi", "Album of Vasco Rossi"], ["testo bella ciao", "Bella ciao", "by Modena City Ramblers"], ["discografia gigi d'alessio", "Gigi D’Alessio", "Album of Gigi D’Alessio"],
  ],
  pt: [
    ["como é a letra de garota de ipanema", "Garota de Ipanema", "by Tom Jobim"], ["qual é a letra de evidências", "Evidências", "Chitãozinho &amp; Xororó"], ["anitta todos os álbuns", "Anitta", "Album of Anitta"],
    ["discografia completa do queen", "Queen", "Album of Queen"], ["quem canta garota de ipanema", "Garota de Ipanema", "Tom Jobim"],
  ],
  ru: [
    ["какие слова у песни кукушка", "Кукушка", "by Виктор Цой"], ["какой текст песни кукушка", "Кукушка", "by Виктор Цой"], ["текст катюши", "Катюша", "by Лидия Русланова"], ["кто поет кукушку", "Кукушка", "Виктор Цой"],
    ["кино все альбомы", "Кино", "Album of Кино"], ["полная дискография группы кино", "Кино", "Album of Кино"],
  ],
  uk: [
    ["які слова у пісні обійми", "Обійми", "by Океан Ельзи"], ["який текст пісні обійми", "Обійми", "by Океан Ельзи"], ["океан ельзи всі альбоми", "Океан Ельзи", "Album of Океан Ельзи"],
    ["повна дискографія океану ельзи", "Океан Ельзи", "Album of Океан Ельзи"], ["хто співає обійми", "Обійми", "Океан Ельзи"],
  ],
  zh: [
    ["晴天的歌词是什么", "晴天", "by 周杰伦"], ["晴天的歌詞是什麼", "晴天", "by 周杰伦"], ["查一下晴天的歌词", "晴天", "by 周杰伦"], ["周杰伦的专辑有哪些", "周杰倫", "Album of 周杰倫"], ["谁唱的晴天", "晴天", "周杰伦"],
  ],
};
for (const [lang, searches] of Object.entries(WORDY)) {
  test(`${lang}: whole questions find the same songs and artists`, async () => {
    await Promise.all(searches.map(async ([query, title, text]) => {
      const card = await show(query, lang);
      assert.equal(card.title.replace(/&amp;/g, "&"), title, query);
      assert.ok(card.html.includes(text), `${query}: ${text}`);
    }));
  });
}

test("of artists who share a name, the best known or the one from the language's countries is shown", async () => {
  for (const [query, lang, country] of [
    ["diskografie nena", "de", "DE"], ["discografia nena", "pt", "DE"], ["discografía completa zoé", "es", "MX"], ["diskografie kino", "de", "RU"], ["discografia mango", "it", "IT"],
  ]) {
    assert.ok((await show(query, lang)).html.includes(`namesake ${country}`), query);
  }
});

test("a song that belongs to no one is shown by an artist the results name", async () => {
  const found = async (query, lang, ...titles) => (await show(query, lang, titles.map((title) => ({ title })))).html.match(/First line of .+? by [^<\n]+/)?.[0] ?? "";
  assert.equal(await found("letra cielito lindo", "es", "Cielito Lindo - Pedro Infante - LETRAS.COM", "Cielito lindo - Wikipedia"), "First line of Cielito lindo by Pedro Infante");
  assert.equal(await found("songtext hänschen klein", "de", "Hänschen klein vom Kinderchor Berlin zum Mitsingen"), "First line of Hänschen klein by Kinderchor Berlin");
  assert.equal(await found("茉莉花歌词", "zh", "茉莉花 - 宋祖英 - 歌词"), "First line of 茉莉花 by 宋祖英");
  // Without one, everyone singing the same words tells it from a title that is only a common word.
  assert.match(await found("letra cielito lindo", "es", "Cielito lindo - Wikipedia"), /^First line of Cielito lindo by /);
});

// title, artist, the words of the song, how many records LRCLIB has, releases and tag votes at MusicBrainz
const CATALOG = [
  ["La camisa negra", "Juanes", "tengo la camisa negra hoy mi amor esta de luto", 9, 100, 20], ["La camisa negra", "Kids United", "tengo la camisa negra hoy mi amor esta de luto", 1, 3, 2],
  ["La cura", "Frankie Ruiz", "que me den la cura para este amor por favor los médicos y las enfermeras con una pastilla", 3, 23, 4], ["La cura", "Franco Battiato", "ti proteggerò dalle paure per gli inganni che non sono nel tuo tempo di oggi", 5, 12, 3],
  ["La bohème", "Kendji", "autre chanson que celle des peintres", 3, 9, 3],
  ["Катюша", "Хор", "расцветали яблони и груши поплыли туманы над рекой ы", 2, 4, 0], ["Катюша", "Эдуард Хиль", "расцветали яблони и груши поплыли туманы над рекой ы", 1, 3, 0], ["Катюша", "Иосиф Кобзон", "расцветали яблони и груши поплыли туманы над рекой ы", 1, 2, 0],
  ["Молитва", "Би-2", "тише души на крыше медленно дышат", 2, 6, 2], ["Молитва", "Сплин", "совсем другие слова этой песни", 2, 6, 3], ["Молитва", "Бумер", "третий текст про дорогу домой", 2, 1, 0],
  ["Батарейка", "Жуки", "холодный ветер с дождём усилился стократно", 3, 5, 1], ["Батарейка", "Дети", "другая батарейка в игрушке", 2, 1, 0],
  ["Dernière danse", "Indila", "oh ma douce souffrance pourquoi s'acharner", 3, 20, 9], ["Atemlos durch die Nacht", "Helene Fischer", "wir ziehen durch die strassen und die clubs", 3, 20, 9], ["Rosas", "La Oreja de Van Gogh", "en un día de estos en que suelo pensar", 3, 9, 2],
  ["Azzurro", "Adriano Celentano", "cerco l'estate tutto l'anno", 3, 9, 2], ["Chega de saudade", "João Gilberto", "vai minha tristeza e diz a ela", 3, 9, 2], ["晴天", "周杰伦", "故事的小黄花 从出生那年就飘着 童年的荡秋千", 3, 9, 2],
];
function catalog(address, asked) {
  const url = new URL(address);
  const param = (name) => fold(url.searchParams.get(name) || "");
  asked?.push(String(address));
  const has = (text, words) => words.split(" ").every((word) => ` ${fold(text)} `.includes(` ${word} `));
  if (url.hostname === "lrclib.net") {
    const found = CATALOG.filter(([title, artist]) => param("q") ? has(`${title} ${artist}`, param("q")) : has(title, param("track_name")) && (!param("artist_name") || has(artist, param("artist_name"))));
    const record = ([title, artist, text]) => ({ trackName: title, artistName: artist, albumName: "Album", duration: 200, plainLyrics: text.replace(/(\S+ \S+ \S+) /g, "$1\n") });
    if (url.pathname.endsWith("/get")) return found.length ? Response.json(record(found[0])) : new Response("", { status: 404 });
    return Response.json(found.flatMap((song) => Array.from({ length: song[3] }, () => record(song))).slice(0, 20));
  }
  const named = (field) => fold(String(url.searchParams.get("query")).match(new RegExp(`${field}:"([^"]+)"`))?.[1] || "");
  return Response.json({ recordings: CATALOG.filter(([title, artist]) => named("recording") && has(title, named("recording")) && (!named("artist") || has(artist, named("artist"))))
    .map(([title, artist, , , releases, votes], index) => ({ id: id(600 + index), title, length: 200000, "artist-credit": [{ name: artist }], tags: [{ name: "pop", count: votes }],
      releases: Array.from({ length: releases }, (_, one) => ({ id: id(8000 + one), title: "Album", status: "Official", "release-group": { id: id(9000 + index), title: "Album", "primary-type": "Album" } })) })) });
}
async function songOf(query, locale, results = []) {
  const { slot } = await import(`./deprecated/index.ts?test=${crypto.randomUUID()}`);
  const asked = [];
  await slot.init({ readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"), fetch: async (url) => catalog(url, asked) });
  const { html } = await slot.execute(query, { locale, results: results.map((title) => ({ title })) });
  return { title: html.match(/class="music-song-title">(?:<a[^>]*>)?([^<]*)/)?.[1] ?? "", html, asked };
}

test("a title and its artist are told apart at the word that joins them", async () => {
  await Promise.all([
    ["letra la camisa negra de juanes", "es", "La camisa negra", "Juanes"], ["canción la camisa negra de juanes", "es", "La camisa negra", "Juanes"], ["letra rosas de la oreja de van gogh", "es", "Rosas", "La Oreja de Van Gogh"],
    ["paroles dernière danse d'indila", "fr", "Dernière danse", "Indila"], ["testo azzurro di celentano", "it", "Azzurro", "Adriano Celentano"], ["letra de chega de saudade do joão gilberto", "pt", "Chega de saudade", "João Gilberto"],
    ["songtext atemlos von helene fischer", "de", "Atemlos durch die Nacht", "Helene Fischer"], ["текст батарейка жуков", "ru", "Батарейка", "Жуки"], ["песня батарейка группы жуки", "ru", "Батарейка", "Жуки"], ["周杰伦的晴天歌词", "zh", "晴天", "周杰伦"],
  ].map(async ([query, lang, title, artist]) => {
    const song = await songOf(query, lang);
    assert.equal(song.title, title, query);
    assert.ok(song.html.includes(artist), `${query}: ${artist}`);
  }));
  // Both halves have to fit.
  assert.equal((await songOf("letra la camisa negra de shakira", "es")).title, "");
  assert.equal((await songOf("текст батарейка цоя", "ru")).title, "");
});

test("a title several artists have shows the best known song in the language of the search", async () => {
  const artistOf = async (query, lang) => (await songOf(query, lang)).html.match(/songBy \}\} (?:<a[^>]*>)?([^<]*)/)?.[1] ?? "";
  assert.equal(await artistOf("letra de la camisa negra", "es"), "Juanes");
  assert.equal(await artistOf("testo di la cura", "it"), "Franco Battiato");
  assert.equal(await artistOf("letra la cura", "es"), "Frankie Ruiz");
  assert.equal(await artistOf("слова катюша", "ru"), "Хор");
  // An everyday word with a different song for everyone.
  assert.equal(await artistOf("слова молитва", "ru"), "");
});

test("without a word for a song, the results have to name both halves on a music page", async () => {
  const pages = ["Juanes - La Camisa Negra (Official Video) - YouTube", "LA CAMISA NEGRA - Juanes - LETRAS.COM"];
  assert.equal((await songOf("la camisa negra de juanes", "es", pages)).title, "La camisa negra");
  assert.equal((await songOf("la camisa negra de juanes", "es")).title, "");
  assert.equal((await songOf("la camisa negra de juanes", "es", ["La camisa negra - Juanes - Casa del Libro", "Juanes - La camisa negra (PDF)"])).title, "");
});

test("a search for a song nobody has costs five requests at most", async () => {
  for (const [query, lang] of [["letra de xqz del qwz de vwx", "es"], ["текст xqz батарейка цоя", "ru"], ["текст жмых пшик", "ru"], ["песня жмых пшик бряк", "ru"], ["songtext xqz bitte", "de"], ["paroles xqz d'abc", "fr"], ["吱吱的呀呀歌词", "zh"]]) {
    const { title, asked } = await songOf(query, lang);
    assert.equal(title, "", query);
    assert.ok(asked.length <= 5, `${query}: ${asked.length}`);
  }
});

test("text is only a German word for lyrics", async () => {
  const { slot } = await import("./deprecated/index.ts?test=text");
  await slot.init({ readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"), fetch: async (url) => response(url) });
  const card = async (query, locale, results = []) => (await slot.execute(query, { locale, results })).html;
  assert.equal(await card("despacito text", "en"), "");
  assert.ok((await card("despacito text", "de")).includes("Luis Fonsi"));
  assert.ok((await card("despacito text", "en", [{ title: "Luis Fonsi - Despacito Songtext" }])).includes("Luis Fonsi"));
});

test("a greeting that is part of the title is kept", async () => {
  SONGS.push(["Hello ciao", "Nobody"], ["Hello ciao", "Someone"], ["Hello", "Adele"]);
  assert.equal((await show("testo bella ciao", "it")).title, "Bella ciao");
  // Many sing it, and "Hello" isn't the song meant.
  assert.equal((await show("testo hello ciao", "it")).title, "Hello ciao");
  assert.equal((await show("songtext hello bitte", "de")).title, "Hello");
});

test("questions about people singing or other texts stay closed", async () => {
  for (const [query, lang] of [
    ["wer singt heute im olympiastadion", "de"], ["einladung geburtstag text", "de"], ["text für beileidskarte", "de"], ["quién canta el himno", "es"], ["qui chante ce soir", "fr"], ["chi canta stasera", "it"],
    ["quem vai cantar no rock in rio", "pt"], ["кто поет сегодня", "ru"], ["хто співає сьогодні", "uk"], ["谁在唱歌", "zh"],
  ]) {
    const { slot } = await import("./deprecated/index.ts?test=closed");
    await slot.init({ readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"), fetch: async (url) => response(url) });
    assert.equal(slot.trigger(query) ? (await slot.execute(query, { locale: lang, results: [] })).html : "", "", query);
  }
});

test("an artist the results name comes before a remix with someone else", async () => {
  const record = (artistName) => ({ trackName: "晴天", artistName, duration: 200, plainLyrics: "故事的小黄花\n从出生那年就飘着" });
  const identity = (artists, results) => songIdentity({ term: "晴天", lang: "zh" }, results.map((title) => ({ title })), {
    search: async (params) => (params.track_name ? artists.map(record) : []), known: async () => [], isClear: true,
  });
  const results = ["晴天 - 周杰伦 - 单曲", "周杰伦《晴天》歌词"];
  assert.equal((await identity(["周杰伦, 另一人", "周杰伦"], results)).artist, "周杰伦");
  assert.equal((await identity(["周杰伦, 另一人", "别的人"], results)).artist, "周杰伦");
});
