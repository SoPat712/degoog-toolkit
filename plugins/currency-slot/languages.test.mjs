import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";

// Every rate is 2, so nothing here depends on the market.
const fetch = async (url) => {
  const { searchParams } = new URL(url);
  const base = searchParams.get("base");
  return Response.json((searchParams.get("quotes") || "").split(",").map((quote) => ({ base, quote, rate: 2 })));
};

await slot.init({
  template: "{{amount_for_js}} {{from_code}} to {{to_code}}",
  readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
  fetch,
});

const show = async (query, locale) =>
  slot.trigger(query) ? (await slot.execute(query, { tab: "all", locale })).html : "";

const OPENS = {
  de: [
    ["100 dollar in euro", "100 USD to EUR"],
    ["1.500 euro in dollar", "1500 EUR to USD"],
    ["1.234,50 euro in franken", "1234.5 EUR to CHF"],
    ["wie viel euro sind 100 usd", "100 USD to EUR"],
    ["50 pfund in euro", "50 GBP to EUR"],
  ],
  es: [
    ["cuánto es 50 dólares en pesos mexicanos", "50 USD to MXN"],
    ["5 mil pesos en dólares", "5000 MXN to USD"],
    ["¿A cuántos euros equivalen 200 dólares?", "200 USD to EUR"],
    ["precio dolar", "1 USD to EUR"],
  ],
  fr: [
    ["taux de change euro dollar", "1 EUR to USD"],
    ["combien d'euros font 100 dollars", "100 USD to EUR"],
    ["cent dollars en euros", "100 USD to EUR"],
    ["1 500 euros en dollars", "1500 EUR to USD"],
  ],
  it: [
    ["100 dollari in euro", "100 USD to EUR"],
    ["quanto vale un euro in dollari", "1 EUR to USD"],
    ["1.500 euro in sterline", "1500 EUR to GBP"],
    ["100 lire turche in euro", "100 TRY to EUR"],
  ],
  pt: [
    ["100 dólares em reais", "100 USD to BRL"],
    ["cotação dólar", "1 USD to BRL"],
    ["5 mil reais em usd", "5000 BRL to USD"],
    ["1.500 euros em dólares", "1500 EUR to USD"],
  ],
  ru: [
    ["курс доллара", "1 USD to RUB"],
    ["100 долларов в рублях", "100 USD to RUB"],
    ["сколько будет 100 евро в долларах", "100 EUR to USD"],
    ["евро доллар", "1 EUR to USD"],
  ],
  uk: [
    ["курс долара", "1 USD to UAH"],
    ["1 долар скільки гривень", "1 USD to UAH"],
    ["100 євро в гривнях", "100 EUR to UAH"],
    ["1 500 гривень в євро", "1500 UAH to EUR"],
  ],
  zh: [
    ["100美元换欧元", "100 USD to EUR"],
    ["50美元等于多少人民币", "50 USD to CNY"],
    ["100美元換歐元", "100 USD to EUR"],
    ["1万日元等于多少人民币", "10000 JPY to CNY"],
  ],
};

