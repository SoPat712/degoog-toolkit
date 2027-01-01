import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import { slot } from "./index.js";
import { compilePhrases, fold, PHRASE_LANGUAGES } from "./phrases.ts";

const readPluginFile = (name) => readFile(new URL(name, import.meta.url), "utf8");

// Answers like the real service: `replies` maps "source>target text" to a translation, anything else gets "XX".
let requests = [];
let replies = {};
let detected = "en";
function googleFetch(url) {
  const { searchParams } = new URL(url);
  const [text, source, target] = ["q", "sl", "tl"].map((key) => searchParams.get(key));
  requests.push({ text, source, target });
  const reply = replies[`${source}>${target} ${text}`] || "XX";
  return Promise.resolve(Response.json([[[reply, text, null, null]], null, source === "auto" ? detected : source]));
}

await slot.init({ template: "{{translated_text}}", readFile: readPluginFile, fetch: googleFetch });
slot.configure({});

async function ask(query, answers = {}, detectedSource = "en") {
  requests = [];
  detected = detectedSource;
  replies = answers;
  const { html } = await slot.execute(query, {});
  return { html, requests };
}

// [search, words to translate, language to translate into]
const OPENS = {
  de: [
    ["wie sagt man regenschirm auf spanisch", "regenschirm", "es"],
    ["wie heissen zwiebeln auf spanisch", "zwiebeln", "es"],
    ["übersetze guten morgen ins polnische", "guten morgen", "pl"],
    ["ich hab dich lieb auf koreanisch", "ich hab dich lieb", "ko"],
    ["auf deutsch bitte: the meeting has been postponed", "the meeting has been postponed", "de"],
    ["kuehlschrank auf englisch", "kuehlschrank", "en"],
    ["was heisst c'est la vie", "c'est la vie", "de"],
    ["wie sage ich meinem vermieter auf englisch die heizung ist kaputt", "die heizung ist kaputt", "en"],
  ],
  es: [
    ["cómo se dice mariposa en alemán", "mariposa", "de"],
    ["gracias en coreano", "gracias", "ko"],
    ["traducir al chino tengo alergia a los cacahuetes", "tengo alergia a los cacahuetes", "zh-CN"],
    ["que quiere decir break a leg", "break a leg", "es"],
    ["pasame al ingles: el niño tiene fiebre desde ayer", "el niño tiene fiebre desde ayer", "en"],
    ["como le digo a un cliente su pedido ya salio en ingles", "su pedido ya salio", "en"],
    ["dolor de muelas en ingles para decirselo al dentista", "dolor de muelas", "en"],
  ],
  fr: [
    ["comment dit-on parapluie en espagnol", "parapluie", "es"],
    ["comment tu dis meuf en anglais", "meuf", "en"],
    ["en italien comment dire je suis allergique aux noix", "je suis allergique aux noix", "it"],
    ["ça veut dire quoi spill the tea en francais", "spill the tea", "fr"],
    ["nappe se traduit comment en allemand", "nappe", "de"],
    ["mot pour cerise en japonais", "cerise", "ja"],
    ["traduction de привет", "привет", "fr"],
    ["le texte suivant en néerlandais : nous arriverons vers 16h", "nous arriverons vers 16h", "nl"],
  ],
  it: [
    ["come si dice scoiattolo in inglese", "scoiattolo", "en"],
    ["buona notte in polacco", "buona notte", "pl"],
    ["posso pagare con la carta in greco", "posso pagare con la carta", "el"],
    ["what time is it traduzione", "what time is it", "it"],
    ["tradurre in inglese vorrei prenotare un tavolo per due", "vorrei prenotare un tavolo per due", "en"],
    ["ombrello si dice come in inglese", "ombrello", "en"],
  ],
  pt: [
    ["como se diz guarda-chuva em francês", "guarda-chuva", "fr"],
    ["olá tudo bem em chinês", "olá tudo bem", "zh-CN"],
    ["colher como se chama em alemão", "colher", "de"],
    ["do inglês para o português it was meant to be", "it was meant to be", "pt"],
    ["em espanhol como ficaria estamos quase chegando", "estamos quase chegando", "es"],
    ["que diz esta placa 禁止吸烟", "禁止吸烟", "pt"],
  ],
  ru: [
    ["как будет зонт по-испански", "зонт", "es"],
    ["как сказать врачу на немецком у меня болит горло", "у меня болит горло", "de"],
    ["одеяло на англ", "одеяло", "en"],
    ["break a leg перевод идиомы", "break a leg", "ru"],
    ["谢谢 перевод с китайского", "谢谢", "ru"],
    ["до свидания по эстонски как будет", "до свидания", "et"],
    ["переведи на английский мне нужен врач", "мне нужен врач", "en"],
  ],
  uk: [
    ["як буде парасолька англійською", "парасолька", "en"],
    ["смачного польською", "смачного", "pl"],
    ["як сказати касиру польською мені без пакета", "мені без пакета", "pl"],
    ["see you later переклад", "see you later", "uk"],
    ["цибуля польською як", "цибуля", "pl"],
    ["як на івриті дякую", "дякую", "he"],
  ],
  zh: [
    ["雨伞用英语怎么说", "雨伞", "en"],
    ["辛苦了 日语怎么讲", "辛苦了", "ja"],
    ["翻译下这句话 I'm running late, start without me", "I'm running late, start without me", "zh-CN"],
    ["ありがとう是什么意思", "ありがとう", "zh-CN"],
    ["日文「お疲れ様でした」的中文", "お疲れ様でした", "zh-CN"],
    ["冰箱的英语单词", "冰箱", "en"],
  ],
  en: [
    ["spanish word for beautiful", "beautiful", "es"],
    ["dog in spanish translation", "dog", "es"],
  ],
};

