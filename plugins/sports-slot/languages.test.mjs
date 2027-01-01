import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { slot, sportsDataTestHelpers } from "./index.js";

const { parseQuery, parseRosterQuery, readQuery } = sportsDataTestHelpers;

const team = (id, displayName, abbreviation) => ({ id, displayName, abbreviation });
const LAKERS = team("13", "Los Angeles Lakers", "LAL");
const CELTICS = team("2", "Boston Celtics", "BOS");
const HOUR = 3600 * 1000;
const START = Math.floor(Date.now() / HOUR) * HOUR;
// The card only answers for the season being played, which changes every summer.
const SEASON_START = new Date().getFullYear() - (new Date().getMonth() < 7 ? 1 : 0);
const SEASON = `${SEASON_START}/${String(SEASON_START + 1).slice(2)}`;

function game(id, state, date) {
  const played = state === "post";
  return {
    id, date: new Date(date).toISOString(), competitions: [{
      id, date: new Date(date).toISOString(),
      status: { type: { state, completed: played, description: played ? "Final" : "Scheduled" } },
      competitors: [
        { homeAway: "home", team: LAKERS, score: played ? "110" : undefined },
        { homeAway: "away", team: CELTICS, score: played ? "104" : undefined },
      ],
    }],
  };
}

async function fakeEspn(address) {
  const { pathname } = new URL(address);
  if (pathname.endsWith("/standings")) {
    return Response.json({ children: [{ name: "West", standings: { entries: [LAKERS, CELTICS].map((one) => ({ team: one, stats: [] })) } }] });
  }
  if (pathname.endsWith("/schedule")) {
    return Response.json({ events: [game("final", "post", START - 10 * HOUR), game("next", "pre", START + 48 * HOUR)] });
  }
  return Response.json({ events: [] });
}

