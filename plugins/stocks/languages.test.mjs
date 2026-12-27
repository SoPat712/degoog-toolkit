import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";

let asked = [];

// Answers for whatever symbol or company it is asked about, so the card shows how the search was understood.
async function fakeYahoo(address) {
  const url = new URL(address);
  const symbolOf = (value) => value.toUpperCase().replace(/ /g, "-");
  if (url.pathname.endsWith("/v1/finance/search")) {
    const name = url.searchParams.get("q");
    asked.push(name);
    return Response.json({ quotes: [{ symbol: symbolOf(name), quoteType: "EQUITY", shortname: name, exchange: "NMS" }] });
  }
  const quote = { quoteType: "EQUITY", regularMarketPrice: 200, regularMarketPreviousClose: 198 };
  if (url.pathname.endsWith("/v7/finance/quote")) {
    const symbol = url.searchParams.get("symbols");
    return Response.json({ quoteResponse: { result: [{ ...quote, symbol, shortName: symbol }] } });
  }
  const symbol = decodeURIComponent(url.pathname.split("/").at(-1));
  asked.push(symbol);
  return Response.json({ chart: { result: [{
    meta: { symbol, instrumentType: "EQUITY", regularMarketPrice: 200, previousClose: 198, currency: "USD" },
    timestamp: [1, 2],
    indicators: { quote: [{ close: [198, 200] }] },
  }] } });
}

await slot.init({
  template: await readFile(new URL("./template.html", import.meta.url), "utf8"),
  readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
  fetch: fakeYahoo,
});

const OPENS = {
  de: [
    ["apple aktie", "AAPL"],
    ["aktienkurs tesla", "TSLA"],
    ["was kostet eine amazon aktie", "AMZN"],
    ["kurs der deutschen bank aktie", "DBK.DE"],
    ["siemens aktie", "SIE.DE"],
    ["aktie nel asa", "nel asa"],
    ["aktie tesla kurs", "TSLA"],
    ["an der börse wie steht siemens heute", "SIE.DE"],
    ["was ist los mit der bayer aktie", "BAYN.DE"],
    ["wie viel kostet jetzt eine bmw aktie", "BMW.DE"],
    ["warum fällt die thyssenkrupp aktie", "TKA.DE"],
    ["merck akti", "MRK.DE"],
    ["was kostet denn eigentlich gerade eine apple aktie", "AAPL"],
    ["telekom aktie aktuell", "DTE.DE"],
  ],
  es: [
    ["acciones de apple", "AAPL"],
    ["cotización tesla", "TSLA"],
    ["a cuánto está la acción de tesla hoy", "TSLA"],
    ["cotización en bolsa de inditex", "ITX.MC"],
    ["precio de las acciones de nvidia", "NVDA"],
    ["inditex precio de la acción", "ITX.MC"],
    ["en la bolsa cómo va cellnex", "CLNX.MC"],
    ["qué pasa con las acciones de telefónica", "TEF.MC"],
    ["cuánto cuesta ahora una acción de apple", "AAPL"],
    ["cotización del día repsol", "REP.MC"],
    ["oye a cuánto están las acciones de tesla ahorita", "TSLA"],
  ],
  fr: [
    ["action lvmh", "MC.PA"],
    ["cours de l'action apple", "AAPL"],
    ["combien vaut l'action tesla", "TSLA"],
    ["cours de l'action L'Oréal", "OR.PA"],
    ["action accor cours du jour", "AC.PA"],
    ["en bourse comment va airbus", "airbus"],
    ["que se passe-t-il avec l'action kering", "KER.PA"],
    ["l'action total vaut combien", "TTE.PA"],
    ["actoin renault", "RNO.PA"],
    ["l'action tesla ça donne quoi", "TSLA"],
    ["action lvmh en ce moment", "MC.PA"],
  ],
  it: [
    ["azioni apple", "AAPL"],
    ["quotazione eni", "ENI.MI"],
    ["quanto valgono le azioni di amazon", "AMZN"],
    ["generali borsa", "G.MI"],
    ["azioni nexi prezzo oggi", "NEXI.MI"],
    ["in borsa come sta andando enel", "ENEL.MI"],
    ["cosa succede alle azioni stellantis", "STLAM.MI"],
    ["quanto costa adesso un'azione di ferrari", "RACE.MI"],
    ["azoni eni", "ENI.MI"],
    ["juventus azioni", "JUVE.MI"],
    ["prezo azioni enel", "ENEL.MI"],
    ["dimmi quanto vale adesso un'azione ferrari", "RACE.MI"],
  ],
  pt: [
    ["ações petrobras", "PETR4.SA"],
    ["cotação vale3", "VALE3.SA"],
    ["petr4 hoje", "PETR4.SA"],
    ["quanto está a ação do itaú", "ITUB4.SA"],
    ["acções edp", "EDP.LS"],
    ["petrobras ação preço hoje", "PETR4.SA"],
    ["na bolsa como está a vale", "VALE3.SA"],
    ["o que está acontecendo com as ações da embraer", "EMBJ3.SA"],
    ["quanto custa uma ação do bradesco agora", "BBDC4.SA"],
    ["prio3 hoje", "PRIO3.SA"],
    ["ações localiza", "RENT3.SA"],
    ["então como estão as ações da apple agora", "AAPL"],
  ],
  ru: [
    ["курс акций tesla", "TSLA"],
    ["акции теслы", "TSLA"],
    ["акции apple", "AAPL"],
    ["сколько стоят акции гугл", "GOOGL"],
    ["курс акций макдональдс", "MCD"],
    ["тесла акции цена за акцию", "TSLA"],
    ["как там эпл на бирже", "AAPL"],
    ["что происходит с акциями нвидиа", "NVDA"],
    ["чё там по акциям эппл", "AAPL"],
    ["что там с акциями apple", "AAPL"],
    ["сколько стоит сейчас одна акция боинг", "BA"],
    ["акци интел", "INTC"],
    ["акции каспи", "KSPI"],
    ["окции эпл", "AAPL"],
    ["чё там с акциями теслы", "TSLA"],
  ],
  uk: [
    ["курс акцій tesla", "TSLA"],
    ["акції епл", "AAPL"],
    ["скільки коштує одна акція тесли", "TSLA"],
    ["вартість акцій нетфлікс", "NFLX"],
    ["на біржі як епл", "AAPL"],
    ["що відбувається з акціями нвідіа", "NVDA"],
    ["акція гугл скільки коштує", "GOOGL"],
    ["курс акцій київстар", "KYIV"],
    ["акцї тесла", "TSLA"],
    ["шо там з акціями тесли", "TSLA"],
  ],
  zh: [
    ["苹果股票", "AAPL"],
    ["特斯拉股价", "TSLA"],
    ["蘋果股價", "AAPL"],
    ["腾讯股价", "0700.HK"],
    ["贵州茅台股票", "600519.SS"],
    ["今天特斯拉股价多少", "TSLA"],
    ["一股茅台多少钱", "600519.SS"],
    ["在股市特斯拉怎么样", "TSLA"],
    ["英伟达股票怎么了", "NVDA"],
    ["比压迪股价", "1211.HK"],
    ["中国移动股价", "0941.HK"],
    ["苹果股漂", "AAPL"],
    ["苹果股票现在多少钱一股", "AAPL"],
    ["特斯拉现在一股多少钱", "TSLA"],
    ["股价 苹果", "AAPL"],
  ],
};

