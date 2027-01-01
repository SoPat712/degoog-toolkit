import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";

await slot.init({
  template: "{{amount}} {{from_label}} = {{result}} {{to_label}}",
  readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
});

const show = async (query, locale) =>
  slot.trigger(query) ? (await slot.execute(query, { tab: "all", locale })).html : "";

const OPENS = {
  de: [
    ["in 5 meilen wie viele kilometer", "5 mi = 8.04672 km"],
    ["10 meilen in km", "10 mi = 16.0934 km"],
    ["wie viel gramm hat eine unze", "1 oz = 28.3495 g"],
    ["1,80 m in fuss", "1.8 m = 5.90551 ft"],
    ["1.500 km in meilen", "1,500 km = 932.057 mi"],
    ["1 500,5 km in meilen", "1,500.5 km = 932.367 mi"],
    ["1,609 km in meilen", "1.609 km = 0.999786 mi"],
    ["50 Pfund in kg", "50 lb = 22.6796 kg"],
    ["minus 10 grad celsius in fahrenheit", "-10 °C = 14 °F"],
  ],
  es: [
    ["en una pulgada cuántos centímetros", "1 in = 2.54 cm"],
    ["cuántos litros tiene un galón", "1 gal = 3.78541 l"],
    ["10 millas a kilometros", "10 mi = 16.0934 km"],
    ["1.500 metros en km", "1,500 m = 1.5 km"],
    ["un litro y medio en ml", "1.5 l = 1,500 ml"],
    ["5 pies 10 pulgadas en cm", "70 in = 177.8 cm"],
  ],
  fr: [
    ["36 celsius en fahrenheit", "36 °C = 96.8 °F"],
    ["combien de grammes dans une once", "1 oz = 28.3495 g"],
    ["1m80 en pieds", "1.8 m = 5.90551 ft"],
    ["10 miles en km", "10 mi = 16.0934 km"],
  ],
  it: [
    ["in un pollice quanti centimetri", "1 in = 2.54 cm"],
    ["10 miglia in km", "10 mi = 16.0934 km"],
    ["quanti grammi sono un'oncia", "1 oz = 28.3495 g"],
    ["1,5 litri in ml", "1.5 l = 1,500 ml"],
    ["100 libbre in chili", "100 lb = 45.3592 kg"],
  ],
  pt: [
    ["em uma polegada quantos centímetros", "1 in = 2.54 cm"],
    ["10 milhas em km", "10 mi = 16.0934 km"],
    ["quantos litros tem um galão", "1 gal = 3.78541 l"],
    ["1,5 metros em cm", "1.5 m = 150 cm"],
    ["100 libras em quilos", "100 lb = 45.3592 kg"],
  ],
  ru: [
    ["в 5 милях сколько километров", "5 mi = 8.04672 km"],
    ["180 см в футах", "180 cm = 5.90551 ft"],
    ["сколько грамм в унции", "1 oz = 28.3495 g"],
    ["полтора литра в мл", "1.5 l = 1,500 ml"],
    ["10 миль в километрах", "10 mi = 16.0934 km"],
  ],
  uk: [
    ["в одному дюймі скільки сантиметрів", "1 in = 2.54 cm"],
    ["180 см у футах", "180 cm = 5.90551 ft"],
    ["10 миль у кілометрах", "10 mi = 16.0934 km"],
    ["скільки грамів в унції", "1 oz = 28.3495 g"],
    ["1,5 літра в мл", "1.5 l = 1,500 ml"],
  ],
  zh: [
    ["10英里等于多少公里", "10 mi = 16.0934 km"],
    ["180厘米等於多少英尺", "180 cm = 5.90551 ft"],
    ["1.234公里等于多少米", "1.234 km = 1,234 m"],
    ["100 华氏度 转 摄氏度", "100 °F = 37.7778 °C"],
  ],
};

