import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { compileSearchPhrases, fold, pickSearch, plainNumber, readSearchPhrases } from "./time/search-phrases.js";

const LANGUAGES = ["de", "es", "fr", "it", "pt", "ru", "uk", "zh"];
const here = new URL("./", import.meta.url);
const folders = (await readdir(here, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map(({ name }) => name);
const users = [];
for (const folder of folders) {
  if ((await readdir(new URL(`${folder}/`, here))).includes("search-phrases.js")) users.push(folder);
}

test("every plugin has the same copy of the reader and all eight phrase files", async () => {
  assert.ok(users.includes("time"));
  const original = await readFile(new URL("time/search-phrases.js", here), "utf8");
  for (const folder of users) {
    assert.equal(await readFile(new URL(`${folder}/search-phrases.js`, here), "utf8"), original, `${folder} has another version`);
    const files = await readdir(new URL(`${folder}/phrases/`, here));
    assert.deepEqual(files.sort(), LANGUAGES.map((lang) => `${lang}.json`), folder);
    for (const file of files) {
      const rules = JSON.parse(await readFile(new URL(`${folder}/phrases/${file}`, here), "utf8"));
      assert.deepEqual(Object.keys(rules).filter((key) => !["groups", "words", "asks", "not", "extra"].includes(key)), [], `${folder}/${file}`);
      assert.ok(Object.keys(rules.asks).length, `${folder}/${file}`);
    }
  }
});

const read = (lang, rules, options) => {
  const readings = compileSearchPhrases({ [lang]: rules }, options);
  return (query) => readings(query)[0]?.search ?? null;
};

test("a phrase becomes the English search, with its gaps handed on as typed", () => {
  const ask = read("de", { groups: { now: ["jetzt", "gerade"] }, asks: { "time in {place}": ["wie spät ist es {now?} in {place} {now?}"] }, not: ["film*"] });
  assert.equal(ask("Wie spät ist es in São Paulo?"), "time in São Paulo");
  assert.equal(ask("wie spaet ist es jetzt in rom"), "time in rom");
  assert.equal(ask("bitte sag mir wie spat ist es in rom gerade"), "time in rom");
  assert.equal(ask("wie spät ist es in filmen"), null);
  const either = read("de", { groups: { now: ["jetzt", "gerade"] }, asks: { now: ["was läuft ({now}|heute)"] } });
  assert.deepEqual(["was läuft gerade", "was läuft heute", "was läuft morgen"].map(either), ["now", "now", null]);
  assert.equal(ask("wie spät ist es"), null);
  assert.equal(ask("!time wie spät ist es in rom"), null);
});

test("words from a list are translated, and numbers written plainly", () => {
  const rules = { words: { unit: { miles: ["Meile", "Meilen"], km: ["km", "Kilometer"] } }, asks: { "{number} {unit1} to {unit2}": ["{number} {unit1} in {unit2}"], "{number}% of {total}": ["{number} % von {total:1}"] } };
  const ask = read("de", rules);
  assert.equal(ask("1.234,5 Meilen in Kilometer"), "1234.5 miles to km");
  assert.equal(ask("10km in meilen"), "10 km to miles");
  assert.equal(ask("15% von 80"), "15% of 80");
  assert.equal(ask("15% von 80 leuten"), null);
  assert.deepEqual(["1,5", "1.234", "1.234.567", "1 234,56", "0,125", "12"].map(plainNumber), ["1.5", "1234", "1234567", "1234.56", "0.125", "12"]);
});

test("languages written without spaces", () => {
  const ask = read("zh", { groups: { now: ["现在", "现在的"] }, words: { unit: { km: ["公里"], miles: ["英里"] } }, asks: { "time in {place}": ["{place} {now?} 几点"], "{number} {unit1} to {unit2}": ["{number} {unit1} 等于多少 {unit2}"] } });
  assert.equal(ask("请问伦敦现在几点？"), "time in 伦敦");
  assert.equal(ask("10英里等于多少公里"), "10 miles to km");
  const signs = read("zh", { words: { unit: { kmh: ["km/h", "公里/小时"], mph: ["mph"] } }, asks: { "{number} {unit1} to {unit2}": ["{number} {unit1} 等于多少 {unit2}"], d20: ["掷 20面骰子"] } });
  assert.equal(signs("100km/h等于多少mph"), "100 kmh to mph");
  assert.equal(signs("100公里/小时等于多少mph"), "100 kmh to mph");
  assert.equal(signs("掷20面骰子"), "d20");
});

test("lists made in code add to the file's own", () => {
  const ask = read("fr", { words: { place: { london: ["londres"] } }, asks: { "time in {place}": ["heure à {place}"] } }, { words: () => ({ place: { spain: ["espagne"] } }) });
  assert.equal(ask("heure à londres"), "time in london");
  assert.equal(ask("Heure à Espagne"), "time in spain");
  assert.equal(ask("heure à narnia"), null);
  const both = read("fr", { words: { place: { london: ["londres"] } }, asks: { "time in {place}": ["heure à {place}"] } }, { words: () => ({ place: { london: ["london"] } }) });
  assert.equal(both("heure à londres"), "time in london");
  assert.equal(both("heure à london"), "time in london");
});

test("English searches are left as they are, and a reading has to fit the plugin", () => {
  const readings = compileSearchPhrases({ es: { asks: { "flip a coin": ["cara o cruz"] } } });
  assert.deepEqual(pickSearch("flip a coin", readings, (query) => query === "flip a coin"), { search: "flip a coin", lang: "", values: {} });
  assert.equal(pickSearch("cara o cruz", readings, (query) => query === "flip a coin").search, "flip a coin");
  assert.equal(pickSearch("cara o cruz", readings, () => false), null);
});

test("one slip in a long word is forgiven, and the rest is still handed on as typed", () => {
  const ask = read("de", { asks: { "metronome {number} bpm": ["metronom {number}"], "time in {place}": ["ortszeiten in {place}"] } });
  for (const typed of ["metronohm 60", "metrnom 60", "metornom 60", "metronon 60"]) assert.equal(ask(typed), "metronome 60 bpm", typed);
  assert.equal(ask("ortszeiten in Metronoma"), "time in Metronoma");
  assert.equal(ask("ortzeiten in São Paulo"), "time in São Paulo");
  assert.equal(ask("mikrofon 60"), null);
  const guarded = read("pt", { not: ["cholerico"], asks: { rain: ["vai chover hoje", "colericos hoje"] } });
  assert.equal(guarded("colerico hoje"), "rain");
  assert.equal(guarded("cholerico hoje"), null);
  // Polite words are left out, unless they are what the question is about.
  const origin = read("it", { asks: { "{word} etymology": ["etimologia della parola {word}", "etimologia (di|della) {word}"] } });
  assert.equal(origin("etimologia della parola casa per favore"), "casa etymology");
  assert.equal(origin("etimologia della parola grazie"), "grazie etymology");
  assert.equal(origin("etimologia di ciao"), "ciao etymology");
  const tips = read("de", { asks: { "tip calculator": ["trinkgeld (berechnen|ausrechnen)"] } });
  assert.equal(tips("trinkgelt ausrechnen"), "tip calculator");
  // An English word that happens to be one letter away stays English.
  const trailers = read("es", { asks: { "{title} trailer": ["trailer {title}", "{title} trailer", "ver el trailer de {title}"], "{word} concept": ["concepto {word}"] } });
  for (const typed of ["dog trainer", "personal trainer", "concept art", "trainer"]) assert.equal(trailers(typed), null, typed);
  assert.equal(trailers("ver el trayler de dune"), "dune trailer");
  const names = read("ru", { words: { element: { francium: ["франций"] } }, asks: { "element {element}": ["{element}", "химический элемент {element}"] } });
  assert.equal(names("франций"), "element francium");
  assert.equal(names("франция"), null);
  const short = read("es", { asks: { "{number} pounds": ["{number} libras"] } });
  assert.equal(short("10 libros"), null);
});

test("extra words may stand anywhere, but never disturb a name or a free gap", () => {
  const games = { extra: ["online", "kostenlos", "lass uns", "eine runde", "auf dem handy"], asks: { "play snake": ["snake (spielen|spiel)", "(spiel|spielen) snake"] } };
  const play = read("de", games);
  for (const typed of ["snake spielen", "lass uns eine runde snake spielen", "online snake kostenlos spielen", "Snake auf dem Handy, Spiel"]) assert.equal(play(typed), "play snake", typed);
  for (const typed of ["snake online", "snake spielen lernen", "online kostenlos"]) assert.equal(play(typed), null, typed);
  const speed = read("it", { extra: ["per", "quanto fa"], words: { unit: { mph: ["miglia per ora"], km: ["km"] } }, asks: { "{number} {unit1} to {unit2}": ["{number} {unit1} in {unit2}"], "weather in {place}": ["meteo {place}"] } });
  assert.equal(speed("quanto fa 10 miglia per ora in km"), "10 mph to km");
  assert.equal(speed("meteo per roma"), "weather in per roma");
  const beat = read("pt", { extra: ["para", "musical"], asks: { metronome: ["metrônomo musical", "(ritmo|treinar) bpm"] } });
  assert.equal(beat("bpm para treinar"), null);
  assert.equal(beat("ritmo para bpm"), "metronome");
  assert.equal(beat("músicas ritmo bpm"), null);
  const china = read("zh", { extra: ["在线", "免费"], asks: { "play snake": ["玩贪吃蛇"] } });
  for (const typed of ["在线玩贪吃蛇", "免费 玩贪吃蛇 在线"]) assert.equal(china(typed), "play snake", typed);
});

test("a broken file only takes its own language out", async (context) => {
  const warn = context.mock.method(console, "warn", () => {});
  const good = JSON.stringify({ asks: { "flip a coin": ["cara o cruz", "testa o croce"] } });
  for (const broken of ["{ not json", '{ "asks": { "time in {place}": ["uhrzeit"] } }', '{ "asks": { "a": ["{text}"] } }', '{ "groups": { "b": ["b"] }, "asks": { "a": ["a ({b} d|c)"] } }', '{ "asks": { "a": ["a (b (c|d)|e)"] } }', '{ "asks": { "a": ["a {plcae}"] } }']) {
    const readings = await readSearchPhrases({ readFile: async (name) => (name === "phrases/de.json" ? broken : good) });
    assert.equal(readings("cara o cruz")[0].search, "flip a coin");
  }
  assert.equal(warn.mock.callCount(), 6);
  assert.match(warn.mock.calls[0].arguments[0], /phrases\/de\.json was skipped/);
});

test("œ is typed as oe too", () => {
  assert.equal(fold("Cœur œuf").text, fold("coeur oeuf").text);
});

test("folding keeps numbers whole and signs apart", () => {
  assert.equal(fold("20%Trinkgeld auf 1.234,50€").text, "20 % trinkgeld auf 1.234,50 €");
  assert.equal(fold("100美元换欧元").text, "100 美元换欧元");
  assert.equal(fold("mp3 -5 °C l'heure").text, "mp3 -5 ° c l heure");
});
