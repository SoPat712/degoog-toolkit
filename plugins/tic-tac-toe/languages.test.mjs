import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      "tik tak toe", "tic tac toe spielen", "xxo spiel", "tic tac toe kostenlos", "tic tac toe zu zweit",
      "lass uns tic tac toe spielen", "tic tac toe gegen computer", "hätte nichts gegen eine runde tic tac toe",
      "drei in einer reihe spiel", "lass uns eine runde tic tac toe spielen",
      "hast du lust auf eine runde tic tac toe", "ich hätte lust auf eine runde tic tac to",
    ],
    stays: [
      "tic tac preis", "vier gewinnt", "drei gewinnt", "schach zu zweit", "tic tac minze",
      "drei in einer beziehung",
    ],
  },
  es: {
    opens: [
      "juego del gato x y o", "dónde puedo jugar al 3 en raya con el ordenador",
      "tres en raya", "gato juego", "jugar al gato", "tatetí", "tres en raya para dos",
      "juguemos al tres en raya", "tres en raya contra la computadora", "para dos tres en raya",
      "tres en raya tic tac toe", "tres en raya online juego", "vamos a jugar una partida de tres en raya",
      "echar una partida de tres en raya", "me apetece jugar a tatetí",
    ],
    stays: [
      "gato", "gato persa", "comida para gato", "ajedrez para dos", "cuatro en raya", "tic tac pastillas",
      "la vieja casa",
    ],
  },
  fr: {
    opens: [
      "on se fait un morpion",
      "jeu du morpion", "jouer au morpion", "morpion en ligne", "tic tac toe jeu", "morpion à deux",
      "jouons au morpion", "morpion contre ordinateur", "à deux morpion", "morpion tic tac toe",
      "morpion en ligne jeu", "on fait une partie de morpion", "j'ai envie de jouer au morpion",
      "où puis-je jouer au morpion gratuitement",
    ],
    stays: [
      "morpion", "morpion traitement", "puissance 4", "échecs à deux", "tic tac bonbon", "trois en un",
    ],
  },
  it: {
    opens: [
      "dove si gioca a tris online",
      "gioco del tris", "giocare a tris", "tris gioco", "gioca a tic tac toe", "giochiamo a tris",
      "tris contro il computer", "in due tris gioco", "tris tic tac toe", "partita a tris contro il computer",
      "facciamo una partita a tris", "un'altra partita a tris", "dove giocare a tris gratis",
    ],
    stays: [
      "tris", "tris di primi", "bis tris", "scacchi in due", "forza quattro", "tic tac caramelle",
      "tris scommesse",
    ],
  },
  pt: {
    opens: [
      "jogo da velha", "jogo do galo", "jogar jogo da velha", "jogo da velha online", "jogo da velha para dois",
      "vamos jogar jogo da velha", "jogo da velha contra o computador", "para dois jogo da velha",
      "jogo da velha tic tac toe", "bora jogar jogo da velha", "vamos jogar uma partida de jogo da velha",
      "tô com vontade de jogar jogo do galo",
    ],
    stays: [
      "velha infância", "galo mineiro", "jogo do galo atlético", "xadrez para dois", "lig 4", "tic tac bala",
      "galo cego",
    ],
  },
  ru: {
    opens: [
      "крестики-нолики", "крестики нолики онлайн", "играть в крестики-нолики", "крестик нолик",
      "крестики нолики на двоих", "давай сыграем в крестики нолики", "крестики нолики с компьютером",
      "для двоих игра крестики-нолики", "крестики нолики tic tac toe", "на двоих крестики-нолики",
      "давай сыграем в крестики-нолики", "сыграем партию в крестики-нолики",
      "где можно поиграть в крестики-нолики бесплатно",
    ],
    stays: [
      "крестики", "крестики вышивка", "нолики", "шахматы на двоих", "четыре в ряд", "крестики для пластыря",
      "крестики нолики стих",
    ],
  },
  uk: {
    opens: [
      "хрестики-нулики", "грати в хрестики-нулики", "хрестики нулики онлайн", "хрестики нолики",
      "хрестики нулики на двох", "давай зіграємо в хрестики нулики", "хрестики нулики з комп'ютером",
      "для двох гра хрестики-нулики", "хрестики нулики tic tac toe", "на двох хрестики-нулики",
      "давай зіграємо в хрестики-нулики", "зіграємо партію в хрестики-нулики",
      "де можна пограти в хрестики-нулики безкоштовно",
    ],
    stays: [
      "хрестики", "хрестики вишивка", "нулики", "шахи на двох", "чотири в ряд", "золотий хрестик",
    ],
  },
  zh: {
    opens: [
      "井字棋", "井字遊戲", "圈圈叉叉游戏", "玩井字棋", "双人井字棋", "来玩井字棋", "井字棋人机对战", "井字棋tic tac toe", "两个人玩的井字棋", "来一局井字棋",
      "再来一局井字棋", "来玩一局圈圈叉叉",
    ],
    stays: [
      "井字", "井盖", "圈圈叉叉", "双人象棋", "五子棋", "五子棋规则", "象棋",
    ],
  },
};

const init = () => slot.init({
  template: "<div></div>",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the game opens, and other meanings of its name do not`, async () => {
    await init();
    for (const query of opens) assert.equal(await slot.trigger(query), true, query);
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["tic tac", "noughts"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["tic tac toe"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "<div></div>" });
  assert.equal(await slot.trigger("tic tac toe"), true);
  assert.equal(await slot.trigger("tik tak toe"), false);
});
