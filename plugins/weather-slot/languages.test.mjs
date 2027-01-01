import assert from "node:assert/strict";
import { readFile as read } from "node:fs/promises";
import test, { mock } from "node:test";

import { slot } from "./index.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 10, 8);
const iso = (ms) => new Date(ms).toISOString().slice(0, 16);
const days = [...Array(7).keys()];
const hours = [...Array(168).keys()];
const forecast = {
  utc_offset_seconds: 0,
  hourly_units: { visibility: "m" },
  daily_units: { visibility_mean: "m" },
  current: {
    temperature_2m: 10, apparent_temperature: 8, weather_code: 0, is_day: 1,
    relative_humidity_2m: 70, wind_speed_10m: 5, wind_gusts_10m: 9, wind_direction_10m: 90,
    pressure_msl: 1013, uv_index: 0, cloud_cover: 5, precipitation: 0, dew_point_2m: 4,
  },
  hourly: Object.fromEntries([
    ["time", hours.map((h) => iso(start + h * 3600000))],
    ...["temperature_2m", "apparent_temperature", "precipitation_probability", "wind_speed_10m",
      "wind_gusts_10m", "cloud_cover", "visibility", "relative_humidity_2m"].map((key) => [key, hours.map((h) => h % 24)]),
  ]),
  daily: {
    time: days.map((d) => iso(start + d * DAY_MS).slice(0, 10)),
    weather_code: days.map(() => 3),
    temperature_2m_max: days.map((d) => 16 + d),
    temperature_2m_min: days.map((d) => 3 + d),
    sunrise: days.map((d) => iso(start + d * DAY_MS + 7 * 3600000)),
    sunset: days.map((d) => iso(start + d * DAY_MS + 17 * 3600000)),
    daylight_duration: days.map(() => 36000),
  },
};

// OpenStreetMap has these; under any other name it finds nothing.
const PLACES = {
  rome: "Rome", paris: "Paris", london: "London", munich: "Munich", "new york": "New York", lisbon: "Lisbon",
  moscow: "Moscow", kyiv: "Kyiv", beijing: "Beijing", "puebla": "Puebla", rimini: "Rimini", калуга: "Калуга", 无锡: "无锡市",
  berlin: "Berlin", "sao paulo": "São Paulo",
};
let asked = [];
const fetch = async (url) => {
  if (!String(url).includes("nominatim")) return Response.json(forecast);
  const name = new URL(url).searchParams.get("q");
  asked.push(name);
  const city = PLACES[name.toLowerCase()];
  return Response.json(city ? [{ lat: "41.9", lon: "12.5", name: city, addresstype: "city", importance: 0.7, address: { city } }] : []);
};
const files = {
  template: await read(new URL("./template.html", import.meta.url), "utf8"),
  readFile: (name) => read(new URL(name, import.meta.url), "utf8"),
  useCache: () => ({ async get() { return null; }, async set() {} }),
};

test.beforeEach(async () => {
  mock.timers.enable({ apis: ["Date"], now: start + 12 * 3600000 });
  await slot.init(files);
  slot.configure({ defaultCity: "Berlin" });
  asked = [];
});
test.afterEach(() => mock.timers.reset());

const card = async (query, locale) => (slot.trigger(query) ? (await slot.execute(query, { locale, fetch })).html : "");

// Each search shows what the English one beside it shows on the same page.
const OPENS = {
  de: [
    ["wetter", "weather", "berlin"],
    ["wetter rom", "weather in rome", "rome"],
    ["regnet es morgen in paris", "weather in paris tomorrow", "paris"],
    ["münchen wetter am wochenende", "weather in munich this weekend", "munich"],
    ["wie wird das wetter morgen", "weather tomorrow", "berlin"],
    ["in rom regnets morgen", "weather in rome tomorrow", "rome"],
    ["in rom wie warm ist es heute eigentlich", "weather in rome today", "rome"],
  ],
  es: [
    ["clima", "weather", "berlin"],
    ["va a llover mañana en paris", "weather in paris tomorrow", "paris"],
    ["el tiempo en londres", "weather in london", "london"],
    ["clima puebla", "weather in puebla", "puebla"],
    ["qué tiempo hace en roma", "weather in rome", "rome"],
    ["en roma cómo está el clima hoy", "weather in rome today", "rome"],
    ["dime el clima en londres", "weather in london", "london"],
  ],
  fr: [
    ["météo", "weather", "berlin"],
    ["meteo paris", "weather in paris", "paris"],
    ["quel temps fera-t-il demain à londres", "weather in london tomorrow", "london"],
    ["va-t-il pleuvoir ce week-end à new york", "weather in new york this weekend", "new york"],
    ["à rome il fait quel temps aujourd'hui", "weather in rome today", "rome"],
  ],
  it: [
    ["meteo", "weather", "berlin"],
    ["meteo roma domani", "weather in rome tomorrow", "rome"],
    ["che tempo fa a londra", "weather in london", "london"],
    ["meteo rimini", "weather in rimini", "rimini"],
    ["a roma che tempo fa domani", "weather in rome tomorrow", "rome"],
  ],
  pt: [
    ["previsão do tempo", "weather", "berlin"],
    ["previsão do tempo roma", "weather in rome", "rome"],
    ["vai chover amanhã em lisboa", "weather in lisbon tomorrow", "lisbon"],
    ["clima em são paulo", "weather in sao paulo", "sao paulo"],
    ["em roma como está o tempo hoje", "weather in rome today", "rome"],
  ],
  ru: [
    ["погода", "weather", "berlin"],
    ["погода в риме", "weather in rome", "rome"],
    ["будет ли завтра дождь в москве", "weather in moscow tomorrow", "moscow"],
    ["погода в калуге", "weather in калуга", "калуга"],
    ["в риме какая погода завтра", "weather in rome tomorrow", "rome"],
    ["пагода в москве", "weather in moscow", "moscow"],
  ],
  uk: [
    ["погода завтра", "weather tomorrow", "berlin"],
    ["погода київ", "weather in kyiv", "kyiv"],
    ["чи буде завтра дощ у лондоні", "weather in london tomorrow", "london"],
    ["яка погода в римі", "weather in rome", "rome"],
    ["у римі яка погода завтра", "weather in rome tomorrow", "rome"],
  ],
  zh: [
    ["天气", "weather", "berlin"],
    ["罗马天气", "weather in rome", "rome"],
    ["明天北京会下雨吗", "weather in beijing tomorrow", "beijing"],
    ["倫敦天氣", "weather in london", "london"],
    ["无锡天气", "weather in 无锡", "无锡"],
    ["罗马那边明天天气怎么样啊", "weather in rome tomorrow", "rome"],
  ],
};

