import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";

await slot.init({
  readFile: async (name) =>
    name === "template.html"
      ? "{{display_expr}} => {{display_result}}, graph: {{graph_mode}}"
      : readFile(new URL(name, import.meta.url), "utf8"),
});

const show = async (query, locale) =>
  slot.trigger(query) ? (await slot.execute(query, { tab: "all", locale })).html.replace(", graph: false", "") : "";
const EMPTY = " => 0";

const OPENS = {
  de: [
    ["15 prozent von 80", "15% * 80 => 12"],
    ["wurzel aus 144", "√144 => 12"],
    ["2 hoch 10", "2 ^ 10 => 1,024"],
    ["was ist (5+3)*2", "(5+3)*2 => 16"],
    ["1.500 mal 3", "1500 * 3 => 4,500"],
    ["20% rabatt auf 80", "80 - 20% => 64"],
    ["taschenrechner", EMPTY],
  ],
  es: [
    ["raíz cuadrada de 144", "√144 => 12"],
    ["2 más 2", "2 + 2 => 4"],
    ["cuánto es 12 entre 4", "12 / 4 => 3"],
    ["cuánto es el 21% de 1.500", "21% * 1500 => 315"],
    ["calculadora", EMPTY],
  ],
  fr: [
    ["combien font 12 fois 7", "12 * 7 => 84"],
    ["racine carrée de 144", "√144 => 12"],
    ["100 divisé par 8", "100 / 8 => 12.5"],
    ["calculatrice", EMPTY],
  ],
  it: [
    ["15% di 80", "15% * 80 => 12"],
    ["quanto fa 100 diviso 8", "100 / 8 => 12.5"],
    ["5 al quadrato", "5^2 => 25"],
    ["calcolatrice", EMPTY],
  ],
  pt: [
    ["quanto é 12 vezes 7", "12 * 7 => 84"],
    ["15 por cento de 80", "15% * 80 => 12"],
    ["quanto é 10% de 1.500 reais", "10% * 1500 => 150"],
    ["metade de 50", "50 / 2 => 25"],
  ],
  ru: [
    ["сколько будет 12 умножить на 7", "12 * 7 => 84"],
    ["15% от 80", "15% * 80 => 12"],
    ["2 в 10 степени", "2^10 => 1,024"],
    ["сколько будет 5 х 3", "5 * 3 => 15"],
    ["калькулятор", EMPTY],
  ],
  uk: [
    ["скільки буде 12 помножити на 7", "12 * 7 => 84"],
    ["корінь з 144", "√144 => 12"],
    ["20 відсотків від 500", "20% * 500 => 100"],
    ["калькулятор", EMPTY],
  ],
  zh: [
    ["80的15%", "15% * 80 => 12"],
    ["12乘以7等于多少", "12 * 7 => 84"],
    ["144的平方根", "√144 => 12"],
    ["（5+3）*2等于多少", "(5+3)*2 => 16"],
    ["計算機", EMPTY],
  ],
};