// Searches that ask for a translator without giving any words: [search, from, to]
const TRANSLATORS = [
  ["traducteur anglais français", "en", "fr"],
  ["traductor de coreano a español", "ko", "es"],
  ["traduzione automatica tedesco italiano", "de", "it"],
  ["tradutor ingles portugues", "en", "pt"],
  ["übersetzer deutsch englisch", "de", "en"],
  ["переводчик с английского на русский", "en", "ru"],
  ["перекладач з польської на українську", "pl", "uk"],
  ["中英翻译", "zh-CN", "en"],
  ["google translate english to hindi", "en", "hi"],
];

const STAYS = {
  de: ["bewerbung auf englisch schreiben vorlage", "hörbuch englisch anfänger kostenlos", "genitiv oder dativ nach wegen",
    "kettenblatt 42 ritzel 11 übersetzung", "englische woche fußball bedeutung", "filme auf spanisch"],
  es: ["despacito letra", "como aprender japones desde cero", "trabajo de traductor desde casa", "ensaladilla rusa receta",
    "significado de efimero", "significado de la palabra resiliencia", "significado de la vida", "peliculas en ingles con subtitulos"],
  fr: ["films en espagnol", "cours d'anglais en ligne", "combien gagne un traducteur", "tarif traduction au mot",
    "que signifie voyant orange moteur", "synonyme de traduire", "siri parle anglais comment le remettre en français"],
  it: ["bibbia traduzione cei 2008", "cambiare lingua netflix in italiano", "significato di resilienza",
    "pasta e fagioli pentola a pressione", "analisi grammaticale della frase"],
  pt: ["legendas em portugues interstellar", "sonhar com cobra o que significa", "batata inglesa calorias",
    "o que significa sirene de tres toques", "encontros e desencontros lost in translation"],
  ru: ["фильмы на английском с субтитрами", "как перевести деньги из казахстана в россию", "бюро переводов цены",
    "резюме на английском пример", "перевести текст в верхний регистр excel"],
  uk: ["переказ грошей з польщі в україну", "нотаріальний переклад документів ціна", "казки українською аудіо",
    "скільки відмінків у польській мові", "скільки коштує переклад диплома на німецьку"],
  zh: ["手机语言改成英文怎么设置", "西班牙火腿怎么吃", "科大讯飞翻译机 价格", "小王子哪个译本好", "英文新闻网站"],
  en: ["movies in english", "lost in translation", "who is in it"],
};

for (const [lang, cases] of Object.entries(OPENS)) {
  test(`${lang}: finds the words to translate and the language`, async () => {
    for (const [query, text, target] of cases) {
      assert.equal(slot.trigger(query), true, query);
      const [first] = (await ask(query)).requests;
      assert.deepEqual([first?.text, first?.target], [text, target], query);
    }
  });
}

for (const [lang, queries] of Object.entries(STAYS)) {
  test(`${lang}: leaves other searches alone`, () => {
    for (const query of queries) assert.equal(slot.trigger(query), false, query);
  });
}

