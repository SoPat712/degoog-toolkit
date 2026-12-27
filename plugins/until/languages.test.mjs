import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import until from "./index.js";

const NOW = new Date(2026, 11, 26, 15);
await until.init({ readFile: (name) => readFile(new URL(name, import.meta.url), "utf8") });

// The day (and hour) a card counts to, its unit, its direction, and the holiday with its country.
async function show(query, holidayCalendar = "US") {
  until.configure({ topUnits: "2", holidayCalendar });
  if (!until.trigger(query)) return "";
  const { html } = await until.execute(query, { locale: "en" });
  const read = (name) => html.match(new RegExp(`data-until-${name}="([^"]*)"`))?.[1];
  const eyebrow = html.match(/until-card__eyebrow">([\s\S]*?)<\/div>/)[1].replace(/<[^>]+>/g, "").trim();
  const holiday = eyebrow.split(" · ").slice(0, -1).join(" · ");
  return [read("wall").replace("T00:00:00", ""), read("unit"), read("direction"), holiday].join(" ").trim();
}

const OPENS = {
  de: [
    ["wie viele tage bis weihnachten", "2027-12-25 days future Christmas Day · Germany"],
    ["Wieviel Tage noch bis Silvester?", "2026-12-31 days future New Year's Eve · Germany"],
    ["wann ist ostern 2027", "2027-03-28 auto future Easter Sunday · Germany"],
    ["tag der deutschen einheit 2027", "2027-10-03 auto future National Holiday · Germany"],
    ["wie viele tage bis zum 25.12.2027", "2027-12-25 days future"],
    ["wie viele stunden bis 18 uhr", "2026-12-26T18:00:00 hours future"],
    ["wie viele tage seit dem 1. januar 2020", "2020-01-01 days past"],
    ["wann ist muttertag", "2027-05-09 auto future Mother's Day · Germany"],
    ["wann ist sommeranfang", "2027-06-21 auto future First day of summer · Northern Hemisphere"],
    ["weihnachten", "2027-12-25 auto future Christmas Day · Germany"],
    ["seit weihnachten wie viele tage", "2026-12-25 days past Christmas Day · Germany"],
    ["seit dem 1. januar 2020 wie viele tage sind vergangen", "2020-01-01 days past"],
    ["osterdatum 2027", "2027-03-28 auto future Easter Sunday · Germany"],
    ["noch 5 tage bis silvester", "2026-12-31 days future New Year's Eve · Germany"],
    ["wie lange ist weihnachten her", "2026-12-25 auto past Christmas Day · Germany"],
    ["welcher wochentag ist der 8. märz 2027", "2027-03-08 auto future"],
    ["weihnachten in spanien", "2027-12-25 auto future Christmas Day · Spain"],
  ],
  es: [
    ["cuánto falta para año nuevo", "2027-01-01 auto future New Year's Day · Spain"],
    ["cuántos días faltan para navidad", "2027-12-25 days future Christmas Day · Spain"],
    ["cuando es semana santa 2027", "2027-03-21 auto future Holy Week · Spain"],
    ["día de reyes cuándo es", "2027-01-06 auto future Epiphany · Spain"],
    ["cuántos días faltan para el 24 de diciembre de 2027", "2027-12-24 days future"],
    ["cuántas horas faltan para las 18:00", "2026-12-26T18:00:00 hours future"],
    ["días desde el 1 de enero de 2020", "2020-01-01 days past"],
    ["cuándo empieza la primavera", "2027-03-20 auto future First day of spring · Northern Hemisphere"],
    ["navidad", "2027-12-25 auto future Christmas Day · Spain"],
    ["desde el 1 de enero de 2020 cuántos días han pasado", "2020-01-01 days past"],
    ["fecha de pascua 2027", "2027-03-28 auto future Easter Sunday · Spain"],
    ["quedan 5 días para año nuevo", "2027-01-01 days future New Year's Day · Spain"],
    ["hace cuánto fue navidad", "2026-12-25 auto past Christmas Day · Spain"],
    ["cuándo es el 8 de marzo", "2027-03-08 auto future"],
    ["día de la madre en méxico 2027", "2027-05-10 auto future Mother's Day · Mexico"],
  ],
  fr: [
    ["c'est quand halloween déjà", "2027-10-31 auto future Halloween · France"],
    ["combien de jours avant noël", "2027-12-25 days future Christmas Day · France"],
    ["dans combien de jours pâques", "2027-03-28 days future Easter Sunday · France"],
    ["quand est la toussaint", "2027-11-01 auto future All Saints' Day · France"],
    ["c'est quand la fête des mères 2027", "2027-05-30 auto future Mother's Day · France"],
    ["combien de jours avant le 25 décembre 2027", "2027-12-25 days future"],
    ["combien d'heures avant 18h30", "2026-12-26T18:30:00 hours future"],
    ["combien de jours depuis le 14 juillet 2020", "2020-07-14 days past"],
    ["quand commence l'été", "2027-06-21 auto future First day of summer · Northern Hemisphere"],
    ["noël", "2027-12-25 auto future Christmas Day · France"],
    ["depuis le 1er janvier 2020 combien de jours", "2020-01-01 days past"],
    ["date de pâques 2027", "2027-03-28 auto future Easter Sunday · France"],
    ["plus que 5 jours avant le nouvel an", "2027-01-01 days future New Year's Day · France"],
    ["il y a combien de temps noël", "2026-12-25 auto past Christmas Day · France"],
    ["quand est le 8 mars", "2027-03-08 auto future"],
  ],
  it: [
    ["quanti giorni mancano a natale", "2027-12-25 days future Christmas Day · Italia"],
    ["quando è pasqua 2027", "2027-03-28 auto future Easter Sunday · Italia"],
    ["quando è ferragosto", "2027-08-15 auto future Assumption · Italia"],
    ["quanti giorni mancano al 25 aprile 2027", "2027-04-25 days future"],
    ["quante ore mancano alle 18", "2026-12-26T18:00:00 hours future"],
    ["quanti giorni sono passati dal 1 gennaio 2020", "2020-01-01 days past"],
    ["quando inizia la primavera", "2027-03-20 auto future First day of spring · Northern Hemisphere"],
    ["natale", "2027-12-25 auto future Christmas Day · Italia"],
    ["dal 1 gennaio 2020 quanti giorni sono passati", "2020-01-01 days past"],
    ["da pasqua quanti giorni", "2026-04-05 days past Easter Sunday · Italia"],
    ["data di pasqua 2027", "2027-03-28 auto future Easter Sunday · Italia"],
    ["mancano 5 giorni a capodanno", "2027-01-01 days future New Year's Day · Italia"],
    ["quanto tempo fa era natale", "2026-12-25 auto past Christmas Day · Italia"],
    ["quando è l'8 marzo", "2027-03-08 auto future"],
  ],
  pt: [
    ["quantos dias faltam para o natal", "2027-12-25 days future Christmas Day · Brazil"],
    ["quando é a páscoa 2027", "2027-03-28 auto future Easter Sunday · Brazil"],
    ["quando é o carnaval 2027", "2027-02-06 auto future Carnival · Brazil"],
    ["quantos dias faltam para 24 de dezembro de 2027", "2027-12-24 days future"],
    ["quantas horas faltam para as 18h", "2026-12-26T18:00:00 hours future"],
    ["quantos dias desde 1 de janeiro de 2020", "2020-01-01 days past"],
    ["quando é o dia das mães 2027", "2027-05-09 auto future Mother's Day · Brazil"],
    ["desde 1 de janeiro de 2020 quantos dias se passaram", "2020-01-01 days past"],
    ["data da páscoa 2027", "2027-03-28 auto future Easter Sunday · Brazil"],
    ["faltam 5 dias para o ano novo", "2027-01-01 days future New Year's Day · Brazil"],
    ["há quanto tempo foi o natal", "2026-12-25 auto past Christmas Day · Brazil"],
    ["quando é 8 de março", "2027-03-08 auto future"],
  ],
  ru: [
    ["сколько дней до нового года", "2027-01-01 days future New Year's Day · Russia"],
    ["до нового года осталось", "2027-01-01 auto future New Year's Day · Russia"],
    ["когда пасха 2027", "2027-05-02 auto future Orthodox Easter · Russia"],
    ["когда рождество", "2027-01-07 auto future Christmas Day · Russia"],
    ["сколько дней до 25.12.2027", "2027-12-25 days future"],
    ["сколько часов до 18:00", "2026-12-26T18:00:00 hours future"],
    ["сколько дней прошло с 1 января 2020", "2020-01-01 days past"],
    ["когда начинается весна", "2027-03-01 auto future First day of spring · Russia"],
    ["новый год", "2027-01-01 auto future New Year's Day · Russia"],
    ["с 1 января 2020 сколько дней прошло", "2020-01-01 days past"],
    ["сколько дний до нового года", "2027-01-01 days future New Year's Day · Russia"],
    ["дата пасхи 2027", "2027-05-02 auto future Orthodox Easter · Russia"],
    ["осталось 5 дней до нового года", "2027-01-01 days future New Year's Day · Russia"],
    ["как давно был новый год", "2026-01-01 auto past New Year's Day · Russia"],
    ["когда 8 марта", "2027-03-08 auto future"],
  ],
  uk: [
    ["скільки днів до нового року", "2027-01-01 days future New Year · Ukraine"],
    ["коли великдень 2027", "2027-05-02 auto future Orthodox Easter · Ukraine"],
    ["коли різдво", "2027-12-25 auto future Christmas Day · Ukraine"],
    ["скільки днів до 8 березня", "2027-03-08 days future"],
    ["скільки годин до 18:00", "2026-12-26T18:00:00 hours future"],
    ["скільки днів минуло з 1 січня 2020", "2020-01-01 days past"],
    ["коли день незалежності україни", "2027-08-24 auto future Independence Day · Ukraine"],
    ["новий рік", "2027-01-01 auto future New Year · Ukraine"],
    ["з 1 січня 2020 скільки днів минуло", "2020-01-01 days past"],
    ["скільки днив до нового року", "2027-01-01 days future New Year · Ukraine"],
    ["дата великодня 2027", "2027-05-02 auto future Orthodox Easter · Ukraine"],
    ["залишилось 5 днів до нового року", "2027-01-01 days future New Year · Ukraine"],
    ["як давно був новий рік", "2026-01-01 auto past New Year · Ukraine"],
    ["коли 8 березня", "2027-03-08 auto future"],
  ],
  zh: [
    ["离春节还有多少天", "2027-02-06 days future Chinese New Year · China"],
    ["距離中秋節還有幾天", "2027-09-15 days future Mid-Autumn Festival · China"],
    ["国庆节是哪天", "2027-10-01 auto future National Day · China"],
    ["圣诞节还有几天", "2027-12-25 days future Christmas Day · China"],
    ["距离2027年12月25日还有多少天", "2027-12-25 days future"],
    ["离18点还有几个小时", "2026-12-26T18:00:00 hours future"],
    ["从2020年1月1日到现在多少天", "2020-01-01 days past"],
    ["春节", "2027-02-06 auto future Chinese New Year · China"],
    ["从2020年1月1日起多少天了", "2020-01-01 days past"],
    ["复活节日期2027", "2027-03-28 auto future Easter Sunday · United States of America"],
    ["离春节还有24天", "2027-02-06 days future Chinese New Year · China"],
    ["春节过去多久了", "2026-02-17 auto past Chinese New Year · China"],
    ["3月8日是星期几", "2027-03-08 auto future"],
  ],
};

const STAYS_CLOSED = {
  de: ["wie viele tage hat ein jahr", "25. dezember", "wann ist die post offen", "weihnachten rezepte", "noch 3 tage bis zur prüfung", "weihnachten in der schule", "wann ist der 8. märz geboren"],
  es: ["cuántos días tiene un año", "cuánto falta para que termine el partido", "quedan 5 días de vacaciones", "navidad en familia"],
  fr: ["combien de jours dans une année", "quand est né napoléon", "noël en famille", "il y a combien de temps vivaient les dinosaures"],
  it: ["quanti giorni ha un anno", "quando è nato dante", "natale in casa cupiello", "quanto tempo fa è morto dante"],
  pt: ["natal", "quantos dias tem um ano", "quando é o jogo do brasil", "há quanto tempo acabou a guerra"],
  ru: ["сколько дней в году", "когда родился пушкин", "новый год в кругу семьи", "сколько дней как болит горло"],
  uk: ["скільки днів у році", "коли народився шевченко", "скільки днів відпустки"],
  zh: ["什么时候立春", "一年有多少天", "国庆节去哪玩", "春节放假安排", "3月8日活动"],
};

for (const lang of Object.keys(OPENS)) {
  test(`searches in ${lang} count to the right day`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: NOW.getTime() });
    for (const [query, card] of OPENS[lang]) assert.equal(await show(query), card, query);
    for (const query of STAYS_CLOSED[lang]) assert.equal(await show(query), "", query);
  });
}

