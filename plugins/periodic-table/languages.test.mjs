import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

// Each language's names for a few elements that are easy to mix up.
const LOOKALIKES = {
  de: { "Natrium": "sodium", "Kalium": "potassium", "Wolfram": "tungsten", "Silicium": "silicon", "Bor": "boron", "Brom": "bromine" },
  es: { "sodio": "sodium", "potasio": "potassium", "wolframio": "tungsten", "estaño": "tin", "bario": "barium", "berilio": "beryllium" },
  fr: { "étain": "tin", "azote": "nitrogen", "tungstène": "tungsten", "baryum": "barium", "soufre": "sulfur", "bore": "boron" },
  it: { "stagno": "tin", "azoto": "nitrogen", "zolfo": "sulfur", "olmio": "holmium", "afnio": "hafnium", "tallio": "thallium" },
  pt: { "estanho": "tin", "enxofre": "sulfur", "túlio": "thulium", "tálio": "thallium", "azoto": "nitrogen", "chumbo": "lead" },
  ru: { "натрий": "sodium", "калий": "potassium", "олово": "tin", "мышьяк": "arsenic", "борий": "bohrium", "бор": "boron" },
  uk: { "олово": "tin", "свинець": "lead", "арсен": "arsenic", "берилій": "beryllium", "берклій": "berkelium", "сірка": "sulfur" },
  zh: { "钠": "sodium", "鉀": "potassium", "锡": "tin", "矽": "silicon", "鎦": "lutetium", "鑪": "rutherfordium" },
};
const ELEMENT = { de: "Element", es: "elemento", fr: "élément", it: "elemento", pt: "elemento", ru: "элемент", uk: "елемент", zh: "元素" };

