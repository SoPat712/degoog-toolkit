import assert from "node:assert/strict";
import test from "node:test";
import { barsFor } from "./bars.client.js";
import { clearHistory, load } from "./history.client.js";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 15, 12, 30);
const thisHour = NOW - NOW % HOUR;
globalThis.document = { activeElement: null, documentElement: { lang: "en" } };

test("the chart has a bar for every hour, and wider ones for a long period", () => {
  const trend = [{ at: thisHour, live: 3, failed: 1 }, { at: thisHour - HOUR, live: 5, failed: 0 }, { at: thisHour - 30 * HOUR, live: 7, failed: 7 }];
  const bars = (window, retentionHours = 336) => barsFor({ window, retentionHours, generatedAt: NOW, trend });

  const day = bars("24h");
  assert.equal(day.length, 25);
  assert.deepEqual(day.slice(-2).map(({ live, failed }) => [live, failed]), [[5, 0], [3, 1]]);
  assert.equal(day.reduce((sum, { live }) => sum + live, 0), 8);

  const week = bars("7d");
  assert.ok(week.length <= 48);
  assert.equal(week.reduce((sum, { live }) => sum + live, 0), 15);

  assert.equal(bars("7d", 6).length, 7, "no further back than what is kept");
});

// The browser's side without a page: what the routes answer, and what the dashboard remembers of it.
function dashboard(answers, { isConfirmed = true } = {}) {
  const asked = [];
  const notes = new Map([["degoog-settings-token", "made-up"]]);
  Object.assign(globalThis, {
    window: { confirm: () => isConfirmed },
    sessionStorage: { getItem: (key) => notes.get(key) ?? null },
    fetch: async (url, { method = "GET", headers, signal }) => {
      asked.push({ url, method, headers });
      const answer = await answers.shift();
      signal?.throwIfAborted();
      if (answer instanceof Error) throw answer;
      return { status: 200, ok: !answer.status || answer.status < 300, ...answer, json: async () => answer.json };
    },
  });
  const state = { period: "24h", type: "web", search: "gam", data: { rows: [] }, bar: null };
  return { asked, state, ctx: { state, el: { contains: () => false, querySelector: () => null }, routeUrl: (name) => `/made-up/${name}`, t: (key) => key.split(".").pop() } };
}

const history = (more) => ({ json: { storage: {}, recording: true, rows: [], ...more } });

test("the dashboard asks with the settings session and shows what comes back", async () => {
  const { asked, state, ctx } = dashboard([history({ recording: false })]);
  await load(ctx);
  assert.equal(asked[0].url, "/made-up/snapshot?window=24h&type=web");
  assert.equal(asked[0].headers["x-settings-token"], "made-up");
  assert.equal(state.isLocked, false);
  assert.deepEqual(state.notice, { text: "recordingPaused", isError: false });
  assert.equal(state.asking, null);
});

test("without a settings session the history goes away", async () => {
  for (const status of [401, 403]) {
    const { state, ctx } = dashboard([{ status }]);
    await load(ctx);
    assert.equal(state.data, null);
    assert.equal(state.isLocked, true);
  }
  const { state, ctx } = dashboard([{ status: 503 }]);
  await load(ctx);
  assert.equal(state.data, null);
  assert.equal(state.isLocked, false);
  assert.deepEqual(state.notice, { text: "authUnavailable", isError: true });
});

test("without a connection it says so in its own words", async () => {
  const failed = Promise.reject(new TypeError("Failed to fetch"));
  failed.catch(() => {});
  const { state, ctx } = dashboard([failed]);
  await load(ctx);
  assert.deepEqual(state.notice, { text: "connectionError", isError: true });
});

test("only the answer to the newest question counts", async () => {
  let answerFirst;
  const { state, ctx } = dashboard([new Promise((done) => { answerFirst = done; }), history({ rows: [{ id: "new" }] })]);
  const first = load(ctx);
  await load(ctx);
  answerFirst(history({ rows: [{ id: "old" }] }));
  await first;
  assert.deepEqual(state.data.rows, [{ id: "new" }]);
  assert.equal(state.isLocked, false);
});

test("the history is only cleared after a yes, and then the filters are too", async () => {
  const no = dashboard([], { isConfirmed: false });
  await clearHistory(no.ctx);
  assert.deepEqual(no.asked, []);

  const yes = dashboard([{ json: { cleared: true } }, history()]);
  await clearHistory(yes.ctx);
  assert.deepEqual(yes.asked.map(({ method, url }) => `${method} ${url}`), ["POST /made-up/clear", "GET /made-up/snapshot?window=24h&type=all"]);
  assert.equal(yes.state.search, "");
  assert.equal(yes.state.notice.text, "cleared");
  assert.equal(yes.state.isClearing, false);

  const refused = dashboard([{ status: 500, json: {} }]);
  await clearHistory(refused.ctx);
  assert.deepEqual(refused.state.notice, { text: "clearError", isError: true });
  assert.equal(refused.state.search, "gam");
});
