import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8");
const template = await read("template.html");

// Pages shaped like the ones English Wiktionary serves: every language a spelling exists in.
const sense = (partOfSpeech, definition) => ({ partOfSpeech, definitions: [{ definition }] });
const formOf = (word, section) => `<span class="form-of-definition use-with-mention">inflection of <span class="form-of-definition-link"><i><a rel="mw:WikiLink" href="/wiki/${encodeURIComponent(word)}#${section}" title="${word}">${word}</a></i></span></span>`;
const PAGES = {
  gift: { en: [sense("Noun", "Something given to another voluntarily.")], da: [sense("Noun", "married")] },
  Gift: { de: [sense("Noun", "<a href=\"/wiki/poison\">poison</a>; toxin; venom")] },
  chat: { en: [sense("Verb", "To be engaged in informal conversation.")], fr: [sense("Noun", "cat (feline)")] },
  Entropie: { de: [sense("Noun", "entropy (German noun)")] },
  entropie: { fr: [sense("Noun", "entropy (French noun)")] },
  mutig: { de: [sense("Adjective", "courageous")] },
  schön: { de: [sense("Adjective", "beautiful, lovely")] },
  Fenster: { de: [sense("Noun", "window")] },
  Liebe: { de: [sense("Noun", "<a href=\"/wiki/love\">love</a>")] },
  procrastinar: { es: [sense("Verb", "to procrastinate (Spanish verb)")], pt: [sense("Verb", "to procrastinate (Portuguese verb)")] },
  efímero: { es: [sense("Adjective", "ephemeral")] },
  bonito: { es: [sense("Adjective", "pretty")], pt: [sense("Adjective", "beautiful")] },
  bonitas: { es: [sense("Adjective", formOf("bonito", "Spanish"))] },
  valiente: { es: [sense("Adjective", "brave")] },
  éphémère: { fr: [sense("Adjective", "lasting for a short time")] },
  courageux: { fr: [sense("Adjective", "brave, courageous")] },
  yacht: { fr: [sense("Noun", "yacht (vessel)")] },
  resilienza: { it: [sense("Noun", "resilience")] },
  // Without its accents a word may be a form of another one, and other pages list the spellings with them.
  felicita: { it: [sense("Verb", formOf("felicitare", "Italian"))] },
  felicitare: { it: [sense("Verb", "to congratulate")] },
  felicità: { it: [sense("Noun", "happiness")] },
  feliz: { es: [sense("Adjective", "happy (Spanish adjective)"), sense("Noun", "a third sense")], pt: [sense("Adjective", "happy (Portuguese adjective)")] },
  байдужий: { uk: [sense("Adjective", "indifferent")] },
  bello: { it: [sense("Adjective", "handsome")] },
  bruschetta: { it: [sense("Noun", "bread topped with garlic")] },
  lavoro: { it: [sense("Noun", "work, labour")] },
  saudade: { pt: [sense("Noun", "wistfulness; longing")] },
  corajoso: { pt: [sense("Adjective", "bold, brave")] },
  quinoa: { pt: [sense("Noun", "quinoa (the plant)")] },
  энтропия: { ru: [sense("Noun", "entropy (thermodynamics)")] },
  энтропии: { ru: [sense("Noun", formOf("энтропия", "Russian"))] },
  красивый: { ru: [sense("Adjective", "good-looking")] },
  добрый: { ru: [sense("Adjective", "kind-hearted")] },
  хлеб: { ru: [sense("Noun", "bread, a loaf"), sense("Noun", '<span class="Cyrl" lang="ru">бу́лка</span> <abbr>f</abbr>')] },
  емпатія: { uk: [sense("Noun", "empathy")] },
  гарний: { uk: [sense("Adjective", "good-looking, fine")] },
  одинадцять: { uk: [sense("Numeral", "eleven (11)")] },
  борщ: { uk: [sense("Noun", "borscht")] },
  緣分: { zh: [sense("Noun", "luck by which people are brought together")] },
  勇敢: { zh: [sense("Adjective", "brave; undaunted")] },
  尷尬: { zh: [sense("Adjective", "awkward; embarrassed")] },
  內卷: { zh: [sense("Verb", "to undergo involution")] },
  沙發: { zh: [sense("Noun", "sofa; couch")] },
};
// Words the other languages have too, or that Wiktionary lists there.
const SHARED = ["standard", "operational", "working", "legal", "online", "dictionary"];
for (const word of SHARED) PAGES[word] = { de: [sense("Adjective", `${word} (German adjective)`)], fr: [sense("Adjective", `${word} (French adjective)`)] };
PAGES.Resilienz = { de: [sense("Noun", "resilience (German noun)")] };
const ENGLISH = { ...Object.fromEntries(SHARED.map((word) => [word, `An English meaning of ${word}.`])), serendipity: "A fortunate accident.", happy: "Having a feeling of well-being.", schedule: "A written plan of events.", gift: "Something given to another voluntarily." };
const TRADITIONAL = { 缘分: "緣分", 尴尬: "尷尬", 沙发: "沙發", 内卷: "內卷" };
const SEE_ALSO = { felicita: ["Felicita", "felicità"] };
const LONELY = new Set(["mutig"]);
const SECTIONS = { en: "English", de: "German", es: "Spanish", fr: "French", it: "Italian", pt: "Portuguese", ru: "Russian", uk: "Ukrainian", zh: "Chinese" };