const SEARCHES = {
  de: {
    opens: [
      ["periodensystem anschauen", "table"], ["wie viele protonen hat eisen", "iron"],
      ["atomgewicht von kupfer", "copper"], ["schmelztemperatur von gold", "gold"],
      ["periodensystem mit namen und ordnungszahl", "table"], ["welches element hat die ordnungszahl 79", "79"],
      ["symbol für silber chemie", "silver"], ["kannst du mir bitte das periodensystem zeigen", "table"],
      ["kostenlos periodensystem lernen für die schule", "table"],
      ["welche ordnungszahl hat das element eisen im periodensystem", "iron"],
      ["welches element hat 6 protonen", "6"], ["ab wann schmilzt aluminium", "aluminium"],
      ["welches chemische element ist na", "na"], ["periodensystem", "table"],
      ["periodensystem zum ausdrucken", "table"], ["ordnungszahl eisen", "iron"],
      ["schmelzpunkt von blei", "lead"], ["element mit der ordnungszahl 26", "26"], ["sauerstoff", "oxygen"],
      ["gold element", "gold"],
    ],
    stays: [
      "gold", "eisen", "schwefel", "siedepunkt wasser", "goldpreis", "goldpreis heute", "silberschmuck",
      "wo ist gold", "eisen für kinder", "sauerstoff für zu hause", "elemente der kunst", "symbol für liebe",
      "schmelzpunkt käse",
    ],
  },
  es: {
    opens: [
      ["ver tabla periodica", "table"], ["cuántos electrones tiene el hierro", "iron"],
      ["peso atómico del cobre", "copper"], ["temperatura de fusión del oro", "gold"],
      ["tabla periodica con nombres y simbolos", "table"], ["que elemento tiene numero atomico 79", "79"],
      ["simbolo quimico de la plata", "silver"], ["me puedes mostrar la tabla periódica por favor", "table"],
      ["cuántos electrones tiene un átomo de carbono", "carbon"],
      ["cómo se llama el elemento con número atómico 47", "47"],
      ["dónde está el hierro en la tabla periódica", "iron"], ["qué elemento químico es na", "na"],
      ["tabla periódica de los elementos", "table"], ["elemento oro", "gold"], ["numero atomico hierro", "iron"],
      ["masa atómica del carbono", "carbon"], ["punto de ebullición del mercurio", "mercury"],
      ["hidrógeno", "hydrogen"],
    ],
    stays: [
      "oro", "indio", "calcio", "quinto elemento", "masa atómica", "precio del cobre hoy", "anillo de plata",
      "dónde está el oro", "hierro para niños", "símbolo del amor", "punto de fusión del queso", "la plata",
    ],
  },
  fr: {
    opens: [
      ["voir tableau periodique", "table"], ["combien d'électrons a le fer", "iron"],
      ["masse atomique du cuivre", "copper"], ["température de fusion de l'or", "gold"],
      ["tableau periodique avec noms et symboles", "table"], ["quel élément a le numéro atomique 79", "79"],
      ["symbole chimique de l'argent", "silver"],
      ["peux-tu me montrer le tableau périodique s'il te plaît", "table"],
      ["combien d'électrons a un atome de carbone", "carbon"],
      ["comment s'appelle l'élément de numéro atomique 47", "47"],
      ["où se trouve le fer dans le tableau périodique", "iron"], ["quel élément chimique est na", "na"],
      ["tableau périodique des éléments", "table"], ["tableau de Mendeleïev", "table"],
      ["numéro atomique de l'or", "gold"], ["point de fusion du fer", "iron"], ["numéro atomique 79", "79"],
      ["numéro atomique de Fe", "fe"], ["azote", "nitrogen"],
    ],
    stays: [
      "or", "fer", "argent", "symbole de l'argent", "la masse atomique", "prix du cuivre", "bague en argent",
      "où est l'or", "fer pour enfant", "symbole de l'amour", "point de fusion du fromage",
    ],
  },
  it: {
    opens: [
      ["vedere tavola periodica", "table"], ["quanti elettroni ha il ferro", "iron"],
      ["peso atomico del rame", "copper"], ["temperatura di fusione dell'oro", "gold"],
      ["tavola periodica con nomi e simboli", "table"], ["quale elemento ha numero atomico 79", "79"],
      ["simbolo chimico dell'argento", "silver"], ["mi puoi mostrare la tavola periodica per favore", "table"],
      ["quanti elettroni ha un atomo di carbonio", "carbon"],
      ["come si chiama l'elemento con numero atomico 47", "47"],
      ["dove si trova il ferro nella tavola periodica", "iron"], ["quale elemento chimico è na", "na"],
      ["tavola periodica", "table"], ["numero atomico dell'oro", "gold"], ["calcio elemento chimico", "calcium"],
      ["a che temperatura fonde il piombo", "lead"], ["ossigeno", "oxygen"],
    ],
    stays: [
      "oro", "calcio", "calcio mercato", "radio", "prezzo oro", "prezzo del rame", "anello d'argento",
      "dov'è l'oro", "ferro per bambini", "simbolo dell'amore", "punto di fusione del formaggio",
    ],
  },
  pt: {
    opens: [
      ["ver tabela periodica", "table"], ["quantos elétrons tem o ferro", "iron"],
      ["massa atômica do cobre", "copper"], ["temperatura de fusão do ouro", "gold"],
      ["tabela periodica com nomes e simbolos", "table"], ["qual elemento tem numero atomico 79", "79"],
      ["simbolo quimico da prata", "silver"], ["você pode me mostrar a tabela periódica por favor", "table"],
      ["quantos elétrons tem um átomo de carbono", "carbon"],
      ["como se chama o elemento com número atômico 47", "47"],
      ["onde fica o ferro na tabela periódica", "iron"], ["que elemento químico é na", "na"],
      ["tabela periódica completa", "table"], ["número atômico do ouro", "gold"],
      ["número atómico do ferro", "iron"], ["ponto de fusão do ferro", "iron"], ["oxigênio", "oxygen"],
      ["oxigénio", "oxygen"],
    ],
    stays: [
      "ouro", "rádio", "índio", "elemento surpresa", "preço do ouro", "preço do cobre", "anel de prata",
      "onde está o ouro", "ferro para crianças", "símbolo do amor", "ponto de fusão do queijo",
    ],
  },
  ru: {
    opens: [
      ["посмотреть таблицу менделеева", "table"], ["сколько электронов у железа", "iron"],
      ["атомная масса меди", "copper"], ["температура плавления золота", "gold"],
      ["таблица менделеева с названиями и символами", "table"], ["какой элемент имеет атомный номер 79", "79"],
      ["химический символ серебра", "silver"], ["можешь показать таблицу менделеева пожалуйста", "table"],
      ["сколько электронов в атоме углерода", "carbon"],
      ["как называется химический элемент с порядковым номером 47", "47"],
      ["где находится железо в таблице менделеева", "iron"], ["какой химический элемент обозначается na", "na"],
      ["таблица менделеева", "table"], ["атомный номер золота", "gold"],
      ["температура плавления железа", "iron"], ["температура плавления индия", "indium"],
      ["элемент 115", "115"], ["кислород", "oxygen"],
    ],
    stays: [
      "золото", "уран", "индия", "франция", "германия", "курс золота", "таблица умножения", "цена меди",
      "серебро украшения", "где золото", "железо для детей", "символ любви", "температура плавления сыра",
      "символ года",
    ],
  },
  uk: {
    opens: [
      ["подивитися таблицю менделєєва", "table"], ["скільки електронів у заліза", "iron"],
      ["атомна маса міді", "copper"], ["температура плавлення золота", "gold"],
      ["таблиця менделєєва з назвами і символами", "table"], ["який елемент має атомний номер 79", "79"],
      ["хімічний символ срібла", "silver"], ["можеш показати таблицю менделєєва будь ласка", "table"],
      ["скільки електронів в атомі вуглецю", "carbon"],
      ["як називається хімічний елемент з порядковим номером 47", "47"],
      ["де знаходиться залізо в таблиці менделєєва", "iron"], ["який хімічний елемент позначається na", "na"],
      ["таблиця менделєєва", "table"], ["атомний номер золота", "gold"],
      ["температура плавлення заліза", "iron"], ["кисень", "oxygen"],
    ],
    stays: [
      "золото", "залізо", "п'ятий елемент", "таблиця множення", "ціна міді", "срібло прикраси", "де золото",
      "залізо для дітей", "символ кохання", "температура плавлення сиру", "німеччина",
    ],
  },
  zh: {
    opens: [
      ["看元素周期表", "table"], ["铁有几个电子", "iron"], ["铜的原子量", "copper"], ["金的熔点是多少", "gold"],
      ["元素周期表带名称和符号", "table"], ["原子序数79是什么元素", "79"], ["银的元素符号", "silver"], ["请给我看一下元素周期表", "table"],
      ["碳原子有几个电子", "carbon"], ["原子序数是47的元素叫什么", "47"], ["钠的电子排布是什么", "sodium"], ["金的熔点是多少度", "gold"],
      ["元素周期表", "table"], ["元素週期表", "table"], ["金的原子序数", "gold"], ["鐵的熔點", "iron"], ["79号元素", "79"],
      ["金元素", "gold"], ["氧", "oxygen"],
    ],
    stays: [
      "金", "银", "铁路", "五行元素", "黄金价格", "铜价今天", "银行", "金在哪里", "铁锅", "爱的符号", "奶酪的熔点",
    ],
  },
};

