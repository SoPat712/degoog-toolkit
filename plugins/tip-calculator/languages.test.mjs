import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";

await slot.init({
  template: "{{bill}} + {{tip_percent}}% / {{split}}",
  readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
});

const show = async (query, locale) =>
  slot.trigger(query) ? (await slot.execute(query, { tab: "all", locale })).html : "";
const DEFAULTS = "50.00 + 15% / 1";

const OPENS = {
  de: [
    ["rechnung 2000 10% trinkgeld", "2000.00 + 10% / 1"],
    ["20% trinkgeld auf 120", "120.00 + 20% / 1"],
    ["120 durch 4 personen teilen trinkgeld", "120.00 + 15% / 4"],
    ["20 % trinkgeld für 1.234,50 € durch 4 personen", "1234.50 + 20% / 4"],
    ["120 euro zu viert teilen", "120.00 + 15% / 4"],
    ["trinkgeldrechner", DEFAULTS],
  ],
  es: [
    ["propina 15% de 80", "80.00 + 15% / 1"],
    ["cuánto es el 10% de propina de 1.500 pesos", "1500.00 + 10% / 1"],
    ["dividir la cuenta entre 4", "50.00 + 15% / 4"],
    ["calculadora de propinas", DEFAULTS],
  ],
  fr: [
    ["pourboire 10% sur 45 euros", "45.00 + 10% / 1"],
    ["partager une addition de 120 euros en 4", "120.00 + 15% / 4"],
    ["45 euros avec 10% de pourboire", "45.00 + 10% / 1"],
    ["calculer pourboire", DEFAULTS],
  ],
  it: [
    ["mancia 10% su 50 euro", "50.00 + 10% / 1"],
    ["10% di mancia su 45,50", "45.50 + 10% / 1"],
    ["dividere 120 euro in 4 persone", "120.00 + 15% / 4"],
    ["calcolo mancia", DEFAULTS],
  ],
  pt: [
    ["gorjeta 10% de 150", "150.00 + 10% / 1"],
    ["rachar a conta de 200 reais por 4", "200.00 + 15% / 4"],
    ["conta de 200 com 10% de gorjeta para 4 pessoas", "200.00 + 10% / 4"],
    ["calculadora de gorjeta", DEFAULTS],
  ],
  ru: [
    ["чаевые 10% от 2500", "2500.00 + 10% / 1"],
    ["2 500 рублей 10 процентов чаевых", "2500.00 + 10% / 1"],
    ["разделить счёт на четверых", "50.00 + 15% / 4"],
    ["калькулятор чаевых", DEFAULTS],
  ],
  uk: [
    ["рахунок 2000 чайові 10% поділити на 5", "2000.00 + 10% / 5"],
    ["чайові 10% від 500", "500.00 + 10% / 1"],
    ["розділити 1000 гривень на 4 людини", "1000.00 + 15% / 4"],
    ["поділити рахунок на трьох", "50.00 + 15% / 3"],
    ["калькулятор чайових", DEFAULTS],
  ],
  zh: [
    ["100美元小费15%", "100.00 + 15% / 1"],
    ["账单100 小费15% 4人", "100.00 + 15% / 4"],
    ["200元4个人平分", "200.00 + 15% / 4"],
    ["小費計算機", DEFAULTS],
  ],
};

