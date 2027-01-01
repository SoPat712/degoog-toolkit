import assert from "node:assert/strict";
import { readFile as read } from "node:fs/promises";
import test from "node:test";

import { cityNames, findPlace, placeLabel } from "./place-names.ts";
import time from "./index.js";

// What the geocoder has under the names it is asked for. It finds no "mailand", "рим" or "калуге".
const TOWNS = {
  rome: ["Rome", "Europe/Rome", "IT", 2318895],
  milan: ["Milan", "Europe/Rome", "IT", 1371498],
  cologne: ["Cologne", "Europe/Berlin", "DE", 963395],
  pforzheim: ["Pforzheim", "Europe/Berlin", "DE", 125542],
  málaga: ["Málaga", "Europe/Madrid", "ES", 568305],
  malaga: ["Málaga", "Europe/Madrid", "ES", 568305],
  brasília: ["Brasília", "America/Sao_Paulo", "BR", 2207718],
  brasilia: ["Brasília", "America/Sao_Paulo", "BR", 2207718],
  "san josé": ["San José", "America/Costa_Rica", "CR", 335007],
  калуга: ["Калуга", "Europe/Moscow", "RU", 337058],
  бровари: ["Бровари", "Europe/Kyiv", "UA", 109473],
  无锡: ["无锡", "Asia/Shanghai", "CN", 4396835],
};
const asked = [];
const fetch = async (url) => {
  const name = new URL(url).searchParams.get("name");
  asked.push(name);
  const row = TOWNS[name.toLowerCase()];
  return Response.json(row ? { results: [{ name: row[0], timezone: row[1], country_code: row[2], country: row[2], population: row[3], feature_code: "PPL" }] } : {});
};

const template = await read(new URL("./template.html", import.meta.url), "utf8");
const readFile = (name) => read(new URL(name, import.meta.url), "utf8");
await time.init({ template, fetch, readFile });
time.configure({});

async function card(query, locale) {
  if (!time.trigger(query)) return null;
  const { html } = await time.execute(query, { locale, fetch });
  if (!html) return null;
  return [html.match(/data-timezone="([^"]*)"/)?.[1], html.match(/class="time-place">([^<]*)/)?.[1]];
}

const OPENS = {
  de: [
    ["wie spät ist es in rom", "Europe/Rome", "Rom"],
    ["Wieviel Uhr ist es in New York?", "America/New_York", "New York"],
    ["uhrzeit mailand", "Europe/Rome", "Mailand"],
    ["köln uhrzeit", "Europe/Berlin", "Köln"],
    ["wie spaet ist es in pforzheim", "Europe/Berlin", "Pforzheim"],
    ["zeitzone japan", "Asia/Tokyo", "Japan"],
    ["in rom wie spät ist es da eigentlich", "Europe/Rome", "Rom"],
    ["sag mir die aktuelle uhrzeit in new york", "America/New_York", "New York"],
  ],
  es: [
    ["qué hora es en roma", "Europe/Rome", "Roma"],
    ["que hora es en nueva york", "America/New_York", "Nueva York"],
    ["hora en japón", "Asia/Tokyo", "Japón"],
    ["hora actual en londres", "Europe/London", "Londres"],
    ["en roma qué hora es allá", "Europe/Rome", "Roma"],
    ["dime la hora local en japón", "Asia/Tokyo", "Japón"],
  ],
  fr: [
    ["quelle heure est-il à rome", "Europe/Rome", "Rome"],
    ["quelle heure est il a londres", "Europe/London", "Londres"],
    ["heure tokyo", "Asia/Tokyo", "Tokyo"],
    ["il est quelle heure à new york", "America/New_York", "New York"],
    ["à rome il est quelle heure là", "Europe/Rome", "Rome"],
    ["heure locale actuelle à londres", "Europe/London", "Londres"],
  ],
  it: [
    ["ma che ora è in giappone", "Asia/Tokyo", "Giappone"],
    ["che ore sono a roma", "Europe/Rome", "Roma"],
    ["che ora è a londra", "Europe/London", "Londra"],
    ["ora new york", "America/New_York", "New York"],
    ["fuso orario giappone", "Asia/Tokyo", "Giappone"],
    ["a roma che ore sono adesso", "Europe/Rome", "Roma"],
    ["ora locale attuale a londra", "Europe/London", "Londra"],
  ],
  pt: [
    ["que horas são em roma", "Europe/Rome", "Roma"],
    ["que horas sao em londres", "Europe/London", "Londres"],
    ["hora em nova york", "America/New_York", "Nova York"],
    ["horário japão", "Asia/Tokyo", "Japão"],
    ["em roma que horas são agora", "Europe/Rome", "Roma"],
    ["me diz a hora local em londres", "Europe/London", "Londres"],
  ],
  ru: [
    ["сколько времени в риме", "Europe/Rome", "Рим"],
    ["который час в лондоне", "Europe/London", "Лондон"],
    ["время в нью-йорке", "America/New_York", "Нью-Йорк"],
    ["время в калуге", "Europe/Moscow", "Калуга"],
    ["время казахстан", "Asia/Almaty", "Казахстан"],
    ["в риме который час сейчас", "Europe/Rome", "Рим"],
    ["скока щас времени в лондоне", "Europe/London", "Лондон"],
    ["точное местное время в мск", "Europe/Moscow", "Москва"],
  ],
  uk: [
    ["котра година в римі", "Europe/Rome", "Рим"],
    ["скільки часу в лондоні", "Europe/London", "Лондон"],
    ["час у нью-йорку", "America/New_York", "Нью-Йорк"],
    ["час у броварах", "Europe/Kyiv", "Бровари"],
    ["в римі котра зараз година", "Europe/Rome", "Рим"],
    ["котра годына в лондоні", "Europe/London", "Лондон"],
  ],
  zh: [
    ["罗马现在几点", "Europe/Rome", "罗马"],
    ["倫敦現在幾點", "Europe/London", "伦敦"],
    ["东京时间", "Asia/Tokyo", "东京"],
    ["无锡现在几点", "Asia/Shanghai", "无锡"],
    ["罗马那边现在几点啊", "Europe/Rome", "罗马"],
    ["告诉我东京的当地时间", "Asia/Tokyo", "东京"],
  ],
};