const init = () => slot.init({
  template: "{{default_element}}",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});
const answer = async (query) => (await slot.execute(query, {})).html || "table";

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the table opens on the element that was asked`, async () => {
    await init();
    for (const [query, expected] of opens) {
      assert.equal(await slot.trigger(query), true, query);
      assert.equal(await answer(query), expected, query);
    }
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["gold", "iron", "gold price", "element 3d"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["periodic table", "oxygen"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "{{default_element}}" });
  assert.equal(await slot.trigger("periodic table"), true);
  assert.equal(await slot.trigger("periodensystem anschauen"), false);
});

test("every element has a name in every language, and no name belongs to two elements", async () => {
  await init();
  const plain = (name) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  for (const lang of Object.keys(SEARCHES)) {
    const { words } = JSON.parse(await readFile(new URL(`./phrases/${lang}.json`, import.meta.url), "utf8"));
    assert.equal(Object.keys(words.element).length, 118, lang);
    const owner = new Map();
    for (const [element, names] of [...Object.entries(words.element), ...Object.entries(words.elementof || {})]) {
      assert.ok(names.length, `${lang} ${element}`);
      for (const name of names) {
        assert.equal(owner.get(plain(name)) || element, element, `${lang} ${name}`);
        owner.set(plain(name), element);
      }
      assert.equal(slot.trigger(`element ${element}`), true, `${element} is a name the card knows`);
    }
    for (const [name, element] of Object.entries(LOOKALIKES[lang])) {
      assert.equal(await answer(`${name} ${ELEMENT[lang]}`), element, `${lang} ${name}`);
    }
  }
});
