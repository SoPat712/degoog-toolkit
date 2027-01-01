import assert from "node:assert/strict";
import { readFile as read } from "node:fs/promises";
import test from "node:test";

import slot, { routes } from "./index.js";

const readFile = (name) => read(new URL(name, import.meta.url), "utf8");
const HOME = [1, 1];

// OpenStreetMap: name in English, where it is, what it is, how well known it is, and its other names.
const MAP = [
  ["Berlin", 52.5, 13.4, "city", 0.8], ["Milan", 45.4, 9.2, "city", 0.8, "Mailand"], ["London", 51.5, -0.1, "city", 0.9],
  ["Rome", 41.9, 12.5, "city", 0.9, "Rom", "Рим", "罗马"], ["Seville", 37.4, -6, "city", 0.7, "Sevilla"],
  ["Moscow", 55.8, 37.6, "city", 0.9], ["Kyiv", 50.4, 30.5, "city", 0.8], ["Beijing", 39.9, 116.4, "city", 0.9],
  ["Pforzheim", 48.9, 8.7, "town", 0.5], ["Калуга", 54.5, 36.3, "city", 0.5], ["Буковель", 48.4, 24.4, "village", 0.3],
  ["Sao Paulo", -23.6, -46.6, "city", 0.8, "São Paulo"], ["Quebec", 52.5, -71.8, "state", 0.8, "Québec"], ["Quebec", 46.8, -71.2, "city", 0.7, "Québec"],
  ["Bodensee", 51.6, 10.1, "village", 0.4], ["Lake Constance", 47.6, 9.3, "lake", 0.6, "Bodensee"],
  ["Eiffel Tower", 48.9, 2.3, "tourism", 0.7, "Eiffelturm", "Tour Eiffel", "埃菲尔铁塔"], ["Nemo", 10, 10, "restaurant", 0],
  ["Machu Picchu", -13.2, -72.5, "historic", 0.5, "Ciudadela de Machu Picchu"],
];
const CATEGORY = { lake: "water", tourism: "tourism", historic: "historic", restaurant: "amenity" };
const onMap = (typed) => MAP.filter(([...row]) => row.filter((value) => typeof value === "string").some((name) => name.toLowerCase() === typed.toLowerCase()))
  .map(([name, lat, lon, addresstype, importance, local, ...more]) => ({
    name: local || name, display_name: `${local || name}, Example Region`, lat: String(lat), lon: String(lon), addresstype, importance,
    category: CATEGORY[addresstype] || "boundary", namedetails: { name: local || name, "name:en": name, ...more },
  }));

let requests = [];
let titles = null;
const fetch = async (address) => {
  const url = new URL(address);
  requests.push(url);
  if (!url.hostname.includes("hereapi")) return Response.json(onMap(url.searchParams.get("q")));
  const [, lat, lon] = /(-?[\d.]+),(-?[\d.]+)/.exec(url.searchParams.get("at") || url.searchParams.get("in")) || [];
  return Response.json({
    items: (titles || ["Example Place"]).map((title) => ({
      id: title, title, position: { lat: Number(lat), lng: Number(lon) }, distance: 100,
      address: { label: `${title}, 1 Main St, Example City`, city: "Example City" },
    })),
  });
};

// The geocoder waits a second between requests to the public service.
const setTimer = globalThis.setTimeout;
test.before(async () => {
  globalThis.setTimeout = (callback, ms, ...rest) => setTimer(callback, ms === 8000 ? ms : 0, ...rest);
  await start();
});
test.after(() => { globalThis.setTimeout = setTimer; });

async function start(settings = {}) {
  await slot.init({ readFile, fetch, useCache: () => ({ async get() { return null; }, async set() {} }) });
  slot.configure({ hereApiKey: "test-key", defaultLat: String(HOME[0]), defaultLon: String(HOME[1]), useOsmGeocoder: true, ...settings });
}

