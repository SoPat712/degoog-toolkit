import assert from "node:assert/strict";
import test from "node:test";
import { createProviderJsonCache } from "./provider-cache.mjs";
import { slot, sportsDataTestHelpers } from "./index.js";

const { parseRosterQuery } = sportsDataTestHelpers;
const teamOf = (query, now) => parseRosterQuery(query, now)?.team.canonicalName ?? null;

const player = (displayName, jersey, abbreviation) => ({ displayName, jersey, position: { abbreviation } });
const standings = (id, displayName, abbreviation) => ({
  children: [{ name: "Table", standings: { entries: [{ team: { id, displayName, abbreviation }, stats: [] }] } }],
});
const lakers = standings("13", "Los Angeles Lakers", "LAL");

async function search(query, { table = lakers, roster, events = [] }) {
  const asked = [];
  slot.configure({ useEspnApi: true });
  await slot.init({
    fetch: async (address) => {
      const { pathname } = new URL(address);
      asked.push(pathname);
      if (pathname.endsWith("/standings")) return Response.json(table);
      if (pathname.endsWith("/roster")) return typeof roster === "function" ? roster() : Response.json(roster);
      return Response.json({ events });
    },
  });
  const { html } = await slot.execute(query, {});
  return { html, asked };
}
const groupsOf = (html) =>
  [...html.matchAll(/<details class="sports-slot__roster-group"( open)?>\s*<summary>([^<]+?) <span>(\d+)/g)]
    .map(([, open, name, count]) => [name, Number(count), Boolean(open)]);

test("a roster search names the team in any usual wording", () => {
  for (const [query, team] of [
    ["lakers roster", "Los Angeles Lakers"],
    ["Los Angeles Lakers roster", "Los Angeles Lakers"],
    ["la lakers players", "Los Angeles Lakers"],
    ["roster of the lakers", "Los Angeles Lakers"],
    ["roster lakers", "Los Angeles Lakers"],
    ["who is on the lakers roster?", "Los Angeles Lakers"],
    ["lakers' roster", "Los Angeles Lakers"],
    ["who plays for the celtics", "Boston Celtics"],
    ["chiefs players", "Kansas City Chiefs"],
    ["chiefs 53 man roster", "Kansas City Chiefs"],
    ["ny giants roster", "New York Giants"],
    ["yankees 40 man roster", "New York Yankees"],
    ["golden knights roster", "Vegas Golden Knights"],
    ["utah mammoth roster", "Utah Mammoth"],
    ["arsenal squad", "Arsenal"],
    ["arsenal squad numbers", "Arsenal"],
    ["as monaco squad", "Monaco"],
    ["spurs squad", "Tottenham"],
    ["spurs roster", "San Antonio Spurs"],
    ["nba jazz players", "Utah Jazz"],
    ["argentina world cup squad", "Argentina"],
  ]) {
    assert.equal(teamOf(query), team, query);
    assert.equal(slot.trigger(query), true, query);
  }
});

test("other rosters, squads and players are left alone", () => {
  for (const query of [
    "roster", "squad", "roster template", "class roster", "roster meaning", "team roster", "work roster",
    "squad goals", "suicide squad cast", "bomb squad", "players club", "players championship",
    "best lakers players", "former lakers players", "lakers players of all time", "arsenal women squad",
    "jazz players", "blues players", "magic players", "poker players", "utah roster",
    "who plays joker", "who plays in titans", "chiefs squad", "england squad", "england cricket squad",
    "england rugby world cup squad", "real madrid basketball roster",
  ]) {
    assert.equal(teamOf(query), null, query);
    assert.equal(slot.trigger(query), false, query);
  }
});

test("a year is fine only when it means the running season", () => {
  const winter = new Date("2027-01-15T12:00:00Z");
  const autumn = new Date("2026-10-15T12:00:00Z");
  for (const [query, now, found] of [
    ["lakers roster 2026", winter, true],
    ["lakers roster 2026-27", winter, true],
    ["lakers roster 2027", winter, true],
    ["lakers roster 2025", winter, false],
    ["lakers roster 2026", autumn, true],
    ["lakers roster 2025", autumn, false],
    ["lakers 2010 roster", autumn, false],
    ["celtics roster 1986", autumn, false],
  ]) {
    assert.equal(Boolean(parseRosterQuery(query, now)), found, `${query} in ${now.getUTCFullYear()}`);
  }
});

