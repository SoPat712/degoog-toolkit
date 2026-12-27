import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      "mein internet wie schnell ist das grade",
      "internet geschwindigkeit testen", "internetgeschwindigkeit messen", "wie schnell ist mein internet",
      "wlan geschwindigkeit testen", "meine internetgeschwindigkeit jetzt",
      "handy internet geschwindigkeit testen", "download geschwindigkeit messen", "wie gut ist mein wlan",
      "internet messen", "wie schnell ist unser wlan zuhause", "geschwindigkeitstest internet",
      "kannst du mal bitte meine internetgeschwindigkeit messen", "wie viel mbit kommen gerade bei mir an",
      "speedtest für mein wlan zuhause", "dsl geschwindigkeit online kostenlos testen",
    ],
    stays: [
      "geschwindigkeitsbegrenzung autobahn", "internet anbieter vergleich", "schreibgeschwindigkeit testen",
      "geschwindigkeit auto messen", "wie viel mbit braucht netflix", "glasfaser verfügbarkeit",
    ],
  },
  es: {
    opens: [
      "test de velocidad", "medir velocidad de internet", "test velocidad wifi",
      "qué velocidad de internet tengo", "mi velocidad de internet ahora", "test velocidad internet móvil",
      "medir velocidad de descarga", "qué tan bueno es mi internet", "medir internet",
      "que tan rapido es el wifi de mi casa", "test de velocidad de internet",
      "puedes medir la velocidad de mi internet por favor", "cuántos megas tengo ahora mismo en casa",
      "test de velocidad para mi wifi en casa", "medir gratis online la velocidad de la fibra",
    ],
    stays: [
      "velocidad de la luz", "internet barato", "test de velocidad de lectura", "proveedor de internet",
      "test de velocidad moto", "contraseña del wifi", "internet más barato",
    ],
  },
  fr: {
    opens: [
      "c'est quoi mon débit internet",
      "test de débit", "vitesse internet", "tester ma connexion internet", "quel est mon débit internet",
      "ma vitesse internet maintenant", "test débit internet mobile", "mesurer vitesse de téléchargement",
      "ma connexion est elle bonne", "quelle est la vitesse de mon wifi", "test de vitesse internet",
      "peux-tu mesurer la vitesse de ma connexion s'il te plaît", "combien de mégas j'ai en ce moment chez moi",
      "test de débit pour mon wifi à la maison", "est-ce que ma connexion est rapide",
    ],
    stays: [
      "débit cardiaque", "limitation de vitesse", "test vitesse de frappe", "fournisseur internet",
      "vitesse tgv", "mot de passe wifi", "vitesse de la lumière", "carte réseau mobile",
    ],
  },
  it: {
    opens: [
      "test velocità internet", "misurare velocità internet", "quanto è veloce il mio internet",
      "verifica velocità linea", "la mia velocità internet adesso", "test velocità internet mobile",
      "misurare velocità di download", "quanto è buona la mia connessione", "misurare internet",
      "quanto è veloce il mio wifi", "test di velocità internet",
      "puoi misurare la velocità della mia connessione per favore", "quanti mega ho in questo momento a casa",
      "test velocità per il mio wifi di casa", "misurare gratis online la velocità della fibra",
    ],
    stays: [
      "velocità della luce", "offerte internet casa", "velocità di lettura test", "operatore internet",
      "velocità treno", "password del wifi", "copertura rete mobile",
    ],
  },
  pt: {
    opens: [
      "minha internet ta a quantos mega",
      "teste de velocidade", "medir velocidade da internet", "velocidade do meu wifi",
      "qual a velocidade da minha internet", "minha velocidade de internet agora",
      "teste velocidade internet celular", "medir velocidade de download", "minha internet está boa",
      "medir internet", "quao rapido é o meu wifi", "teste de velocidade da internet",
      "você pode medir a velocidade da minha internet por favor", "quantos megas eu tenho agora em casa",
      "teste de velocidade para o meu wifi de casa", "medir grátis online a velocidade da fibra",
    ],
    stays: [
      "velocidade máxima", "internet fibra", "teste de velocidade de digitação", "operadora de internet",
      "velocidade avião", "senha do wifi", "velocidade da luz", "cobertura rede móvel",
    ],
  },
  ru: {
    opens: [
      "проверить скорость интернета", "скорость интернета", "тест скорости интернета",
      "какая у меня скорость интернета", "моя скорость интернета сейчас",
      "проверить скорость мобильного интернета", "проверить скорость скачивания", "хороший ли у меня интернет",
      "проверить интернет", "какая скорость у моего вайфая",
      "можешь измерить скорость моего интернета пожалуйста", "сколько мегабит у меня сейчас дома",
      "тест скорости для моего вайфая дома", "бесплатно онлайн замерить скорость оптоволокна",
    ],
    stays: [
      "скорость света", "интернет магазин", "скорость печати тест", "провайдер интернета", "скорость машины",
      "пароль от вайфая", "отключили интернет",
    ],
  },
  uk: {
    opens: [
      "перевірити швидкість інтернету", "швидкість інтернету", "тест швидкості інтернету", "спідтест",
      "моя швидкість інтернету зараз", "перевірити швидкість мобільного інтернету",
      "перевірити швидкість завантаження", "чи хороший у мене інтернет", "перевірити інтернет",
      "яка швидкість мого вайфаю", "можеш виміряти швидкість мого інтернету будь ласка",
      "скільки мегабіт у мене зараз вдома", "тест швидкості для мого вайфаю вдома",
      "безкоштовно онлайн заміряти швидкість оптоволокна",
    ],
    stays: [
      "швидкість світла", "інтернет магазин", "швидкість друку тест", "провайдер інтернету", "швидкість машини",
      "пароль від вайфаю", "вимкнули інтернет",
    ],
  },
  zh: {
    opens: [
      "我家wifi网速有多快",
      "测网速", "測網速", "网速测试", "宽带测速", "我的网速是多少", "我现在的网速是多少", "手机网速测试", "测下载速度", "我家网络好不好", "我家wifi有多快", "网络测速",
      "你可以帮我测一下我家的网速吗", "帮我看看现在的网速", "想知道我家网络速度",
    ],
    stays: [
      "光速", "网速慢怎么办", "打字速度测试", "网络运营商", "火车速度", "wifi密码忘了", "光速是多少", "网络断了",
    ],
  },
};

const init = () => slot.init({
  template: "<div></div>",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: a question about the connection opens the speed test`, async () => {
    await init();
    for (const query of opens) assert.equal(await slot.trigger(query), true, query);
    for (const query of stays) assert.equal(await slot.trigger(query), false, query);
  });
}

test("English searches are answered as before", async () => {
  await init();
  for (const query of ["speed", "bandwidth", "reading speed test"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["speed test", "internet speed"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "<div></div>" });
  assert.equal(await slot.trigger("speed test"), true);
  assert.equal(await slot.trigger("internet geschwindigkeit testen"), false);
});