const STAYS_OFF = {
  de: ["aktien kaufen", "was ist eine aktie", "yoga kurs", "dollar kurs", "aktion mensch", "tesla model 3 preis", "warum fällt die aktie", "was macht bayer", "börse frankfurt", "tesla gerade", "netflix preis aktuell"],
  es: ["acción de gracias", "acciones legales", "cotización dólar", "mejores acciones para invertir", "precio iphone apple", "precio nike", "bolsa puma", "bolsa de trabajo bimbo", "cómo va el partido", "a cuánto está el dólar hoy", "precio de netflix actual"],
  fr: ["action movie", "cours d'anglais", "film d'action", "cours du dollar", "ps5 en stock", "rupture de stock", "prix carrefour", "bourse étudiant", "comment va apple", "tf1 en direct", "prix tesla model 3 maintenant"],
  it: ["azioni legali", "quotazione oro", "film d'azione", "borsa gucci", "migliori azioni da comprare", "borsa ferrari", "titolo juventus", "azioni regione lazio", "prezzo gas eni", "pezzo di apple"],
  pt: ["ação de graças", "cotação dólar hoje", "ações trabalhistas", "vale transporte", "filme de ação", "gol hoje", "bolsa família hoje", "como está a natura", "preço natura", "vale agora"],
  ru: ["акции пятерочка", "акции макдональдс", "курс доллара", "что такое акции", "сколько стоит тесла", "акции сони", "почему растут цены", "как дела", "какие сейчас акции", "как там тесла"],
  uk: ["акції атб", "курс долара", "що таке акції", "ціна на золото", "акції київстар", "чому падає гривня", "які зараз акції"],
  zh: ["苹果手机价格", "股票入门", "a股行情", "苹果多少钱一斤", "apple 手机", "美的空调价格", "今天股市", "特斯拉多少钱", "苹果现在多少钱一斤", "现在一股多少钱"],
};

for (const [lang, searches] of Object.entries(OPENS)) {
  test(`${lang}: everyday searches look up the right company`, async () => {
    for (const [query, company] of searches) {
      asked = [];
      assert.equal(slot.trigger(query), true, query);
      const { html } = await slot.execute(query, { tab: "all", results: [], fetch: fakeYahoo });
      assert.equal(asked[0], company, query);
      assert.match(html, /stocks-card/, query);
      assert.ok(html.includes(`>${company.toUpperCase().replace(/ /g, "-")}<`), query);
    }
  });
}

for (const [lang, searches] of Object.entries(STAYS_OFF)) {
  test(`${lang}: other searches stay without a card`, async () => {
    for (const query of searches) {
      asked = [];
      assert.equal(slot.trigger(query), false, query);
      assert.equal((await slot.execute(query, { tab: "all", results: [], fetch: fakeYahoo })).html, "", query);
      assert.deepEqual(asked, [], query);
    }
  });
}

test("numbered listings are read whole", async () => {
  for (const [query, symbol] of [["1211.HK stock", "1211.HK"], ["2317.TW stock", "2317.TW"]]) {
    asked = [];
    await slot.execute(query, { tab: "all", results: [], fetch: fakeYahoo });
    assert.equal(asked[0], symbol, query);
  }
});

test("English company names find the company people mean, not a namesake", async () => {
  for (const [query, symbol] of [
    ["siemens stock", "SIE.DE"], ["leonardo share price", "LDO.MI"], ["byd stock", "1211.HK"], ["BYD stock", "1211.HK"], ["BYD Company stock", "1211.HK"],
    ["telefonica stock", "TEF.MC"], ["puma stock price", "PUM.DE"], ["inditex shares", "ITX.MC"], ["munich re stock", "MUV2.DE"],
    ["$BYD", "BYD"], ["siemens energy stock", "siemens energy"],
  ]) {
    asked = [];
    assert.equal(slot.trigger(query), true, query);
    await slot.execute(query, { tab: "all", results: [], fetch: fakeYahoo });
    assert.equal(asked[0], symbol, query);
  }
});
