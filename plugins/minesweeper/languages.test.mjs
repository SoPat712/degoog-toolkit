import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      "minensucher online",
      "minesweeper spielen", "minensucher spiel", "minesweeper kostenlos", "minenfeld spiel",
      "minenfeld spiel online", "das alte windows minenspiel", "das minesweeper das bei windows dabei war",
      "minesweeper kostenlos spiel", "minen suchen spiel windows", "lass uns eine runde minesweeper spielen",
      "hast du lust auf eine runde minesweeper", "ich hätte lust auf eine runde minensuchspiel",
    ],
    stays: [
      "minenräumung", "minen deutschland", "minenräumer", "minenräumer bundeswehr", "minenarbeiter",
      "minen in der ukraine räumen", "minensucher schiff",
    ],
  },
  es: {
    opens: [
      "buscaminas", "jugar buscaminas", "buscaminas online", "campo minado juego", "buscaminas en línea",
      "el buscaminas de windows", "el buscaminas que venía con windows", "buscaminas gratis juego",
      "buscaminas minesweeper", "vamos a jugar una partida de buscaminas", "me apetece jugar a buscaminas",
      "dónde puedo jugar buscaminas online",
    ],
    stays: [
      "campo de concentración", "minas de oro", "campo de minas", "mina de oro", "minero", "minas de carbón",
      "buscaminas trucos",
    ],
  },
  fr: {
    opens: [
      "démineur", "jouer au démineur", "demineur en ligne", "jeu démineur", "démineur gratuit en ligne",
      "le démineur de windows", "le démineur qui était avec windows", "démineur gratuit jeu",
      "démineur minesweeper", "on fait une partie de démineur", "j'ai envie de jouer au démineur",
      "où puis-je jouer au démineur gratuitement",
    ],
    stays: [
      "champ de mines", "déminage ukraine", "mines de sel", "mine de charbon", "mineur",
      "démineur armée salaire", "démineur astuces",
    ],
  },
  it: {
    opens: [
      "campo minato", "prato fiorito", "gioca a campo minato", "campo minato online", "campo minato gratis",
      "campo minato di windows", "giocare a campo minato", "il campo minato che c'era su windows",
      "campo minato gratis gioco", "campo minato minesweeper", "facciamo una partita a campo minato",
      "un'altra partita a campo minato", "dove giocare a campo minato gratis",
    ],
    stays: [
      "campo di mine", "mina antiuomo", "campo da calcio", "minatore", "mine antiuomo", "miniera",
    ],
  },
  pt: {
    opens: [
      "aquele jogo das minas do windows campo minado",
      "campo minado", "jogar campo minado", "campo minado online", "jogo campo minado",
      "campo minado do windows", "o campo minado que vinha com o windows", "campo minado grátis jogo",
      "campo minado minesweeper", "bora jogar campo minado", "tô com vontade de jogar campo minado",
      "onde posso jogar campo minado online",
    ],
    stays: [
      "campo de minas", "minas gerais", "mina de ouro", "mina terrestre", "mineiro", "campo minado truques",
      "mina de ferro",
    ],
  },
  ru: {
    opens: [
      "игра сапёр", "играть в сапёра", "сапер онлайн", "сапёр игра", "сапер играть онлайн",
      "сапер как в виндовс", "та самая игра сапёр из windows", "сапер онлайн игра",
      "сапёр который был в виндовс", "давай сыграем в сапёра", "сыграем партию в сапёра",
      "где можно поиграть в сапёра бесплатно",
    ],
    stays: [
      "сапёр", "сапёрная лопата", "минное поле", "сапер профессия", "шахтёр", "сапёр профессия",
    ],
  },
  uk: {
    opens: [
      "гра сапер", "грати в сапера", "сапер онлайн", "сапер гра", "сапер грати онлайн", "сапер як у віндовс",
      "та сама гра сапер з windows", "сапер онлайн гра", "сапер який був у віндовс", "давай зіграємо в сапера",
      "зіграємо партію в сапера", "де можна пограти в сапера безкоштовно",
    ],
    stays: [
      "сапер", "сапер зарплата", "мінне поле", "сапер професія", "шахтар",
    ],
  },
  zh: {
    opens: [
      "扫雷", "掃雷", "踩地雷", "扫雷游戏", "扫雷在线玩", "windows扫雷", "玩扫雷", "windows自带的扫雷", "扫雷minesweeper", "以前电脑自带的扫雷游戏",
      "来一局扫雷", "再来一局扫雷", "来玩一局踩地雷",
    ],
    stays: [
      "地雷", "排雷", "扫雷舰", "地雷战", "矿工", "扫雷兵", "地雷区",
    ],
  },
};

const init = () => slot.init({
  template: "<div></div>",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the game opens, and real mines do not`, async () => {
    await init();
    for (const query of opens) assert.equal(await slot.trigger(query), true, query);
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["mine", "minefield"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["minesweeper"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "<div></div>" });
  assert.equal(await slot.trigger("minesweeper"), true);
  assert.equal(await slot.trigger("minesweeper spielen"), false);
});