const STAYS = {
  de: ["wetterfrosch", "unwetter berlin", "wetter app", "schönes wetter heute", "temperatur backofen pizza"],
  es: ["tiempo libre", "clima laboral", "temperatura corporal normal", "cuánto tiempo se tarda en llegar a roma"],
  fr: ["temps partiel", "le temps des cerises", "température four pizza"],
  it: ["tempo libero", "tempo indeterminato roma", "temperatura forno pizza"],
  pt: ["tempo livre", "tempo verbal", "quanto tempo leva para chegar em paris"],
  ru: ["погода в доме песня", "температура тела", "прогноз курса доллара"],
  uk: ["погода в домі пісня", "температура тіла", "прогноз курсу долара"],
  zh: ["天气之子", "天气英文", "天气软件下载"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: the forecast of the English search`, async () => {
    for (const [query, english, place] of cases) {
      const html = await card(query, lang);
      assert.equal(asked.at(-1)?.toLowerCase(), place, query);
      assert.match(html, new RegExp(PLACES[place]), query);
      assert.equal(html, await card(english, lang), query);
    }
  });
}

for (const [lang, queries] of Object.entries(STAYS)) {
  test(`${lang}: weather in another sense gets no forecast`, async () => {
    for (const query of queries) assert.equal(await card(query, lang), "", query);
    assert.deepEqual(asked, []);
  });
}

test("a word on its own needs the default city", async () => {
  slot.configure({ defaultCity: "" });
  for (const query of ["wetter", "météo", "погода", "天气"]) assert.equal(await card(query, "de"), "", query);
});

test("English words near a foreign one stay closed", () => {
  for (const query of ["temperature", "Temperatures", "cholera", "tempo", "mete"]) assert.equal(slot.trigger(query), false, query);
});

test("a well-known place wins over smaller ones of the same name, and over the search's own mix-ups", async () => {
  const row = (name, addresstype, importance, lat) => ({ lat: String(lat), lon: "1", name, addresstype, importance, display_name: name, address: { [addresstype]: name }, namedetails: { name } });
  const found = {
    crete: [row("Crete", "village", 0.4, 40), row("Crete", "region", 0.7, 35)],
    georgia: [row("Georgia", "state", 0.8, 33), row("Georgia", "country", 0.85, 42)],
    bali: [row("Paris", "city", 0.95, 48), row("Bali", "island", 0.7, -8)],
  };
  for (const [query, latitude] of [["weather crete", "35"], ["weather georgia", "42"], ["wetter bali", "-8"], ["weather bali", "-8"]]) {
    let forecastFor = "";
    const { html } = await slot.execute(query, { locale: "de", fetch: async (address) => {
      const url = new URL(address);
      if (url.hostname.includes("nominatim")) return Response.json(found[url.searchParams.get("q").toLowerCase()] || []);
      forecastFor = url.searchParams.get("latitude");
      return Response.json(forecast);
    } });
    assert.notEqual(html, "", query);
    assert.equal(Number(forecastFor), Number(latitude), query);
  }
});

test("a name that is only a guess has to belong to the place that was found", async () => {
  const elsewhere = async (url) => (String(url).includes("nominatim")
    ? Response.json([{ lat: "1", lon: "1", name: "Somewhere", addresstype: "city", address: { city: "Somewhere" }, namedetails: { name: "Somewhere" } }])
    : Response.json(forecast));
  assert.equal((await slot.execute("погода в калуге", { locale: "ru", fetch: elsewhere })).html, "");
});

test("without its phrase files the plugin still answers in English", async () => {
  const { slot: bare } = await import("./deprecated/index.ts?bare");
  await bare.init({ template: files.template });
  bare.configure({ defaultCity: "Berlin" });
  assert.equal(bare.trigger("weather in rome"), true);
  assert.equal(bare.trigger("wetter rom"), true, "the phrases the plugin always had");
  assert.equal(bare.trigger("regnet es morgen in paris"), false);
});
