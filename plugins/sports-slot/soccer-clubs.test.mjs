import assert from "node:assert/strict";
import test from "node:test";

import { slot, sportsDataTestHelpers } from "./index.js";
import { NEEDS_SCORE_WORD, NEEDS_SOCCER_WORD, SOCCER_LEAGUE_CLUBS } from "./soccer-clubs.mjs";

const { parseQuery, parseRosterQuery } = sportsDataTestHelpers;
const HOUR = 60 * 60 * 1000;

const CLUBS = {
  bayern: { id: "132", displayName: "Bayern Munich", abbreviation: "MUN" },
  koln: { id: "122", displayName: "1. FC Köln", abbreviation: "KOE" },
  gladbach: { id: "268", displayName: "Borussia Mönchengladbach", abbreviation: "KOE" },
  ajax: { id: "139", displayName: "Ajax Amsterdam", abbreviation: "AJA" },
  boca: { id: "5", displayName: "Boca Juniors", abbreviation: "BOC" },
  river: { id: "16", displayName: "River Plate", abbreviation: "RIV" },
};
const table = { children: [{ name: "Table", standings: { entries: Object.values(CLUBS).map((team) => ({ team, stats: [{ name: "points", value: 3 }] })) } }] };

const match = (id, state, hoursFromNow, home, away, score = ["0", "0"]) => ({
  id,
  date: new Date(Date.now() + hoursFromNow * HOUR).toISOString(),
  competitions: [{
    status: { type: { state, description: { pre: "Scheduled", in: "First Half", post: "Full Time" }[state], detail: "" }, displayClock: "30'" },
    competitors: [{ homeAway: "home", team: home, score: score[0] }, { homeAway: "away", team: away, score: score[1] }],
  }],
});

// Played and coming matches are two lists at the source, and only the second one has the running match.
async function search(query, { played = [], coming = [], scoreboard = [], comingFails = false, useCache } = {}) {
  const asked = [];
  let open = 0;
  let together = 0;
  slot.configure({ useEspnApi: true });
  await slot.init({ apiBase: "/api/plugin/store-sports", useCache, fetch: async (address) => {
    const url = new URL(address);
    asked.push(url.pathname.split("/soccer/")[1] + (url.searchParams.has("fixture") ? "?fixture" : ""));
    together = Math.max(together, ++open);
    await new Promise((resolve) => setTimeout(resolve, 1));
    open -= 1;
    if (url.pathname.endsWith("/standings")) return Response.json(table);
    if (url.pathname.endsWith("/scoreboard")) return Response.json({ events: scoreboard });
    if (url.pathname.endsWith("/roster")) return Response.json({ athletes: [{ displayName: "Example Keeper", jersey: "1", position: { abbreviation: "G" } }] });
    if (url.pathname.endsWith("/schedule")) {
      if (!url.searchParams.has("fixture")) return Response.json({ events: played });
      return comingFails ? new Response("busy", { status: 503 }) : Response.json({ events: coming });
    }
    return Response.json({});
  } });
  assert.equal(slot.trigger(query), true, query);
  const { html } = await slot.execute(query, {});
  const lists = asked.filter((path) => path.includes("/schedule"));
  return { html, asked, lists, together, shown: html.match(/data-sports-(?:default|focus)-event-id="([^"]*)"/)?.[1] };
}

const last = match("last", "post", -72, CLUBS.bayern, CLUBS.koln, ["3", "1"]);
const running = match("running", "in", -0.5, CLUBS.bayern, CLUBS.gladbach, ["2", "0"]);
const ended = structuredClone(running);
ended.competitions[0].status.type = { state: "post", completed: true, description: "Full Time" };
const postponed = match("postponed", "post", 24, CLUBS.bayern, CLUBS.ajax);
postponed.competitions[0].status.type = { state: "post", completed: false, description: "Postponed" };
const next = match("next", "pre", 48, CLUBS.ajax, CLUBS.bayern);

test("the next match of a club comes from the list of coming matches, in every competition", async () => {
  for (const query of ["next bayern game", "bayern munich schedule", "when does bayern munich play next"]) {
    const { lists, shown } = await search(query, { played: [last], coming: [next] });
    assert.deepEqual(lists, ["all/teams/132/schedule?fixture"], query);
    assert.equal(shown, "next", query);
  }
});

test("the score of a club is the running match, or else the last one", async () => {
  const live = await search("bayern munich score", { played: [last], coming: [running, next] });
  assert.equal(live.shown, "running");
  assert.deepEqual(live.lists.toSorted(), ["all/teams/132/schedule?fixture", "ger.1/teams/132/schedule"]);
  assert.ok(live.together >= 2, "both lists are asked for at the same time");

  assert.equal((await search("bayern munich score", { played: [last], coming: [next] })).shown, "last");
  assert.equal((await search("bayern munich score", { played: [last], comingFails: true })).shown, "last");
  assert.equal((await search("bayern munich score", { coming: [next] })).shown, "next");
});