const terms = (kind, lang, ...words) => `<dd><span class="nyms ${kind}"><span class="defdate">${kind}s:</span> ${words.map((word) => `<span class="Latn" lang="${lang}"><a rel="mw:WikiLink" href="./${word}#${SECTIONS[lang]}" title="${word}">${word}</a></span>`).join(", ")}</span></dd>`;
function html(title) {
  if (TRADITIONAL[title]) {
    const to = TRADITIONAL[title];
    return `<h2 id="Chinese">Chinese</h2><table class="wikitable zh-see"><tr><td>For pronunciation and definitions of <b>${title}</b> – see <span class="Hant" lang="zh"><a rel="mw:WikiLink" href="./${to}#Chinese" title="${to}">${to}</a></span></td></tr></table>`;
  }
  const also = (SEE_ALSO[title] || []).map((other) => `<b class="Latn"><a href="./${other}" title="${other}">${other}</a></b>`);
  return (also.length ? `<div class="disambig-see-also" data-mw='{"a":"</div>"}'><i>See also:</i> ${also.join(", ")}</div>` : "") + Object.keys(PAGES[title] || {}).filter((lang) => SECTIONS[lang]).map((lang) => `<h2 data-mw='{"a":"<b>"}' id="${SECTIONS[lang]}">${SECTIONS[lang]}</h2>
    <h3 id="Etymology">Etymology</h3><p>Origin of ${title} in ${SECTIONS[lang]}.</p>
    <h3 id="Pronunciation">Pronunciation</h3>${lang === "zh"
      ? `<span class="form-of pinyin-t-form-of" lang="cmn"><span class="Latn" lang="cmn"><a href="./x#Mandarin">pīnyīn</a></span></span>`
      : `<span class="IPA">-rhyme</span><span class="IPA nowrap">/${lang}:${title}/</span>`}
    <h3 id="Noun">Noun</h3><dl>${LONELY.has(title) ? "" : terms("synonym", lang, `syn-${lang}`)}${terms("antonym", lang, `ant-${lang}`)}</dl>`).join("\n");
}

async function setup({ status = 0 } = {}) {
  const { slot } = await import(`./deprecated/index.ts?test=${crypto.randomUUID()}`);
  const requests = [];
  await slot.init({
    template, apiBase: "/api/plugin/dictionary", readFile: read,
    fetch: async (url) => {
      requests.push(decodeURIComponent(String(url)));
      if (status) return new Response("", { status });
      const [, kind, title] = decodeURIComponent(String(url)).match(/wiktionary\.org\/api\/rest_v1\/page\/(definition|html)\/(.*)$/) || [];
      if (kind === "definition" && PAGES[title]) return Response.json(PAGES[title]);
      if (kind === "html" && html(title)) return new Response(html(title));
      if (String(url).includes("list=search")) {
        const search = new URL(url).searchParams.get("srsearch");
        const plain = (word) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
        return Response.json({ query: { search: Object.keys(PAGES).filter((page) => plain(page) === plain(search)).map((page) => ({ title: page })) } });
      }
      const word = String(url).split("/").pop();
      const english = String(url).startsWith("https://api.dictionaryapi.dev/") && ENGLISH[word];
      if (english) return Response.json([{ word, phonetic: "/x/", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: english }] }] }]);
      return new Response("", { status: 404 });
    },
  });
  slot.configure({});
  return { slot, requests };
}