await slot.init({ readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"), fetch: fakeEspn });
slot.configure({ useEspnApi: true });

// What the card is built from: which team or league, and what about it.
function subject(query) {
  const search = readQuery(query)?.search;
  if (!search) return "";
  const roster = parseRosterQuery(search);
  if (roster) return `roster: ${roster.team.canonicalName}`;
  const asked = parseQuery(search);
  const teams = [asked.team, asked.left, asked.right].filter(Boolean).map((one) => one.canonicalName);
  const league = asked.kind === "league" ? asked.sport : asked.competition?.code;
  return `${asked.intent}: ${teams.join(" - ") || league}${asked.kind === "worldCup" && asked.group ? ` ${asked.group.code}` : ""}`;
}

const OPENS = {
  de: [
    ["bayern ergebnis", "score: Bayern Munich"],
    ["nächstes spiel bayern", "schedule: Bayern Munich"],
    ["wann spielt der bvb", "schedule: Borussia Dortmund"],
    ["bundesliga tabelle", "standings: BL1"],
    ["kader bayern münchen", "roster: Bayern Munich"],
    ["lakers ergebnis", "score: Los Angeles Lakers"],
    ["wm 2026 gruppe c", "standings: WC C"],
    ["deutschland gegen spanien", "matchup: Germany - Spain"],
    ["2. bundesliga tabelle", "standings: BL2"],
    ["wann spielt köln", "schedule: FC Köln"],
    ["hsv gegen werder bremen", "matchup: Hamburger SV - Werder Bremen"],
    ["wie steht es eigentlich gerade bei bayern gegen dortmund", "matchup: Bayern Munich - Borussia Dortmund"],
    [`tabelle bundesliga ${SEASON}`, "standings: BL1"],
    ["spiel zwischen bayern und dortmund", "matchup: Bayern Munich - Borussia Dortmund"],
  ],
  es: [
    ["resultado real madrid", "score: Real Madrid"],
    ["próximo partido del barça", "schedule: Barcelona"],
    ["cómo quedó el real madrid", "score: Real Madrid"],
    ["clasificación la liga", "standings: PD"],
    ["plantilla real madrid", "roster: Real Madrid"],
    ["cuándo juega la selección mexicana", "schedule: Mexico"],
    ["resultados grandes ligas", "score: mlb"],
    ["próximo partido boca juniors", "schedule: Boca Juniors"],
    ["tabla liga mx", "standings: MX"],
    ["partido del américa hoy", "score: América"],
    ["cuándo juega independiente", "schedule: Independiente"],
    ["y cuándo juega el atleti ahora", "schedule: Atletico Madrid"],
    ["partido entre madrid y barcelona", "matchup: Real Madrid - Barcelona"],
  ],
  fr: [
    ["c'est quand le prochain match du psg", "schedule: Paris Saint-Germain"],
    ["l'om a fait combien", "score: Marseille"],
    ["score psg", "score: Paris Saint-Germain"],
    ["prochain match om", "schedule: Marseille"],
    ["prochain match real madrid", "schedule: Real Madrid"],
    ["classement ligue 1", "standings: FL1"],
    ["effectif psg", "roster: Paris Saint-Germain"],
    ["quand joue l'équipe de france", "schedule: France"],
    ["résultats ligue des champions", "score: CL"],
    ["match nice ce soir", "score: Nice"],
    ["benfica porto score", "matchup: Benfica - FC Porto"],
    ["bon et le score de lens en ce moment", "score: Lens"],
  ],
  it: [
    ["risultato juventus", "score: Juventus"],
    ["prossima partita inter", "schedule: Inter"],
    ["classifica serie a", "standings: SA"],
    ["rosa juventus", "roster: Juventus"],
    ["partita roma napoli", "matchup: Roma - Napoli"],
    ["girone c mondiali 2026", "standings: WC C"],
    ["risultato inter milan", "matchup: Inter - AC Milan"],
    ["quando gioca il como", "schedule: Como"],
    ["allora quando è la prossima partita della juve", "schedule: Juventus"],
    ["qundo gioca il milan", "schedule: AC Milan"],
  ],
  pt: [
    ["placar lakers", "score: Los Angeles Lakers"],
    ["que horas joga o psg", "schedule: Paris Saint-Germain"],
    ["tabela premier league", "standings: PL"],
    ["elenco real madrid", "roster: Real Madrid"],
    ["próximo jogo da seleção brasileira", "schedule: Brazil"],
    ["inter de milão resultado", "score: Inter"],
    ["jogo do inter hoje", "score: Internacional"],
    ["tabela brasileirão", "standings: BSA"],
    ["tabela série a", "standings: BSA"],
    ["classificação liga portugal", "standings: PPL"],
    ["que horas joga o flamengo", "schedule: Flamengo"],
    ["plantel do fc porto", "roster: FC Porto"],
    ["plantel da juventus", "roster: Juventus"],
    ["quando é o próximo jogo do benfica", "schedule: Benfica"],
  ],
  ru: [
    ["счет матча реал мадрид", "score: Real Madrid"],
    ["когда играет бавария", "schedule: Bayern Munich"],
    ["таблица апл", "standings: PL"],
    ["состав барселоны", "roster: Barcelona"],
    ["следующий матч сборной аргентины", "schedule: Argentina"],
    ["результаты нхл", "score: hockey"],
    ["lakers счет", "score: Los Angeles Lakers"],
    ["когда играет зенит", "schedule: Zenit"],
    ["премьер лига таблица", "standings: RPL"],
    ["спартак цска счет", "matchup: Spartak Moscow - CSKA Moscow"],
    ["чё там по спартаку", "score: Spartak Moscow"],
    ["щет реал барса", "matchup: Real Madrid - Barcelona"],
  ],
  uk: [
    ["рахунок матчу реал мадрид", "score: Real Madrid"],
    ["наступний матч барселони", "schedule: Barcelona"],
    ["турнірна таблиця ла ліги", "standings: PD"],
    ["гравці ювентуса", "roster: Juventus"],
    ["німеччина проти франції", "matchup: Germany - France"],
    ["наступний матч аталанти", "schedule: Atalanta"],
    ["рахунак барселона", "score: Barcelona"],
    ["колі грає барселона", "schedule: Barcelona"],
  ],
  zh: [
    ["皇马比分", "score: Real Madrid"],
    ["湖人下一场比赛", "schedule: Los Angeles Lakers"],
    ["英超积分榜", "standings: PL"],
    ["英超積分榜", "standings: PL"],
    ["巴萨阵容", "roster: Barcelona"],
    ["湖人对勇士", "matchup: Los Angeles Lakers - Golden State Warriors"],
    ["2026世界杯赛程", "schedule: WC"],
    ["76人比分", "score: Philadelphia 76ers"],
    ["皇家社会比分", "score: Real Sociedad"],
    ["荷甲积分榜", "standings: DED"],
    ["英超 积分榜", "standings: PL"],
    ["积分榜 英超", "standings: PL"],
    ["皇马什么时侯踢", "schedule: Real Madrid"],
    ["皇马下一场什么时候踢", "schedule: Real Madrid"],
  ],
};

const STAYS_OFF = {
  de: ["bayern", "wetter bayern", "deutschland", "tabelle excel", "spiel magic", "köln", "frankfurt spielplan", "3. liga tabelle", "köln und leipzig", "fußball eigentlich"],
  es: ["madrid", "tiempo en sevilla hoy", "tabla periódica", "resultado elecciones argentina", "santos", "cómo va el partido", "hora guadalajara", "partido independiente", "resultados instituto", "madrid y barcelona", "tren entre madrid y sevilla"],
  fr: ["marseille", "train paris lyon", "classement coupe du monde biathlon", "prochain match saint-étienne", "heure usa", "nice", "nice match", "porto aujourd'hui", "en ce moment à lyon", "distance entre lyon et marseille"],
  it: ["roma napoli", "meteo roma oggi", "rosa dei venti", "classifica marcatori serie a", "quando gioca l'italia", "come fare", "como oggi", "risultati monza", "roma e milano", "chi è il primo ministro"],
  pt: ["elenco titans", "tabela periódica", "resultado eleições brasil", "tabela brasileirão série b", "porto hoje", "resultado vitória", "jogo do galo", "entre porto e braga", "plantel da escola do porto"],
  ru: ["арсенал", "зенит", "динамо киев счет", "краснодар погода", "состав рубина", "таблица менделеева", "состав молока", "сша против ирана", "щет за газ", "чё там по погоде"],
  uk: ["мілан", "таблиця упл", "коли грає динамо київ", "склад молока", "вибори в німеччині", "шо там по погоді"],
  zh: ["火箭", "中超积分榜", "魔术教学", "美国对伊朗", "nba 商店", "国王排名", "威尼斯今天", "汉堡排名", "排名 大学", "积分 兑换"],
};

for (const [lang, searches] of Object.entries(OPENS)) {
  test(`${lang}: everyday searches ask for the right team or league`, () => {
    for (const [query, expected] of searches) {
      assert.equal(slot.trigger(query), true, query);
      assert.equal(subject(query), expected, query);
    }
  });
}

for (const [lang, searches] of Object.entries(STAYS_OFF)) {
  test(`${lang}: other searches stay without a card`, async () => {
    for (const query of searches) {
      assert.equal(slot.trigger(query), false, query);
      assert.equal((await slot.execute(query, {})).html, "", query);
    }
  });
}

test("a translated search gets the same card as the English one", async () => {
  const card = async (query) => {
    const { html } = await slot.execute(query, {});
    return html.replace(/ data-sports-query="[^"]*"/, "").replace(/ data-refresh-after-ms="\d*"/, "");
  };
  const [score, schedule] = [await card("los angeles lakers score"), await card("los angeles lakers schedule")];
  assert.match(score, /data-sports-default-event-id="final"/);
  assert.match(score, />110</);
  assert.match(schedule, /data-sports-default-event-id="next"/);
  for (const query of ["marcador lakers", "risultato lakers", "лейкерс счет", "湖人比分"]) {
    assert.equal(await card(query), score, query);
  }
  for (const query of ["nächstes spiel lakers", "prochain match des lakers", "próximo jogo dos lakers", "лейкерс наступний матч", "湖人赛程"]) {
    assert.equal(await card(query), schedule, query);
  }
});

test("English searches are read as before", () => {
  for (const query of ["lakers score", "real madrid vs barcelona", "premier league table", "lakers roster"]) {
    assert.deepEqual(readQuery(query), { search: query, lang: "", values: {} }, query);
  }
});