test("a match that has just ended is not replaced by the one before", async () => {
  const kept = new Map();
  const useCache = () => ({ get: (key) => kept.get(key), set: (key, value) => { kept.set(key, value); }, delete: (key) => { kept.delete(key); } });
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    const ask = async (lists) => { now += 11_000; return (await search("bayern munich score", { ...lists, useCache })).shown; };
    assert.equal(await ask({ played: [last], coming: [running, next] }), "running");
    assert.equal(await ask({ played: [last], coming: [running, next] }), "running");
    assert.equal(await ask({ played: [ended, last], coming: [next] }), "running");
  } finally { Date.now = realNow; }
  assert.equal((await search("bayern munich score", { played: [last], coming: [ended, next] })).shown, "running");
  assert.equal((await search("bayern munich score", { played: [last], coming: [postponed, next] })).shown, "last");
});

test("two clubs with \"next match\" get the coming one, without it the last one", async () => {
  const played = match("played", "post", -400, CLUBS.boca, CLUBS.river, ["1", "0"]);
  const coming = match("coming", "pre", 400, CLUBS.river, CLUBS.boca);
  assert.equal((await search("boca juniors vs river plate next match", { played: [played], coming: [coming] })).shown, "coming");
  assert.equal((await search("boca juniors vs river plate", { played: [played], coming: [coming] })).shown, "played");
});

test("clubs that share an abbreviation at the source are told apart by name", async () => {
  assert.deepEqual((await search("fc koln schedule", { coming: [next] })).lists, ["all/teams/122/schedule?fixture"]);
  assert.deepEqual((await search("monchengladbach schedule", { coming: [next] })).lists, ["all/teams/268/schedule?fixture"]);
});

test("more leagues have their table, scores and squads", async () => {
  for (const [query, league] of [
    ["2. bundesliga table", "ger.2"], ["brasileirao standings", "bra.1"], ["liga portugal table", "por.1"],
    ["eredivisie table", "ned.1"], ["super lig standings", "tur.1"], ["russian premier league table", "rus.1"],
    ["liga mx standings", "mex.1"], ["argentine primera division table", "arg.1"],
  ]) {
    const { asked, html } = await search(query);
    assert.deepEqual(asked, [`${league}/standings`, `${league}/scoreboard`], query);
    assert.match(html, /Ajax Amsterdam/, query);
  }
  const scores = await search("eredivisie scores", { scoreboard: [last] });
  assert.ok(scores.asked.includes("ned.1/scoreboard"));
  assert.equal(scores.shown, "last");
  const squad = await search("ajax squad");
  assert.ok(squad.asked.includes("ned.1/teams/139/roster"));
  assert.match(squad.html, /Example Keeper/);
});

test("a league that is not covered does not open another country's", () => {
  for (const query of [
    "scottish premier league table", "indian premier league table", "ukrainian premier league table", "3. bundesliga table",
    "womens bundesliga table", "serie b standings", "la liga 2 table", "ligue 2 standings",
  ]) assert.equal(slot.trigger(query), false, query);
});

test("every club is found by each of its names", () => {
  for (const [league, clubs] of Object.entries(SOCCER_LEAGUE_CLUBS)) {
    for (const [club, names] of Object.entries(clubs)) {
      const found = names.map((name) => parseQuery(`${name} soccer score`)).filter((parsed) => parsed?.team?.canonicalName === club);
      assert.ok(found.length, club);
      for (const parsed of found) assert.equal(parsed.competition.code, league, club);
      for (const name of names) assert.match(name, /^[a-z0-9 ]+$/, "names are written the way searches are compared");
    }
  }
  const all = new Set(Object.values(SOCCER_LEAGUE_CLUBS).flatMap((clubs) => Object.values(clubs).flat()));
  for (const name of [...NEEDS_SCORE_WORD, ...NEEDS_SOCCER_WORD]) assert.ok(all.has(name), name);
});

test("a club named like a city, a word or another club needs more than its name", () => {
  for (const query of ["santos", "porto", "sporting", "river", "boca", "america", "spartak", "dynamo", "nice", "lens", "como", "porto today", "nice today", "nice live", "river live"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  for (const [query, club] of [
    ["porto score", "FC Porto"], ["santos score", "Santos"], ["boca juniors score", "Boca Juniors"], ["zenit score", "Zenit"],
    ["benfica score", "Benfica"], ["galatasaray score", "Galatasaray"], ["flamengo score", "Flamengo"], ["everton fc", "Everton"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal(parseQuery(query).team.canonicalName, club, query);
  }
  assert.equal(parseRosterQuery("porto squad")?.team.canonicalName, "FC Porto");
});
