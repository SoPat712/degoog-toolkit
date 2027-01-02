import assert from "node:assert/strict";
import test from "node:test";

import { cardOf } from "./card.ts";
import { keepLive, refresh, showGame } from "./live.client.js";
import { writeClock, writeTime } from "./times.client.js";

const live = { query: "chelsea score", lang: "de", gameId: "2", defaultGameId: "1", isLive: true, isRefreshable: true, refreshMs: 10_000 };
const emptyBox = { querySelector: () => null, querySelectorAll: () => [] };

// The browser's side of a component: what it asks, and the state its card is drawn from.
function open({ answers = [], el = emptyBox } = {}) {
  const asked = [];
  const api = (path, query) => {
    asked.push({ path, query });
    const answer = answers.shift();
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  return { asked, el, state: {}, api };
}

test("a live card asks for the game it shows, and the newest one is asked for without an id", async () => {
  const ctx = open({ answers: [{}, {}, {}] });
  await refresh(ctx, live);
  await showGame(ctx, live, "7");
  await showGame(ctx, live, "");
  assert.deepEqual(ctx.asked.map(({ query }) => query), [
    { query: "chelsea score", lang: "de", eventId: "2", defaultEventId: "1" },
    { query: "chelsea score", lang: "de", eventId: "7", defaultEventId: "1" },
    { query: "chelsea score", lang: "de", defaultEventId: "1" },
  ]);
});

test("one question at a time, and the card stays when there is no answer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const ctx = open({ answers: [new Error("offline"), { retryAfterMs: 4_000, card: null }] });
  const first = refresh(ctx, live);
  await refresh(ctx, live);
  assert.deepEqual(ctx.state.asked, { gameId: "2" });
  await first;
  assert.equal(ctx.asked.length, 1);
  assert.deepEqual(ctx.state, { asked: null, nextAt: 1_010_000 });
  await refresh(ctx, live);
  assert.deepEqual(ctx.state, { asked: null, nextAt: 1_004_000 }, "the server knows when it has something new");
});

test("a game picked during an update is shown, and the late update is dropped", async (t) => {
  globalThis.matchMedia = () => ({ matches: true });
  t.after(() => delete globalThis.matchMedia);
  const answers = [];
  const ctx = { ...open(), api: () => new Promise((done) => answers.push(done)) };
  const update = refresh(ctx, live);
  const pick = showGame(ctx, live, "7");
  refresh(ctx, live);
  assert.equal(answers.length, 2, "an update doesn't get in the way of a picked game");
  answers[1]({ card: { ...live, gameId: "7" } });
  await pick;
  answers[0]({ card: live });
  await update;
  assert.equal(ctx.state.card.gameId, "7");
  assert.equal(ctx.state.asked, null);
});

test("an answer that never comes is given up on", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const ctx = { ...open(), api: () => new Promise(() => {}) };
  const asking = refresh(ctx, live);
  t.mock.timers.tick(12_000);
  await asking;
  assert.equal(ctx.state.asked, null);
});

test("clocks run down between two answers and stop at zero", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_000_000 });
  const text = { nodeValue: "Q3 • 0:02" };
  const status = { dataset: { livePrefix: "Q3", liveSeconds: "2" }, querySelector: () => ({ firstChild: text }) };
  const ctx = open({ el: { ...emptyBox, querySelectorAll: () => [status] } });
  ctx.state.nextAt = 1_005_000;
  let card = live;
  const stop = keepLive(ctx, () => card);
  const seen = [1, 2, 3].map(() => {
    t.mock.timers.tick(1_000);
    return text.nodeValue;
  });
  assert.deepEqual(seen, ["Q3 • 0:01", "Q3 • 0:00", "Q3 • 0:00"]);
  assert.equal(ctx.asked.length, 0);
  t.mock.timers.tick(2_000);
  assert.equal(ctx.asked.length, 1, "it asks once the answer is old");

  card = { ...live, isLive: false };
  ctx.state.asked = null;
  t.mock.timers.tick(60_000);
  assert.equal(ctx.asked.length, 1, "a finished game is left alone");
  stop();
});

test("times follow the reader's language", () => {
  const at = "2026-11-08T12:30:00Z";
  assert.match(writeTime(at, "compact", "en-US"), /^Nov \d+ • \d+:30.[AP]M$/);
  assert.match(writeTime(at, "display", "zh-CN"), /^\S+ \S+$/, "no comma in Chinese");
  assert.equal(writeTime("soon", "short", "en"), "");
  assert.deepEqual([0, 9, 75, 720].map(writeClock), ["0:00", "0:09", "1:15", "12:00"]);
});

test("a card holds what it shows and no HTML", () => {
  const game = { id: 5, state: "live", status: "4:12", liveClockSeconds: 252, liveStatusPrefix: "Q3", homeTeam: "A <b>", awayTeam: "B", homeScore: "3", awayScore: "1", sortDate: Date.UTC(2026, 10, 8) };
  const card = cardOf({ kind: "match", sport: "nba", query: "a score", focusGame: game, games: [{ ...game, id: 6, state: "final", status: "Final" }], gamesSelectable: true, refreshable: true, teamStats: [{ label: "Passing accuracy", home: "0.82", away: "0.4" }] });
  assert.deepEqual(card.game.status.live, { text: "4:12", clock: { prefix: "Q3", seconds: 252 } });
  assert.equal(card.game.home.name, "A <b>");
  assert.deepEqual([card.gameId, card.defaultGameId, card.games[0].id, card.games[0].isOpen], ["5", "5", "6", false]);
  assert.deepEqual([card.stats[0].home, card.stats[0].away], ["82", "40"]);
  assert.equal(cardOf(null), null);
});
