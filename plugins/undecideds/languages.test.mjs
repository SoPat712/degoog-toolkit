import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      ["lass uns eine münze werfen", "coin"], ["zufällige zahl zwischen 100 und 200", "100..200"],
      ["von 1 bis 6 eine zahl würfeln", "1..6"], ["würfeln online kostenlos", "d6"],
      ["antworte mir ja oder nein", "yesno"], ["münze werfen online", "coin"],
      ["sag mir irgendeine zahl zwischen 1 und 1000", "1..1000"], ["zufallsgenerator 1 bis 10", "1..10"],
      ["zwanzigseitigen würfel werfen", "d20"], ["kannst du bitte mal eine münze werfen", "coin"],
      ["wir müssen uns entscheiden wirf eine münze", "coin"], ["würfel bitte einmal für uns", "d6"],
      ["bitte einen w20 für mich würfeln", "d20"],
      ["kannst du mal eben eine zahl zwischen 1 und 3 sagen", "1..3"],
      ["such dir eine zahl zwischen 1 und 7 aus", "1..7"], ["glücksrad ja oder nein online", "yesno"],
      ["münze werfen", "coin"], ["kopf oder zahl", "coin"], ["würfeln", "d6"], ["w20 würfel", "d20"],
      ["zufallszahl zwischen 1 und 50", "1..50"], ["zufallszahl 1-100", "1..100"], ["ja oder nein", "yesno"],
    ],
    stays: [
      "münzen sammeln", "würfelzucker", "ja oder nein tarot", "zahl des tages",
      "zahlen von 1 bis 100 auf spanisch", "münze aus rom wert", "würfel aus holz",
      "zahlen zwischen 1 und 10 addieren", "von 8 bis 16 uhr arbeiten",
    ],
  },
  es: {
    opens: [
      ["vamos a lanzar una moneda", "coin"], ["numero random entre 100 y 200", "100..200"],
      ["del 1 al 6 elige un número", "1..6"], ["tirar dados online gratis", "d6"],
      ["respóndeme sí o no", "yesno"], ["lanzar moneda online", "coin"],
      ["dime un numero cualquiera entre 1 y 1000", "1..1000"],
      ["generador de números aleatorios 1 a 10", "1..10"], ["lanzar dado de 20 caras", "d20"],
      ["puedes lanzar una moneda por mí", "coin"], ["quiero tirar una moneda al aire online", "coin"],
      ["tira los dados por favor", "d6"], ["quiero un número al azar entre 1 y 500", "1..500"],
      ["generador de números aleatorios del 1 al 80 gratis", "1..80"],
      ["necesito que elijas un número del 1 al 10", "1..10"], ["contéstame solo sí o no", "yesno"],
      ["cara o cruz", "coin"], ["cara o sello", "coin"], ["águila o sol", "coin"], ["lanzar un dado", "d6"],
      ["dado de 20 caras", "d20"], ["número aleatorio del 1 al 10", "1..10"], ["sí o no", "yesno"],
    ],
    stays: [
      "cara a cara", "dado que", "número aleatorio excel", "número de la suerte hoy horóscopo",
      "los números del 1 al 100 en inglés", "entre 1 y 10 grados", "número de la suerte piscis",
      "del 1 al 7 de enero vuelos",
    ],
  },
  fr: {
    opens: [
      ["on lance une pièce", "coin"], ["chiffre aléatoire entre 100 et 200", "100..200"],
      ["de 1 à 6 choisis un nombre", "1..6"], ["lancer de dé en ligne gratuit", "d6"],
      ["réponds moi oui ou non", "yesno"], ["lancer une pièce en ligne", "coin"],
      ["donne moi n'importe quel nombre entre 1 et 1000", "1..1000"],
      ["générateur de nombre aléatoire 1 à 10", "1..10"], ["lancer un dé à 20 faces", "d20"],
      ["tu peux lancer une pièce pour moi", "coin"], ["pile ou face en ligne gratuit", "coin"],
      ["lance un dé 20 faces s'il te plaît", "d20"], ["donne-moi vite un chiffre entre 1 et 3", "1..3"],
      ["choisis au hasard un nombre entre 1 et 12", "1..12"], ["roue oui ou non en ligne", "yesno"],
      ["pile ou face", "coin"], ["lancer un dé", "d6"], ["dé 20 faces", "d20"],
      ["nombre aléatoire entre 1 et 100", "1..100"], ["chiffre au hasard entre 1 et 10", "1..10"],
      ["oui ou non", "yesno"],
    ],
    stays: [
      "pile bouton", "dé à coudre", "nombre premier", "numéro gagnant loto", "les nombres de 1 à 100 en anglais",
      "pièce de 1 euro rare", "chiffre d'affaires entre 1 et 10 millions", "face cachée", "numéro de téléphone",
    ],
  },
  it: {
    opens: [
      ["lanciamo una moneta", "coin"], ["numero random tra 100 e 200", "100..200"],
      ["da 1 a 6 scegli un numero", "1..6"], ["lancio dadi online gratis", "d6"], ["rispondi sì o no", "yesno"],
      ["lancio moneta online", "coin"], ["dimmi un numero qualsiasi tra 1 e 1000", "1..1000"],
      ["generatore numeri casuali da 1 a 10", "1..10"], ["lanciare un dado a 20 facce", "d20"],
      ["puoi lanciare una moneta per me", "coin"], ["testa o croce online gratis", "coin"],
      ["lancia un dado a 20 facce per favore", "d20"], ["dimmi subito un numero da 1 a 3", "1..3"],
      ["scegli a caso un numero tra 1 e 12", "1..12"], ["ruota sì o no online", "yesno"],
      ["testa o croce", "coin"], ["lancia un dado", "d6"], ["dado 20 facce", "d20"],
      ["numero casuale da 1 a 100", "1..100"], ["sì o no", "yesno"],
    ],
    stays: [
      "testa di moro", "dado da brodo", "numero verde", "numero civico", "i numeri da 1 a 100 in inglese",
      "moneta da 1 euro rara", "croce rossa", "tra 1 e 10 gradi",
    ],
  },
  pt: {
    opens: [
      ["vamos jogar uma moeda", "coin"], ["numero random entre 100 e 200", "100..200"],
      ["de 1 a 6 escolha um número", "1..6"], ["jogar dados online grátis", "d6"],
      ["responde sim ou não", "yesno"], ["jogar moeda online", "coin"],
      ["me fala um numero qualquer entre 1 e 1000", "1..1000"],
      ["gerador de números aleatórios de 1 a 10", "1..10"], ["jogar dado de 20 lados", "d20"],
      ["você pode jogar uma moeda pra mim", "coin"], ["cara ou coroa online grátis", "coin"],
      ["rola um dado de 20 lados por favor", "d20"], ["me fala rápido um número de 1 a 3", "1..3"],
      ["escolhe ao acaso um número entre 1 e 12", "1..12"], ["roleta sim ou não online", "yesno"],
      ["cara ou coroa", "coin"], ["jogar dado", "d6"], ["dado de 20 lados", "d20"],
      ["número aleatório de 1 a 100", "1..100"], ["sortear número de 1 a 60", "1..60"], ["sim ou não", "yesno"],
    ],
    stays: [
      "coroa de flores", "dados pessoais", "número da mega sena", "número do sorteio mega sena",
      "números de 1 a 100 em inglês", "moeda de 50 centavos rara", "número do cartão", "coroa dentária",
      "entre 1 e 10 graus",
    ],
  },
  ru: {
    opens: [
      ["давай подбросим монетку", "coin"], ["рандомное число между 100 и 200", "100..200"],
      ["от 1 до 6 выбери число", "1..6"], ["бросить кубик онлайн бесплатно", "d6"],
      ["ответь да или нет", "yesno"], ["подбросить монетку онлайн", "coin"],
      ["назови любое число от 1 до 1000", "1..1000"], ["генератор случайных чисел от 1 до 10", "1..10"],
      ["бросить двадцатигранный кубик", "d20"], ["можешь подбросить монетку за меня", "coin"],
      ["орел или решка онлайн бесплатно", "coin"], ["кинь пожалуйста двадцатигранный кубик", "d20"],
      ["быстро назови число от 1 до 3", "1..3"], ["выбери наугад число от 1 до 12", "1..12"],
      ["колесо да или нет онлайн", "yesno"], ["орел или решка", "coin"], ["подбросить монетку", "coin"],
      ["бросить кубик", "d6"], ["случайное число от 1 до 100", "1..100"], ["рандом от 1 до 10", "1..10"],
      ["да или нет", "yesno"],
    ],
    stays: [
      "орёл птица", "кубик рубика", "число пи", "числа от 1 до 100 на английском", "монета 1 рубль 1997 цена",
      "номер телефона", "кубик льда", "от 1 до 10 градусов",
    ],
  },
  uk: {
    opens: [
      ["давай підкинемо монетку", "coin"], ["рандомне число між 100 і 200", "100..200"],
      ["від 1 до 6 вибери число", "1..6"], ["кинути кубик онлайн безкоштовно", "d6"],
      ["дай відповідь так чи ні", "yesno"], ["підкинути монетку онлайн", "coin"],
      ["назви будь-яке число від 1 до 1000", "1..1000"], ["генератор випадкових чисел від 1 до 10", "1..10"],
      ["кинути двадцятигранний кубик", "d20"], ["можеш підкинути монетку за мене", "coin"],
      ["орел чи решка онлайн безкоштовно", "coin"], ["кинь будь ласка двадцятигранний кубик", "d20"],
      ["швидко назви число від 1 до 3", "1..3"], ["вибери навмання число від 1 до 12", "1..12"],
      ["колесо так чи ні онлайн", "yesno"], ["підкинути монетку", "coin"], ["орел чи решка", "coin"],
      ["кинути кубик", "d6"], ["випадкове число від 1 до 100", "1..100"], ["так чи ні", "yesno"],
    ],
    stays: [
      "орел птах", "кубик рубика", "число пі", "числа від 1 до 100 англійською", "монета 1 гривня 1996 ціна",
      "з 9 до 17 години",
    ],
  },
  zh: {
    opens: [
      ["我们抛硬币吧", "coin"], ["100到200随机数字", "100..200"], ["1到6选个数", "1..6"], ["在线掷骰子免费", "d6"],
      ["回答我是或否", "yesno"], ["在线抛硬币", "coin"], ["随便说一个1到1000的数字", "1..1000"], ["随机数生成器1到10", "1..10"],
      ["掷二十面骰", "d20"], ["你可以帮我抛一枚硬币吗", "coin"], ["在线免费抛硬币", "coin"], ["请帮我掷一个20面的骰子", "d20"],
      ["快说一个1到3的数字", "1..3"], ["随便挑一个1到12的数", "1..12"], ["在线转盘是或否", "yesno"], ["幫我隨機選1到10的數字", "1..10"],
      ["抛硬币", "coin"], ["擲硬幣", "coin"], ["掷骰子", "d6"], ["20面骰", "d20"], ["随机数1到100", "1..100"],
      ["1到50随机数", "1..50"], ["是还是不是", "yesno"],
    ],
    stays: [
      "硬币收藏", "抛物线", "随机数学", "数字货币", "1到100用英语怎么说", "硬币回收价格", "电话号码", "骰子游戏规则",
    ],
  },
};

const init = () => slot.init({
  template: "{{active_tab}}|{{die_type}}|{{num_min}}..{{num_max}}",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});
const answer = async (query) => {
  const [tab, die, range] = (await slot.execute(query, {})).html.split("|");
  return tab === "dice" ? die : tab === "number" ? range : tab;
};

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the right tab opens, with the range that was asked`, async () => {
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
  for (const query of ["heads up", "dice cream"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["flip a coin", "random number between 1 and 50"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "{{active_tab}}|{{die_type}}|{{num_min}}..{{num_max}}" });
  assert.equal(await slot.trigger("flip a coin"), true);
  assert.equal(await slot.trigger("lass uns eine münze werfen"), false);
});