const STAYS_CLOSED = {
  de: ["trinkgeld usa", "wie viel trinkgeld gibt man", "15% von 80", "5 euro trinkgeld", "rechnung durch 60 teilen"],
  es: ["propina en italia", "15% de 80", "120 entre 4", "propina de 5 euros"],
  fr: ["pourboire japon", "15% de 80", "recette pour 4 personnes"],
  it: ["mancia in giappone", "mancia competente", "15% di 80"],
  pt: ["gorjeta nos eua", "15% de 80", "gorjeta de 5 reais"],
  ru: ["чаевые в турции", "15% от 80", "1000 рублей на человека"],
  uk: ["чайові в італії", "15% від 80", "рахунок 1000"],
  zh: ["小费文化", "80的15%", "100元2人套餐"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: bill, tip and people are right`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
  test(`${lang}: advice and plain percentages stay silent`, () => {
    for (const query of STAYS_CLOSED[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("the page language decides what a lone point means in an English search", async () => {
  assert.equal(await show("20% tip on 1.500", "de"), "1500.00 + 20% / 1");
  assert.equal(await show("20% tip on 1.500", "en-US"), "1.50 + 20% / 1");
  assert.equal(await show("20% tip on 45,50", "de"), "45.50 + 20% / 1");
});

const OTHER_WORDINGS = {
  de: [
    ["wir sind zu fünft und die rechnung ist 120 euro", "€120.00 + 15% / 5"],
    ["bei 32,50 das 10% trinkgeld wie viel ist das", "$32.50 + 10% / 1"],
    ["bei einem trinkgeld von 20% auf 50 euro", "€50.00 + 20% / 1"],
    ["rechnung 150 euro trinkgeld 10% geteilt durch 3", "€150.00 + 10% / 3"],
    ["wie viel soll ich bei 80 euro mit 18% geben", "€80.00 + 18% / 1"],
    ["auf 80 euro wie viel trinkgeld", "€80.00 + 15% / 1"],
    ["zu dritt 90 euro mit 10% trinkgeld", "€90.00 + 10% / 3"],
    ["rechnung 90 franken 10% trinkgeld 3 personen", "CHF90.00 + 10% / 3"],
    ["150 euro durch 3 personen wie viel pro person", "€150.00 + 15% / 3"],
    ["120 euro zu viert teilen mit 10 prozent trinkgeld", "€120.00 + 10% / 4"],
  ],
  es: [
    ["somos 5 y la cuenta es de 120 euros", "€120.00 + 15% / 5"],
    ["sobre 32,50 el 10% de propina cuánto es", "$32.50 + 10% / 1"],
    ["en una propina del 20% sobre 50 euros", "€50.00 + 20% / 1"],
    ["cuenta 150 euros propina 10% dividido entre 3", "€150.00 + 10% / 3"],
    ["cuánto dejar en 80 euros al 18%", "€80.00 + 18% / 1"],
    ["de 80 euros cuánta propina", "€80.00 + 15% / 1"],
    ["entre 3 personas 90 euros con 10% de propina", "€90.00 + 10% / 3"],
    ["15 por ciento de propina de 200 soles", "S/200.00 + 15% / 1"],
    ["dividir 120 euros entre 4 con 10% de propina", "€120.00 + 10% / 4"],
    ["la cuenta es de 80 euros con 15% de propina cuánto pago", "€80.00 + 15% / 1"],
  ],
  fr: [
    ["on est 5 et l'addition est de 120 euros", "€120.00 + 15% / 5"],
    ["sur 32,50 le pourboire de 10% ça fait combien", "$32.50 + 10% / 1"],
    ["addition 150 euros pourboire 10% divisé par 3", "€150.00 + 10% / 3"],
    ["combien laisser sur 80 euros à 18%", "€80.00 + 18% / 1"],
    ["80 euros combien de pourboire", "€80.00 + 15% / 1"],
    ["20% de pourboire sur 60 euros c'est combien", "€60.00 + 20% / 1"],
    ["à 3 personnes 90 euros avec 10% de pourboire", "€90.00 + 10% / 3"],
    ["15 pour cent de pourboire sur 200 francs", "CHF200.00 + 15% / 1"],
    ["150 euros divisé par 3 personnes combien chacun", "€150.00 + 15% / 3"],
    ["partager 120 euros en 4 avec 10% de pourboire", "€120.00 + 10% / 4"],
  ],
  it: [
    ["siamo in 5 e il conto è 120 euro", "€120.00 + 15% / 5"],
    ["su 32,50 la mancia del 10% quant'è", "$32.50 + 10% / 1"],
    ["conto 150 euro mancia 10% diviso 3", "€150.00 + 10% / 3"],
    ["quanto lasciare su 80 euro al 18%", "€80.00 + 18% / 1"],
    ["80 euro quanta mancia", "€80.00 + 15% / 1"],
    ["20% di mancia su 60 euro quanto fa", "€60.00 + 20% / 1"],
    ["in 3 persone 90 euro con 10% di mancia", "€90.00 + 10% / 3"],
    ["15 per cento di mancia su 200 franchi", "CHF200.00 + 15% / 1"],
    ["150 euro diviso 3 persone quanto a testa", "€150.00 + 15% / 3"],
    ["dividere 120 euro in 4 con 10% di mancia", "€120.00 + 10% / 4"],
  ],
  pt: [
    ["somos 5 e a conta deu 120 reais", "R$120.00 + 15% / 5"],
    ["sobre 32,50 a gorjeta de 10% quanto é", "$32.50 + 10% / 1"],
    ["conta 150 reais gorjeta 10% dividido por 3", "R$150.00 + 10% / 3"],
    ["quanto deixar em 80 reais a 18%", "R$80.00 + 18% / 1"],
    ["80 reais quanta gorjeta", "R$80.00 + 15% / 1"],
    ["20% de gorjeta em 60 reais quanto dá", "R$60.00 + 20% / 1"],
    ["para 3 pessoas 90 reais com 10% de gorjeta", "R$90.00 + 10% / 3"],
    ["15 por cento de gorjeta sobre 200 dólares", "$200.00 + 15% / 1"],
    ["150 reais dividido por 3 pessoas quanto por pessoa", "R$150.00 + 15% / 3"],
    ["dividir 120 reais por 4 com 10% de gorjeta", "R$120.00 + 10% / 4"],
  ],
  ru: [
    ["нас 5 человек счет 12000 рублей", "₽12000.00 + 15% / 5"],
    ["с 32,50 чаевые 10% это сколько", "$32.50 + 10% / 1"],
    ["счет 1500 рублей чаевые 10% разделить на 3", "₽1500.00 + 10% / 3"],
    ["сколько оставить с 800 рублей 10%", "₽800.00 + 10% / 1"],
    ["800 рублей сколько чаевых", "₽800.00 + 15% / 1"],
    ["20% чаевых от 600 рублей сколько будет", "₽600.00 + 20% / 1"],
    ["на троих 900 рублей с чаевыми 10%", "₽900.00 + 10% / 3"],
    ["15 процентов чаевых от 2000 тенге", "₸2000.00 + 15% / 1"],
    ["1500 рублей разделить на 3 человека сколько с каждого", "₽1500.00 + 15% / 3"],
    ["скока чаевых с 1000 рублей 10%", "₽1000.00 + 10% / 1"],
  ],
  uk: [
    ["нас 5 людей рахунок 1200 гривень", "₴1200.00 + 15% / 5"],
    ["з 325 гривень чайові 10% це скільки", "₴325.00 + 10% / 1"],
    ["рахунок 1500 гривень чайові 10% розділити на 3", "₴1500.00 + 10% / 3"],
    ["скільки залишити з 800 гривень 10%", "₴800.00 + 10% / 1"],
    ["800 гривень скільки чайових", "₴800.00 + 15% / 1"],
    ["20% чайових від 600 гривень скільки буде", "₴600.00 + 20% / 1"],
    ["на трьох 900 гривень з чайовими 10%", "₴900.00 + 10% / 3"],
    ["15 відсотків чайових від 200 доларів", "$200.00 + 15% / 1"],
    ["1500 гривень розділити на 3 людини скільки з кожного", "₴1500.00 + 15% / 3"],
    ["скильки чайових з 1000 гривень 10%", "₴1000.00 + 10% / 1"],
  ],
  zh: [
    ["我们5个人账单300元", "¥300.00 + 15% / 5"],
    ["100元的10%小费是多少", "¥100.00 + 10% / 1"],
    ["账单100元小费多少", "¥100.00 + 15% / 1"],
    ["100美元给15%小费是多少", "$100.00 + 15% / 1"],
    ["账单300元10%小费3个人分", "¥300.00 + 10% / 3"],
    ["3个人分300元加10%小费", "¥300.00 + 10% / 3"],
    ["300元加10%小费3人平分每人多少", "¥300.00 + 10% / 3"],
    ["小费20%账单50欧元", "€50.00 + 20% / 1"],
    ["给100元账单留15%小费", "¥100.00 + 15% / 1"],
  ],
};
const NO_BILLS = {
  de: ["trinkgeld in italien üblich", "rechnung bezahlen paypal", "10 prozent auf alles"],
  es: ["propina obligatoria mexico", "cuenta bancaria sin comisiones", "dejar de fumar en 5 días"],
  fr: ["pourboire obligatoire en france", "note de frais 50 euros", "recette 4 personnes 500 g de pâtes"],
  it: ["mancia elettorale", "conto corrente zero spese", "20 euro banconota"],
  pt: ["gorjeta obrigatória", "conta de luz 2 via", "nota de 200 reais"],
  ru: ["чаевые закон", "счет в банке открыть", "чаевые 100 рублей"],
  uk: ["рахунок в банку", "чайові 100 гривень", "чайові в польщі"],
  zh: ["日本要给小费吗", "小费5美元", "200元以内的手机"],
};

for (const [lang, cases] of Object.entries(OTHER_WORDINGS)) {
  test(`${lang}: the bill, the question or a casual word may stand anywhere, and the sign is the typed one`, async () => {
    await slot.init({
      template: "{{currency}}{{bill}} + {{tip_percent}}% / {{split}}",
      readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
    });
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
    for (const query of NO_BILLS[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

const ANY_ORDER = {
  de: ["10% trinkgeld wie viel macht das auf 45 euro", "auf 45 euro wie viel ist das trinkgeld von 10%", "10% tringeld auf 45 euro", "rechnung 120 euro 10 prozent trinkgeld geteilt durch 4"],
  es: ["10% de propina cuánto es en 45 euros", "en 45 euros cuánto es la propina del 10%", "10% de propna sobre 45 euros", "cuenta 120 euros 10 por ciento de propina dividido entre 4"],
  fr: ["10% de pourboire ça fait combien sur 45 euros", "sur 45 euros combien fait le pourboire de 10%", "10% de pourbiore sur 45 euros", "addition 120 euros 10 pour cent de pourboire divisé par 4"],
  it: ["10% di mancia quanto fa su 45 euro", "su 45 euro quant'è la mancia del 10%", "10% di macia su 45 euro", "conto 120 euro 10 per cento di mancia diviso 4"],
  pt: ["10% de gorjeta quanto dá em 45 euros", "em 45 euros quanto é a gorjeta de 10%", "10% de gorgeta em 45 euros", "conta 120 euros 10 por cento de gorjeta dividido por 4"],
  ru: ["10% чаевых сколько это будет от 45 евро", "от 45 евро сколько будут чаевые 10%", "10% чаивых от 45 евро", "счет 120 евро 10 процентов чаевых разделить на 4"],
  uk: ["10% чайових скільки це буде від 45 євро", "від 45 євро скільки буде чайові 10%", "10% чаєвих від 45 євро", "рахунок 120 євро 10 відсотків чайових розділити на 4"],
  zh: ["10%小费在45欧元上是多少", "45欧元的话10%的小费是多少", "45欧元小费10%多少", "账单120欧元10%小费4个人分"],
};

for (const [lang, [amountLast, amountFirst, slip, shared]] of Object.entries(ANY_ORDER)) {
  test(`${lang}: bill, percentage and people come in any order, with a slip in the word for tip`, async () => {
    for (const query of [amountLast, amountFirst, slip]) assert.equal(await show(query, lang), "€45.00 + 10% / 1", query);
    assert.equal(await show(shared, lang), "€120.00 + 10% / 4", shared);
  });
}

test("a year is no bill, and a price for two or a plain division nothing to share", () => {
  for (const query of ["wie viel trinkgeld 2026", "trinkgeld im restaurant", "100 euro für 2 personen", "100 durch 4", "разделить 100 на 4", "ужин на двоих"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("a sign keeps its whole number, and four people with 120 euros are not 4,120", async () => {
  assert.equal(await show("120€10% trinkgeld", "de"), "€120.00 + 10% / 1");
  assert.equal(await show("小费120€10%", "zh"), "€120.00 + 10% / 1");
  assert.equal(await show("10% trinkgeld auf 1 200 euro durch 4", "de"), "€1200.00 + 10% / 4");
  assert.equal(await show("чаевые 10% на 4 120 €", "ru"), "€4120.00 + 10% / 1");
  assert.equal(slot.trigger("propina 10% entre 4 120 euros"), false);
});
