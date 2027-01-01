import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { nameCandidates } from "./nominative.ts";

const work = (id, title, author, editions, translated = [], names = []) => ({
  key: `/works/OL${id}W`, title, author_name: [author], edition_count: editions, author_alternative_name: names,
  editions: { docs: translated.map((name) => ({ title: name })) },
});
const CATALOG = [
  work(1, "Der Proceß", "Franz Kafka", 784, ["Der Prozess"]),
  work(2, "Der Prozess Jesu", "Josef Blinzler", 7),
  work(3, "Die Verwandlung", "Franz Kafka", 300),
  work(4, "Harry Potter and the Philosopher's Stone", "J. K. Rowling", 900, ["Harry Potter und der Stein der Weisen", "Гаррі Поттер і філософський камінь", "Harry Potter à l'école des sorciers"]),
  work(5, "Cien años de soledad", "Gabriel García Márquez", 300),
  work(6, "La casa de los espíritus", "Isabel Allende", 117),
  work(7, "The Jungle Book", "Rudyard Kipling", 543, ["El Libro de La Selva", "Le Livre de La Jungle / The Jungle Book", "The Jungle Book / Книга Джунглей"]),
  work(8, "La Selva", "José Eustasio", 40),
  work(9, "L’étranger", "Albert Camus", 472),
  work(10, "\"L' Étranger,\" Camus", "Pierre Louis Rey", 1),
  work(11, "Les Misérables", "Victor Hugo", 800),
  work(12, "Il nome della rosa", "Umberto Eco", 151),
  work(13, "Le petit prince", "Antoine de Saint-Exupéry", 701, ["Il Piccolo Principe", "O Pequeno Príncipe", "Der Kleine Prinz"]),
  work(14, "Dom Casmurro", "Machado de Assis", 120),
  work(15, "Livro do Desassossego", "Fernando Pessoa", 85),
  work(16, "A Hora da Estrela", "Clarice Lispector", 60),
  work(17, "Мастер и Маргарита", "Михаил Булгаков", 200),
  work(18, "Преступление и наказание", "Фёдор Достоевский", 1181),
  work(19, "Русское население", "Омский государственный университет им. Ф.М. Достоевского", 1),
  work(20, "It", "Stephen King", 150, [], ["Стивен Кинг", "Стівен Кінг"]),
  work(21, "Тигролови", "Іван Багряний", 26),
  work(22, "Маруся Чурай", "Ліна Костенко", 3),
  work(23, "Зів'яле листя", "Іван Франко", 9),
  work(24, "三体", "刘慈欣", 46),
  work(25, "ノルウェイの森", "村上春樹", 57, [], ["村上春树", "村上, 春树"]),
  work(26, "Law, Liberty and the Constitution", "Harry Potter", 4),
  work(27, "A Gentleman in Moscow", "Amor Towles", 28),
  work(28, "Libro de recetas", "Casa Cocina", 1),
  work(29, "Bésame mucho", "Carlos González", 4),
  work(30, "And Then There Were None", "Agatha Christie", 400),
  work(31, "Murder on the Orient Express", "Agatha Christie", 350, [], ["Агата Кристи", "阿加莎·克里斯蒂"]),
  work(32, "活着", "余华", 1),
  work(33, "1984", "George Orwell", 742),
  work(34, "1984", "Fido Nesti", 7),
  work(35, "O Alquimista", "Paulo Coelho", 141),
  work(36, "Der Räuber Hotzenplotz", "Otfried Preußler", 4),
  work(37, "Memorial do Convento", "José Saramago", 10), work(38, "Memorial do convento", "José Saramago", 2),
  work(39, "Amor de verão", "Ana Lima", 2), work(40, "Amor de verão", "Rui Costa", 2),
  work(41, "La sombra del viento", "Carlos Ruiz Zafón", 120),
  work(42, "To Kill a Mockingbird", "Harper Lee", 214, ["Убить пересмешника"]),
];

const fold = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’"]/g, " ").match(/[\p{L}\p{N}]+/gu) || [];
const has = (texts, wanted) => { const all = texts.flatMap(fold); return fold(wanted).every((word) => all.some((one) => one === word || (/\p{Script=Han}/u.test(word) && one.includes(word)))); };