async function search(query, locale, results = []) {
  requests = [];
  const html = slot.trigger(query) ? (await slot.execute(query, { locale, results, fetch })).html : "";
  const here = requests.filter((url) => url.hostname.includes("hereapi"));
  const what = here[0]?.searchParams.get("categories") || here[0]?.searchParams.get("q") || "";
  const center = /(-?[\d.]+),(-?[\d.]+)/.exec(here[0]?.searchParams.get("in") || here[0]?.searchParams.get("at"))?.slice(1).map(Number);
  return { html, here, what, center };
}

// Each search asks HERE for the kind of place the English one beside it asks for, around the point given.
const OPENS = {
  de: [
    ["restaurants in der nähe", "restaurants near me"],
    ["wo ist die nächste apotheke", "pharmacy near me"],
    ["apotheke berlin", "pharmacy near me", [52.5, 13.4]],
    ["restaurants in Mailand", "restaurants near me", [45.4, 9.2]],
    ["zahnarzt notdienst", "dentist open now"],
    ["griechisches restaurant in berlin", "greek restaurant near me", [52.5, 13.4]],
    ["wo kann ich briefmarken kaufen", "post office near me"],
    ["hotels am bodensee", "hotels near me", [47.6, 9.3]],
    ["in rom hotels", "hotels near me", [41.9, 12.5]],
    ["wo kann man da in berlin sushi essen", "sushi near me", [52.5, 13.4]],
    ["wo gibt es denn in berlin eine apotheke", "pharmacy near me", [52.5, 13.4]],
    ["schwimmbäder in berlin", "swimming pool near me", [52.5, 13.4]],
  ],
  es: [
    ["farmacia de guardia", "pharmacy open now"],
    ["restaurantes cerca de mí", "restaurants near me"],
    ["dentista sevilla", "dentist near me", [37.4, -6]],
    ["comida china cerca", "chinese restaurant near me"],
    ["dónde está el cajero más cercano", "atm near me"],
    ["hoteles baratos en Londres", "hotels near me", [51.5, -0.1]],
    ["en londres dónde hay una farmacia", "pharmacy near me", [51.5, -0.1]],
    ["dónde comer sushi en sevilla", "sushi near me", [37.4, -6]],
    ["supermercados cerca", "supermarket near me"],
  ],
  fr: [
    ["cafés près de moi", "cafe near me"],
    ["pharmacie ouverte dimanche", "pharmacy open now"],
    ["restaurant italien à londres", "italian restaurant near me", [51.5, -0.1]],
    ["hôtels à québec", "hotels near me", [46.8, -71.2]],
    ["restaurant près de la tour eiffel", "restaurants near me", [48.9, 2.3]],
    ["où acheter des timbres", "post office near me"],
    ["à londres piscine", "swimming pool near me", [51.5, -0.1]],
    ["où manger des sushis à londres", "sushi near me", [51.5, -0.1]],
    ["pharmacie 24h/24", "pharmacy open now"],
  ],
  it: [
    ["farmacia aperta vicino a me", "pharmacy open now near me"],
    ["ristoranti a roma", "restaurants near me", [41.9, 12.5]],
    ["benzinaio più vicino", "gas station near me"],
    ["ristorante giapponese milano", "japanese restaurant near me", [45.4, 9.2]],
    ["a roma dove c'è una farmacia", "pharmacy near me", [41.9, 12.5]],
    ["dove si mangia la pizza a roma", "pizza near me", [41.9, 12.5]],
    ["dimmi dove c'è un bancomat", "atm near me"],
  ],
  pt: [
    ["farmácia aberta agora", "pharmacy open now"],
    ["restaurantes perto de mim", "restaurants near me"],
    ["dentista são paulo", "dentist near me", [-23.6, -46.6]],
    ["posto de gasolina mais próximo", "gas station near me"],
    ["em londres hotéis", "hotels near me", [51.5, -0.1]],
    ["onde comer pizza em londres", "pizza near me", [51.5, -0.1]],
    ["cadê a farmácia mais próxima", "pharmacy near me"],
  ],
  ru: [
    ["круглосуточная аптека", "pharmacy open now"],
    ["ближайшая заправка", "gas station near me"],
    ["кафе в москве", "cafe near me", [55.8, 37.6]],
    ["музеи москвы", "museums near me", [55.8, 37.6]],
    ["кафе в калуге", "cafe near me", [54.5, 36.3]],
    ["в риме отели", "hotels near me", [41.9, 12.5]],
    ["где в москве можно поесть суши", "sushi near me", [55.8, 37.6]],
    ["грузинская кухня мск", "georgian restaurant near me", [55.8, 37.6]],
    ["аптэка рядом", "pharmacy near me"],
  ],
  uk: [
    ["аптека поруч", "pharmacy near me"],
    ["ресторани у києві", "restaurants near me", [50.4, 30.5]],
    ["готелі в буковелі", "hotels near me", [48.4, 24.4]],
    ["найближчий банкомат", "atm near me"],
    ["у києві аптека", "pharmacy near me", [50.4, 30.5]],
    ["де у києві поїсти піцу", "pizza near me", [50.4, 30.5]],
    ["басейни поруч", "swimming pool near me"],
  ],
  zh: [
    ["附近的咖啡店", "cafe near me"],
    ["離我最近的藥局", "pharmacy near me"],
    ["北京博物馆", "museums near me", [39.9, 116.4]],
    ["罗马餐厅", "restaurants near me", [41.9, 12.5]],
    ["哪里可以换钱", "where can i exchange money"],
    ["罗马那边有什么酒店", "hotels near me", [41.9, 12.5]],
    ["在北京哪里可以吃寿司", "sushi near me", [39.9, 116.4]],
    ["附进的超市", "supermarket near me"],
  ],
};

