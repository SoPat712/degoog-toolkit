import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";
import { filmSiteLanguage, mediaTerm, termCandidates } from "./other-languages.mjs";

// The original title first, then the others TMDB lists by language.
const TITLES = [
  { id: 1, type: "movie", names: { en: "Inception", es: "Origen", pt: "A Origem", zh: "盗梦空间", ru: "Начало", uk: "Початок" }, crew: [{ id: 28, name: "Christopher Nolan", job: "Director" }] },
  { id: 2, type: "tv", names: { es: "La casa de papel", en: "Money Heist", de: "Haus des Geldes", ru: "Бумажный дом" }, original: "es" },
  { id: 3, type: "movie", names: { fr: "Intouchables", en: "The Intouchables", de: "Ziemlich beste Freunde", it: "Quasi amici" }, original: "fr" },
  { id: 4, type: "movie", names: { pt: "Cidade de Deus", en: "City of God", es: "Ciudad de Dios" }, original: "pt" },
  { id: 5, type: "movie", names: { ru: "Брат", en: "Brother" }, original: "ru" },
  { id: 6, type: "movie", names: { en: "Dune", ru: "Дюна", uk: "Дюна", zh: "沙丘" }, second: { de: "Der Wüstenplanet" } },
  { id: 7, type: "tv", names: { de: "Dark", ru: "Тьма", uk: "Темрява" }, original: "de" },
  { id: 8, type: "movie", names: { en: "The Godfather", de: "Der Pate", es: "El padrino", fr: "Le Parrain", it: "Il padrino", pt: "O Poderoso Chefão", ru: "Крестный отец", uk: "Хрещений батько", zh: "教父" } },
  { id: 9, type: "movie", names: { it: "La vita è bella", en: "Life Is Beautiful", de: "Das Leben ist schön" }, original: "it" },
  { id: 10, type: "movie", names: { en: "The Matrix", ru: "Матрица", uk: "Матриця" } },
  { id: 11, type: "movie", names: { en: "Fargo" }, popularity: 40 },
  { id: 12, type: "tv", names: { en: "Fargo" }, popularity: 30 },
  { id: 13, type: "tv", names: { zh: "三体", en: "Three-Body" }, original: "zh" },
  { id: 14, type: "movie", names: { zh: "流浪地球", en: "The Wandering Earth" }, second: { zh: "流浪地球：飞跃2020特别版" }, original: "zh" },
  { id: 15, type: "movie", names: { en: "Horror" }, popularity: 6 },
  { id: 16, type: "movie", names: { en: "Eclipse", es: "El eclipse" }, popularity: 6 },
  { id: 17, type: "movie", names: { en: "Paris" }, popularity: 6 },
  { id: 18, type: "movie", names: { en: "Titanic", ru: "Титаник", uk: "Титанік" } },
  { id: 19, type: "movie", names: { en: "The Hunger Games", pt: "Jogos Vorazes" } },
  { id: 20, type: "person", names: { en: "Tom Hanks" }, other: ["Том Хэнкс", "Том Генкс", "湯姆·漢克斯", "汤姆·汉克斯"] },
  { id: 21, type: "person", names: { en: "Omar Sy" }, other: ["Омар Си"] },
  { id: 22, type: "person", names: { en: "Roberto Benigni" } },
  { id: 23, type: "person", names: { en: "Wagner Moura" } },
  { id: 24, type: "person", names: { en: "Stephen Chow" }, other: ["周星驰", "周星馳"] },
  { id: 25, type: "person", names: { en: "Tom Cruise" }, other: ["Том Круз"] },
  { id: 26, type: "person", names: { en: "Penélope Cruz" } },
  { id: 28, type: "person", names: { en: "Christopher Nolan" }, other: ["Кристофер Нолан", "Крістофер Нолан"] },
  { id: 27, type: "person", names: { en: "Angelina Jolie" }, other: ["Анджелина Джоли", "Анджеліна Джолі"] },
];
const fold = (value) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const allNames = ({ names, second = {}, other = [] }) => [...Object.values(names), ...Object.values(second), ...other];
const joined = (value) => (/\p{Script=Han}/u.test(value) ? fold(value).replace(/ /g, "") : fold(value));