test("the card groups players by position, with number, name and position", async () => {
  const { html, asked } = await search("lakers roster", {
    roster: {
      team: { seasonSummary: "2026-27" },
      athletes: [
        player("Cole Center", "50", "C"),
        player("Gary Guard", "1", "PG"),
        player("Fred <Forward>", "", "SF"),
        player("Gil Guard", "2", "G"),
      ],
    },
  });
  assert.ok(asked.includes("/apis/site/v2/sports/basketball/nba/teams/13/roster"));
  assert.deepEqual(groupsOf(html), [["Guards", 2, true], ["Forwards", 1, true], ["Centers", 1, true]]);
  assert.match(html, /roster-num">1<\/span>\s*<span class="sports-slot__roster-name">Gary Guard<\/span>\s*<span[^>]*>PG</);
  assert.match(html, /roster-num">–<\/span>\s*<span class="sports-slot__roster-name">Fred &lt;Forward&gt;</);
  assert.match(html, /Players • 2026-27/);
  assert.match(html, /href="https:\/\/www\.espn\.com\/nba\/team\/roster\/_\/id\/13"/);
});

test("injured and practice-squad players start folded", async () => {
  const { html } = await search("chiefs players", {
    table: standings("12", "Kansas City Chiefs", "KC"),
    roster: {
      athletes: [
        { position: "practiceSquad", items: [player("Pat Practice", "60", "G")] },
        { position: "injuredReserveOrOut", items: [player("Ian Injured", "80", "WR")] },
        { position: "offense", items: [player("Quinn Quarter", "10", "QB")] },
        { position: "defense", items: [player("Dan Defend", "90", "DE")] },
      ],
    },
  });
  assert.deepEqual(groupsOf(html), [
    ["Offense", 1, true],
    ["Defense", 1, true],
    ["Injured or unavailable", 1, false],
    ["Practice squad", 1, false],
  ]);
});

test("phones get the team, five players and a row that opens the rest", async () => {
  const athletes = Array.from({ length: 8 }, (_, index) => player(`Player ${index}`, String(index), "G"));
  const { html } = await search("lakers roster", { roster: { athletes } });
  assert.match(html, /data-compact-label="All 8 players"/);
  const short = html.match(/<div class="sports-short" data-compact-only hidden>[\s\S]*?<\/ul>/)[0];
  assert.equal(short.match(/<li /g).length, 5);
  assert.match(html, /<header class="sports-slot__toolbar" data-compact-more>/);
  assert.match(html, /<div class="sports-slot__roster" data-compact-more>/);
  assert.match(html, /<div class="sports-slot__footer" data-compact-more>/);
});

test("without players a search shows what it did before", async () => {
  const failed = () => new Response("", { status: 500 });
  for (const roster of [{}, { athletes: [] }, failed]) {
    assert.equal((await search("lakers roster", { roster })).html, "");
    // This one always had a World Cup card, and keeps it.
    const { html } = await search("argentina world cup squad", {
      table: standings("202", "Argentina", "ARG"),
      roster,
    });
    assert.match(html, /class="sports-slot /);
    assert.doesNotMatch(html, /sports-slot__roster/);
  }
  // A team the league table doesn't list has no id to ask with.
  const { html, asked } = await search("celtics roster", { roster: { athletes: [player("A", "1", "G")] } });
  assert.equal(html, "");
  assert.ok(!asked.some((path) => path.endsWith("/roster")));
});

test("rosters need ESPN, the only source that has them", () => {
  slot.configure({ useEspnApi: false });
  assert.equal(slot.trigger("lakers roster"), false);
  slot.configure({ useEspnApi: true });
  assert.equal(slot.trigger("lakers roster"), true);
});

test("rosters are kept as long as league tables", async () => {
  const cache = createProviderJsonCache({ cache: { get: () => null, set() {} }, load: async () => ({}) });
  const url = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/13/roster";
  assert.equal((await cache.get(url)).ttlMs, 900_000);
});