const STAYS_CLOSED = {
  de: ["trinkgeldrechner", "wurzel aus holz", "rechner kaufen", "4 mal 100 meter", "(5 plus 3) mal 2"],
  es: ["2 por 1", "raíz de jengibre", "calculadora hipotecaria", "30 minutos por dia"],
  fr: ["racine de gingembre", "2 fois par semaine", "plus"],
  it: ["3 per 2", "cos'è un logaritmo", "radice di zenzero"],
  pt: ["2 por 1", "raiz de gengibre", "calculadora de gorjeta"],
  ru: ["график 2/2", "корень имбиря", "калькулятор осаго", "что такое 5g"],
  uk: ["графік 2/2", "корінь імбиру", "калькулятор чайових"],
  zh: ["计算机科学", "小费计算器", "计算机"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: sums and their results are right`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
  });
  test(`${lang}: other searches stay silent`, () => {
    for (const query of STAYS_CLOSED[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("sums without words may use the European way of writing numbers", async () => {
  assert.equal(await show("2,5*4", "de"), "2.5*4 => 10");
  assert.equal(await show("1.234,56*2", "de"), "1234.56*2 => 2,469.12");
  assert.equal(await show("10 000 / 4", "fr"), "10000 / 4 => 2,500");
  assert.equal(await show("1.500*2", "de"), "1500*2 => 3,000");
  assert.equal(await show("1.500*2", "en-US"), "1.500*2 => 3");
  assert.equal(await show("max(1,500)", "de"), "max(1,500) => 1,500");
  for (const query of ["12:30", "030-123 456", "24.12.2026-26.12.2026", "24.12.2026 minus 3"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("graphs keep the sign and brackets of the function", async () => {
  assert.equal(await show("graph von (x+1)^2", "de"), "(x+1)^2 => , graph: true");
  assert.equal(await show("gráfica de y = -x^2+3", "es"), "-x^2+3 => , graph: true");
  assert.equal(await show("график функции x^2", "ru"), "x^2 => , graph: true");
});

const OTHER_WORDINGS = {
  de: [
    ["zieh 20% von 80 ab", "80 - 20% => 64"],
    ["12*7 wie viel ist das", "12*7 => 84"],
    ["25 mal 4 sind wie viel", "25 * 4 => 100"],
    ["von 80 euro 15%", "15% * 80 => 12"],
    ["was ist denn 15 prozent von 230", "15% * 230 => 34.5"],
    ["5-3 wie viel macht das", "5-3 => 2"],
    ["(5+3)*2 was ergibt das", "(5+3)*2 => 16"],
    ["was macht 19% von 250 euro", "19% * 250 => 47.5"],
    ["wie viel ist denn die hälfte von 90", "90 / 2 => 45"],
  ],
  es: [
    ["quítale el 20% a 80", "80 - 20% => 64"],
    ["12*7 cuánto es", "12*7 => 84"],
    ["25 por 4 es cuánto", "25 * 4 => 100"],
    ["de 80 euros el 15% cuánto es", "15% * 80 => 12"],
    ["5-3 cuánto da", "5-3 => 2"],
    ["(5+3)*2 cuánto es", "(5+3)*2 => 16"],
    ["kuanto es 8 por 7", "8 * 7 => 56"],
    ["la mitad de 90 cuánto es", "90 / 2 => 45"],
    ["cuánto me da 100 entre 8", "100 / 8 => 12.5"],
  ],
  fr: [
    ["enlever 20% à 80", "80 - 20% => 64"],
    ["12*7 ça fait combien", "12*7 => 84"],
    ["25 fois 4 ça fait combien", "25 * 4 => 100"],
    ["de 80 euros 15% ça fait combien", "15% * 80 => 12"],
    ["5-3 ça fait combien", "5-3 => 2"],
    ["(5+3)*2 ça donne combien", "(5+3)*2 => 16"],
    ["la moitié de 90 c'est combien", "90 / 2 => 45"],
    ["cb fait 12 fois 12", "12 * 12 => 144"],
    ["sa fait combien 45 plus 55", "45 + 55 => 100"],
  ],
  it: [
    ["togli il 20% da 80", "80 - 20% => 64"],
    ["12*7 quanto fa", "12*7 => 84"],
    ["25 per 4 fa quanto", "25 * 4 => 100"],
    ["su 80 euro il 15% quanto è", "15% * 80 => 12"],
    ["5-3 quanto fa", "5-3 => 2"],
    ["(5+3)*2 quanto viene", "(5+3)*2 => 16"],
    ["la metà di 90 quant'è", "90 / 2 => 45"],
    ["100 diviso 8 quanto da", "100 / 8 => 12.5"],
    ["cuanto fa 45 più 55", "45 + 55 => 100"],
  ],
  pt: [
    ["20% de desconto em 80", "80 - 20% => 64"],
    ["12*7 quanto é", "12*7 => 84"],
    ["25 vezes 4 dá quanto", "25 * 4 => 100"],
    ["de 80 reais 15% quanto é", "15% * 80 => 12"],
    ["5-3 quanto dá", "5-3 => 2"],
    ["(5+3)*2 quanto é", "(5+3)*2 => 16"],
    ["qto é 8 vezes 7", "8 * 7 => 56"],
    ["a metade de 90 é quanto", "90 / 2 => 45"],
    ["quanto que dá 45 mais 55", "45 + 55 => 100"],
  ],
  ru: [
    ["отнять 20% от 80", "80 - 20% => 64"],
    ["12*7 это сколько", "12*7 => 84"],
    ["25 умножить на 4 это сколько", "25 * 4 => 100"],
    ["от 80 рублей 15% сколько будет", "15% * 80 => 12"],
    ["скока будет 5+3", "5+3 => 8"],
    ["5-3 сколько будет", "5-3 => 2"],
    ["(5+3)*2 сколько это", "(5+3)*2 => 16"],
    ["корень из 144 это сколько", "√144 => 12"],
    ["сколько же будет 45 плюс 55", "45 + 55 => 100"],
  ],
  uk: [
    ["відняти 20% від 80", "80 - 20% => 64"],
    ["12*7 це скільки", "12*7 => 84"],
    ["25 помножити на 4 це скільки", "25 * 4 => 100"],
    ["від 80 гривень 15% скільки буде", "15% * 80 => 12"],
    ["скіки буде 5+3", "5+3 => 8"],
    ["5-3 скільки буде", "5-3 => 2"],
    ["(5+3)*2 скільки це", "(5+3)*2 => 16"],
    ["половина від 90 це скільки", "90 / 2 => 45"],
    ["скільки ж буде 45 плюс 55", "45 + 55 => 100"],
  ],
  zh: [
    ["80减20%", "80 - 20% => 64"],
    ["12*7等于多少啊", "12*7 => 84"],
    ["80的15%是多少呢", "15% * 80 => 12"],
    ["帮我算一下12*7", "12*7 => 84"],
    ["请问5加3等于几", "5 + 3 => 8"],
    ["(5+3)*2等于多少", "(5+3)*2 => 16"],
    ["90的一半是多少", "90 / 2 => 45"],
    ["12乘12多少", "12 * 12 => 144"],
  ],
};
const NO_SUMS = {
  de: ["wie viel prozent der erde ist wasser", "mal 2 schauen", "in 80 tagen um die welt"],
  es: ["la mitad de la población", "100 años de soledad", "2 por 1 en cines"],
  fr: ["la moitié du monde", "20 minutes journal", "livre 1984 orwell"],
  it: ["i 100 passi", "quanti giorni ha febbraio", "2 per 1"],
  pt: ["conta de luz 2 via", "quantos dias tem fevereiro", "real madrid 4 barcelona 3"],
  ru: ["половина земли", "100 дней после детства", "сколько стран используют евро"],
  uk: ["євро 2024 результати", "скільки заробляє лікар", "половина землі"],
  zh: ["100天", "三十而立", "5分钟教程"],
};

for (const [lang, cases] of Object.entries(OTHER_WORDINGS)) {
  test(`${lang}: the question or a casual word may stand anywhere`, async () => {
    for (const [query, expected] of cases) assert.equal(await show(query, lang), expected, query);
    for (const query of NO_SUMS[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("signs and words mix, while times, ranges and the times tables stay silent", async () => {
  assert.equal(await show("3 + 4 mal 2", "de"), "3 + 4 * 2 => 11");
  assert.equal(await show("wie viel ist denn 90:15", "de"), "90 / 15 => 6");
  assert.equal(await show("wie viel ist sqrt(16)", "de"), "sqrt(16) => 4");
  assert.equal(await show("was ist (5+3)*2 nochmal", "de"), "(5+3)*2 => 16");
  for (const query of ["heute 12:30", "die 10-20", "das 1x1", "was ist ein taschenrechner"]) assert.equal(slot.trigger(query), false, query);
});