const wordOf = (card) => card.match(/class="dslot-word">([^<]*)</)?.[1];

// [search, the word on the card, something only the right entry says]
const OPENS = {
  de: [
    ["was bedeutet entropie", "Entropie", "German noun"],
    ["Definition Gift", "Gift", "poison; toxin; venom"],
    ["definition gift", "Gift", "poison; toxin; venom"],
    ["gegenteil von mutig", "mutig", ">ant-de<"],
    ["schön synonym", "schön", ">syn-de<"],
    ["woher kommt das wort fenster", "Fenster", "Origin of Fenster in German."],
    ["wie spricht man mutig aus", "mutig", "/de:mutig/"],
  ],
  es: [
    ["qué significa procrastinar", "procrastinar", "Spanish verb"],
    ["significado de efimero", "efímero", "ephemeral"],
    ["sinónimos de bonito", "bonito", ">syn-es<"],
    ["que significa bonitas", "bonito", "pretty"],
    ["lo contrario de valiente", "valiente", ">ant-es<"],
    ["cómo se pronuncia valiente", "valiente", "/es:valiente/"],
    ["de dónde viene la palabra efímero", "efímero", "Origin of efímero in Spanish."],
  ],
  fr: [
    ["que veut dire éphémère", "éphémère", "lasting for a short time"],
    ["définition chat", "chat", "cat (feline)"],
    ["chat définition", "chat", "cat (feline)"],
    ["définition de l'entropie", "entropie", "French noun"],
    ["contraire de courageux", "courageux", ">ant-fr<"],
    ["comment prononcer yacht", "yacht", "/fr:yacht/"],
    ["synonyme éphémère", "éphémère", ">syn-fr<"],
  ],
  it: [
    ["cosa significa resilienza", "resilienza", "resilience"],
    ["sinonimi di bello", "bello", ">syn-it<"],
    ["contrario di bello", "bello", ">ant-it<"],
    ["come si pronuncia bruschetta", "bruschetta", "/it:bruschetta/"],
    ["etimologia di lavoro", "lavoro", "Origin of lavoro in Italian."],
  ],
  pt: [
    ["o que significa saudade", "saudade", "wistfulness; longing"],
    ["significado de procrastinar", "procrastinar", "Portuguese verb"],
    ["antônimo de corajoso", "corajoso", ">ant-pt<"],
    ["sinónimos de bonito", "bonito", ">syn-pt<"],
    ["origem da palavra saudade", "saudade", "Origin of saudade in Portuguese."],
    ["como se pronuncia quinoa", "quinoa", "/pt:quinoa/"],
  ],
  ru: [
    ["что такое энтропия", "энтропия", "thermodynamics"],
    ["определение энтропии", "энтропия", "thermodynamics"],
    ["синонимы к слову красивый", "красивый", ">syn-ru<"],
    ["антоним добрый", "добрый", ">ant-ru<"],
    ["происхождение слова хлеб", "хлеб", "Origin of хлеб in Russian."],
    ["ударение в слове красивый", "красивый", "/ru:красивый/"],
  ],
  uk: [
    ["що означає слово емпатія", "емпатія", "empathy"],
    ["синоніми до слова гарний", "гарний", ">syn-uk<"],
    ["антонім гарний", "гарний", ">ant-uk<"],
    ["наголос у слові одинадцять", "одинадцять", "/uk:одинадцять/"],
    ["етимологія слова борщ", "борщ", "Origin of борщ in Ukrainian."],
  ],
  zh: [
    ["缘分是什么意思", "缘分", "luck by which people are brought together"],
    ["請問緣分是什麼意思", "緣分", "luck by which people are brought together"],
    ["勇敢的反义词", "勇敢", ">ant-zh<"],
    ["勇敢近义词", "勇敢", ">syn-zh<"],
    ["尴尬怎么读", "尴尬", "pīnyīn"],
    ["沙发的词源", "沙发", "Origin of 沙發 in Chinese."],
  ],
};