test("a chosen calendar decides which country's day it is", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW.getTime() });
  for (const [query, calendar, card] of [
    ["quando é o dia da mãe 2027", "PT", "2027-05-02 auto future Mother's Day · Portugal"],
    ["wann ist nationalfeiertag", "CH", "2027-08-01 auto future National Holiday · Switzerland"],
    ["wann ist nationalfeiertag", "AT", "2027-10-26 auto future National Holiday · Austria"],
    ["cuándo es el día de la independencia", "MX", "2027-09-16 auto future Independence Day · Mexico"],
  ]) assert.equal(await show(query, calendar), card, `${query} (${calendar})`);
});

test("bang commands read other languages too, a bare date included", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW.getTime() });
  assert.match(await show("!until 25. dezember"), /^2027-12-25 /);
  assert.match(await show("!until 圣诞节"), /^2027-12-25 .* · China$/);
});

test("names and titles that English shares with another language stay closed", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW.getTime() });
  for (const query of ["corpus christi", "countdown 2019"]) assert.equal(until.trigger(query), false, query);
  for (const query of ["corpus christi 2027", "countdown 2027"]) assert.equal(until.trigger(query), true, query);
});

test("without its files the plugin still answers English searches", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW.getTime() });
  t.after(() => until.init({ readFile: (name) => readFile(new URL(name, import.meta.url), "utf8") }));
  await until.init({});
  assert.match(await show("days until christmas"), /^2027-12-25 days future/);
  assert.equal(await show("wie viele tage bis weihnachten"), "");
});