test("a search for a translator opens an empty card in the right direction", async () => {
  const selected = (html, list) => html.split(`[${list}]`)[1].match(/value="([^"]+)" selected/)?.[1];
  await slot.init({ template: "[from]{{source_options}}[to]{{target_options}}", readFile: readPluginFile, fetch: googleFetch });
  for (const [query, from, to] of TRANSLATORS) {
    assert.equal(slot.trigger(query), true, query);
    const { html, requests: sent } = await ask(query);
    assert.equal(sent.length, 0, query);
    assert.deepEqual([selected(html, "from"), selected(html, "to")], [from, to], query);
  }
  await slot.init({ template: "{{translated_text}}", readFile: readPluginFile, fetch: googleFetch });
});

test("a short word is read in the language of the search", async () => {
  const bread = await ask("pain en espagnol", { "fr>es pain": "pan", "auto>es pain": "dolor" });
  assert.match(bread.html, /pan/);
  assert.equal(bread.requests.length, 1);
  const hello = await ask("hello en espagnol", { "auto>es hello": "hola" });
  assert.deepEqual(hello.requests[0], { text: "hello", source: "auto", target: "es" });
});

test("words already in the searcher's language go to the other language", async () => {
  const { html } = await ask("traduis bonjour", { "auto>fr bonjour": "bonjour", "fr>en bonjour": "Good morning" });
  assert.match(html, /Good morning/);
  const meaning = await ask("que veut dire en anglais below", { "auto>en below": "below", "auto>fr below": "ci-dessous" });
  assert.match(meaning.html, /ci-dessous/);
  const latin = await ask("latein übersetzung veni vidi vici", { "de>la veni vidi vici": "veni vidi vici", "auto>la veni vidi vici": "veni vidi vici", "auto>de veni vidi vici": "Ich kam, sah und siegte" });
  assert.match(latin.html, /Ich kam, sah und siegte/);
  const same = await ask("table en anglais", { "fr>en table": "table", "auto>en table": "table", "auto>fr table": "tableau" });
  assert.doesNotMatch(same.html, /tableau/);
});

test("a phrase that two languages share leaves the choice to the detected language", async () => {
  const answers = { "auto>en ковдра": "blanket", "ru>en ковдра": "carpets", "uk>en ковдра": "blanket" };
  assert.match((await ask("ковдра на англ", answers, "uk")).html, /blanket/);
  // Only Russian spells it "английском", so the word is Russian.
  assert.match((await ask("час на английском", { "auto>en час": "time", "ru>en час": "hour" }, "uk")).html, /hour/);
});

test("every language has a file, and a broken one only takes itself out", async (context) => {
  const names = (await readdir(new URL("phrases/", import.meta.url))).map((name) => name.replace(".json", "")).sort();
  assert.deepEqual(names, [...PHRASE_LANGUAGES].sort());

  const warn = context.mock.method(console, "warn", () => {});
  const breakOne = (lang, content) => (name) => (name === `phrases/${lang}.json` ? Promise.resolve(content) : readPluginFile(name));
  for (const content of ["{ not json", '{ "clear": ["{nosuchgroup} {text}"] }', '{ "groups": { "a": ["{b}"], "b": ["{a}"] }, "clear": ["{a} {text}"] }']) {
    await slot.init({ template: "", readFile: breakOne("fr", content), fetch: googleFetch });
    assert.equal(slot.trigger("comment dit-on parapluie en espagnol"), false);
    assert.equal(slot.trigger("wie sagt man regenschirm auf spanisch"), true);
    assert.equal(slot.trigger("translate good morning to french"), true);
  }
  assert.equal(warn.mock.callCount(), 3);
  assert.match(warn.mock.calls[0].arguments[0], /phrases\/fr\.json was skipped/);
  await slot.init({ template: "{{translated_text}}", readFile: readPluginFile, fetch: googleFetch });
});

test("folding keeps track of where each letter was", () => {
  const { text, at } = fold("  ¿Cómo — ESTÁS?");
  assert.equal(text, "como estas");
  assert.equal("  ¿Cómo — ESTÁS?".slice(at[5], at[9] + 1), "ESTÁS");
});

test("a phrase file can be read with nothing but language codes", () => {
  const phrases = compilePhrases({ fr: { clear: ["dis {text} en {language}"] } }, { codes: ["es"] });
  assert.equal(phrases.readers.length, 1);
});

test("long and repetitive searches stay fast", () => {
  const started = performance.now();
  for (const query of ["comment dire en ".repeat(40), "как сказать на ".repeat(40), "如何用英语".repeat(100), "a ".repeat(400)]) slot.trigger(query);
  assert.ok(performance.now() - started < 1500);
});
