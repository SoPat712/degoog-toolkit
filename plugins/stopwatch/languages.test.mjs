import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

const SEARCHES = {
  de: {
    opens: [
      ["timer für den kuchen 40 minuten", "timer|2400|true"],
      ["erinner mich in zwei stunden", "timer|7200|true"], ["stell den timer auf 90 sekunden", "timer|90|true"],
      ["online stoppuhr kostenlos", "stopwatch|300|false"], ["15 min timer für mittagsschlaf", "timer|900|true"],
      ["kannst du bitte einen timer auf 20 minuten stellen", "timer|1200|true"],
      ["wecker in 10 min", "timer|600|true"], ["timer eineinhalb stunden", "timer|5400|true"],
      ["timer 25 min lernen", "timer|1500|true"],
      ["kannst du mir bitte mal einen timer auf 12 minuten stellen", "timer|720|true"],
      ["mach mal nen timer für die nudeln 9 minuten", "timer|540|true"],
      ["ich hätte gern eine eieruhr für 6 minuten", "timer|360|true"],
      ["timer online kostenlos 20 min", "timer|1200|true"], ["timer 1 std 15 min", "timer|4500|true"],
      ["timer auf eineinhalb stunden", "timer|5400|true"],
      ["stell einen countdown von 10 sekunden", "timer|10|true"],
      ["weck mich bitte in einer halben stunde", "timer|1800|true"],
      ["erinnere mich in 45 minuten an die wäsche", "timer|2700|true"], ["fünf minuten timer", "timer|300|true"],
      ["wo finde ich eine stoppuhr online", "stopwatch|300|false"],
      ["ich brauche mal schnell eine stoppuhr", "stopwatch|300|false"],
      ["bitte stoppuhr starten", "stopwatch|300|true"], ["timer 1:30", "timer|90|true"],
      ["sag mir in zehn minuten bescheid", "timer|600|true"], ["kurzzeitwecker 25 minuten", "timer|1500|true"],
      ["timer fürs lernen 25 minuten", "timer|1500|true"],
      ["timer von zwei minuten zum zähneputzen", "timer|120|true"], ["viertelstunde timer", "timer|900|true"],
      ["timer 5 minuten", "timer|300|true"], ["Eieruhr 7 Minuten", "timer|420|true"],
      ["stelle einen timer auf 20 minuten", "timer|1200|true"], ["timer eine halbe stunde", "timer|1800|true"],
      ["timer 1 stunde und 30 minuten", "timer|5400|true"], ["timer 1,5 stunden", "timer|5400|true"],
      ["timer anderthalb stunden", "timer|5400|true"], ["eieruhr 5:30", "timer|330|true"],
      ["timer stellen", "timer|300|false"], ["stoppuhr starten", "stopwatch|300|true"],
    ],
    stays: [
      "wecker auf 7 uhr stellen", "countdown bis weihnachten", "5 minuten terrine", "eieruhr kaufen",
      "zeitschaltuhr 24 stunden", "kuchen 40 minuten bei 180 grad", "wie lange kocht man eier",
      "stoppuhr kaufen", "wecker um 7 uhr", "in 10 minuten in berlin", "nudeln kochen 9 minuten",
      "eine halbe stunde", "countdown silvester", "timer powerpoint 5 minuten", "zug in 20 minuten",
    ],
  },
  es: {
    opens: [
      ["temporizador 40 minutos para el pastel", "timer|2400|true"],
      ["recuérdame en dos horas", "timer|7200|true"], ["pon el temporizador a 90 segundos", "timer|90|true"],
      ["cronómetro online gratis", "stopwatch|300|false"], ["timer 15 min para la siesta", "timer|900|true"],
      ["puedes poner un temporizador de 20 minutos", "timer|1200|true"], ["alarma en 10 min", "timer|600|true"],
      ["temporizador hora y media", "timer|5400|true"], ["temporizador 25 min estudiar", "timer|1500|true"],
      ["me puedes poner un temporizador de 12 minutos por favor", "timer|720|true"],
      ["necesito un temporizador para la pasta de 9 minutos", "timer|540|true"],
      ["temporizador online gratis 20 min", "timer|1200|true"],
      ["temporizador 1 hora 15 minutos", "timer|4500|true"], ["temporizador de hora y media", "timer|5400|true"],
      ["pon una cuenta atrás de 10 segundos", "timer|10|true"],
      ["despiértame en media hora por favor", "timer|1800|true"],
      ["recuérdame en 45 minutos sacar la ropa", "timer|2700|true"],
      ["cinco minutos temporizador", "timer|300|true"],
      ["dónde hay un cronómetro online", "stopwatch|300|false"],
      ["quiero un cronómetro gratis", "stopwatch|300|false"], ["iniciar el cronómetro", "stopwatch|300|true"],
      ["avísame dentro de diez minutos", "timer|600|true"],
      ["reloj temporizador de 25 minutos para estudiar", "timer|1500|true"],
      ["temporizador de dos minutos para lavarse los dientes", "timer|120|true"],
      ["temporizador de un cuarto de hora", "timer|900|true"], ["cronómetro de 3 minutos", "timer|180|true"],
      ["alarma en 20 minutos", "timer|1200|true"], ["temporizador de 10 minutos", "timer|600|true"],
      ["temporizador media hora", "timer|1800|true"], ["temporizador 1 hora 30", "timer|5400|true"],
      ["temporizador una hora y media", "timer|5400|true"], ["cuenta regresiva de 5 minutos", "timer|300|true"],
      ["temporizador tres minutos y medio", "timer|210|true"], ["alarma en 15 minutos", "timer|900|true"],
      ["cronometro online", "stopwatch|300|false"],
    ],
    stays: [
      "cuenta regresiva año nuevo 2027", "temporizador de riego", "alarma casa", "media hora",
      "pastel 40 minutos 180 grados", "cuánto tiempo se cuece un huevo", "cronómetro casio precio",
      "alarma a las 7", "en 10 minutos en madrid", "pasta 9 minutos", "temporizador riego jardín",
      "cuenta atrás navidad", "receta en 30 minutos",
    ],
  },
  fr: {
    opens: [
      ["minuteur 40 minutes pour le gâteau", "timer|2400|true"],
      ["rappelle moi dans deux heures", "timer|7200|true"],
      ["mets le minuteur sur 90 secondes", "timer|90|true"],
      ["chronomètre en ligne gratuit", "stopwatch|300|false"], ["timer 15 min pour la sieste", "timer|900|true"],
      ["tu peux mettre un minuteur de 20 minutes", "timer|1200|true"], ["alarme dans 10 min", "timer|600|true"],
      ["minuteur une heure et demie", "timer|5400|true"], ["minuteur 25 min révisions", "timer|1500|true"],
      ["tu peux me mettre un minuteur de 12 minutes s'il te plaît", "timer|720|true"],
      ["il me faut un minuteur pour les pâtes de 9 minutes", "timer|540|true"],
      ["minuteur en ligne gratuit 20 min", "timer|1200|true"],
      ["minuteur 1 heure 15 minutes", "timer|4500|true"], ["minuteur d'une heure et demie", "timer|5400|true"],
      ["lance un compte à rebours de 10 secondes", "timer|10|true"],
      ["réveille-moi dans une demi-heure s'il te plaît", "timer|1800|true"],
      ["rappelle-moi dans 45 minutes de sortir le linge", "timer|2700|true"],
      ["cinq minutes minuteur", "timer|300|true"], ["où est le chronomètre en ligne", "stopwatch|300|false"],
      ["je voudrais un chronomètre gratuit", "stopwatch|300|false"],
      ["démarre le chronomètre", "stopwatch|300|true"], ["préviens-moi dans dix minutes", "timer|600|true"],
      ["minuteur de 25 minutes pour réviser", "timer|1500|true"],
      ["minuteur de deux minutes pour se brosser les dents", "timer|120|true"],
      ["minuteur d'un quart d'heure", "timer|900|true"], ["chrono de 3 minutes", "timer|180|true"],
      ["alarme dans 20 minutes", "timer|1200|true"], ["minuteur une heure trente", "timer|5400|true"],
      ["minuteur 1h30", "timer|5400|true"], ["minuteur 1 heure 30", "timer|5400|true"],
      ["minuteur 5 min 30", "timer|330|true"], ["minuteur 1h05", "timer|3900|true"],
      ["minuteur une demi-heure", "timer|1800|true"], ["compte à rebours 15 minutes", "timer|900|true"],
      ["minuteur deux heures quinze", "timer|8100|true"], ["chronomètre", "stopwatch|300|false"],
    ],
    stays: [
      "réveil 7h", "réveil à 6h30", "compte à rebours noël", "minuterie escalier",
      "gâteau 40 minutes 180 degrés", "combien de temps cuire un œuf", "chronomètre casio prix", "réveil à 7h",
      "réveil 7h30", "dans 10 minutes à paris", "cuisson pâtes 9 minutes", "une demi-heure",
      "recette en 30 minutes",
    ],
  },
  it: {
    opens: [
      ["timer 40 minuti per la torta", "timer|2400|true"], ["ricordamelo tra due ore", "timer|7200|true"],
      ["metti il timer a 90 secondi", "timer|90|true"], ["cronometro online gratis", "stopwatch|300|false"],
      ["timer 15 min per il pisolino", "timer|900|true"],
      ["puoi impostare un timer di 20 minuti", "timer|1200|true"], ["sveglia tra 10 min", "timer|600|true"],
      ["timer un'ora e mezza", "timer|5400|true"], ["timer 25 min studio", "timer|1500|true"],
      ["mi puoi mettere un timer di 12 minuti per favore", "timer|720|true"],
      ["mi serve un timer per la pasta di 9 minuti", "timer|540|true"],
      ["timer online gratis 20 minuti", "timer|1200|true"], ["timer 1 ora e 15 minuti", "timer|4500|true"],
      ["timer di un'ora e mezza", "timer|5400|true"],
      ["avvia un conto alla rovescia di 10 secondi", "timer|10|true"],
      ["svegliami tra mezz'ora per favore", "timer|1800|true"],
      ["ricordami tra 45 minuti di togliere il bucato", "timer|2700|true"],
      ["cinque minuti timer", "timer|300|true"], ["dov'è un cronometro online", "stopwatch|300|false"],
      ["vorrei un cronometro gratis", "stopwatch|300|false"],
      ["fai partire il cronometro", "stopwatch|300|true"], ["avvisami tra dieci minuti", "timer|600|true"],
      ["timer di 25 minuti per studiare", "timer|1500|true"],
      ["timer di due minuti per lavarsi i denti", "timer|120|true"],
      ["timer di un quarto d'ora", "timer|900|true"], ["cronometro di 3 minuti", "timer|180|true"],
      ["sveglia tra 20 minuti", "timer|1200|true"], ["timer un'ora e trenta", "timer|5400|true"],
      ["imposta un timer di 15 minuti", "timer|900|true"], ["timer mezz'ora", "timer|1800|true"],
      ["timer 5 minuti e 30 secondi", "timer|330|true"], ["conto alla rovescia 10 minuti", "timer|600|true"],
      ["cronometro online", "stopwatch|300|false"],
    ],
    stays: [
      "conto alla rovescia capodanno 2027", "sveglia ore 7", "cronometro casio", "timer irrigazione",
      "torta 40 minuti 180 gradi", "quanto cuociono le uova", "cronometro casio prezzo", "sveglia alle 7",
      "tra 10 minuti a roma", "pasta 9 minuti", "mezz'ora", "conto alla rovescia natale", "ricetta in 30 minuti",
      "timer lavastoviglie bosch",
    ],
  },
  pt: {
    opens: [
      ["timer 40 minutos para o bolo", "timer|2400|true"], ["me lembra em duas horas", "timer|7200|true"],
      ["coloca o temporizador em 90 segundos", "timer|90|true"],
      ["cronômetro online grátis", "stopwatch|300|false"], ["timer 15 min pra soneca", "timer|900|true"],
      ["voce pode colocar um timer de 20 minutos", "timer|1200|true"], ["alarme em 10 min", "timer|600|true"],
      ["timer uma hora e meia", "timer|5400|true"], ["timer 25 min estudar", "timer|1500|true"],
      ["você pode colocar um timer de 12 minutos por favor", "timer|720|true"],
      ["preciso de um temporizador para o macarrão de 9 minutos", "timer|540|true"],
      ["timer online grátis 20 minutos", "timer|1200|true"],
      ["temporizador 1 hora e 15 minutos", "timer|4500|true"],
      ["temporizador de uma hora e meia", "timer|5400|true"],
      ["inicia uma contagem regressiva de 10 segundos", "timer|10|true"],
      ["me acorda em meia hora por favor", "timer|1800|true"],
      ["me lembra em 45 minutos de tirar a roupa", "timer|2700|true"], ["cinco minutos timer", "timer|300|true"],
      ["onde está o cronômetro online", "stopwatch|300|false"],
      ["quero um cronômetro grátis", "stopwatch|300|false"], ["iniciar o cronômetro", "stopwatch|300|true"],
      ["me avisa daqui a dez minutos", "timer|600|true"],
      ["timer de 25 minutos para estudar", "timer|1500|true"],
      ["timer de dois minutos para escovar os dentes", "timer|120|true"],
      ["temporizador de um quarto de hora", "timer|900|true"], ["cronômetro de 3 minutos", "timer|180|true"],
      ["alarme em 20 minutos", "timer|1200|true"], ["bota um timer aí de 5 minutinhos", "timer|300|true"],
      ["temporizador de meia hora", "timer|1800|true"], ["temporizador 1 hora e 30 minutos", "timer|5400|true"],
      ["contagem regressiva de 30 segundos", "timer|30|true"],
      ["contagem decrescente 5 minutos", "timer|300|true"], ["alarme daqui a 15 minutos", "timer|900|true"],
      ["cronômetro", "stopwatch|300|false"],
    ],
    stays: [
      "contagem regressiva natal 2026", "alarme residencial", "temporizador tomada", "meia hora",
      "bolo 40 minutos 180 graus", "quanto tempo cozinha o ovo", "cronômetro casio preço", "alarme para as 7",
      "em 10 minutos em lisboa", "macarrão 9 minutos", "contagem regressiva natal", "receita em 30 minutos",
      "temporizador de tomada",
    ],
  },
  ru: {
    opens: [
      ["таймер 40 минут на пирог", "timer|2400|true"], ["напомни через два часа", "timer|7200|true"],
      ["поставь таймер на 90 секунд", "timer|90|true"], ["секундомер онлайн бесплатно", "stopwatch|300|false"],
      ["таймер 15 мин для сна", "timer|900|true"], ["можешь поставить таймер на 20 минут", "timer|1200|true"],
      ["будильник через 10 мин", "timer|600|true"], ["таймер полтора часа", "timer|5400|true"],
      ["таймер 25 мин учеба", "timer|1500|true"],
      ["можешь поставить мне таймер на 12 минут пожалуйста", "timer|720|true"],
      ["мне нужен таймер для макарон на 9 минут", "timer|540|true"],
      ["таймер онлайн бесплатно 20 минут", "timer|1200|true"], ["таймер на 1 час 15 минут", "timer|4500|true"],
      ["таймер на полтора часа", "timer|5400|true"], ["запусти обратный отсчёт на 10 секунд", "timer|10|true"],
      ["разбуди меня через полчаса пожалуйста", "timer|1800|true"],
      ["напомни мне через 45 минут вытащить бельё", "timer|2700|true"], ["пять минут таймер", "timer|300|true"],
      ["где секундомер онлайн", "stopwatch|300|false"], ["хочу секундомер бесплатно", "stopwatch|300|false"],
      ["запусти секундомер", "stopwatch|300|true"], ["предупреди меня через десять минут", "timer|600|true"],
      ["таймер на 25 минут для учёбы", "timer|1500|true"],
      ["таймер на две минуты для чистки зубов", "timer|120|true"], ["таймер на четверть часа", "timer|900|true"],
      ["секундомер на 3 минуты", "timer|180|true"], ["будильник через 20 минут", "timer|1200|true"],
      ["таймер на час", "timer|3600|true"], ["таймер на 2 с половиной часа", "timer|9000|true"],
      ["поставь таймер на 15 минут", "timer|900|true"], ["таймер на полчаса", "timer|1800|true"],
      ["таймер на час 20 минут", "timer|4800|true"], ["таймер на 2 часа 15 минут 30 секунд", "timer|8130|true"],
      ["таймер двадцать пять минут", "timer|1500|true"], ["таймер 10:00", "timer|600|true"],
      ["секундомер онлайн", "stopwatch|300|false"],
    ],
    stays: [
      "будильник на 7 часов", "обратный отсчет до нового года", "таймер для розетки", "полчаса",
      "пирог 40 минут рецепт", "сколько варить яйца", "секундомер купить", "будильник на 7 утра",
      "через 10 минут в москве", "макароны 9 минут", "обратный отсчёт до нового года", "рецепт за 30 минут",
      "таймер розетка механический",
    ],
  },
  uk: {
    opens: [
      ["таймер 40 хвилин на пиріг", "timer|2400|true"], ["нагадай через дві години", "timer|7200|true"],
      ["постав таймер на 90 секунд", "timer|90|true"], ["секундомір онлайн безкоштовно", "stopwatch|300|false"],
      ["таймер 15 хв для сну", "timer|900|true"], ["можеш поставити таймер на 20 хвилин", "timer|1200|true"],
      ["будильник через 10 хв", "timer|600|true"], ["таймер півтори години", "timer|5400|true"],
      ["таймер 25 хв навчання", "timer|1500|true"],
      ["можеш поставити мені таймер на 12 хвилин будь ласка", "timer|720|true"],
      ["мені потрібен таймер для макаронів на 9 хвилин", "timer|540|true"],
      ["таймер онлайн безкоштовно 20 хвилин", "timer|1200|true"],
      ["таймер на 1 годину 15 хвилин", "timer|4500|true"], ["таймер на півтори години", "timer|5400|true"],
      ["запусти зворотний відлік на 10 секунд", "timer|10|true"],
      ["розбуди мене через півгодини будь ласка", "timer|1800|true"], ["п'ять хвилин таймер", "timer|300|true"],
      ["де секундомір онлайн", "stopwatch|300|false"], ["хочу секундомір безкоштовно", "stopwatch|300|false"],
      ["запусти секундомір", "stopwatch|300|true"], ["попередь мене через десять хвилин", "timer|600|true"],
      ["таймер на 25 хвилин для навчання", "timer|1500|true"],
      ["таймер на дві хвилини для чищення зубів", "timer|120|true"],
      ["таймер на чверть години", "timer|900|true"], ["секундомір на 3 хвилини", "timer|180|true"],
      ["будильник через 20 хвилин", "timer|1200|true"], ["таймер на годину", "timer|3600|true"],
      ["постав таймер на 15 хвилин", "timer|900|true"], ["таймер на півгодини", "timer|1800|true"],
      ["таймер 1 година 30 хвилин", "timer|5400|true"], ["зворотний відлік 10 хвилин", "timer|600|true"],
      ["секундомір", "stopwatch|300|false"],
    ],
    stays: [
      "будильник на 7 годин", "зворотний відлік до нового року", "хвилина мовчання", "пиріг 40 хвилин рецепт",
      "скільки варити яйця", "секундомір купити", "будильник на 7 ранку", "через 10 хвилин у києві",
      "макарони 9 хвилин", "півгодини", "рецепт за 30 хвилин", "таймер розетка механічний",
    ],
  },
  zh: {
    opens: [
      ["烤蛋糕40分钟定时", "timer|2400|true"], ["两个小时后提醒我", "timer|7200|true"], ["倒计时90秒", "timer|90|true"],
      ["在线秒表免费", "stopwatch|300|false"], ["午睡15分钟闹钟", "timer|900|true"], ["能帮我设20分钟的计时器吗", "timer|1200|true"],
      ["闹钟10分钟后", "timer|600|true"], ["计时一个半小时", "timer|5400|true"], ["学习25分钟倒计时", "timer|1500|true"],
      ["可以帮我设一个12分钟的计时器吗", "timer|720|true"], ["我需要一个煮面用的9分钟计时器", "timer|540|true"],
      ["免费在线20分钟计时器", "timer|1200|true"], ["计时器1小时15分钟", "timer|4500|true"], ["一个半小时的计时器", "timer|5400|true"],
      ["开始10秒倒计时", "timer|10|true"], ["请半小时后叫醒我", "timer|1800|true"], ["45分钟后提醒我", "timer|2700|true"],
      ["五分钟计时器", "timer|300|true"], ["有没有在线秒表", "stopwatch|300|false"], ["我要一个免费的秒表", "stopwatch|300|false"],
      ["打开秒表", "stopwatch|300|true"], ["十分钟后提醒我一下", "timer|600|true"], ["学习用25分钟计时器", "timer|1500|true"],
      ["刷牙两分钟计时", "timer|120|true"], ["一刻钟计时器", "timer|900|true"], ["3分钟秒表", "timer|180|true"],
      ["過20分鐘叫我", "timer|1200|true"], ["幫我設定三分鐘的泡麵計時器", "timer|180|true"], ["倒计时10分钟", "timer|600|true"],
      ["倒計時 10 分鐘", "timer|600|true"], ["半小时倒计时", "timer|1800|true"], ["1小时30分钟倒计时", "timer|5400|true"],
      ["倒计时5分30秒", "timer|330|true"], ["两个半小时计时器", "timer|9000|true"], ["二十五分钟计时器", "timer|1500|true"],
      ["番茄钟", "timer|1500|true"], ["在线秒表", "stopwatch|300|false"],
    ],
    stays: [
      "高考倒计时", "倒计时100天", "定时炸弹", "7时闹钟", "半小时", "蛋糕烤40分钟180度", "鸡蛋煮多久", "秒表多少钱", "早上7点闹钟", "10分钟到北京", "煮面9分钟",
      "新年倒计时", "30分钟食谱", "定时器插座",
    ],
  },
};

const init = () => slot.init({
  template: "{{mode}}|{{duration_seconds}}|{{autostart}}",
  readFile: (file) => readFile(new URL(`./${file}`, import.meta.url), "utf8"),
});
const answer = async (query) => (await slot.execute(query, {})).html;

for (const [lang, { opens, stays }] of Object.entries(SEARCHES)) {
  test(`${lang}: the timer runs for as long as was asked`, async () => {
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
  for (const query of ["555 timer", "timer 5 10", "countdown online", "countdown to christmas"]) assert.equal(await slot.trigger(query), false, query);
  for (const query of ["timer 5 minutes", "stopwatch"]) assert.equal(await slot.trigger(query), true, query);
});

test("without its phrase files the card still answers English searches", async () => {
  await slot.init({ template: "{{mode}}|{{duration_seconds}}|{{autostart}}" });
  assert.equal(await slot.trigger("timer 5 minutes"), true);
  assert.equal(await slot.trigger("timer für den kuchen 40 minuten"), false);
});