const STAYS = {
  de: ["wo ist mein handy", "was verdient ein zahnarzt", "arzt werden", "apotheke gehalt", "hotel transsilvanien 3", "wo ist mein auto", "apotheke auf englisch"],
  es: ["dónde está mi teléfono", "banco de datos", "cuánto gana un médico", "trabajo en farmacia", "hotel transilvania 3 doblaje", "farmacia en inglés"],
  fr: ["où est mon colis", "devenir médecin", "salaire pharmacien", "banque en ligne", "hôtel transylvanie 3 streaming", "gare de lyon", "c'est où ça"],
  it: ["dove sono le mie chiavi", "come diventare medico", "banca d'italia", "hotel transylvania 3 doppiatori italiani", "farmacia in inglese"],
  pt: ["onde está meu celular", "banco de dados", "quanto ganha um médico", "hotel transilvânia 3 dublado", "bar em inglês"],
  ru: ["где моя посылка", "рецепт пиццы", "банк россии", "сколько зарабатывает врач", "отель трансильвания 3 дубляж", "отель элеон 2 сезон", "где ты"],
  uk: ["де мій телефон", "рецепт піци", "банк україни", "готель трансільванія 3 дивитися", "де ти"],
  zh: ["我的手机在哪里", "披萨做法", "银行招聘", "如何开咖啡店", "精灵旅社3国语版", "城市酒店", "酒店英语"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: the kind of place of the English search, where it was asked for`, async () => {
    for (const [query, english, center = HOME] of cases) {
      const found = await search(query, lang);
      assert.match(found.html, /Example Place/, query);
      assert.deepEqual(found.center, center, query);
      assert.equal(found.here[0].searchParams.get("lang"), lang, query);
      assert.equal(found.what, (await search(english, lang)).what, `${query}: ${english}`);
    }
  });
}

for (const [lang, queries] of Object.entries(STAYS)) {
  test(`${lang}: other searches send nothing to a map service`, async () => {
    for (const query of queries) {
      const { html } = await search(query, lang, [{ title: query, url: "https://example.com/", snippet: query }]);
      assert.equal(html, "", query);
      assert.deepEqual(requests.map(String), [], query);
    }
  });
}

test("where something is", async () => {
  for (const [query, lang, asked, title] of [
    ["wo liegt rom", "de", "rome", "Rom"],
    ["dónde está machu picchu", "es", "Machu Picchu", "Machu Picchu"],
    ["où est la tour eiffel", "fr", "Eiffel Tower", "Tour Eiffel"],
    ["dove si trova londra", "it", "london", "Londra"],
    ["onde fica londres", "pt", "london", "Londres"],
    ["где находится рим", "ru", "rome", "Рим"],
    ["де знаходиться рим", "uk", "rome", "Рим"],
    ["罗马在哪里", "zh", "rome", "罗马"],
    ["wo liegt denn eigentlich rom", "de", "rome", "Rom"],
    ["roma eso dónde queda", "es", "rome", "Roma"],
    ["c'est où londres", "fr", "london", "Londres"],
    ["ma dov'è londra", "it", "london", "Londra"],
    ["fica onde londres", "pt", "london", "Londres"],
    ["рим это где вообще", "ru", "rome", "Рим"],
    ["罗马到底在哪儿啊", "zh", "rome", "罗马"],
    // The question in English, the answer in the page's language.
    ["where is rome", "de", "rome", "Rom"],
  ]) {
    titles = ["Some Shop", title];
    const { html, here } = await search(query, lang);
    assert.equal(here[0]?.searchParams.get("q").toLowerCase(), asked.toLowerCase(), query);
    assert.match(html, new RegExp(title), query);
    assert.doesNotMatch(html, /Some Shop/, query);
  }
  titles = null;
});

test("a name nobody knows is not passed on to HERE", async () => {
  for (const [query, lang] of [["wo ist nemo", "de"], ["wo ist karl müller aus der schillerstraße", "de"], ["где деньги", "ru"], ["où est charlie", "fr"]]) {
    const { html, here } = await search(query, lang);
    assert.equal(html, "", query);
    assert.deepEqual(here, [], query);
  }
});

test("a bank and a currency exchange near me, but not a bank holiday or an exchange rate", async () => {
  for (const query of ["bank near me", "nearest bank", "bank in london"]) assert.equal((await search(query, "en")).what, "700-7000-0107", query);
  for (const query of ["currency exchange near me", "exchange office near me"]) assert.equal((await search(query, "en")).what, "700-7050-0110", query);
  for (const query of ["bank", "bank holiday near me", "currency exchange", "currency exchange rate near me", "stock exchange near me"]) {
    assert.equal((await search(query, "en")).html, "", query);
  }
});

test("a film that is called after a hotel", async () => {
  for (const query of ["hotel transylvania 3", "Hotel Rwanda film", "bar rescue season 3"]) assert.equal(slot.trigger(query), false, query);
  for (const query of ["motel 6", "hotel transylvania 3 near me", "movie theater near me"]) assert.equal(slot.trigger(query), true, query);
});

test("the names of venues and English searches keep their meaning", async () => {
  assert.equal((await search("hotel roma", "en")).what, "hotel roma");
  for (const query of ["pension", "medici", "hamburger", "cantina", "manchester barber", "pizza in march"]) {
    assert.equal((await search(query, "en")).html, "", query);
  }
  assert.equal((await search("medici", "it")).what, (await search("doctors near me", "it")).what);
});

test("'use my location' understands the same searches", async () => {
  const refresh = routes.find((route) => route.path === "refresh").handler;
  const post = (query, lang) => refresh(new Request("https://example.test/refresh", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: 2, lon: 2, query, lang }),
  }));
  requests = [];
  const response = await post("apotheke in der nähe", "de");
  assert.equal(response.status, 200);
  assert.match((await response.json()).html, /Example Place/);
  assert.match(requests[0].searchParams.get("in") || requests[0].searchParams.get("at"), /2,2/);
  requests = [];
  assert.equal((await post("wo ist mein handy", "de")).status, 400);
  assert.deepEqual(requests, []);
});

test("without its phrase files the plugin still answers in English", async () => {
  const { default: bare } = await import("./deprecated/index.ts?bare");
  await bare.init({ fetch });
  bare.configure({ hereApiKey: "test-key", defaultLat: "1", defaultLon: "1" });
  assert.equal(bare.trigger("pharmacy near me"), true);
  requests = [];
  assert.equal((await bare.execute("wo liegt rom", { locale: "de", results: [], fetch })).html, "");
  assert.deepEqual(requests, []);
});
