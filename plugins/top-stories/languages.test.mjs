import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { parseNewsQuery, slot } from "./index.js";

await slot.init({
  template: await readFile(new URL("./template.html", import.meta.url), "utf8"),
  searchTypes: async () => ["web", "news"],
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

const NEWS = {
  de: ["nachrichten", "schlagzeilen heute", "neueste nachrichten ukraine", "ukraine aktuell", "eilmeldung", "was ist in berlin passiert", "wer hat die bundesliga gewonnen", "gibt es was neues zur bahn"],
  es: ["noticias", "últimas noticias", "ultimas noticias ucrania", "titulares de hoy", "última hora", "qué pasó en valencia", "quién ganó las elecciones"],
  fr: ["actualités", "actualites ukraine", "les infos", "actu foot", "dernières nouvelles", "que se passe-t-il en iran", "qui a gagné le tour de france"],
  it: ["notizie", "notizie di oggi", "ultim'ora", "ultime notizie ucraina", "cosa è successo a milano", "chi ha vinto sanremo"],
  pt: ["notícias", "últimas notícias", "noticias ucrania", "manchetes de hoje", "o que aconteceu em lisboa", "quem ganhou as eleições"],
  ru: ["новости", "последние новости", "новости украины", "новости сегодня", "что случилось в москве", "кто выиграл выборы"],
  uk: ["новини", "останні новини", "новини києва", "що сталося в києві", "хто переміг на виборах"],
  zh: ["新闻", "新聞", "头条", "頭條", "今日头条", "乌克兰新闻", "乌克兰 最新消息", "美国怎么了", "时事"],
};
// Topics and questions look for news too, but the news has to be fresh.
const TOPICS = {
  de: ["bundestagswahl", "bahn streik"], es: ["elecciones generales", "juegos olímpicos"], fr: ["grève sncf", "jeux olympiques", "grand prix de monaco"], it: ["sciopero treni", "serie a"],
  pt: ["eleições 2026", "receita federal"], ru: ["выборы в сша"], uk: ["вибори в сша"], zh: ["美国大选", "台风"],
};
const QUESTIONS = {
  de: ["warum streikt die bahn"], es: ["por qué subió la luz"], fr: ["pourquoi les agriculteurs manifestent"], it: ["perché scioperano i treni"], pt: ["por que o dólar subiu"],
  ru: ["почему закрыли аэропорт"], uk: ["чому закрили аеропорт"], zh: ["为什么股市下跌"],
};
// Other cards, definitions, and messages that aren't the news.
const OTHER = {
  de: ["wetter berlin aktuell", "rezept lasagne", "was ist inflation", "gelöschte whatsapp nachrichten wiederherstellen", "songtext despacito"],
  es: ["receta de paella", "qué es la inflación", "sinónimo de feliz", "cómo hacer una noticia", "precio iphone"],
  fr: ["recette crêpes", "météo paris", "c'est quoi l'inflation", "infos trafic paris", "synonyme de heureux"],
  it: ["ricetta tiramisù", "meteo roma", "cos'è l'inflazione", "come si scrive un articolo", "traduzione ciao"],
  pt: ["receita de bolo", "previsão do tempo", "o que é inflação", "sinônimo de feliz", "como fazer uma notícia"],
  ru: ["погода москва", "рецепт борща", "что такое инфляция", "перевод слова дом"],
  uk: ["погода київ", "рецепт борщу", "що таке інфляція", "переклад слова дім"],
  zh: ["北京天气", "红烧肉的做法", "什么是通货膨胀", "今日头条下载", "新闻学专业"],
};

// News wording with another purpose: something called news, the word itself, jobs, and getting rid of news.
const NOT_WANTED = {
  en: ["good news movie", "news of a kidnapping book summary", "bad news lyrics", "short story breaking news", "news meaning", "breaking and entering", "news anchor salary", "how to remove news from windows 11 taskbar", "disable google news on android", "delete news break account"],
  de: ["gute nachrichten film", "schlechte nachrichten songtext", "schlagzeilen kurzgeschichte", "nachrichten auf englisch", "was heißt news", "nachrichtensprecher gehalt", "google news deaktivieren", "nachrichten bei chrome ausschalten", "upday konto löschen"],
  es: ["malas noticias película", "noticia de un secuestro resumen", "buenas noticias letra", "noticias en inglés", "titulares de una cuenta bancaria", "sueldo de un presentador de noticias", "cómo quitar las noticias de google chrome", "borrar cuenta google noticias"],
  fr: ["bonnes nouvelles film", "nouvelles de maupassant", "recueil de nouvelles", "mauvaises nouvelles chanson paroles", "que signifie actualité", "infos légales", "salaire présentateur journal télévisé", "désactiver les actualités sur android"],
  it: ["buone notizie film", "cattive notizie testo canzone", "cronaca di una morte annunciata riassunto", "notizia di reato", "sinonimo di notizia", "stipendio giornalista telegiornale", "togliere notizie da google chrome"],
  pt: ["boas notícias filme", "más notícias letra", "notícias de um sequestro livro", "notícia de fato", "o que significa notícia", "salário apresentador de notícias", "como remover notícias do google chrome"],
  ru: ["хорошие новости фильм", "плохие новости текст песни", "рассказ последние новости", "новости перевод на английский", "осмотр места происшествия", "зарплата ведущей новостей", "как убрать новости из хрома"],
  uk: ["погані новини фільм", "текст пісні погані новини", "новини англійською", "огляд місця події", "зарплата ведучої новин", "вимкнути новини на телефоні"],
  zh: ["新闻女王", "坏消息 歌词", "新闻的意思", "突发事件应对法", "新闻主播工资", "怎么关闭手机新闻", "删除今日头条账号", "如何關閉 chrome 新聞"],
};
// The same words in searches that do want headlines.
const STILL_NEWS = ["movie news", "dune movie news", "news about the james bond movie", "job market news", "steve jobs news", "film nachrichten", "nachrichten über netflix serien", "noticias de cine", "últimas noticias película dune",
  "noticias en español", "actu cinéma", "dernières infos film dune", "ultime notizie lavoro", "notizie sul film dune", "notícias do cinema", "новости кино", "новости о фильме дюна", "новини про фільм довженко", "最新电影新闻", "俄乌关系新闻"];

test("news wording with another purpose stays closed", () => {
  for (const [lang, queries] of Object.entries(NOT_WANTED)) for (const query of queries) assert.equal(parseNewsQuery(query), null, `${lang}: ${query}`);
  for (const query of STILL_NEWS) assert.equal(parseNewsQuery(query)?.explicit, true, query);
});

for (const lang of Object.keys(NEWS)) {
  test(`${lang}: news wording is explicit and stays as typed`, () => {
    for (const query of NEWS[lang]) {
      assert.deepEqual(parseNewsQuery(query), { query, explicit: true, question: false }, query);
      assert.ok(parseNewsQuery(query, "explicit"), query);
    }
  });
  test(`${lang}: topics and questions have to show fresh news, other searches never look`, () => {
    for (const query of TOPICS[lang]) assert.deepEqual(parseNewsQuery(query), { query, explicit: false, question: false }, query);
    for (const query of QUESTIONS[lang]) {
      assert.deepEqual(parseNewsQuery(query), { query, explicit: false, question: true }, query);
      assert.equal(parseNewsQuery(query, "explicit"), null, query);
    }
    for (const query of OTHER[lang]) {
      assert.equal(parseNewsQuery(query), null, query);
      assert.equal(slot.trigger(query), false, query);
    }
  });
}

test("English topics never read as another language's words", () => {
  for (const query of ["world series", "serie a", "abraham accords", "hay fever", "calorie label law", "musical theatre awards", "economic growth", "machete attack", "route 66 fire", "roman reigns", "grand prix", "war in ukraine", "info wars", "hat trick haaland"]) {
    assert.deepEqual(parseNewsQuery(query), { query, explicit: false, question: false }, query);
  }
  assert.equal(parseNewsQuery("ai"), null);
  assert.equal(parseNewsQuery("!g 新闻"), null);
});

test("the placeholder asks the news engines for the search as typed", async () => {
  const { html } = await slot.execute("últimas noticias ucrania", { locale: "es-ES" });
  assert.match(html, /data-tstories-query="últimas noticias ucrania"/);
  assert.match(html, /data-tstories-explicit="1"/);
  assert.match((await slot.execute("头条", { locale: "zh-CN" })).html, /data-tstories-query="头条"/);
});

const marker = "\n  boot();\n";
const sandbox = vm.createContext({ URL });
vm.runInContext((await readFile(new URL("./card.js", import.meta.url), "utf8")).replace(marker, "\n  globalThis.__stories = stories;\n"), sandbox);
const NOW = Date.parse("2026-11-09T18:00:00Z");
const pick = (titles, options, old = 0) => sandbox.__stories.pickStories(
  titles.map((title, index) => ({ title, url: `https://news${index}.example/${index}`, source: `Paper ${index}`, publishedAt: index < titles.length - old ? "2026-11-09" : "2026-09-01" })),
  { explicit: false, windowMs: 48 * 3_600_000, proxied: () => "", now: NOW, ...options },
);

test("Chinese topics of several words need no capital letters", () => {
  const titles = ["美国大选初步结果公布", "候选人发表胜选演说", "各州计票仍在继续", "分析人士谈选民投票率", "国会席位变化引关注", "股市对选举结果作出反应"];
  assert.ok(pick(titles, { query: "美国大选" }));
  assert.equal(pick(titles, { query: "咖啡" }), null);
  assert.ok(pick(titles, { query: "头条", explicit: true }));
});

test("a German noun is no name for its capital letter", () => {
  const titles = ["Warum der Preis für Kaffee jetzt steigt und steigt", "Neue Studie zeigt, wie Kaffee auf das Herz wirkt", "Röster aus Bremen ist für guten Kaffee bekannt", "So wird der Kaffee im Büro wieder besser",
    "Verbraucher trinken weniger Kaffee und mehr Tee", "Was bei der Ernte von Kaffee nicht vergessen wird", "Test zeigt, welcher Kaffee nicht schmeckt", "Ein Café mit gutem Kaffee schließt"];
  assert.equal(pick(titles, { query: "kaffee" }, 3), null);
  // Nearly all of it fresh is news, whatever the word.
  assert.ok(pick(titles, { query: "kaffee" }, 1));
});

test("question words of other languages are no topic", () => {
  const titles = ["Regierung plant neue Regeln", "Börse schließt im Plus", "Neuer Tunnel eröffnet", "Verein stellt Trainer vor", "Gericht vertagt Urteil", "Hafen wird ausgebaut"];
  assert.equal(pick(titles, { query: "wie ist die inflation", question: true }), null);
  assert.ok(pick(titles, { query: "warum streikt die bahn", question: true }));
  // In English these are words like any other.
  assert.ok(pick(titles, { query: "will la come back", question: true }));
});

test("a film with a title like a news search stays closed, and news about films doesn't", () => {
  for (const query of ["notizie dal mondo film tom hanks", "tom hanks film notizie dal mondo", "noticias del gran mundo película tom hanks", "nouvelles du monde film tom hanks", "neues aus der welt film tom hanks",
    "notícias do mundo filme tom hanks", "новости со всего света фильм том хэнкс", "новини світу фільм том генкс"]) assert.equal(parseNewsQuery(query), null, query);
  for (const query of ["notizie dal mondo", "notizie nuovo film marvel", "notizie sul nuovo film di nanni moretti", "notizie calcio serie a napoli", "noticias de la película de barbie", "noticias del mundo del cine",
    "nachrichten neuer film tarantino", "neues aus der welt der technik", "infos du film dune", "notícias do novo filme da marvel", "новости из мира кино"]) assert.equal(parseNewsQuery(query)?.explicit, true, query);
});

test("asking what is happening in the world is news in any word order", () => {
  for (const query of ["что происходит в мире сегодня", "что сегодня происходит в мире", "что творится в мире", "что в мире происходит", "що сьогодні відбувається у світі", "що діється у світі"]) {
    assert.deepEqual(parseNewsQuery(query), { query, explicit: true, question: false }, query);
  }
});

test("新文 is read as 新闻 only where it can't be something else", () => {
  for (const query of ["新文", "今日新文", "国际新文", "新文联播"]) assert.equal(parseNewsQuery(query)?.explicit, true, query);
  for (const query of ["新文化运动", "新文学", "晋江新文推荐"]) assert.notEqual(parseNewsQuery(query)?.explicit, true, query);
});