async function setup({ status = 0 } = {}) {
  const { slot } = await import(`./deprecated/index.ts?test=${crypto.randomUUID()}`);
  const requests = [];
  await slot.init({
    readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
    fetch: async (address) => {
      const url = new URL(address);
      if (!url.pathname.endsWith("/search.json")) return Response.json({});
      requests.push(Object.fromEntries(url.searchParams));
      if (status) return new Response("", { status });
      const [title, author, q] = ["title", "author", "q"].map((key) => url.searchParams.get(key));
      const titles = (doc) => [doc.title, ...doc.editions.docs.map((edition) => edition.title)];
      const commands = [...String(q).matchAll(/title:"([^"]+)"(?: AND author:"([^"]+)")?/g)];
      if (commands.length) return Response.json({ docs: CATALOG.filter((doc) => commands.some(([, name, by]) => titles(doc).some((one) => has([one], name)) && (!by || has([...doc.author_name, ...doc.author_alternative_name], by)))) });
      return Response.json({ docs: CATALOG.filter((doc) => title ? has([doc.title], title)
        : author ? has([...doc.author_name, ...doc.author_alternative_name], author)
        : has([doc.title, ...doc.editions.docs.map((edition) => edition.title), ...doc.author_name], q) ||
          has([doc.title, ...doc.editions.docs.map((edition) => edition.title), ...doc.author_name], q.replace(/\b(?:von|de)\b/g, " "))) });
    },
  });
  const show = async (query, locale, results = []) => {
    assert.equal(slot.trigger(query), true, query);
    const { html } = await slot.execute(query, { results, locale });
    return html.match(/<h2>([^<]*)<\/h2>/)?.[1].replace(/&#39;/g, "'") || "";
  };
  return { slot, show, requests };
}