// Pointing at something, dreams, names, tools, and what Translate answers.
const STAYS = {
  de: ["was bedeutet das", "bedeutung name leon", "synonym wörterbuch", "was heißt schmetterling auf englisch", "was heißt because", "was ist los"],
  es: ["que significa esto", "que significa soñar con serpientes", "significado del nombre olivia", "que significa happy en español", "diccionario de sinonimos"],
  fr: ["que veut dire ça", "que veut dire happiness", "signification prénom léa", "dictionnaire des synonymes", "traduction chat anglais"],
  it: ["cosa significa questo", "cosa significa sognare serpenti", "sinonimi e contrari", "come si dice farfalla in inglese"],
  pt: ["o que significa isso", "o que significa sonhar com cobra", "significado do nome miguel", "dicionário de sinônimos"],
  ru: ["что это значит", "значение имени олег", "что значит serendipity", "словарь синонимов", "перевод слова serendipity"],
  uk: ["що це означає", "значення імені олег", "словник синонімів", "переклад слова serendipity"],
  zh: ["这是什么意思", "梦见蛇是什么意思", "serendipity是什么意思", "苹果用英语怎么读", "近义词词典"],
};

for (const [lang, searches] of Object.entries(OPENS)) {
  test(`${lang}: questions about a word show that language's entry`, async () => {
    const { slot } = await setup();
    for (const [query, word, text] of searches) {
      assert.equal(slot.trigger(query), true, query);
      const { html: card } = await slot.execute(query, { locale: lang });
      assert.equal(wordOf(card), word, query);
      assert.ok(card.includes(text), `${query}: ${card}`);
      assert.match(card, new RegExp(`#${SECTIONS[lang]}"`), query);
      assert.doesNotMatch(card, /powerthesaurus/i, query);
      assert.doesNotMatch(card, /\{\{(?! ?t:)/, query);
    }
  });
  test(`${lang}: other searches stay away`, async () => {
    const { slot } = await setup();
    for (const query of STAYS[lang]) assert.equal(slot.trigger(query), false, query);
  });
}

test("a synonym listed among the meanings is no meaning", async () => {
  const { slot } = await setup();
  const card = (await slot.execute("значение слова хлеб", { locale: "ru" })).html;
  assert.match(card, /bread, a loaf/);
  assert.doesNotMatch(card, /бу́лка/);
});

test("a word written alike in two languages follows the page's language, then the other one", async () => {
  const { slot } = await setup();
  const show = async (query, locale) => (await slot.execute(query, { locale })).html;
  assert.match(await show("definition gift", "en"), /Something given to another/);
  assert.match(await show("definition gift", "de-DE"), /poison; toxin; venom/);
  assert.match(await show("definition entropie", "en"), /entropy \(/);
  assert.match(await show("qué significa procrastinar", "es"), /Spanish verb/);
  assert.match(await show("que significa procrastinar", "pt"), /Portuguese verb/);
});

test("the language is named in the page's own language", async () => {
  const { slot } = await setup();
  assert.match((await slot.execute("was bedeutet entropie", { locale: "de" })).html, /dslot-kicker">[^<]* · Deutsch</);
  assert.match((await slot.execute("was bedeutet entropie", { locale: "en" })).html, /dslot-kicker">[^<]* · German</);
  assert.match((await slot.execute("define serendipity", { locale: "en" })).html, /dslot-kicker">\{\{ t:plugin-define-slot\.dictionary \}\}</);
});

test("an English word people ask about in another language is shown as English", async () => {
  const { slot } = await setup();
  const { html: card } = await slot.execute("was bedeutet serendipity", { locale: "de" });
  assert.equal(wordOf(card), "serendipity");
  assert.match(card, /A fortunate accident\./);
  assert.match(card, / · Englisch</);
});

test("an English word spelled the same never answers for a word that couldn't be looked up", async () => {
  const { slot, requests } = await setup({ status: 503 });
  assert.equal((await slot.execute("was bedeutet gift", { locale: "de" })).html, "");
  assert.ok(requests.every((url) => url.startsWith("https://en.wiktionary.org/")), requests.join("\n"));
  // Nor the other way round: on an English page "definition gift" asks for the English word.
  assert.doesNotMatch((await slot.execute("definition gift", { locale: "en" })).html, /German/);
});

test("no card for a word nobody has, or for a question about the thing itself", async () => {
  const { slot } = await setup();
  assert.equal((await slot.execute("was bedeutet xqzwort", { locale: "de" })).html, "");
  assert.equal((await slot.execute("was ist liebe", { locale: "de" })).html, "");
  assert.match((await slot.execute("was bedeutet liebe", { locale: "de" })).html, /love/);
});

test("related words repeat the question they came from", async () => {
  const { slot } = await setup();
  const { html: card } = await slot.execute("gegenteil von mutig", { locale: "de" });
  assert.match(card, /data-dslot-search="gegenteil von ant-de"/);
  assert.match(await read("card.js"), /dslotSearch \|\| `define \$\{word\}`/);
});

test("Translate and the dictionary never answer the same question", async () => {
  const { slot: translate } = await import("../translate-slot/index.js").catch(() => ({}));
  if (!translate) return;
  const folder = new URL("../translate-slot/", import.meta.url);
  await translate.init({ template: "", readFile: (file) => readFile(new URL(file, folder), "utf8"), fetch: async () => new Response("", { status: 503 }), apiBase: "/x", routeUrl: (path) => path });
  const { slot } = await setup();
  const words = ["serendipity", "happiness", "love", "because", "thoughtful", "friend", "merci", "gracias", "danke", "ciao", "schmetterling", "amour", "дружба", "любовь", "spasibo", "爱", "свято"];
  const questions = [
    ["was bedeutet ", ""], ["was heißt ", ""], ["", " bedeutung"], ["qué significa ", ""], ["significado de ", ""], ["", " significado"],
    ["que veut dire ", ""], ["signification de ", ""], ["cosa significa ", ""], ["", " significato"], ["o que significa ", ""],
    ["что значит ", ""], ["значение слова ", ""], ["что такое ", ""], ["що означає ", ""], ["що таке ", ""], ["", "是什么意思"], ["", "的意思"],
    ["définition ", ""], ["synonym ", ""], ["sinónimo de ", ""], ["синоним ", ""],
  ];
  const both = questions.flatMap(([before, after]) => words.map((word) => before + word + after))
    .filter((query) => slot.trigger(query) && translate.trigger(query));
  assert.deepEqual(both, []);
});

// Spoken and longer ways to ask, and words before or after the question.
const WORDY = {
  de: [["gibt es ein synonym für schön", "schön", ">syn-de<"], ["wat bedeutet entropie", "Entropie", "German noun"], ["wie sagt man mutig richtig", "mutig", "/de:mutig/"]],
  es: [["cómo se dice bonito de otra forma", "bonito", ">syn-es<"], ["cuáles son sinónimos de feliz", "feliz", ">syn-es<"], ["dame un sinónimo de valiente", "valiente", ">syn-es<"]],
  fr: [["c'est quoi un synonyme de éphémère", "éphémère", ">syn-fr<"], ["sa veut dire quoi éphémère", "éphémère", "lasting for a short time"]],
  it: [["un altro modo per dire bello", "bello", ">syn-it<"], ["come si legge bruschetta", "bruschetta", "/it:bruschetta/"], ["felicita significato", "felicità", "happiness"], ["sinonimo di felicita", "felicità", ">syn-it<"]],
  pt: [["me dá um sinônimo de bonito", "bonito", ">syn-pt<"], ["oque significa saudade", "saudade", "wistfulness; longing"]],
  ru: [["какие есть синонимы к слову красивый", "красивый", ">syn-ru<"], ["чем можно заменить слово добрый", "добрый", ">syn-ru<"], ["шо такое энтропия", "энтропия", "thermodynamics"], ["что означает энтропия простыми словами", "энтропия", "thermodynamics"]],
  uk: [["шо значить байдужий", "байдужий", "indifferent"], ["шо таке емпатія", "емпатія", "empathy"], ["яким словом замінити гарний", "гарний", ">syn-uk<"]],
  zh: [["啥叫内卷", "内卷", "to undergo involution"], ["内卷到底是什么意思", "内卷", "to undergo involution"], ["同义词 勇敢", "勇敢", ">syn-zh<"], ["怎么读 尴尬", "尴尬", "pīnyīn"], ["勇敢的反义词是啥", "勇敢", ">ant-zh<"]],
};
for (const [lang, searches] of Object.entries(WORDY)) {
  test(`${lang}: spoken and longer questions show the same entries`, async () => {
    const { slot } = await setup();
    for (const [query, word, text] of searches) {
      assert.equal(slot.trigger(query), true, query);
      const { html: card } = await slot.execute(query, { locale: lang });
      assert.equal(wordOf(card), word, query);
      assert.ok(card.includes(text), `${query}: ${card}`);
    }
  });
}

test("the language of the question comes before the page's", async () => {
  const { slot } = await setup();
  const show = async (query, locale) => (await slot.execute(query, { locale })).html;
  assert.match(await show("sinônimo de feliz", "es"), /Portuguese adjective/);
  assert.match(await show("sinônimo de feliz", "en"), /Portuguese adjective/);
  assert.match(await show("cuál es el sinónimo de feliz", "pt"), /Spanish adjective/);
  assert.match(await show("sinonimo de feliz", "pt"), /Portuguese adjective/);
});

test("a word without synonyms shows its meaning", async () => {
  const { slot } = await setup();
  const { html: card } = await slot.execute("synonym mutig", { locale: "de" });
  assert.match(card, /courageous/);
  assert.doesNotMatch(card, />syn-/);
});

test("an English word in a question with other letters is shown as English", async () => {
  const { slot, requests } = await setup();
  for (const [query, lang, word] of [["синоним к слову happy", "ru", "happy"], ["синонім до слова happy", "uk", "happy"], ["happy的同义词", "zh", "happy"], ["schedule怎么读", "zh", "schedule"], ["как читается слово schedule", "ru", "schedule"]]) {
    assert.equal(wordOf((await slot.execute(query, { locale: lang })).html), word, query);
  }
  assert.ok(requests.every((url) => !url.includes("en.wiktionary.org")), requests.join("\n"));
  // Translate takes these.
  for (const query of ["как произносится schedule", "як вимовляється schedule", "как по другому сказать happy"]) assert.equal(slot.trigger(query), false, query);
});

test("cooking, studying and asking back are no questions about a word", async () => {
  const { slot } = await setup();
  for (const query of ["чем заменить масло", "чим замінити яйця", "怎么读书", "怎么读懂女人", "什么意思啊", "拼音输入法", "che sinonimi", "come si legge il contatore"]) assert.equal(slot.trigger(query), false, query);
});

test("an English phrase the English parser declines isn't taken for another language", async () => {
  const { slot } = await setup();
  const show = async (query, locale) => (await slot.execute(query, { locale })).html;
  const phrases = ["standard definition", "operational definition", "working definition"];
  for (const word of ["standard", "legal", "working", "online", "dictionary"]) {
    for (const ask of ["definition", "definitions", "synonym", "synonyms", "antonyms", "etymology", "pronunciation", "origin", "meaning"]) phrases.push(`${word} ${ask}`, `${ask} ${word}`);
  }
  for (const query of phrases) {
    if (!slot.trigger(query)) continue;
    // "definition standard" is one the English parser takes.
    const { html: card } = await slot.execute(query, { locale: "en" });
    assert.doesNotMatch(card, /German|French/, query);
  }
  for (const query of ["standard definition", "operational definition", "working definition"]) assert.equal(await show(query, "en"), "", query);
  assert.match(await show("serendipity definition", "en"), /A fortunate accident/);
  assert.match(await show("resilienz definition", "en"), /German noun/);
  // An accent or the page's own language says otherwise.
  assert.match(await show("définition standard", "en"), /French/);
  assert.match(await show("standard definition", "de"), /German/);
});
