import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      ["metronom auf 85 stellen", "85"], ["metronom für geige 70 bpm", "70"], ["online metronom 120", "120"],
      ["wo ist das metronom", "120"], ["metronom", "120"], ["metronom 100", "100"], ["metronom 60 bpm", "60"],
      ["metronom 80 schläge pro minute", "80"], ["online metronom", "120"],
    ],
    stays: [
      "metronom fahrplan", "techno 140 bpm", "ruhepuls 60 schläge pro minute", "geige kaufen",
      "takt der musik erklärt",
    ],
  },
  es: {
    opens: [
      ["poner metrónomo en 85", "85"], ["metrónomo para violín 70 bpm", "70"], ["metronomo en linea 120", "120"],
      ["donde esta el metronomo", "120"], ["metrónomo 90 bpm", "90"], ["metronomo online", "120"],
      ["metrónomo a 100", "100"], ["metrónomo 80 pulsaciones por minuto", "80"],
    ],
    stays: [
      "90 pulsaciones por minuto", "canciones 120 bpm", "tempo musical", "violín precio", "que es el ritmo",
    ],
  },
  fr: {
    opens: [
      ["régler métronome à 85", "85"], ["métronome pour violon 70 bpm", "70"], ["metronome en ligne 120", "120"],
      ["où est le métronome", "120"], ["métronome en ligne", "120"], ["métronome à 90", "90"],
      ["métronome 100 battements par minute", "100"], ["metronome tempo 75", "75"],
    ],
    stays: [
      "tempo edf", "musique 120 bpm", "100 battements par minute", "violon prix", "c'est quoi le rythme",
    ],
  },
  it: {
    opens: [
      ["impostare metronomo a 85", "85"], ["metronomo per violino 70 bpm", "70"],
      ["metronomo online 120", "120"], ["apri il metronomo", "120"], ["metronomo", "120"],
      ["metronomo a 95 bpm", "95"], ["metronomo 100 battiti al minuto", "100"], ["metronomo online", "120"],
    ],
    stays: [
      "tempo roma domani", "canzoni 120 bpm", "battiti al minuto normali", "violino prezzo", "cos'è il ritmo",
    ],
  },
  pt: {
    opens: [
      ["colocar metrônomo em 85", "85"], ["metrônomo para violino 70 bpm", "70"],
      ["metronomo online 120", "120"], ["abrir metronomo", "120"], ["metrônomo online", "120"],
      ["metrónomo 100", "100"], ["metrônomo 85 batidas por minuto", "85"], ["metrônomo 60 bpm", "60"],
    ],
    stays: [
      "músicas 130 bpm para treinar",
      "tempo em lisboa", "músicas 120 bpm", "batimentos por minuto normal", "violino preço", "o que é ritmo",
    ],
  },
  ru: {
    opens: [
      ["установить метроном на 85", "85"], ["метроном для скрипки 70 bpm", "70"], ["метроном онлайн 120", "120"],
      ["открой метроном", "120"], ["метроном", "120"], ["метроном 80 ударов в минуту", "80"],
      ["включи метроном 75", "75"], ["метроном 60 уд/мин", "60"],
    ],
    stays: [
      "пульс 80 ударов в минуту", "музыка 120 bpm", "пульс 120", "скрипка купить", "что такое ритм",
    ],
  },
  uk: {
    opens: [
      ["встановити метроном на 85", "85"], ["метроном для скрипки 70 ударів", "70"],
      ["метроном онлайн 120", "120"], ["відкрий метроном", "120"], ["метроном", "120"],
      ["метроном 90 ударів на хвилину", "90"], ["метроном онлайн", "120"], ["метроном 100", "100"],
    ],
    stays: [
      "пульс 80 ударів на хвилину", "музика 120 bpm", "темп", "скрипка купити", "що таке ритм",
    ],
  },
  zh: {
    opens: [
      ["节拍器设到85", "85"], ["练小提琴节拍器70bpm", "70"], ["在线节拍器120", "120"], ["打开节拍器", "120"], ["节拍器 100", "100"],
      ["节拍器80bpm", "80"], ["在线节拍器", "120"], ["節拍器 90", "90"], ["每分钟60拍节拍器", "60"],
    ],
    stays: [
      "节拍", "心跳每分钟80下", "120 bpm 音乐", "小提琴价格", "什么是节奏",
    ],
  },
};

const init = () => slot.init({
  template: "{{default_bpm}}",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});
const answer = async (query) => (await slot.execute(query, {})).html;

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the metronome starts at the tempo that was asked`, async () => {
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
  for (const query of ["120", "bpm test"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["metronome", "metronome 90"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "{{default_bpm}}" });
  assert.equal(await slot.trigger("metronome"), true);
  assert.equal(await slot.trigger("metronom auf 85 stellen"), false);
});
