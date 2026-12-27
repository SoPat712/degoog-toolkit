import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      "solitär", "solitär spielen", "patience spielen", "klondike solitär", "solitär spielen ohne anmeldung",
      "kartenspiel solitär kostenlos", "solitär online", "eine runde patience",
      "hätte nichts gegen eine runde solitär", "das kartenspiel solitär von windows", "solitär kostenlos spiel",
      "lass uns eine runde solitär spielen", "hast du lust auf eine runde solitär",
      "ich hätte lust auf eine runde patience",
    ],
    stays: [
      "patience", "diamantring solitär", "geduld haben", "solitärbaum", "solitärring gold", "solitär ring gold",
      "solitärbiene nest",
    ],
  },
  es: {
    opens: [
      "me apetece echar un solitario",
      "jugar solitario", "solitario online", "solitario cartas", "juego de cartas solitario",
      "jugar solitario sin registrarse", "juego de cartas solitario gratis", "una partida de solitario",
      "el juego del solitario de windows", "vamos a jugar una partida de solitario",
      "me apetece jugar a solitario", "dónde puedo jugar solitario online",
    ],
    stays: [
      "solitario", "anillo solitario", "lobo solitario", "planeta solitario", "diamante solitario",
      "anillo solitario precio", "hombre solitario",
    ],
  },
  fr: {
    opens: [
      "jouer au solitaire", "solitaire en ligne", "jeu de patience", "réussite jeu de cartes",
      "jouer au solitaire sans inscription", "jeu de cartes solitaire gratuit", "une partie de solitaire",
      "je ferais bien un solitaire", "solitaire klondike en ligne", "on fait une partie de solitaire",
      "j'ai envie de jouer au solitaire", "où puis-je jouer au solitaire gratuitement",
    ],
    stays: [
      "patience", "bague solitaire", "solitaire diamant", "ver solitaire", "bague solitaire diamant",
      "diamant solitaire prix", "loup solitaire livre",
    ],
  },
  it: {
    opens: [
      "dai facciamo un solitario",
      "gioco solitario", "solitario carte", "solitario online", "giocare a solitario",
      "giocare a solitario senza registrazione", "gioco di carte solitario gratis", "una partita a solitario",
      "solitario klondike", "facciamo una partita a solitario", "un'altra partita a solitario",
      "dove giocare a solitario gratis",
    ],
    stays: [
      "solitario", "anello solitario", "pazienza", "verme solitario", "anello solitario prezzo",
      "lupo solitario",
    ],
  },
  pt: {
    opens: [
      "jogo paciência", "jogar paciência", "paciência online", "jogar solitário", "jogar paciência sem cadastro",
      "jogo de cartas paciência grátis", "uma partida de paciência", "não me importava de jogar paciência",
      "paciência klondike", "bora jogar paciência", "tô com vontade de jogar paciência",
      "onde posso jogar paciência online",
    ],
    stays: [
      "paciência", "paciência letra", "anel solitário", "jorge o lobo solitário", "ter paciência com crianças",
      "falta de paciência",
    ],
  },
  ru: {
    opens: [
      "косынка", "пасьянс", "пасьянс косынка", "играть в косынку", "играть в пасьянс без регистрации",
      "карточная игра пасьянс бесплатно", "косынка онлайн", "партия в косынку", "для одного пасьянс",
      "косынка из windows", "косынка онлайн игра", "давай сыграем в косынку", "хочу сыграть в косынку",
      "сыграем партию в пасьянс",
    ],
    stays: [
      "косынка на голову", "платок косынка", "пасьянс медичи", "ленточный червь", "солитёр глист",
      "косынка на пляж", "солитёр паразит",
    ],
  },
  uk: {
    opens: [
      "косинка", "пасьянс", "грати в косинку", "косинка онлайн", "грати в пасьянс без реєстрації",
      "карткова гра пасьянс безкоштовно", "партія в косинку", "не проти розкласти пасьянс",
      "карткова гра косинка", "та сама косинка яка була у віндовс", "давай зіграємо в косинку",
      "хочу зіграти в косинку", "зіграємо партію в пасьянс",
    ],
    stays: [
      "косинка на голову", "хустка косинка", "терпіння", "стрічковий черв'як", "солітер глист",
      "косинка на пляж",
    ],
  },
  zh: {
    opens: [
      "纸牌接龙", "單人紙牌", "玩纸牌接龙", "接龙纸牌", "纸牌接龙免下载", "纸牌游戏接龙", "在线纸牌接龙", "来一局纸牌接龙", "不介意来一局纸牌接龙",
      "windows自带的那个纸牌游戏接龙", "纸牌接龙solitaire", "再来一局纸牌接龙", "来玩一局接龍",
    ],
    stays: [
      "纸牌", "接龙", "成语接龙", "单身生活", "孤独", "纸牌屋第一季", "接龙群",
    ],
  },
};

const init = () => slot.init({
  template: "<div></div>",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the card game opens, and other meanings of its name do not`, async () => {
    await init();
    for (const query of opens) assert.equal(await slot.trigger(query), true, query);
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["solitaire ring", "patience"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["solitaire", "klondike solitaire"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "<div></div>" });
  assert.equal(await slot.trigger("solitaire"), true);
  assert.equal(await slot.trigger("solitär"), false);
});