function answer(address) {
  const url = new URL(address);
  const language = url.searchParams.get("language").split("-")[0];
  const brief = ({ id, type, names, original = "en", popularity = 60 }) => {
    const title = names[language] || names.en || names[original];
    const base = { id, media_type: type, popularity, vote_count: 5000 };
    return type === "movie" ? { ...base, title, original_title: names[original] } : type === "tv" ? { ...base, name: title, original_name: names[original] } : { ...base, name: names.en };
  };
  const isPeople = url.pathname === "/3/search/person";
  if (isPeople || url.pathname === "/3/search/multi") {
    const words = joined(url.searchParams.get("query")).split(" ");
    // TMDB looks past some slips.
    if (words[0] === "incepton") return { results: [brief(TITLES[0])] };
    return { results: TITLES.filter((item) => (!isPeople || item.type === "person") && allNames(item).some((name) => words.every((word) => ` ${joined(name)} `.includes(` ${word} `)))).map(brief) };
  }
  const [, type, id, part] = url.pathname.match(/^\/3\/(movie|tv|person)\/(\d+)(\/translations|\/credits)?$/) || [];
  const item = TITLES.find((one) => one.type === type && one.id === Number(id));
  if (!item) return {};
  if (part === "/credits") return { crew: item.crew || [], cast: [] };
  if (part) {
    const translations = Object.entries({ ...item.names }).concat(Object.entries(item.second || {}))
      .map(([lang, name]) => ({ iso_639_1: lang, data: { [type === "movie" ? "title" : "name"]: lang === item.original ? "" : name } }));
    return { id: item.id, translations };
  }
  return { ...brief(item), overview: "Plot.", biography: "Life.", known_for_department: "Acting", genres: [], also_known_as: item.other };
}

let searches = [];
await slot.init({
  apiBase: "/api/plugin/test-tmdb", template: "{{content}}",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
  fetch: async (address) => {
    if (String(address).includes("/search/")) searches.push(new URL(address).searchParams.get("query"));
    return Response.json(answer(address));
  },
});
slot.configure({ apiKey: "test-key" });