const STAYS = {
  de: ["zeit für kaffee", "wie spät kommt der bus", "sommerzeit", "zeit in der schwangerschaft"],
  es: ["hora de aventuras", "a qué hora juega el madrid", "la hora feliz"],
  fr: ["heure du conte", "à quelle heure ferme la poste", "l'heure du goûter"],
  it: ["ora legale", "a che ora chiude la posta", "ore di lavoro"],
  pt: ["hora de aventura", "a que horas joga o benfica", "horário de verão"],
  ru: ["время приключений", "во сколько закрывается почта", "время в пути"],
  uk: ["час пригод", "о котрій зачиняється пошта", "час у дорозі"],
  zh: ["时间管理", "几点关门", "时间的朋友"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: the clock of the place that was asked for`, async () => {
    for (const [query, zone, place] of cases) {
      const [shownZone, title] = await card(query, lang) || [];
      assert.equal(shownZone, zone, query);
      // "Rom", not "Rome", in the title "Uhrzeit in Rom".
      assert.ok(lang === "zh" ? title.includes(place) : title.includes(place) && !/^\p{L}/u.test(title.slice(title.indexOf(place) + place.length)), `${query}: ${title}`);
    }
  });
}

for (const [lang, queries] of Object.entries(STAYS)) {
  test(`${lang}: time in another sense gets no clock`, async () => {
    for (const query of queries) assert.equal(await card(query, lang), null, query);
  });
}

test("the geocoder is asked for the English name, or for the dictionary form of an unknown one", async () => {
  await time.init({ template, fetch, readFile, useCache: () => ({ async get() { return null; }, async set() {} }) });
  asked.length = 0;
  await card("uhrzeit köln", "de");
  await card("время в кёльне", "ru");
  await card("время в калуге", "ru");
  assert.deepEqual([...new Set(asked)], ["cologne", "калуга"]);
});

test("without its phrase files the plugin still answers in English", async () => {
  const { default: bare } = await import("./deprecated/index.ts?bare");
  await bare.init({ template, fetch });
  assert.equal(bare.trigger("time in tokyo"), true);
  assert.equal(bare.trigger("wie spät ist es in rom"), false);
});

test("English searches are not read in another language", async () => {
  assert.equal((await card("time in rome", "de"))[1], "Uhrzeit in Rome");
  for (const query of ["horario", "hour", "prime time", "ora"]) assert.equal(time.trigger(query), false, query);
});

test("English: countries with one clear zone, and cities with accents or a holiday's name", async () => {
  for (const [query, zone] of [
    ["time in ukraine", "Europe/Kyiv"], ["time in kazakhstan", "Asia/Almaty"], ["time in ecuador", "America/Guayaquil"],
    ["time in cyprus", "Asia/Nicosia"], ["time in malaga", "Europe/Madrid"], ["time in brasilia", "America/Sao_Paulo"],
  ]) {
    assert.equal((await card(query, "en"))?.[0], zone, query);
  }
  for (const query of ["time in san juan", "time in san jose"]) assert.equal(time.trigger(query), true, query);
  for (const query of ["time until christmas", "time in easter"]) assert.equal(time.trigger(query), false, query);
});

test("place names are found in every spelling and case", () => {
  for (const [typed, lang, name] of [
    ["mailand", "de", "milan"], ["der Türkei", "de", "turkey"], ["ciudad de méxico", "es", "mexico city"],
    ["Londres", "fr", "london"], ["monaco di baviera", "it", "munich"], ["nova iorque", "pt", "new york"],
    ["москве", "ru", "moscow"], ["нижнем новгороде", "ru", "nizhny novgorod"], ["києві", "uk", "kyiv"],
    ["чернівців", "uk", "chernivtsi"], ["倫敦", "zh", "london"], ["伦敦", "zh", "london"], ["goiania", "pt", "goiânia"],
  ]) {
    assert.deepEqual(findPlace(typed, lang), { names: [name], isKnown: true }, typed);
  }
  assert.deepEqual(findPlace("калуге", "ru").names[0], "калуга");
  assert.equal(placeLabel("milan", "de-DE"), "Mailand");
  assert.equal(placeLabel("japan", "fr"), "Japon");
  assert.equal(placeLabel("springfield", "de"), "");
  assert.ok(cityNames("it").city.london.includes("Londra"));
});