// The heading is a book's title as it was asked for, or the author's name.
const OPENS = {
  de: [
    ["buch der prozess", "Der Prozess"], ["das buch der prozess von kafka", "Der Prozess"], ["roman der prozess", "Der Prozess"],
    ["harry potter und der stein der weisen buch", "Harry Potter und der Stein der Weisen"], ["harry potter buch", "Harry Potter and the Philosopher's Stone"],
    ["der kleine prinz buch", "Der Kleine Prinz"], ["bücher von franz kafka", "Franz Kafka"], ["welche bücher hat stephen king geschrieben", "Stephen King"],
  ],
  es: [
    ["libro cien años de soledad", "Cien años de soledad"], ["el libro cien anos de soledad de gabriel garcia marquez", "Cien años de soledad"],
    ["el libro de la selva", "El Libro de La Selva"], ["libros de isabel allende", "Isabel Allende"], ["qué libros escribió garcía márquez", "Gabriel García Márquez"],
  ],
  fr: [
    ["livre l'étranger", "L’étranger"], ["livre l'étranger camus", "L’étranger"], ["le livre de la jungle", "Le Livre de La Jungle"],
    ["livres de victor hugo", "Victor Hugo"], ["roman les misérables", "Les Misérables"],
  ],
  it: [
    ["libro il nome della rosa", "Il nome della rosa"], ["il nome della rosa libro", "Il nome della rosa"],
    ["libro il piccolo principe", "Il Piccolo Principe"], ["libri di umberto eco", "Umberto Eco"],
  ],
  pt: [
    ["livro dom casmurro", "Dom Casmurro"], ["o livro dom casmurro de machado de assis", "Dom Casmurro"],
    ["livro do desassossego", "Livro do Desassossego"], ["livros da clarice lispector", "Clarice Lispector"], ["livro o pequeno principe", "O Pequeno Príncipe"],
  ],
  ru: [
    ["книга мастер и маргарита", "Мастер и Маргарита"], ["мастер и маргарита книга", "Мастер и Маргарита"], ["книга джунглей", "Книга Джунглей"],
    ["книги достоевского", "Фёдор Достоевский"], ["книги стивена кинга", "Stephen King"], ["книга булгакова", "Михаил Булгаков"],
  ],
  uk: [
    ["книга тигролови", "Тигролови"], ["книга гаррі поттер і філософський камінь", "Гаррі Поттер і філософський камінь"],
    ["книги ліни костенко", "Ліна Костенко"], ["твори івана франка", "Іван Франко"], ["книги стівена кінга", "Stephen King"],
  ],
  zh: [["三体 小说", "三体"], ["小说三体", "三体"], ["三体这本书", "三体"], ["刘慈欣的书", "刘慈欣"], ["村上春树的小说", "村上春樹"], ["刘慈欣小说", "刘慈欣"]],
};
// Questions about a book, other words for one, and the author before or after the title.
const WORDY = {
  de: [["worum geht es in dem buch der prozess", "Der Prozess"], ["wer hat das buch der prozess geschrieben", "Der Prozess"], ["wer schrieb der prozess", "Der Prozess"], ["ich möchte das buch der prozess lesen", "Der Prozess"], ["erzählung die verwandlung", "Die Verwandlung"], ["buch von kafka der prozess", "Der Prozess"], ["kafka buch der prozess", "Der Prozess"], ["der prozess buch von franz kafka", "Der Prozess"]],
  es: [["de qué trata el libro cien años de soledad", "Cien años de soledad"], ["quién escribió cien años de soledad", "Cien años de soledad"], ["me recomiendas el libro cien años de soledad", "Cien años de soledad"], ["ese libro cien años de soledad", "Cien años de soledad"], ["la novela cien años de soledad", "Cien años de soledad"], ["libro de garcía márquez cien años de soledad", "Cien años de soledad"]],
  fr: [["de quoi parle le livre l'étranger", "L’étranger"], ["qui a écrit l'étranger", "L’étranger"], ["je veux lire le livre l'étranger", "L’étranger"], ["tu me conseilles le livre l'étranger", "L’étranger"], ["livre de camus l'étranger", "L’étranger"]],
  it: [["di cosa parla il libro il nome della rosa", "Il nome della rosa"], ["chi ha scritto il nome della rosa", "Il nome della rosa"], ["quel libro il nome della rosa", "Il nome della rosa"], ["libro di umberto eco il nome della rosa", "Il nome della rosa"]],
  pt: [["sobre o que é o livro dom casmurro", "Dom Casmurro"], ["quem escreveu dom casmurro", "Dom Casmurro"], ["romance dom casmurro", "Dom Casmurro"], ["livro de machado de assis dom casmurro", "Dom Casmurro"], ["quero ler o livro dom casmurro", "Dom Casmurro"]],
  ru: [["о чем книга мастер и маргарита", "Мастер и Маргарита"], ["кто написал мастер и маргарита", "Мастер и Маргарита"], ["посоветуйте книгу мастер и маргарита", "Мастер и Маргарита"], ["роман булгакова мастер и маргарита", "Мастер и Маргарита"], ["мастер и маргарита роман булгакова", "Мастер и Маргарита"], ["хочу прочитать книгу мастер и маргарита", "Мастер и Маргарита"]],
  uk: [["про що книга тигролови", "Тигролови"], ["хто написав книгу тигролови", "Тигролови"], ["роман тигролови багряного", "Тигролови"], ["книга багряного тигролови", "Тигролови"], ["порадьте книгу тигролови", "Тигролови"]],
  zh: [["三体这本书讲的是什么", "三体"], ["三体是谁写的", "三体"], ["想看三体这本书", "三体"], ["有本书叫三体", "三体"], ["刘慈欣的小说三体", "三体"], ["三体 书", "三体"]],
};
for (const [lang, wordy] of Object.entries(WORDY)) {
  test(`${lang}: questions about a book show it`, async () => {
    const { show } = await setup();
    for (const [query, heading] of wordy) assert.equal(await show(query, lang), heading, query);
  });
}

test("asking who wrote something without calling it a book needs a well-known one", async () => {
  const { show } = await setup();
  assert.equal(await show("quién escribió bésame mucho", "es"), "");
  assert.equal(await show("quién escribió bésame mucho", "es", [{ title: "Bésame mucho, el libro de Carlos González", snippet: "" }]), "Bésame mucho");
  assert.equal(await show("活着是谁写的", "zh"), "");
  assert.equal(await show("活着是谁写的", "zh", [{ title: "活着 (余华小说) - 维基百科", snippet: "" }]), "活着");
  assert.equal(await show("welches buch empfehlt ihr", "de"), "");
  assert.equal(await show("что почитать", "ru"), "");
});

