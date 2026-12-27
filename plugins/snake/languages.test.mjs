import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      "schlange spielen", "schlangenspiel", "snake spielen", "snake kostenlos", "ich will snake spielen",
      "das alte nokia spiel mit der schlange", "schlange spielen handy", "snake spiel kostenlos",
      "hätte nichts gegen eine runde snake", "das schlangenspiel vom nokia handy",
      "dieses schlangenspiel wo man äpfel frisst", "gibt es snake noch zum spielen",
      "lass uns eine runde snake spielen", "ich hätte lust auf eine runde snake",
      "wo kann ich snake online spielen",
    ],
    stays: [
      "schlange", "schlange im garten", "schlange stehen", "schlangenbiss", "schlange stehen spiel",
      "snake eyes film", "python schlange pflege",
    ],
  },
  es: {
    opens: [
      "juego de la culebrita", "juego de la víbora", "jugar a la serpiente", "jugar snake",
      "juego de la serpiente", "quiero jugar al snake", "el juego de la serpiente del nokia",
      "jugar a la culebrita", "juego snake gratis", "no me vendría mal una partida de snake",
      "snake gratis juego", "a jugar a la viborita", "snake juego de la serpiente",
      "vamos a jugar una partida de snake", "echar una partida de snake", "me apetece jugar a la viborita",
    ],
    stays: [
      "serpiente", "serpiente de cascabel", "culebra en casa", "serpiente en casa", "mordedura de serpiente",
      "la serpiente emplumada juego de mesa", "jugar con serpientes es peligroso",
    ],
  },
  fr: {
    opens: [
      "jeu du serpent", "jouer au serpent", "jouer à snake", "snake en ligne gratuit", "je veux jouer à snake",
      "le jeu du serpent sur nokia", "jouer au jeu du serpent", "jeu snake gratuit",
      "je ferais bien une partie de snake", "snake gratuit jeu", "snake jeu du serpent",
      "on fait une partie de snake", "j'ai envie de jouer au snake", "où puis-je jouer au snake gratuitement",
    ],
    stays: [
      "serpent", "morsure de serpent", "année du serpent", "serpent dans le jardin", "le serpent et la pomme",
      "jeu de société serpent et échelles",
    ],
  },
  it: {
    opens: [
      "gioco del serpente", "gioca a snake", "gioco snake", "serpentone gioco", "voglio giocare a snake",
      "il gioco del serpente del nokia", "giocare al serpente", "gioco snake gratis",
      "non mi dispiacerebbe una partita a snake", "snake gratis gioco", "snake gioco del serpente",
      "facciamo una partita a snake", "un'altra partita a snake", "dove giocare a snake gratis",
    ],
    stays: [
      "serpente", "morso di serpente", "serpente corallo", "serpente in giardino", "il serpente a sonagli",
      "gioco da tavolo serpenti e scale",
    ],
  },
  pt: {
    opens: [
      "jogo da cobrinha", "jogar cobrinha", "jogo da cobra", "jogar snake", "quero jogar snake",
      "jogo da cobrinha do nokia", "jogo snake grátis", "não me importava de jogar snake", "snake grátis jogo",
      "snake jogo da cobrinha", "bora jogar snake", "vamos jogar uma partida de snake",
      "tô com vontade de jogar cobrinha",
    ],
    stays: [
      "cobra", "cobra coral", "sonhar com cobra", "cobra no quintal", "picada de cobra", "cobra coral venenosa",
      "jogo do bicho cobra",
    ],
  },
  ru: {
    opens: [
      "змейка", "игра змейка", "играть в змейку", "змейка онлайн", "хочу поиграть в змейку",
      "змейка как на нокиа", "поиграть в змейку", "змейка играть бесплатно", "для двоих игра змейка",
      "змейка онлайн игра", "snake змейка", "давай сыграем в змейку", "сыграем партию в змейку",
      "где можно поиграть в змейку бесплатно",
    ],
    stays: [
      "змея", "укус змеи", "воздушный змей", "змея на даче", "змейка на платье", "змея год",
    ],
  },
  uk: {
    opens: [
      "гра змійка", "грати в змійку", "змійка онлайн", "грати в снейк", "хочу пограти в змійку",
      "змійка як на нокіа", "пограти в змійку", "змійка грати безкоштовно", "на двох гра змійка",
      "змійка онлайн гра", "snake змійка", "давай зіграємо в змійку", "зіграємо партію в змійку",
      "де можна пограти в змійку безкоштовно",
    ],
    stays: [
      "змія", "змійка", "повітряний змій", "змія на дачі", "укус змії", "змійка на сукні", "отруйна змія",
    ],
  },
  zh: {
    opens: [
      "贪吃蛇", "貪食蛇", "贪吃蛇游戏", "玩贪吃蛇", "我想玩贪吃蛇", "诺基亚贪吃蛇", "贪吃蛇小游戏", "不介意来一局贪吃蛇", "诺基亚自带的贪吃蛇游戏", "贪吃蛇snake",
      "贪吃蛇网页版在线玩", "来一局贪吃蛇", "来玩一局贪吃蛇", "在哪玩贪吃蛇",
    ],
    stays: [
      "蛇", "蛇年", "贪吃", "蛇咬伤", "蛇年运势", "贪吃蛇源码",
    ],
  },
};

const init = () => slot.init({
  template: "<div></div>",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: asking to play opens the game, and the animal does not`, async () => {
    await init();
    for (const query of opens) assert.equal(await slot.trigger(query), true, query);
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["snake", "snake bite"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["play snake", "snake game"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "<div></div>" });
  assert.equal(await slot.trigger("play snake"), true);
  assert.equal(await slot.trigger("schlange spielen"), false);
});
