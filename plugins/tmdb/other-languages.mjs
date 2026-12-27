// What a search in another language says about a film, a series or a person, and the names TMDB may know them by.
import { nameCandidates } from "./nominative.mjs";
import { fold } from "./search-phrases.js";

// "фильмы с томом хэнксом", "фільми з анджеліною джолі"
const WITH_ENDINGS = {
  ru: [
    [/([сц])ким$/, "$1кий"], [/([ое]в|[иы]н)ым$/, "$1"], [/ым$/, "ый"], [/([сц])кой$/, "$1кая"], [/ой$/, "а"], [/ией$/, "ия"], [/([жшчщц])ей$/, "$1а"], [/ей$/, "я"],
    [/([аеиоу])ем$/, "$1й"], [/([лрнт])ем$/, "$1ь"], [/([бвгджзйклмнпрстфхцчшщ])[ое]м$/, "$1"],
  ],
  uk: [
    [/([сц])ким$/, "$1кий"], [/([оеє]в|[иії]н)им$/, "$1"], [/им$/, "ий"], [/([сц])кою$/, "$1ка"], [/ою$/, "а"], [/ією$/, "ія"], [/([жшчщц])ею$/, "$1а"], [/ею$/, "я"],
    [/([аеиоуі])єм$/, "$1й"], [/([лрнт])ем$/, "$1ь"], [/енком$/, "енко"], [/([бвгґджзйклмнпрстфхцчшщ])[ое]м$/, "$1"],
  ],
};
// "кто играет в матрице", "хто грає в титаніку"
const IN_ENDINGS = {
  ru: [[[/ом$/, "ый"], [/ой$/, "ая"], [/е$/, "а"]], [[/ом$/, "ый"], [/е$/, ""]], [[/ом$/, "ый"], [/е$/, "ь"]]],
  uk: [[[/ому$/, "ий"], [/ій$/, "а"], [/ці$/, "ця"], [/і$/, "а"]], [[/ому$/, "ий"], [/[іу]$/, ""]]],
};
// "посмотреть матрицу", "хто зняв матрицю"
const OBJECT_ENDINGS = [[/ую$/, "ая"], [/юю$/, "яя"], [/у$/, "а"], [/ю$/, "я"]];

const change = (name, endings) => name.toLowerCase().replace(/ё/g, "е").split(/\s+/).map((word) => {
  const [from, to] = endings.find(([ending]) => ending.test(word)) || [];
  return from && word.length > 3 ? word.replace(from, to) : word;
}).join(" ");

// Words of the question that can end up around a title ("dark serie", "der serie dark", "online la casa de papel").
// They may belong to it ("Scary Movie"), so the title without them is only tried when TMDB doesn't know it with them.
const words = (text) => new Set(text.split(" "));
const LEFTOVERS = words([
  "film films filme filmes movie serie series tv anime cast casting trailer online netflix stream streaming gratis hd",
  "kinofilm spielfilm besetzung schauspieler darsteller schauspielerin handlung inhalt deutsch kostenlos dieser diese diesen jetzt eigentlich mit",
  "pelicula peliculas peli telenovela reparto elenco actores actor actriz completa completo esta este esa ese espanol latino sinopsis en",
  "acteurs acteur actrice actrices ce cet cette vf vostfr complet synopsis histoire dans",
  "fiction attori attore attrice protagonisti questo questa quel trama ita ne nel nella in",
  "novela atores ator atriz esse essa aquele dublado legendado sinopse em",
  "фильм фильма фильме фильмы сериал сериала сериале мультфильм кино актеры актер этот это этого который называется смотреть посмотреть онлайн бесплатно сюжет трейлер в про",
  "фільм фільму фільмі фільми серіал серіалу серіалі мультфільм кіно актори актор цей це цього який називається дивитися подивитися безкоштовно у",
].join(" "));
const ARTICLES = words("der die das den dem la el los las una un de le les une du il lo i gli uno di o a os as um uma do da");
const HAN_AROUND = /^(?:请问|請問|叫|一部|这部|這部|那部|电影|電影|电视剧|電視劇)+|(?:是|的|这部|這部|这个|這個|那部|里面|裡面|里|裡|电影|電影|电视剧|電視劇|到底)+$/g;