const STAYS_CLOSED = {
  de: ["50 pfund in kg", "euro 2028", "krone zahn"],
  es: ["50 libras en kilos", "peso ideal", "corona virus"],
  fr: ["50 livres en kg", "livre de poche", "couronne dentaire"],
  it: ["1000 lire in euro", "corona di spine", "euro 2028"],
  pt: ["50 libras em kg", "real madrid", "coroa dentária"],
  ru: ["50 фунтов в кг", "курс английского", "евро 2028"],
  uk: ["50 фунтів у кг", "курс англійської", "євро 2028"],
  zh: ["100 磅等于多少公斤", "元旦", "美元霸权"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: amounts and both currencies are right`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
  test(`${lang}: weights and other searches stay silent`, () => {
    for (const query of STAYS_CLOSED[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("English keeps its own reading, and a leading zero never groups", async () => {
  assert.equal(await show("1.500 usd to eur", "en-US"), "1.5 USD to EUR");
  assert.equal(await show("1,500 usd to eur", "en-US"), "1500 USD to EUR");
  assert.equal(await show("0,125 usd in eur", "en-US"), "0.125 USD to EUR");
  assert.equal(await show("1.234.567 euro to usd", "en-US"), "1234567 EUR to USD");
});

// Every dollar, peso, franc, krone and pound with its country's adjective.
const NATIONAL = {
  de: {
    USD: "amerikanische dollar", CAD: "kanadische dollar", AUD: "australische dollar", NZD: "neuseeländische dollar",
    HKD: "hongkonger dollar", SGD: "singapurische dollar", TWD: "taiwanesische dollar", JMD: "jamaikanische dollar",
    MXN: "mexikanische pesos", ARS: "argentinische pesos", CLP: "chilenische pesos", COP: "kolumbianische pesos",
    UYU: "uruguayische pesos", DOP: "dominikanische pesos", CUP: "kubanische pesos", PHP: "philippinische pesos",
    CHF: "schweizer franken", SEK: "schwedische kronen", NOK: "norwegische kronen", DKK: "dänische kronen",
    ISK: "isländische kronen", CZK: "tschechische kronen", GBP: "britische pfund", EGP: "ägyptische pfund",
    LBP: "libanesische pfund", SYP: "syrische pfund", SDG: "sudanesische pfund", TRY: "türkische lira",
  },
  es: {
    USD: "dólares estadounidenses", CAD: "dólares canadienses", AUD: "dólares australianos",
    NZD: "dólares neozelandeses", HKD: "dólares hongkoneses", SGD: "dólares singapurenses", TWD: "dólares taiwaneses",
    JMD: "dólares jamaiquinos", MXN: "pesos mexicanos", ARS: "pesos argentinos", CLP: "pesos chilenos",
    COP: "pesos colombianos", UYU: "pesos uruguayos", DOP: "pesos dominicanos", CUP: "pesos cubanos",
    PHP: "pesos filipinos", CHF: "francos suizos", XOF: "francos cfa", CDF: "francos congoleños",
    SEK: "coronas suecas", NOK: "coronas noruegas", DKK: "coronas danesas", ISK: "coronas islandesas",
    CZK: "coronas checas", GBP: "libras esterlinas", EGP: "libras egipcias", LBP: "libras libanesas",
    SYP: "libras sirias", SDG: "libras sudanesas", TRY: "liras turcas",
  },
  fr: {
    USD: "dollars américains", CAD: "dollars canadiens", AUD: "dollars australiens", NZD: "dollars néo-zélandais",
    HKD: "dollars hongkongais", SGD: "dollars singapouriens", TWD: "dollars taïwanais", JMD: "dollars jamaïcains",
    MXN: "pesos mexicains", ARS: "pesos argentins", CLP: "pesos chiliens", COP: "pesos colombiens",
    UYU: "pesos uruguayens", DOP: "pesos dominicains", CUP: "pesos cubains", PHP: "pesos philippins",
    CHF: "francs suisses", XOF: "francs cfa", CDF: "francs congolais", SEK: "couronnes suédoises",
    NOK: "couronnes norvégiennes", DKK: "couronnes danoises", ISK: "couronnes islandaises", CZK: "couronnes tchèques",
    GBP: "livres sterling", EGP: "livres égyptiennes", LBP: "livres libanaises", SYP: "livres syriennes",
    SDG: "livres soudanaises", TRY: "livres turques",
  },
  it: {
    USD: "dollari americani", CAD: "dollari canadesi", AUD: "dollari australiani", NZD: "dollari neozelandesi",
    HKD: "dollari hongkonghesi", SGD: "dollari singaporiani", TWD: "dollari taiwanesi", JMD: "dollari giamaicani",
    MXN: "pesos messicani", ARS: "pesos argentini", CLP: "pesos cileni", COP: "pesos colombiani",
    UYU: "pesos uruguaiani", DOP: "pesos dominicani", CUP: "pesos cubani", PHP: "pesos filippini",
    CHF: "franchi svizzeri", XOF: "franchi cfa", CDF: "franchi congolesi", SEK: "corone svedesi",
    NOK: "corone norvegesi", DKK: "corone danesi", ISK: "corone islandesi", CZK: "corone ceche",
    GBP: "sterline inglesi", EGP: "sterline egiziane", LBP: "sterline libanesi", SYP: "sterline siriane",
    SDG: "sterline sudanesi", TRY: "lire turche",
  },
  pt: {
    USD: "dólares norte-americanos", CAD: "dólares canadenses", AUD: "dólares australianos",
    NZD: "dólares neo-zelandeses", HKD: "dólares hongcongueses", SGD: "dólares singapurenses",
    TWD: "dólares taiwaneses", JMD: "dólares jamaicanos", MXN: "pesos mexicanos", ARS: "pesos argentinos",
    CLP: "pesos chilenos", COP: "pesos colombianos", UYU: "pesos uruguaios", DOP: "pesos dominicanos",
    CUP: "pesos cubanos", PHP: "pesos filipinos", CHF: "francos suíços", XOF: "francos cfa",
    CDF: "francos congoleses", SEK: "coroas suecas", NOK: "coroas norueguesas", DKK: "coroas dinamarquesas",
    ISK: "coroas islandesas", CZK: "coroas tchecas", GBP: "libras esterlinas", EGP: "libras egípcias",
    LBP: "libras libanesas", SYP: "libras sírias", SDG: "libras sudanesas", TRY: "liras turcas",
  },
  ru: {
    USD: "американских долларов", CAD: "канадских долларов", AUD: "австралийских долларов",
    NZD: "новозеландских долларов", HKD: "гонконгских долларов", SGD: "сингапурских долларов",
    TWD: "тайваньских долларов", JMD: "ямайских долларов", MXN: "мексиканских песо", ARS: "аргентинских песо",
    CLP: "чилийских песо", COP: "колумбийских песо", UYU: "уругвайских песо", DOP: "доминиканских песо",
    CUP: "кубинских песо", PHP: "филиппинских песо", CHF: "швейцарских франков", SEK: "шведских крон",
    NOK: "норвежских крон", DKK: "датских крон", ISK: "исландских крон", CZK: "чешских крон",
    GBP: "британских фунтов", EGP: "египетских фунтов", LBP: "ливанских фунтов", SYP: "сирийских фунтов",
    SDG: "суданских фунтов", TRY: "турецких лир",
  },
  uk: {
    USD: "американських доларів", CAD: "канадських доларів", AUD: "австралійських доларів",
    NZD: "новозеландських доларів", HKD: "гонконгських доларів", SGD: "сінгапурських доларів",
    TWD: "тайванських доларів", JMD: "ямайських доларів", MXN: "мексиканських песо", ARS: "аргентинських песо",
    CLP: "чилійських песо", COP: "колумбійських песо", UYU: "уругвайських песо", DOP: "домініканських песо",
    CUP: "кубинських песо", PHP: "філіппінських песо", CHF: "швейцарських франків", SEK: "шведських крон",
    NOK: "норвезьких крон", DKK: "данських крон", ISK: "ісландських крон", CZK: "чеських крон",
    GBP: "британських фунтів", EGP: "єгипетських фунтів", LBP: "ліванських фунтів", SYP: "сирійських фунтів",
    SDG: "суданських фунтів", TRY: "турецьких лір",
  },
  zh: {
    CAD: "加拿大元", AUD: "澳大利亚元", NZD: "新西兰元", HKD: "香港元", SGD: "新加坡元", TWD: "新台币", JMD: "牙买加元", MXN: "墨西哥比索",
    ARS: "阿根廷比索", CLP: "智利比索", COP: "哥伦比亚比索", UYU: "乌拉圭比索", DOP: "多米尼加比索", CUP: "古巴比索", PHP: "菲律宾比索", CHF: "瑞士法郎",
    XOF: "西非法郎", CDF: "刚果法郎", SEK: "瑞典克朗", NOK: "挪威克朗", DKK: "丹麦克朗", ISK: "冰岛克朗", CZK: "捷克克朗", GBP: "英国镑", EGP: "埃及镑",
    LBP: "黎巴嫩镑", SYP: "叙利亚镑", SDG: "苏丹镑", TRY: "土耳其里拉",
  },
};
const EURO = {
  de: ["250 X in euro", "in euro 250 X wie viel", "250 X wie viel ist das in euro"],
  es: ["250 X en euros", "en euros 250 X cuánto es", "250 X son cuántos euros"],
  fr: ["250 X en euros", "en euros 250 X c'est combien", "250 X ça fait combien en euros"],
  it: ["250 X in euro", "in euro 250 X quanto fa", "250 X sono quanti euro"],
  pt: ["250 X em euros", "em euros 250 X quanto dá", "250 X são quantos euros"],
  ru: ["250 X в евро", "в евро 250 X сколько", "250 X это сколько в евро"],
  uk: ["250 X в євро", "в євро 250 X скільки", "250 X це скільки в євро"],
  zh: ["250X换欧元", "用欧元算250X是多少", "250X是多少欧元"],
};

for (const [lang, names] of Object.entries(NATIONAL)) {
  test(`${lang}: a currency named with its country is never read as the plain one`, async () => {
    for (const [code, name] of Object.entries(names)) {
      for (const text of EURO[lang]) {
        const query = text.replace("X", name);
        assert.equal(await show(query, lang), `250 ${code} to EUR`, query);
      }
    }
  });
}

const OTHER_WORDINGS = {
  de: [
    ["in euro 99,99 dollar wie viel", "99.99 USD to EUR"],
    ["100 dollar sind wie viel euro", "100 USD to EUR"],
    ["was krieg ich für 100 euro in dollar", "100 EUR to USD"],
    ["wie viel euro sind denn 35,50 dollar", "35.5 USD to EUR"],
    ["2,5 tausend dollar in euro", "2500 USD to EUR"],
  ],
  es: [
    ["en dólares 35,50 euros", "35.5 EUR to USD"],
    ["un dólar son cuántos euros", "1 USD to EUR"],
    ["cuánto me dan por 100 euros en dólares", "100 EUR to USD"],
    ["kuanto es 20 dolares en euros", "20 USD to EUR"],
  ],
  fr: [
    ["en euros 99,99 dollars ça fait combien", "99.99 USD to EUR"],
    ["100 dollars c'est combien d'euros", "100 USD to EUR"],
    ["qu'est-ce que j'obtiens pour 100 euros en dollars", "100 EUR to USD"],
    ["cb d'euros pour 50 dollars", "50 USD to EUR"],
  ],
  it: [
    ["in dollari 35,50 euro", "35.5 EUR to USD"],
    ["un dollaro sono quanti euro", "1 USD to EUR"],
    ["quanto mi danno per 100 euro in dollari", "100 EUR to USD"],
    ["quant'è 20 dolari in euro", "20 USD to EUR"],
  ],
  pt: [
    ["em reais 100 dólares quanto dá", "100 USD to BRL"],
    ["um dólar são quantos reais", "1 USD to BRL"],
    ["quanto recebo por 100 euros em reais", "100 EUR to BRL"],
    ["qto é 20 dolares em reais", "20 USD to BRL"],
  ],
  ru: [
    ["в рублях 100 долларов это сколько", "100 USD to RUB"],
    ["один доллар это сколько рублей", "1 USD to RUB"],
    ["сколько мне дадут за 100 евро в рублях", "100 EUR to RUB"],
    ["скока рублей в 100 далларах", "100 USD to RUB"],
  ],
  uk: [
    ["у гривнях 100 доларів це скільки", "100 USD to UAH"],
    ["один долар це скільки гривень", "1 USD to UAH"],
    ["скільки мені дадуть за 100 євро в гривнях", "100 EUR to UAH"],
    ["скильки гривень в 100 доларах", "100 USD to UAH"],
  ],
  zh: [
    ["用欧元算99美元是多少", "99 USD to EUR"],
    ["一美元是多少人民币", "1 USD to CNY"],
    ["100美元能换多少人民币啊", "100 USD to CNY"],
    ["我有200美元大概能换多少欧元", "200 USD to EUR"],
  ],
};
const NO_AMOUNTS = {
  de: ["100 euro geschenk ideen", "wie viele länder haben den euro", "ich möchte 100 euro"],
  es: ["regalos por menos de 20 euros", "el peso ideal para mi altura", "corona real"],
  fr: ["cadeau 20 euros", "combien de pays utilisent l'euro", "couronne dentaire prix"],
  it: ["cosa fare con 100 euro", "la corona d'inghilterra", "una lira per il tuo cuore"],
  pt: ["presente até 50 reais", "real madrid", "o que fazer com 100 reais"],
  ru: ["подарок до 1000 рублей", "крона дерева", "евро 2024 результаты"],
  uk: ["подарунок до 500 гривень", "крона дерева", "євро 2024 результати"],
  zh: ["100美元能买什么", "200元以内的手机", "欧元区国家"],
};

for (const [lang, cases] of Object.entries(OTHER_WORDINGS)) {
  test(`${lang}: the target, the question or a casual word may stand anywhere`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
    for (const query of NO_AMOUNTS[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("an English search may name its target first", async () => {
  assert.equal(await show("in dollars 35.50 euros how much"), "35.5 EUR to USD");
  assert.equal(await show("in euros 99 dollars"), "99 USD to EUR");
  assert.equal(await show("how much in dollars is 35 euros"), "35 EUR to USD");
  assert.equal(await show("35 euros in dollars is how much"), "35 EUR to USD");
  assert.equal(await show("500 swedish crowns to eur"), "500 SEK to EUR");
});

test("codes that are English words count opposite another code", async () => {
  assert.equal(await show("200 eur to try"), "200 EUR to TRY");
  assert.equal(await show("300 eur to mad"), "300 EUR to MAD");
  assert.equal(await show("300 eur en mad", "fr"), "300 EUR to MAD");
  assert.equal(await show("100 mad to usd"), "100 MAD to USD");
  for (const query of ["100 try", "try a dollar", "add to all", "top to bottom", "mad"]) assert.equal(slot.trigger(query), false, query);
});

test("a price or an English sentence is no conversion just because two currencies stand in it", async () => {
  for (const query of ["un livre 10 euros", "he won 100 dollars"]) assert.equal(slot.trigger(query), false, query);
  assert.equal(await show("combien de livres pour 10 euros", "fr"), "10 EUR to GBP");
});

test("\"how many roubles in a dollar\" starts from the dollar", async () => {
  assert.equal(await show("сколько рублей в долларе", "ru"), "1 USD to RUB");
  assert.equal(await show("сколько сейчас рублей в евро", "ru"), "1 EUR to RUB");
  assert.equal(await show("сколько стоит доллар в рублях", "ru"), "1 USD to RUB");
  assert.equal(await show("скільки гривень в доларі", "uk"), "1 USD to UAH");
});

test("currencies without a rate are no choice, and a saved one falls back to dollars", async () => {
  const target = slot.settingsSchema.find(({ key }) => key === "defaultTo");
  for (const code of ["BGN", "MRO"]) assert.equal(target.options.includes(code), false, code);
  slot.configure({ defaultTo: "BGN" });
  assert.equal(await show("100 euro"), "100 EUR to USD");
});

// "Wie viele euro sind 100 dollar" and "usd 100 wie viel euro" hold the same words, and start from different amounts.
const AMOUNT_BESIDE_ITS_NAME = {
  de: [["$100 wie viel euro", "100 USD to EUR"], ["usd 100 wie viel euro", "100 USD to EUR"], ["wie viele euro sind denn 100 dollar", "100 USD to EUR"], ["€100 sind wie viele dollar", "100 EUR to USD"]],
  es: [["$100 cuántos euros son", "100 USD to EUR"], ["usd 100 cuántos euros son", "100 USD to EUR"], ["cuántos euros serían 100 dólares", "100 USD to EUR"], ["€100 son cuántos dólares", "100 EUR to USD"]],
  fr: [["$100 ça fait combien d'euros", "100 USD to EUR"], ["usd 100 combien d'euros", "100 USD to EUR"], ["combien d'euros font 250 livres sterling", "250 GBP to EUR"], ["€100 combien de dollars", "100 EUR to USD"]],
  it: [["$100 quanti euro sono", "100 USD to EUR"], ["usd 100 quanti euro", "100 USD to EUR"], ["quanti euro sarebbero 100 dollari", "100 USD to EUR"], ["€100 quanti dollari sono", "100 EUR to USD"]],
  pt: [["$100 quantos euros são", "100 USD to EUR"], ["usd 100 quantos euros", "100 USD to EUR"], ["R$100 quantos dólares", "100 BRL to USD"], ["€100 quantos dólares são", "100 EUR to USD"]],
  ru: [["$100 это сколько рублей", "100 USD to RUB"], ["доллар 100 сколько рублей", "100 USD to RUB"], ["сколько рублей будет 100 долларов", "100 USD to RUB"], ["₽5000 сколько долларов", "5000 RUB to USD"]],
  uk: [["$100 це скільки гривень", "100 USD to UAH"], ["usd 100 скільки гривень", "100 USD to UAH"], ["скільки гривень буде 100 доларів", "100 USD to UAH"], ["€100 скільки доларів", "100 EUR to USD"]],
  zh: [["$100等于多少人民币", "100 USD to CNY"], ["美元100是多少人民币", "100 USD to CNY"], ["换成人民币100美元是多少", "100 USD to CNY"], ["¥5000换美元", "5000 CNY to USD"]],
};

for (const [lang, cases] of Object.entries(AMOUNT_BESIDE_ITS_NAME)) {
  test(`${lang}: the amount belongs to the currency beside it`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
}

test("two currencies around a number without a question stay silent", () => {
  for (const query of ["convertir usd 100 euros", "欧元100美元", "евро $40 сколько"]) assert.equal(slot.trigger(query), false, query);
});