test("a title the catalog doesn't have is looked up as the search results name it", async () => {
  const { show } = await setup();
  const wiki = { title: "Десять негритят — Википедия", snippet: "«Десять негритят» (англ. And Then There Were None) — детективный роман Агаты Кристи" };
  assert.equal(await show("книга десять негритят", "ru", [wiki]), "And Then There Were None");
  assert.equal(await show("книга десять негритят", "ru"), "");
  assert.equal(await show("无人生还 小说", "zh", [{ title: "无人生还", snippet: "《无人生还》（英语：And Then There Were None）是英国作家阿加莎·克里斯蒂的推理小说" }]), "And Then There Were None");
  // Another book's first title in the same results isn't the one asked for.
  assert.equal(await show("книга пять поросят", "ru", [wiki]), "");
  const shops = [{ title: "Пять поросят — Агата Кристи" }, { title: "Агата Кристи «Пять поросят»" }];
  assert.equal(await show("книга пять поросят", "ru", shops.slice(0, 1)), "");
  assert.equal(await show("книга пять поросят", "ru", shops), "Agatha Christie");
});

const STAYS = {
  de: ["buch kaufen", "neues buch", "bücher für kinder", "roman polanski", "gästebuch hochzeit", "buch der zeichen"],
  es: ["libro de recetas", "libros de terror", "libros de harry potter", "libros de amor", "comprar libros", "libro de matematicas 5 grado"],
  fr: ["livre d'or", "livre de recettes", "acheter livre", "livres pour enfants", "livre sterling"],
  it: ["libro di testo", "libri di cucina", "libri scolastici", "libro usato"],
  pt: ["livro de receitas", "livros de terror", "comprar livros", "livro usado"],
  ru: ["красная книга", "трудовая книга", "книги о войне", "книга рецептов", "скачать книгу мастер и маргарита"],
  uk: ["червона книга", "книга рецептів", "книги про кохання", "купити книгу"],
  zh: ["好看的小说", "小说推荐", "小红书", "我的书"],
};

for (const [lang, searches] of Object.entries(OPENS)) {
  test(`${lang}: books and authors are found by the name they have there`, async () => {
    const { show } = await setup();
    for (const [query, heading] of searches) assert.equal(await show(query, lang), heading, query);
  });
  test(`${lang}: shops, kinds of books and other books show nothing`, async () => {
    const { show } = await setup();
    for (const query of STAYS[lang]) assert.equal(await show(query, lang), "", query);
  });
}

test("the card has the values of the translated book", async () => {
  const { slot } = await setup();
  const { html } = await slot.execute("buch der prozess", { results: [], locale: "de" });
  assert.match(html, /Franz Kafka/);
  assert.match(html, /784 \{\{ t:plugin-books\.editions \}\}/);
  assert.match(html, /https:\/\/openlibrary\.org\/works\/OL1W/);
});

test("the wording settles the language when the page doesn't", async () => {
  const { show, requests } = await setup();
  assert.equal(await show("libro il piccolo principe", "en"), "Il Piccolo Principe");
  assert.equal(requests[0].lang, "it");
});

test("English searches ask what they always asked", async () => {
  const { slot, requests } = await setup();
  await slot.execute("book dom casmurro", { results: [], locale: "en" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].title, "dom casmurro");
  assert.doesNotMatch(requests[0].fields, /author_alternative_name/);
});

test("a catalog that is down shows nothing", async () => {
  const { show } = await setup({ status: 503 });
  assert.equal(await show("buch der prozess", "de"), "");
  assert.equal(await show("книги достоевского", "ru"), "");
});