function withoutLeftovers(term, lang) {
  if (lang === "zh") return term.replace(HAN_AROUND, "").trim();
  const left = term.trim().split(/\s+/);
  const isLeftover = (word) => LEFTOVERS.has(fold(word || "").text);
  const isArticle = (word) => ARTICLES.has(fold(word || "").text);
  let isCut = false;
  while (left.length > 1) {
    if (isLeftover(left.at(-1)) || (isCut && left.length > 2 && isArticle(left.at(-1)))) { left.pop(); isCut = true; }
    else if (isLeftover(left[0]) || (isArticle(left[0]) && isLeftover(left[1]))) left.shift();
    else break;
  }
  return left.join(" ");
}

// "la grande bellezza di sorrentino", "фильм начало кристофера нолана"
const BY = words("de di do da du d' von vom mit by with con com avec par por с со от з із від");

/** The ways a title may be followed by the name of someone who made it: [title, name] pairs. */
export function titleAndName(term, lang) {
  const left = withoutLeftovers(term, lang).split(/\s+/);
  if (lang === "zh" || left.length < 2) return [];
  const by = left.findLastIndex((word, index) => index > 0 && index < left.length - 1 && BY.has(word.toLowerCase()));
  if (by > 0 && left.length - by <= 4) return [[left.slice(0, by).join(" "), left.slice(by + 1).join(" ")]];
  return [2, 1].filter((count) => left.length > count).map((count) => [left.slice(0, -count).join(" "), left.slice(-count).join(" ")]);
}

// One letter too many, too few or wrong in a title of some length. Numbers must be the same.
export function isSlip(typed, title) {
  const [a, b] = [typed, title].map((value) => fold(value || "").text);
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1 || a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const [restA, restB] = [a.slice(start), b.slice(start)];
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
}

/** The name as typed and, where the language changes its ending, what it may be without that. */
export function termCandidates({ term, lang, person, how }) {
  const short = person ? term : withoutLeftovers(term, lang);
  if (short !== term && short) return [...new Set([term, ...termCandidates({ term: short, lang, person, how })])].slice(0, 5);
  if (!WITH_ENDINGS[lang] || !/\p{Script=Cyrillic}/u.test(term)) return [term];
  const names = how === "with" ? [change(term, WITH_ENDINGS[lang]), term]
    : how === "in" ? [term, ...IN_ENDINGS[lang].map((endings) => change(term, endings))]
      : person ? nameCandidates(term, lang) : [term, change(term, OBJECT_ENDINGS), ...nameCandidates(term, lang)];
  return [...new Set(names)].slice(0, 4);
}

// "river stream", "live streaming": only on a page in that language do these ask where to watch something.
const ENGLISH_TOO = /\b(?:stream|streaming|netflix)\b/i;

export function withoutEnglish(readings, query, pageLanguage) {
  return ENGLISH_TOO.test(query) ? readings.filter(({ lang }) => lang === pageLanguage) : readings;
}

/** One reading of the search: the title or person it is about, and what kind of thing that should be. */
export function mediaTerm({ search, lang, values }) {
  const term = values.title || values.person;
  if (!term) return null;
  return {
    term, lang, person: Boolean(values.person),
    kind: / series$/.test(search) ? "tv" : / movie$/.test(search) ? "movie" : "",
    how: /^movies with /.test(search) ? "with" : /^cast in /.test(search) ? "in" : "",
    isCast: /\bcast\b/.test(search),
  };
}

// Film pages TMDB can't look up by their address, unlike its own, IMDb's and AlloCiné's. The site's language is the
// language of the title.
const FILM_SITES = [
  [/filmaffinity\.com\/\w+\/film\d+/, "es"], [/sensacine\.com\/(?:peliculas\/pelicula|series\/serie)-\d+/, "es"],
  [/kinopoisk\.ru\/(?:film|series)\/\d+/, "ru"], [/movie\.douban\.com\/subject\/\d+/, "zh"],
  [/filmstarts\.de\/(?:kritiken|serien)\/\d+/, "de"], [/moviepilot\.de\/(?:movies|serie)\/[^/]+\/?$/, "de"],
  [/adorocinema\.com\/(?:filmes\/filme|series\/serie)-\d+/, "pt"], [/mymovies\.it\/film\/\d{4}\//, "it"],
];
export const filmSiteLanguage = (url) => FILM_SITES.find(([pattern]) => pattern.test(url || ""))?.[1] || "";