async function show(query, locale, results = []) {
  searches = [];
  assert.equal(slot.trigger(query), true, query);
  const { html } = await slot.execute(query, { locale, results });
  return html.match(/tmdb-title-text">([^<]*)/)?.[1] ?? html.match(/class="tmdb-person-name[^"]*">([^<]*)/)?.[1] ?? (html && "?");
}

const OPENS = {
  de: [
    ["besetzung inception", "Inception"], ["serie dark besetzung", "Dark"], ["wer spielt in dune mit", "Dune"], ["dune trailer deutsch", "Dune"], ["trailer zu der wüstenplanet", "Dune"],
    ["der pate film", "Der Pate"], ["filme mit tom hanks", "Tom Hanks"], ["filme tom hanks", "Tom Hanks"], ["dark staffel 3", "Dark"], ["wo läuft ziemlich beste freunde", "Ziemlich beste Freunde"], ["schauspieler dark", "Dark"],
    ["wer hat in dune mitgespielt", "Dune"], ["wann kommt staffel 4 von dark", "Dark"],
  ],
  es: [
    ["reparto de la casa de papel", "La casa de papel"], ["reparto película origen", "Origen"], ["actores de la película el padrino", "El padrino"], ["tráiler dune español", "Dune"],
    ["películas de tom hanks", "Tom Hanks"], ["la casa de papel temporada 2", "La casa de papel"], ["dónde ver el padrino", "El padrino"], ["quien sale en ciudad de dios", "Ciudad de Dios"], ["quién es el actor de origen", "Origen"],
  ],
  fr: [
    ["casting intouchables", "Intouchables"], ["film dune", "Dune"], ["qui joue dans le parrain", "Le Parrain"], ["bande annonce dune vf", "Dune"], ["film avec omar sy", "Omar Sy"],
    ["films d'omar sy", "Omar Sy"], ["dark saison 2", "Dark"], ["où regarder intouchables", "Intouchables"], ["série dark", "Dark"],
  ],
  it: [
    ["attori la vita è bella", "La vita è bella"], ["cast di la vita è bella", "La vita è bella"], ["film con roberto benigni", "Roberto Benigni"], ["serie dark", "Dark"], ["dove vedere quasi amici", "Quasi amici"],
    ["trailer dune ita", "Dune"], ["chi recita in il padrino", "Il padrino"], ["chi sono gli attori di quasi amici", "Quasi amici"],
  ],
  pt: [
    ["elenco de cidade de deus", "Cidade de Deus"], ["elenco cidade de deus", "Cidade de Deus"], ["filme o poderoso chefão", "O Poderoso Chefão"], ["filmes com wagner moura", "Wagner Moura"], ["onde assistir cidade de deus", "Cidade de Deus"],
    ["jogos vorazes elenco", "Jogos Vorazes"], ["2ª temporada de dark", "Dark"],
  ],
  ru: [
    ["актеры брат", "Брат"], ["актёры фильма брат", "Брат"], ["фильмы с томом хэнксом", "Tom Hanks"], ["фильмы тома хэнкса", "Tom Hanks"], ["фильмы с анджелиной джоли", "Angelina Jolie"], ["кто играет в матрице", "Матрица"],
    ["кто снимался в титанике", "Титаник"], ["трейлер дюны", "Дюна"], ["сериал тьма", "Тьма"], ["где посмотреть крёстный отец", "Крестный отец"], ["фильм дюна", "Дюна"],
  ],
  uk: [
    ["актори фільму дюна", "Дюна"], ["фільм хрещений батько", "Хрещений батько"], ["фільми з томом крузом", "Tom Cruise"], ["хто грає в матриці", "Матриця"], ["серіал темрява", "Темрява"], ["де подивитися титанік", "Титанік"],
    ["дюна трейлер українською", "Дюна"],
  ],
  zh: [
    ["电影 沙丘", "沙丘"], ["沙丘电影", "沙丘"], ["沙丘 演员表", "沙丘"], ["流浪地球主演", "流浪地球"], ["周星驰的电影", "Stephen Chow"], ["电视剧 三体", "三体"], ["三体第二季", "三体"], ["教父在线观看", "教父"], ["谁主演了流浪地球", "流浪地球"], ["汤姆汉克斯的电影", "Tom Hanks"], ["沙丘预告片", "沙丘"],
  ],
};
// Lists and genres, books, matches and calls for actors, none of which is a title.
const STAYS = {
  de: ["horrorfilme", "filme auf netflix", "film horror", "gute serien", "der pate buch", "wo läuft champions league heute", "trailer mieten paris", "besetzung qxzband"],
  es: ["películas de terror", "estrenos de cine", "dónde ver el eclipse", "libro el padrino", "personajes históricos", "reparto qxzband"],
  fr: ["film d'horreur", "films à voir", "casting paris", "où voir l'éclipse", "livre le parrain", "acteurs qxzband"],
  it: ["film horror", "i migliori film", "serie a classifica", "libro il padrino", "dove vedere l'eclissi", "attori qxzband"],
  pt: ["filmes de terror", "onde assistir jogo do flamengo", "série a tabela", "livro o poderoso chefão", "elenco qxzband"],
  ru: ["фильмы ужасов", "новые фильмы", "книга дюна", "где смотреть матч", "группа кино", "актеры йцукенг"],
  uk: ["фільми жахів", "нові фільми", "книга дюна", "де дивитися футбол", "актори йцукенг"],
  zh: ["恐怖电影", "好看的电影", "电影推荐", "三体小说", "电影院", "沙丘主题曲"],
};

for (const [lang, searchesOf] of Object.entries(OPENS)) {
  test(`${lang}: titles and people are found under the name typed`, async () => {
    for (const [query, title] of searchesOf) assert.equal(await show(query, lang), title, query);
  });
  test(`${lang}: everything else shows nothing`, async () => {
    for (const query of STAYS[lang]) assert.equal(await show(query, lang), "", query);
  });
}

// Question words around the title, two kinds of words at once, and the title said to be a film.
const WORDY = {
  de: [["dark serie schauspieler", "Dark"], ["schauspieler dune film", "Dune"], ["wer spielt da mit bei dark", "Dark"], ["wer sind denn die schauspieler von dark", "Dark"], ["der pate dieser film", "Der Pate"], ["es gibt einen film der heißt der pate", "Der Pate"], ["dune handlung film", "Dune"]],
  es: [["la casa de papel serie actores", "La casa de papel"], ["pero quiénes actúan en la casa de papel", "La casa de papel"], ["quién es el que actúa en origen", "Origen"], ["origen esta película", "Origen"], ["hay una película que se llama origen", "Origen"], ["dónde ver online la casa de papel", "La casa de papel"], ["película origen de christopher nolan", "Origen"]],
  fr: [["intouchables film casting", "Intouchables"], ["casting film intouchables", "Intouchables"], ["c'est qui les acteurs de intouchables", "Intouchables"], ["qui c'est qui joue dans intouchables", "Intouchables"], ["il y a un film qui s'appelle intouchables", "Intouchables"], ["intouchables ce film", "Intouchables"]],
  it: [["la vita è bella film cast", "La vita è bella"], ["chi recita ne la vita è bella", "La vita è bella"], ["chi è che recita in quasi amici", "Quasi amici"], ["dune questo film", "Dune"], ["un film intitolato quasi amici", "Quasi amici"]],
  pt: [["cidade de deus filme elenco", "Cidade de Deus"], ["mas quem são os atores do filme cidade de deus", "Cidade de Deus"], ["tem um filme chamado cidade de deus", "Cidade de Deus"], ["cidade de deus esse filme", "Cidade de Deus"], ["filme a origem christopher nolan", "A Origem"], ["filme a origem nolan", "A Origem"]],
  ru: [["матрица фильм актеры", "Матрица"], ["а кто там играет в матрице", "Матрица"], ["кто актеры матрицы", "Матрица"], ["кто главный герой в матрице", "Матрица"], ["фильм который называется матрица", "Матрица"], ["посмотреть матрицу онлайн", "Матрица"], ["фильм начало кристофера нолана", "Начало"]],
  uk: [["матриця фільм актори", "Матриця"], ["а хто там грає в матриці", "Матриця"], ["є фільм називається матриця", "Матриця"], ["матриця цей фільм", "Матриця"], ["фільм початок крістофера нолана", "Початок"]],
  zh: [["盗梦空间是谁演的", "盗梦空间"], ["盗梦空间的演员有哪些", "盗梦空间"], ["有一部电影叫盗梦空间", "盗梦空间"], ["盗梦空间这部电影", "盗梦空间"], ["谁演的盗梦空间", "盗梦空间"]],
};
test("question words left around a title don't hide it", async () => {
  for (const [lang, wordy] of Object.entries(WORDY)) for (const [query, title] of wordy) assert.equal(await show(query, lang), title, `${lang}: ${query}`);
});

test("words after a title only count as a name when that person made the film", async () => {
  assert.equal(await show("película origen de juan garcía", "es"), "");
  assert.equal(await show("película origen reyes", "es"), "");
  assert.equal(await show("film incepton", "de"), "Inception");
  assert.equal(await show("film inceptoon 2", "de"), "");
});

test("a title in another language than the page's is still found", async () => {
  assert.equal(await show("der pate film", "en-US"), "The Godfather");
  assert.equal(await show("reparto de la casa de papel", "en-US"), "Money Heist");
  assert.equal(await show("电影 沙丘", "en-US"), "Dune");
  assert.equal(await show("фильмы с омаром си", "de-DE"), "Omar Sy");
  // Only a name TMDB lists counts, whatever else the search returns.
  assert.equal(await show("der pate von qxz film", "en-US"), "");
});

test("the kind of thing asked for comes first", async () => {
  const id = async (query) => (await slot.execute(query, { locale: "es", results: [] })).html.match(/themoviedb\.org\/(movie|tv)/)?.[1];
  assert.equal(await id("serie fargo"), "tv");
  assert.equal(await id("película fargo"), "movie");
});

test("another kind of search needs the title's own page among the first results", async () => {
  const page = { url: "https://www.themoviedb.org/movie/8", title: "Der Pate (1972) - The Movie Database" };
  assert.equal(await show("der pate buch", "de", [page]), "");
  assert.equal(await show("filme auf netflix", "de", [page]), "");
  assert.equal(await show("der pate besetzung", "de", [page]), "Der Pate");
});

test("a film site's page with exactly that name makes it a title", async () => {
  const pages = [
    ["origen", "es", "https://www.filmaffinity.com/es/film971380.html", "Origen (2010) - Filmaffinity", "Origen"],
    ["брат", "ru", "https://www.kinopoisk.ru/film/41519/", "Брат (1997) — смотреть онлайн в хорошем качестве — Кинопоиск", "Брат"],
    ["沙丘", "zh", "https://movie.douban.com/subject/3001114/", "沙丘 (豆瓣)", "沙丘"],
    ["der pate", "de", "https://www.moviepilot.de/movies/der-pate", "Der Pate | Film 1972 | Moviepilot.de", "Der Pate"],
    ["cidade de deus", "pt", "https://www.adorocinema.com/filmes/filme-45264/", "Cidade de Deus - Filme 2002 - AdoroCinema", "Cidade de Deus"],
    ["la vita è bella", "it", "https://www.mymovies.it/film/1997/lavitaebella/", "La vita è bella - Film (1997) - MYmovies.it", "La vita è bella"],
  ];
  for (const [query, locale, url, title, name] of pages) {
    const wiki = { url: "https://de.wikipedia.org/wiki/X", title: query };
    assert.equal(await show(query, locale, [wiki, { url, title }]), name, query);
    assert.equal(await show(query, locale, [wiki]), "", `${query} without the page`);
  }
  assert.equal(await show("origen de la vida", "es", [{ url: pages[0][2], title: pages[0][3] }]), "");
  assert.equal(filmSiteLanguage("https://www.filmaffinity.com/es/topgen.php"), "");
});

test("English searches ask TMDB for the same things as before", async () => {
  await show("dune movie", "en-US");
  assert.deepEqual(searches, ["dune"]);
  await show("new movies", "en-US");
  assert.deepEqual(searches, []);
  for (const query of ["best pizza near me", "dune trainer", "steaming paris", "paris streaming", "metal casting", "paris distribution", "plaster cast paris"]) {
    await show(query, "en-US");
    assert.deepEqual(searches, [], query);
  }
});

test("Russian and Ukrainian names are looked up without their endings", () => {
  const of = (term, lang, asked) => termCandidates({ term, lang, ...asked });
  for (const [term, lang, name] of [
    ["томом хэнксом", "ru", "том хэнкс"], ["анджелиной джоли", "ru", "анджелина джоли"], ["марией мироновой", "ru", "мария миронова"], ["игорем петренко", "ru", "игорь петренко"], ["данилой козловским", "ru", "данила козловский"],
    ["томом крузом", "uk", "том круз"], ["анджеліною джолі", "uk", "анджеліна джолі"], ["сергієм притулою", "uk", "сергій притула"],
  ]) assert.equal(of(term, lang, { person: true, how: "with" })[0], name);
  assert.ok(of("игре престолов", "ru", { how: "in" }).includes("игра престолов"));
  assert.ok(of("темном рыцаре", "ru", { how: "in" }).includes("темный рыцарь"));
  assert.deepEqual(of("dark", "ru", {}), ["dark"]);
  assert.equal(mediaTerm({ search: "new movies", lang: "de", values: {} }), null);
});