test("names are looked up in the nominative", () => {
  for (const [name, lang, nominative] of [
    ["достоевского", "ru", "достоевский"], ["толстого", "ru", "толстой"], ["анны ахматовой", "ru", "анна ахматова"],
    ["виктора цоя", "ru", "виктор цой"], ["агаты кристи", "ru", "агата кристи"], ["джоан роулинг", "ru", "джоан роулинг"],
    ["лесі українки", "uk", "леся українка"], ["тараса шевченка", "uk", "тарас шевченко"], ["сергія жадана", "uk", "сергій жадан"],
    ["victor hugo", "ru", "victor hugo"],
  ]) assert.equal(nameCandidates(name, lang)[0], nominative, name);
  assert.ok(nameCandidates("агата кристи", "ru").includes("агата кристи"));
});

test("a book is found in spoken word order", async () => {
  for (const [lang, title, searches] of [
    ["pt", "O Alquimista", ["o alquimista, aquele livro", "aquele livro que se chama o alquimista", "o alquimista aquele livro do paulo coelho"]],
    ["es", "La sombra del viento", ["el libro ese de la sombra del viento", "la sombra del viento ese libro", "el libro ese que se llama la sombra del viento"]],
    ["fr", "L’étranger", ["l'étranger le bouquin", "le bouquin l'étranger", "ce bouquin qui s'appelle l'étranger"]],
    ["it", "Il nome della rosa", ["quel libro che si chiama il nome della rosa", "il nome della rosa quel libro"]],
    ["de", "Der Prozess", ["das buch da der prozess", "der prozess dieses buch"]],
    ["ru", "Мастер и Маргарита", ["мастер и маргарита эта книга", "та книга мастер и маргарита", "книжка мастер и маргарита"]],
    ["uk", "Тигролови", ["тигролови та книжка", "ця книга тигролови"]],
    ["zh", "活着", ["活着那本书", "有本书叫活着", "那本叫活着的书"]],
  ]) {
    const { show } = await setup();
    for (const query of searches) assert.equal(await show(query, lang), title, query);
  }
  const { show } = await setup();
  for (const [query, lang] of [["aquele livro", "pt"], ["ese libro", "es"], ["ce bouquin", "fr"], ["quel libro", "it"], ["das buch da", "de"], ["та книга", "ru"], ["ця книжка", "uk"], ["那本书", "zh"]]) assert.equal(await show(query, lang), "", query);
});

test("a title and its author are told apart, and both have to fit", async () => {
  const { show } = await setup();
  for (const [query, lang, title] of [
    ["o alquimista do paulo coelho livro", "pt", "O Alquimista"], ["libro la casa de los espíritus de isabel allende", "es", "La casa de los espíritus"],
    ["1984 оруэлл книга", "ru", "1984"], ["книга 1984 оруэлла", "ru", "1984"], ["книга 1984 джордж оруэлл", "ru", "1984"], ["убить пересмешника харпер ли книга", "ru", "Убить пересмешника"],
    ["活着 余华 书", "zh", "活着"], ["余华 活着 小说", "zh", "活着"], ["余华的活着书", "zh", "活着"],
  ]) assert.equal(await show(query, lang), title, query);
  for (const [query, lang] of [["o alquimista do jorge amado livro", "pt"], ["1984 булгаков книга", "ru"], ["活着 刘慈欣 书", "zh"]]) assert.equal(await show(query, lang), "", query);
});

test("umlauts may be typed as ae, oe and ue", async () => {
  const { show } = await setup();
  assert.equal(await show("raeuber hotzenplotz buch", "de"), "Der Räuber Hotzenplotz");
});

test("several entries of one title are clear when one author wrote them all", async () => {
  const { show } = await setup();
  assert.equal(await show("memorial do convento romance", "pt"), "Memorial do Convento");
  assert.equal(await show("amor de verão romance", "pt"), "");
});

test("a search for a book nobody has costs five requests at most", async () => {
  for (const [query, lang] of [["livro xqz do abc", "pt"], ["buch der quaelgeist von xqz", "de"], ["книга жмых пшик", "ru"], ["книга жмых пшика бряк хрум", "ru"], ["книжка жмых пшик", "uk"], ["吱吱 呀呀 书", "zh"], ["el libro ese de xqz de abc", "es"], ["quel libro che si chiama xqz di abc", "it"]]) {
    const { show, requests } = await setup();
    assert.equal(await show(query, lang), "", query);
    assert.ok(requests.length > 0 && requests.length <= 5, `${query}: ${requests.length}`);
  }
});