const STAYS_CLOSED = {
  de: ["50 pfund in euro", "10 minuten übungen", "pferd 500 kg", "meile berlin"],
  es: ["50 libras en euros", "pie de limón", "10 minutos de ejercicio"],
  fr: ["50 livres en euros", "livre de cuisine", "pied de page"],
  it: ["50 sterline in euro", "piede d'atleta", "miglia ryanair"],
  pt: ["50 libras em euros", "pé de atleta", "milhas latam"],
  ru: ["50 фунтов в рублях", "зеленая миля", "мышь 5 метров"],
  uk: ["50 фунтів у гривнях", "зелена миля", "тонна книг"],
  zh: ["50英镑等于多少人民币", "10里等于多少公里", "千米跑步"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: conversions show the right amounts`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
  test(`${lang}: money and other searches stay silent`, () => {
    for (const query of STAYS_CLOSED[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("the page language decides what a lone point or comma means", async () => {
  assert.equal(await show("1.609 km in mi", "de-DE"), "1,609 km = 999.786 mi");
  assert.equal(await show("1.609 km in mi", "en-US"), "1.609 km = 0.999786 mi");
  assert.equal(await show("1,609 km in mi", "de-DE"), "1.609 km = 0.999786 mi");
  assert.equal(await show("1,609 km in mi", "en-US"), "1,609 km = 999.786 mi");
  assert.equal(await show("0,125 l to ml", "en-US"), "0.125 l = 125 ml");
});

test("every plugin that calculates has the same copies of the helpers", async () => {
  for (const name of ["typed-numbers.ts", "search-wording.ts"]) {
    const read = (plugin) => readFile(new URL(`../${plugin}/${name}`, import.meta.url), "utf8");
    const own = await read("unit-slot");
    for (const plugin of ["currency-slot", "calculator", "tip-calculator"]) assert.equal(await read(plugin), own, `${plugin}/${name}`);
  }
});

const OTHER_WORDINGS = {
  de: [
    ["wieviele cm sind denn 6 fuß 2", "74 in = 187.96 cm"],
    ["in cm 5 fuß", "5 ft = 152.4 cm"],
    ["in kilometer 10 meilen wie viel", "10 mi = 16.0934 km"],
    ["eine meile sind wie viele kilometer", "1 mi = 1.60934 km"],
    ["100 grad fahrenheit wie viel ist das in celsius", "100 °F = 37.7778 °C"],
    ["in fahrenheit 30 grad wie viel", "30 °C = 86 °F"],
    ["5 fuss 3 zoll wie viel ist das in cm", "63 in = 160.02 cm"],
    ["90 minuten wie viele stunden sind das", "90 min = 1.5 h"],
    ["3 unzen in gramm bitte", "3 oz = 85.0486 g"],
    ["80 farenheit in grad", "80 °F = 26.6667 °C"],
  ],
  es: [
    ["mido 6 pies 2 pulgadas cuánto es en cm", "74 in = 187.96 cm"],
    ["en cm 5 pies", "5 ft = 152.4 cm"],
    ["en kilómetros 10 millas cuánto es", "10 mi = 16.0934 km"],
    ["una milla son cuántos kilómetros", "1 mi = 1.60934 km"],
    ["en celsius 100 fahrenheit", "100 °F = 37.7778 °C"],
    ["en fahrenheit 30 grados cuánto es", "30 °C = 86 °F"],
    ["5 pies 3 pulgadas cuánto es en cm", "63 in = 160.02 cm"],
    ["en horas 90 minutos", "90 min = 1.5 h"],
    ["una onza cuanto es en gramos", "1 oz = 28.3495 g"],
    ["3 onsas en gramos", "3 oz = 85.0486 g"],
  ],
  fr: [
    ["je mesure 6 pieds 2 pouces en cm", "74 in = 187.96 cm"],
    ["2 to en go", "2 TB = 2,000 GB"],
    ["en cm 5 pieds", "5 ft = 152.4 cm"],
    ["en kilomètres 10 miles ça fait combien", "10 mi = 16.0934 km"],
    ["un mile c'est combien de kilomètres", "1 mi = 1.60934 km"],
    ["en celsius 100 fahrenheit", "100 °F = 37.7778 °C"],
    ["en fahrenheit 30 degrés combien", "30 °C = 86 °F"],
    ["combien de degrés celsius font 90 fahrenheit", "90 °F = 32.2222 °C"],
    ["5 pieds 3 pouces ça fait combien en cm", "63 in = 160.02 cm"],
    ["80 farenheit en degrés", "80 °F = 26.6667 °C"],
    ["cb de cm dans 12 pouces", "12 in = 30.48 cm"],
  ],
  it: [
    ["sono alto 6 piedi e 2 pollici in cm", "74 in = 187.96 cm"],
    ["in cm 5 piedi", "5 ft = 152.4 cm"],
    ["in chilometri 10 miglia quanto fa", "10 mi = 16.0934 km"],
    ["un miglio sono quanti chilometri", "1 mi = 1.60934 km"],
    ["5 libre quanti chili sono", "5 lb = 2.26796 kg"],
    ["in celsius 100 fahrenheit", "100 °F = 37.7778 °C"],
    ["in fahrenheit 30 gradi quanto", "30 °C = 86 °F"],
    ["5 piedi 3 pollici quant'è in cm", "63 in = 160.02 cm"],
    ["90 minuti quante ore sono", "90 min = 1.5 h"],
    ["10 polici in cm", "10 in = 25.4 cm"],
  ],
  pt: [
    ["tenho 6 pés e 2 polegadas em cm", "74 in = 187.96 cm"],
    ["em cm 5 pés", "5 ft = 152.4 cm"],
    ["em quilômetros 10 milhas quanto é", "10 mi = 16.0934 km"],
    ["uma milha são quantos quilômetros", "1 mi = 1.60934 km"],
    ["em celsius 100 fahrenheit", "100 °F = 37.7778 °C"],
    ["em fahrenheit 30 graus quanto dá", "30 °C = 86 °F"],
    ["5 pés 3 polegadas quanto é em cm", "63 in = 160.02 cm"],
    ["90 minutos são quantas horas", "90 min = 1.5 h"],
    ["80 farenheit em graus", "80 °F = 26.6667 °C"],
    ["6 pés em metros dá quanto", "6 ft = 1.8288 m"],
  ],
  ru: [
    ["мой рост 6 футов 2 дюйма в см", "74 in = 187.96 cm"],
    ["в см 5 футов", "5 ft = 152.4 cm"],
    ["в километрах 10 миль это сколько", "10 mi = 16.0934 km"],
    ["одна миля это сколько километров", "1 mi = 1.60934 km"],
    ["в цельсиях 100 фаренгейт", "100 °F = 37.7778 °C"],
    ["сколько градусов цельсия в 90 фаренгейта", "90 °F = 32.2222 °C"],
    ["5 футов 3 дюйма это сколько в см", "63 in = 160.02 cm"],
    ["90 минут это сколько часов", "90 min = 1.5 h"],
    ["скока км в 5 милях", "5 mi = 8.04672 km"],
  ],
  uk: [
    ["мій зріст 6 футів 2 дюйми в см", "74 in = 187.96 cm"],
    ["в см 5 футів", "5 ft = 152.4 cm"],
    ["у кілометрах 10 миль це скільки", "10 mi = 16.0934 km"],
    ["одна миля це скільки кілометрів", "1 mi = 1.60934 km"],
    ["у цельсіях 100 фаренгейт", "100 °F = 37.7778 °C"],
    ["скільки градусів цельсія в 90 фаренгейта", "90 °F = 32.2222 °C"],
    ["у годинах 90 хвилин", "90 min = 1.5 h"],
    ["90 хвилин це скільки годин", "90 min = 1.5 h"],
    ["скіки км в 5 милях", "5 mi = 8.04672 km"],
    ["фунт це скільки грамів", "1 lb = 453.592 g"],
  ],
  zh: [
    ["身高6英尺2英寸等于多少厘米", "74 in = 187.96 cm"],
    ["5英尺换成厘米是多少", "5 ft = 152.4 cm"],
    ["用公里算10英里是多少", "10 mi = 16.0934 km"],
    ["一英里是多少公里", "1 mi = 1.60934 km"],
    ["5磅是多少公斤啊", "5 lb = 2.26796 kg"],
    ["华氏100度换成摄氏度是多少", "100 °F = 37.7778 °C"],
    ["30摄氏度等于多少华氏度呢", "30 °C = 86 °F"],
    ["90分钟是几个小时", "90 min = 1.5 h"],
    ["60英里每小时是多少公里每小时", "60 mph = 96.5606 km/h"],
    ["帮我算一下10英寸是多少厘米", "10 in = 25.4 cm"],
  ],
};
const NO_CONVERSIONS = {
  de: ["wie lange dauert 10 km laufen", "wie viel wiegt ein liter wasser", "20 grad waschen"],
  es: ["correr 10 km en una hora", "cuántos días tiene febrero", "de 0 a 100 km/h ferrari"],
  fr: ["10 km en 1 heure", "200 grammes de farine", "livre de poche 5 euros"],
  it: ["correre 10 km in un'ora", "piedi freddi rimedi", "quanti piedi ha il millepiedi"],
  pt: ["correr 10 km em 1 hora", "200 gramas de farinha", "quantos dias tem fevereiro"],
  ru: ["пробежать 10 км за час", "фунт лиха", "5 минут ютуб"],
  uk: ["пробігти 10 км за годину", "200 грам борошна скільки ложок", "5 хвилин"],
  zh: ["跑步10公里", "20度穿什么", "一公斤牛肉多少钱"],
};

for (const [lang, cases] of Object.entries(OTHER_WORDINGS)) {
  test(`${lang}: the target, the question or a casual word may stand anywhere`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
    for (const query of NO_CONVERSIONS[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("an English search may name its target first or ask \"is how many\"", async () => {
  assert.equal(await show("in feet 180 cm"), "180 cm = 5.90551 ft");
  assert.equal(await show("in km 10 miles how much"), "10 mi = 16.0934 km");
  assert.equal(await show("one mile is how many km"), "1 mi = 1.60934 km");
  assert.equal(await show("half a mile is how many meters"), "0.5 mi = 804.672 m");
  assert.equal(await show("in minecraft 100 blocks"), "");
});

test("the French short name for terabytes leaves English searches alone", () => {
  for (const query of ["2 to go", "10 feet to go"]) assert.equal(slot.trigger(query), false, query);
});

test("\"how many metres in a kilometre\" starts from the kilometre, whatever stands in between", async () => {
  for (const query of ["сколько метров в километре", "сколько всего метров в километре", "wie viele meter hat denn ein kilometer", "wie viele meter in kilometer"]) {
    assert.equal(await show(query), "1 km = 1,000 m", query);
  }
  assert.equal(await show("метров в километрах"), "1 m = 0.001 km");
});

// "Wie viele km sind 5 meilen" and "km 5 wie viele meilen" hold the same words, and start from different units.
const AMOUNT_BESIDE_ITS_UNIT = {
  de: [["km 5 wie viele meilen", "5 km = 3.10686 mi"], ["wie viele km sind denn 5 meilen", "5 mi = 8.04672 km"], ["fahrenheit 100 wie viel celsius", "100 °F = 37.7778 °C"]],
  es: [["km 5 cuántas millas", "5 km = 3.10686 mi"], ["cuántos km serían 5 millas", "5 mi = 8.04672 km"], ["fahrenheit 100 cuántos celsius", "100 °F = 37.7778 °C"]],
  fr: [["km 5 combien de miles", "5 km = 3.10686 mi"], ["combien de m2 dans un hectare", "1 ha = 10,000 m2"], ["fahrenheit 100 combien celsius", "100 °F = 37.7778 °C"]],
  it: [["km 5 quante miglia", "5 km = 3.10686 mi"], ["quanti secondi ci sono in un'ora", "1 h = 3,600 s"], ["kg 5 quanti grammi sono", "5 kg = 5,000 g"]],
  pt: [["km 5 quantas milhas são", "5 km = 3.10686 mi"], ["quantos km seriam 5 milhas", "5 mi = 8.04672 km"], ["kg 5 quantos gramas", "5 kg = 5,000 g"]],
  ru: [["км 5 сколько миль", "5 km = 3.10686 mi"], ["сколько км будет 5 миль", "5 mi = 8.04672 km"], ["кг 5 сколько грамм", "5 kg = 5,000 g"]],
  uk: [["км 5 скільки миль", "5 km = 3.10686 mi"], ["скільки км буде 5 миль", "5 mi = 8.04672 km"], ["кг 5 скільки грамів", "5 kg = 5,000 g"]],
  zh: [["公里5等于多少英里", "5 km = 3.10686 mi"], ["用公里算10英里是多少", "10 mi = 16.0934 km"], ["华氏100等于多少摄氏度", "100 °F = 37.7778 °C"]],
};

for (const [lang, cases] of Object.entries(AMOUNT_BESIDE_ITS_UNIT)) {
  test(`${lang}: the amount belongs to the unit beside it`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
}

test("two units around a number without a question stay silent", () => {
  for (const query of ["celsius 30 grad", "kilometer 10 meilen", "5 meilen", "200 gramm"]) assert.equal(slot.trigger(query), false, query);
});
