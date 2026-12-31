import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, stat, mkdir, symlink, rm, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { join } from "node:path";
import { load } from "cheerio";
import { advise, compareEngines, ENOUGH, searchParts } from "./advice.js";
import { createStore, sharedStore, HOUR, LATENCY_EDGES } from "./store.js";
import { authorize, basePath, sessionHeaders } from "./auth.js";
import { createClearHandler, createDataHandler, command, interceptor, plugin, routes, slot } from "./index.js";

const run = extra => ({ engine: "Example", engineId: "example-engine", searchType: "web", page: 1, time: 100, resultCount: 10, status: "ok", cached: false, at: Date.now(), ...extra });
const request = (headers = {}, path = "snapshot") => new Request(`https://search.example/api/plugin/installed-id/${path}`, { headers });
const clearRequest = ({ headers = {}, body = '{"confirm":"clear-history"}' } = {}) => new Request("https://search.example/api/plugin/installed-id/clear", {
  method: "POST", headers: { Origin: "https://search.example", "Content-Type": "application/json", ...headers }, body,
});
const authResult = (data, status = 200) => Response.json(data, { status });

async function fixture(t, options = {}) {
  const base = await mkdtemp(join(tmpdir(), "engine-quality-test-"));
  const directory = join(base, "private-history");
  const store = createStore({ directory, flushMs: 60_000, ...options });
  t.after(async () => { await store.close(); await rm(base, { recursive: true, force: true }); });
  await store.load();
  return { store, directory, base };
}

test("requires an existing admin session and never contacts auth without credentials", async () => {
  let calls = 0;
  assert.equal(await authorize(request(), { fetcher: () => { calls++; } }), 401);
  assert.equal(calls, 0);
  for (const result of [{ required: true, valid: false }, { required: false, valid: true }, { valid: true }, null]) {
    assert.equal(await authorize(request({ "x-settings-token": "test-session" }), { fetcher: async () => authResult(result) }), 401);
  }
});

test("without a session, only an opted-in instance with no admin password is let in (#23)", async () => {
  const seen = [];
  const answer = result => async (url, init) => { seen.push(init.headers); return authResult(result); };
  const open = { allowWithoutPassword: true };
  assert.equal(await authorize(request(), { ...open, fetcher: answer({ required: false, valid: true, dangerouslyNoPassword: true }) }), 200);
  assert.deepEqual(seen.at(-1), { Accept: "application/json" });
  for (const result of [{ required: true, valid: false }, { required: true, valid: false, error: "auth-misconfigured" }, { valid: true }, { required: false }, null]) {
    assert.equal(await authorize(request(), { ...open, fetcher: answer(result) }), 401, JSON.stringify(result));
  }
  assert.equal(await authorize(request({ "x-settings-token": "test-session" }), { ...open, fetcher: answer({ required: true, valid: true }) }), 200);
  assert.equal(await authorize(request({ "sec-fetch-site": "cross-site" }), { ...open, fetcher: answer({ required: false, valid: true }) }), 403);
  assert.equal(await authorize(request(), { ...open, fetcher: async () => { throw new Error("down"); } }), 503);
  assert.equal(await authorize(request({ "x-settings-token": "test-session" }), { fetcher: answer({ required: false, valid: true }) }), 401);
});

test("validates through canonical loopback auth, forwarding only native credentials", async () => {
  const incoming = new Request("https://untrusted-host.example/api/plugin/id/snapshot", {
    headers: { "x-settings-token": "stale-test-header", cookie: "unrelated=private; settings-token=test-cookie; other=ignored" },
  });
  assert.equal(await authorize(incoming, { port: "5555", prefix: "/search", fetcher: async (url, init) => {
    assert.equal(url, "http://127.0.0.1:5555/search/api/settings/auth");
    assert.equal(init.headers.Cookie, "settings-token=test-cookie");
    assert.equal(init.headers["x-settings-token"], "stale-test-header");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    return authResult({ required: true, valid: true });
  } }), 200);
  assert.deepEqual(sessionHeaders(request({ cookie: "settings-token=test-cookie" })), { Accept: "application/json", Cookie: "settings-token=test-cookie" });
});

test("auth fails closed on cross-site requests, invalid configuration and unreachable auth", async () => {
  assert.equal(await authorize(request({ "sec-fetch-site": "cross-site", "x-settings-token": "test-session" }), { fetcher: () => assert.fail("must not fetch") }), 403);
  for (const port of ["-1", "65536", "4444@evil.example"]) {
    assert.equal(await authorize(request({ "x-settings-token": "test-session" }), { port, fetcher: () => assert.fail("invalid port must not fetch") }), 503);
  }
  for (const fetcher of [async () => { throw new Error("offline"); }, async () => new Response("not JSON"), async () => authResult({}, 500)]) {
    assert.equal(await authorize(request({ "x-settings-token": "test-session" }), { fetcher }), 503);
  }
  assert.equal(sessionHeaders(request({ "x-settings-token": "x".repeat(513) })), null);
});

test("base paths support root, absolute public URLs and subpath installations", () => {
  assert.equal(basePath(""), ""); assert.equal(basePath("/"), "");
  assert.equal(basePath("https://search.example/degoog/"), "/degoog");
  assert.equal(basePath("/degoog/"), "/degoog");
  for (const path of ["//evil.example", "/../elsewhere", "/path?bad", "/path\\bad"]) assert.throws(() => basePath(path));
});

test("all data routes authorize before accessing history and return private responses", async () => {
  assert.deepEqual(routes.map(r => [r.method, r.path]), [["get", "snapshot"], ["get", "export"], ["post", "clear"]]);
  assert.ok(routes.every(r => r.rateLimit));
  for (const status of [401, 403, 503]) {
    const response = await createDataHandler(() => assert.fail("unauthorized history access"), async () => status)(request());
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
});

test("clear requires admin auth, same-origin JSON and an exact confirmation marker", async t => {
  const { store } = await fixture(t);
  store.record(run()); await store.flush();
  let accessed = false;
  const unauthorized = await createClearHandler(() => { accessed = true; return store; }, async () => 401)(clearRequest());
  assert.equal(unauthorized.status, 401); assert.equal(accessed, false);
  const handler = createClearHandler(() => { accessed = true; return store; }, async () => 200);
  for (const testCase of [
    { headers: { Origin: "https://evil.example" }, status: 403 },
    { headers: { Origin: "" }, status: 403 },
    { headers: { Origin: "null" }, status: 403 },
    { headers: { Origin: "ftp://search.example" }, status: 403 },
    { headers: { "sec-fetch-site": "cross-site" }, status: 403 },
    { headers: { Origin: "https://search.example", "Content-Type": "text/plain" }, status: 415 },
    { headers: { Origin: "https://search.example", "Content-Type": "" }, status: 415 },
    { headers: { Origin: "https://search.example", "Content-Type": "application/json" }, body: '{"confirm":"clear-history","extra":true}', status: 400 },
    { headers: { Origin: "https://search.example", "Content-Type": "application/json" }, body: '{"confirm":"nope"}', status: 400 },
  ]) {
    const response = await handler(clearRequest(testCase));
    assert.equal(response.status, testCase.status);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
  }
  const oversized = await handler(clearRequest({ body: "x".repeat(513) }));
  assert.equal(oversized.status, 413);
  assert.equal(accessed, false);
});

test("authorized clear works behind a TLS proxy and reports write failures honestly", async t => {
  const { store } = await fixture(t);
  store.record(run()); await store.flush();
  const handler = createClearHandler(() => store, async () => 200);
  const proxied = new Request("http://127.0.0.1:4444/api/plugin/id/clear", {
    method: "POST", headers: { Host: "search.example", Origin: "https://search.example", "Content-Type": "application/json" },
    body: '{"confirm":"clear-history"}',
  });
  const response = await handler(proxied);
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { cleared: true });
  assert.equal(store.snapshot().summary.live, 0);
  const failed = await createClearHandler(() => ({ clear: async () => { throw new Error("PRIVATE_FAILURE"); } }), async () => 200)(clearRequest());
  assert.equal(failed.status, 503); assert.doesNotMatch(await failed.text(), /PRIVATE_FAILURE/);
  const unavailable = await createClearHandler(() => assert.fail("unauthorized history access"), async () => { throw new Error("auth offline"); })(clearRequest());
  assert.equal(unavailable.status, 503);
});

test("clear works when a proxy rewrites Host to the upstream name", async t => {
  const { store } = await fixture(t);
  const upstream = headers => new Request("http://degoog:4444/api/plugin/id/clear", {
    method: "POST", headers: { Host: "degoog:4444", Origin: "https://search.example", "Content-Type": "application/json", ...headers },
    body: '{"confirm":"clear-history"}',
  });
  for (const headers of [
    { "X-Forwarded-Host": "search.example" },
    { "X-Forwarded-Host": "search.example, degoog:4444" },
    // nginx's default config forwards no X-Forwarded-Host; the browser still attests same-origin.
    { "sec-fetch-site": "same-origin" },
  ]) {
    store.record(run()); await store.flush();
    const response = await createClearHandler(() => store, async () => 200)(upstream(headers));
    assert.equal(response.status, 200, JSON.stringify(headers));
    assert.equal(store.snapshot().summary.live, 0);
  }
});

test("proxied clear still rejects cross-site and non-JSON requests", async t => {
  const { store } = await fixture(t);
  store.record(run()); await store.flush();
  let accessed = false;
  const handler = createClearHandler(() => { accessed = true; return store; }, async () => 200);
  for (const testCase of [
    { headers: { Origin: "https://evil.example", "X-Forwarded-Host": "search.example" }, status: 403 },
    { headers: { Origin: "https://evil.example", "X-Forwarded-Host": "search.example", "sec-fetch-site": "same-site" }, status: 403 },
    { headers: { Origin: "https://search.example", "X-Forwarded-Host": "search.example", "sec-fetch-site": "cross-site" }, status: 403 },
    { headers: { Origin: "null", "sec-fetch-site": "same-origin" }, status: 403 },
    // Without forwarded headers or Fetch Metadata the upstream Host cannot be matched.
    { headers: { Origin: "https://search.example" }, status: 403 },
    // A cross-site form can only send simple content types.
    { headers: { Origin: "https://search.example", "X-Forwarded-Host": "search.example", "Content-Type": "text/plain" }, status: 415 },
    { headers: { Origin: "https://search.example", "sec-fetch-site": "same-origin", "Content-Type": "application/x-www-form-urlencoded" }, status: 415 },
  ]) {
    const response = await handler(new Request("http://degoog:4444/api/plugin/id/clear", {
      method: "POST", headers: { Host: "degoog:4444", "Content-Type": "application/json", ...testCase.headers },
      body: '{"confirm":"clear-history"}',
    }));
    assert.equal(response.status, testCase.status, JSON.stringify(testCase.headers));
  }
  assert.equal(accessed, false);
  assert.equal(store.snapshot().summary.live, 1);
});

test("clear persists an empty generation, reloads empty, and allows new recording", async t => {
  let clock = Date.UTC(2026, 9, 29, 12);
  const { store, directory } = await fixture(t, { now: () => clock });
  store.record(run()); store.record(run({ engineId: "images", searchType: "images" })); await store.flush();
  const before = store.snapshot();
  clock += 1000;
  assert.equal(await store.clear(), true);
  const cleared = store.snapshot();
  assert.equal(cleared.summary.live, 0); assert.deepEqual(cleared.rows, []); assert.deepEqual(cleared.types, []);
  assert.equal(cleared.storage.dropped, 0); assert.equal(cleared.storage.pending, false); assert.ok(cleared.startedAt > before.startedAt);
  const copy = createStore({ directory, now: () => clock }); await copy.load();
  assert.equal(copy.snapshot().summary.live, 0); assert.equal(copy.snapshot().startedAt, cleared.startedAt);
  copy.record(run({ engineId: "new-engine" })); await copy.flush();
  const reloaded = createStore({ directory, now: () => clock }); await reloaded.load();
  assert.equal(reloaded.snapshot().summary.live, 1);
  await copy.close(); await reloaded.close();
});

test("clear waits for an in-flight flush and does not resurrect old data", async t => {
  const { store, directory } = await fixture(t);
  for (let i = 0; i < 256; i++) store.record(run({ engineId: `engine-${i}`, engine: `Engine ${i}` }));
  const flushing = store.flush();
  const clearing = store.clear();
  store.record(run({ engineId: "arrived-before-clear-completes" }));
  await Promise.all([flushing, clearing]);
  const copy = createStore({ directory }); await copy.load();
  assert.equal(copy.snapshot().summary.live, 0); assert.equal(store.snapshot().storage.pending, false);
  await copy.close();
});

test("failed clear preserves in-memory and on-disk history", async t => {
  const { store, directory, base } = await fixture(t);
  store.record(run()); await store.flush();
  const original = await readFile(store.file, "utf8");
  const savedFolder = join(base, "original-folder"); await rename(directory, savedFolder); await writeFile(directory, "not a folder");
  await assert.rejects(store.clear());
  assert.equal(store.snapshot().summary.live, 1); assert.equal(await readFile(join(savedFolder, "history.json"), "utf8"), original);
  await rm(directory); await rename(savedFolder, directory);
  assert.equal(await readFile(store.file, "utf8"), original);
  const copy = createStore({ directory }); await copy.load(); assert.equal(copy.snapshot().summary.live, 1); await copy.close();
});

test("authorized export uses the same guard and safe attachment headers", async t => {
  const { store } = await fixture(t);
  store.record(run());
  let checked = 0;
  const response = await createDataHandler(() => store, async () => { checked++; return 200; }, true)(request({}, "export?window=1h&type=web"));
  assert.equal(checked, 1); assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="engine-quality.json"');
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await response.json()).summary.live, 1);
  const invalid = await createDataHandler(() => store, async () => 200)(request({}, "snapshot?window=invalid"));
  assert.equal(invalid.status, 400);
});

test("fresh failures, successful empty results and cache hits use separate denominators", async t => {
  const { store } = await fixture(t);
  store.record(run());
  store.record(run({ time: 3100, resultCount: 0, status: "timeout" }));
  store.record(run({ time: 200, resultCount: 0 }));
  store.record(run({ cached: true, time: 900_000, resultCount: 1000 }));
  const data = store.snapshot();
  assert.equal(data.summary.live, 3); assert.equal(data.summary.cached, 1);
  assert.equal(data.summary.failed, 1); assert.equal(data.summary.ok, 2); assert.equal(data.summary.empty, 1);
  assert.ok(Math.abs(data.summary.failRate - 100 / 3) < 1e-10); assert.equal(data.summary.emptyRate, 50);
  assert.equal(data.summary.avgMs, 3400 / 3); assert.equal(data.summary.avgResults, 5);
  assert.equal(data.summary.maxMs, 3100);
  assert.deepEqual(data.summary.statuses, { ok: 2, timeout: 1 });
  assert.equal(data.rows[0].lastFailure.status, "timeout");
});

test("cache-only history has no live latency, failure or result-rate measurements", async t => {
  const { store } = await fixture(t); store.record(run({ cached: true }));
  const { summary } = store.snapshot();
  for (const key of ["failRate", "emptyRate", "avgMs", "maxMs", "avgResults", "p50", "p95"]) assert.equal(summary[key], null, key);
});

test("approximate percentiles include slow failures and expose histogram overflow", async t => {
  const { store } = await fixture(t);
  store.record(run({ time: 101 })); store.record(run({ time: 700_000, status: "network", resultCount: 0 }));
  const { summary } = store.snapshot();
  assert.deepEqual(summary.p50, { ms: 250, overflow: false });
  assert.deepEqual(summary.p95, { ms: 700_000, overflow: true });
  assert.ok(LATENCY_EDGES.includes(1500)); assert.ok(LATENCY_EDGES.includes(3000));
});

test("history persists privately, reloads, and never stores queries, URLs, IPs or error text", async t => {
  const { store, directory } = await fixture(t);
  store.record(run({ status: "blocked", httpStatus: 403, resultCount: 0, query: "PRIVATE_QUERY", errorReason: "PRIVATE_ERROR https://secret.example/?token=PRIVATE_TOKEN", results: [{ url: "PRIVATE_URL" }], clientIp: "PRIVATE_IP" }));
  await store.flush();
  const raw = await readFile(store.file, "utf8");
  assert.doesNotMatch(raw, /PRIVATE_|secret\.example|errorReason|clientIp|"query"/);
  assert.equal((await stat(store.file)).mode & 0o777, 0o600);
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  const copy = createStore({ directory }); await copy.load();
  assert.equal(copy.snapshot().summary.failed, 1); assert.equal(copy.snapshot().rows[0].lastFailure.httpStatus, 403);
  await copy.close();
});

test("engine IDs and search types are distinct; type filtering and retention stay accurate", async t => {
  let clock = Date.UTC(2026, 9, 26, 12, 5);
  const { store } = await fixture(t, { now: () => clock });
  store.record(run({ status: "timeout" }));
  store.record(run({ engineId: "other", searchType: "images", resultCount: 20 }));
  assert.equal(store.snapshot({ type: "images" }).summary.live, 1);
  assert.deepEqual(store.snapshot().types, ["images", "web"]);
  store.configure({ retentionHours: "1" });
  clock += 3 * HOUR;
  store.record(run({ cached: true, at: 0 }));
  const data = store.snapshot({ window: "24h" });
  assert.equal(data.summary.live, 0); assert.equal(data.summary.cached, 1);
  assert.equal(data.rows[0].lastFailure, null); assert.equal(data.rows.length, 1);
  assert.equal(data.windowClamped, true);
  await store.flush();
  assert.equal(JSON.parse(await readFile(store.file, "utf8")).entries[0].buckets.length, 1);
});

test("a restart keeps history past 48 hours when retention allows it (#23)", async t => {
  // Core awaits init() (which loads the file) before configure() sets retention,
  // so loading must not prune with the 48-hour default.
  let clock = Date.UTC(2026, 11, 1, 12, 5);
  const { store, directory } = await fixture(t, { now: () => clock });
  store.configure({ retentionHours: "168" });
  store.record(run());
  await store.flush();
  clock += 100 * HOUR;
  const restarted = createStore({ directory, now: () => clock, flushMs: 60_000 });
  t.after(() => restarted.close());
  await restarted.load();
  restarted.configure({ retentionHours: "168" });
  assert.equal(restarted.snapshot({ window: "7d" }).summary.live, 1);
  assert.equal(restarted.snapshot({ window: "7d" }).windowClamped, false);
  restarted.record(run());
  await restarted.flush();
  assert.equal(JSON.parse(await readFile(restarted.file, "utf8")).entries[0].buckets.length, 2);
});

test("corrupt and symlinked history is preserved and pauses collection", async t => {
  const base = await mkdtemp(join(tmpdir(), "engine-quality-invalid-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  for (const kind of ["corrupt", "symlink"]) {
    const directory = join(base, kind); await mkdir(directory);
    const file = join(directory, "history.json");
    const outside = join(base, "outside.txt"); await writeFile(outside, "must remain unchanged");
    if (kind === "symlink") await symlink(outside, file); else await writeFile(file, "{broken");
    const store = createStore({ directory }); await store.load();
    assert.equal(store.snapshot().storage.ready, false); assert.match(store.snapshot().storage.error, /preserved/);
    await assert.rejects(store.clear());
    assert.equal(store.record(run()), false); await store.flush();
    assert.equal(await readFile(outside, "utf8"), "must remain unchanged");
    if (kind === "corrupt") assert.equal(await readFile(file, "utf8"), "{broken");
    await store.close();
  }
});

test("concurrent recording during an atomic write remains dirty until safely persisted", async t => {
  const { store, directory } = await fixture(t);
  store.record(run()); const first = store.flush();
  store.record(run()); const second = store.flush();
  await Promise.all([first, second]); await store.flush();
  const copy = createStore({ directory }); await copy.load();
  assert.equal(copy.snapshot().summary.live, 2); assert.equal(store.snapshot().storage.pending, false);
  await copy.close();
});

test("failed writes remain visible and preserve dirty counters for recovery", async t => {
  const { store, directory, base } = await fixture(t);
  store.record(run());
  const savedFolder = join(base, "original-folder"); await rename(directory, savedFolder);
  await writeFile(directory, "not a folder");
  await store.flush();
  assert.match(store.snapshot().storage.error, /could not be saved/); assert.equal(store.snapshot().storage.pending, true);
  await rm(directory); await rename(savedFolder, directory);
  await store.flush();
  assert.equal(store.snapshot().storage.error, null); assert.equal(store.snapshot().storage.pending, false);
  assert.equal(JSON.parse(await readFile(store.file, "utf8")).entries[0].buckets[0].live, 1);
});

test("invalid reports cannot create arbitrary state; capacity limits are visible", async t => {
  const { store } = await fixture(t);
  for (const invalid of [null, {}, run({ time: NaN }), run({ resultCount: -1 }), run({ cached: "true" })]) assert.equal(store.record(invalid), false);
  for (let i = 0; i < 257; i++) store.record(run({ engineId: `id-${i}` }));
  assert.equal(store.snapshot().rows.length, 256); assert.equal(store.snapshot().storage.dropped, 1);
});

test("one shared writer survives repeated capability initialization and plugin refreshes", async t => {
  const base = await mkdtemp(join(tmpdir(), "engine-quality-shared-"));
  const one = sharedStore(join(base, "data")), two = sharedStore(join(base, "data", "."));
  t.after(async () => { await one.close(); await rm(base, { recursive: true, force: true }); });
  assert.equal(one, two); await one.load(); one.record(run()); await two.flush();
  assert.equal(two.snapshot().summary.live, 1);
});

test("the recorder row carries the on/off switch and the dashboard the rest", async () => {
  assert.ok(command.settingsSchema.some(f => f.key === "retentionHours"));
  assert.ok(!command.settingsSchema.some(f => f.key === "recordingEnabled"));
  // degoog only shows a row's switch when its schema is not empty.
  assert.ok(interceptor.settingsSchema.length > 0);
  assert.ok(interceptor.settingsSchema.every(f => f.type === "info"));
  assert.match(interceptor.description, /!eq/);
  assert.equal(command.isClientExposed, false); assert.equal(interceptor.isClientExposed, false);
  assert.equal(command.trigger, "eq"); assert.deepEqual(command.aliases || [], []);
  const result = command.execute("24h");
  assert.equal(result.title, ""); assert.doesNotMatch(result.html, /"live":|"failed":|"engineId":/);
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|localStorage|eval\(/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /degoog-settings-token/);
  assert.match(source, /degoog-results-settled/);
  assert.match(source, /record\.addedNodes/);
});

test("native capability lifecycle loads saved configuration and can pause recording", async t => {
  const base = await mkdtemp(join(tmpdir(), "engine-quality-lifecycle-"));
  const previous = process.env.DEGOOG_DATA_DIR;
  process.env.DEGOOG_DATA_DIR = base;
  const current = sharedStore(join(base, "engine-quality-dashboard"));
  t.after(async () => {
    await current.close();
    if (previous === undefined) delete process.env.DEGOOG_DATA_DIR; else process.env.DEGOOG_DATA_DIR = previous;
    await rm(base, { recursive: true, force: true });
  });
  const context = { apiBase: "/api/plugin/store-installed-id", template: await readFile(new URL("./template.html", import.meta.url), "utf8") };
  await interceptor.init(context);
  interceptor.observe(run()); assert.equal(current.snapshot().summary.live, 0);
  await command.init(context);
  command.configure({ retentionHours: "6", defaultWindow: "6h" });
  interceptor.observe(run());
  assert.equal(current.snapshot().summary.live, 1); assert.equal(current.snapshot().retentionHours, 6);
  const html = command.execute("").html;
  assert.match(html, /data-window="6h"/); assert.match(html, /data-api-base="\/api\/plugin\/store-installed-id"/);
  assert.doesNotMatch(html, /"live":|"failed":/);
  command.configure({ disabled: "true" }); interceptor.observe(run());
  assert.equal(current.snapshot().summary.live, 1);
  command.configure({}); interceptor.configure({ disabled: "true" }); interceptor.observe(run());
  assert.equal(current.snapshot().summary.live, 1);
  interceptor.configure({ disabled: "false" }); interceptor.observe(run());
  assert.equal(current.snapshot().summary.live, 2);
});

test("localized labels preserve interactive controls and required dashboard elements", async () => {
  const $ = load(await readFile(new URL("./template.html", import.meta.url), "utf8"));
  assert.equal($("[data-eq-text]").find("button, input, select, textarea, a").length, 0);
  for (const attr of ["refresh", "export", "clear", "type", "sort", "search", "live", "rows", "summary", "advice", "access", "locked", "content", "plot", "chart", "tooltip"]) {
    assert.equal($(`[data-eq-${attr}]`).length, 1, attr);
  }
  assert.equal($(".eq-dashboard__select").length, 2);
  assert.equal($(".eq-dashboard__select svg[aria-hidden='true']").length, 2);
  assert.equal($("[data-eq-live]").next().hasClass("eq-dashboard__switch"), true);
  assert.equal($(".eq-dashboard__toolbar-controls [data-eq-type]").length, 1);
  assert.equal($(".eq-dashboard__toolbar-controls [data-eq-live]").length, 1);
  assert.equal($("[data-eq-plot] [data-eq-chart]").length, 1);
  assert.equal($("[data-eq-plot] [data-eq-tooltip][role='tooltip'][hidden]").length, 1);
});

test("the dashboard routes follow the open-instance option end to end (#23)", async t => {
  let answer = { required: false, valid: true, dangerouslyNoPassword: true };
  const seen = [];
  const server = createServer((incoming, response) => {
    seen.push({ path: incoming.url, headers: incoming.headers });
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(answer));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = await mkdtemp(join(tmpdir(), "engine-quality-open-"));
  const previous = { port: process.env.DEGOOG_PORT, prefix: process.env.DEGOOG_BASE_URL, data: process.env.DEGOOG_DATA_DIR };
  process.env.DEGOOG_PORT = String(server.address().port);
  delete process.env.DEGOOG_BASE_URL;
  process.env.DEGOOG_DATA_DIR = base;
  t.after(async () => {
    command.configure({});
    for (const [key, value] of [["DEGOOG_PORT", previous.port], ["DEGOOG_BASE_URL", previous.prefix], ["DEGOOG_DATA_DIR", previous.data]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await new Promise(resolve => server.close(resolve));
    await rm(base, { recursive: true, force: true });
  });
  await command.init({ apiBase: "/api/plugin/store-installed-id", template: "" });
  const handler = path => routes.find(route => route.path === path).handler;

  command.configure({ allowWithoutPassword: "false" });
  assert.equal((await handler("snapshot")(request())).status, 401);
  assert.equal(seen.length, 0, "a closed dashboard never asks core without a session");

  command.configure({ allowWithoutPassword: "true" });
  assert.equal((await handler("snapshot")(request())).status, 200);
  assert.equal((await handler("export")(request({}, "export"))).status, 200);
  assert.equal(seen.at(-1).path, "/api/settings/auth");
  assert.equal(seen.at(-1).headers["x-settings-token"], undefined);
  assert.equal(seen.at(-1).headers.cookie, undefined);
  assert.notEqual((await handler("clear")(clearRequest())).status, 401);
  assert.equal((await handler("clear")(clearRequest({ headers: { Origin: "https://elsewhere.example" } }))).status, 403);
  assert.equal((await handler("snapshot")(request({ "sec-fetch-site": "cross-site" }))).status, 403);

  // A password (or a public instance without one) makes core answer required: true.
  answer = { required: true, valid: false };
  assert.equal((await handler("snapshot")(request())).status, 401);
});

test('failure labels stay on one line and get the room for it', async () => {
  const css = await readFile(new URL('./style.css', import.meta.url), 'utf8');
  assert.match(css, /\.eq-dashboard__status \{[^}]*white-space: nowrap/);
  // Long labels ("Превышен лимит запросов · 429") need a phone row of their own.
  assert.match(css, /td:is\(:first-child, :last-child\) \{ grid-column: 1 \/ -1; \}/);
});

const found = (title, sources, extra) => ({ title, url: "https://example.com/page", snippet: "", sources, ...extra });

test("a search is cut into the parts a fitting result would hold", () => {
  assert.deepEqual(searchParts("how to season a cast iron pan"), ["seas", "cast", "iron"]);
  assert.deepEqual(searchParts("ps5 vs xbox"), ["xbox"]);
  assert.deepEqual(searchParts("uk vat"), ["uk", "vat"]);
  assert.deepEqual(searchParts("Crème brûlée site:example.com -vanilla"), ["crem", "brul"]);
  assert.deepEqual(searchParts("東京 天気"), ["東京", "天気"]);
  assert.deepEqual(searchParts("  "), []);
});

test("engines are compared by what they share and what has nothing to do with the search", () => {
  const counts = compareEngines("cast iron pan", [
    found("Seasoning cast iron", ["Alpha", "Beta", "Degoog"]),
    found("Irons and more", ["Alpha", "Degoog"]),
    found("A singing contest", ["Gamma"]),
    found("Video", ["Gamma"], { url: "https://example.com/cast%20iron" }),
    found("Only remembered", ["Degoog"]),
    { sources: null }, null,
  ]);
  assert.deepEqual(counts, [
    { name: "Alpha", seen: 2, alone: 1, off: 0, shared: { Beta: 1 } },
    { name: "Beta", seen: 1, alone: 0, off: 0, shared: { Alpha: 1 } },
    { name: "Gamma", seen: 2, alone: 2, off: 1, shared: {} },
  ]);
  assert.deepEqual(compareEngines("pan", undefined), []);
});

const figures = (name, extra) => ({ name, live: 50, ok: 50, failRate: 0, emptyRate: 0, avgMs: 800, statuses: { ok: 50 }, ...extra });
const counted = (name, extra) => ({ name, searches: 50, seen: 500, alone: 300, off: 10, shared: {}, ...extra });

test("each kind of trouble gets one clear suggestion", () => {
  const rows = [figures("Good"), figures("Fine"), figures("Blocked", { ok: 10, failRate: 80, statuses: { ok: 10, captcha: 30, timeout: 10 } }),
    figures("Silent", { emptyRate: 90 }), figures("Late", { avgMs: 4000 }), figures("Astray")];
  const engines = [counted("Good"), counted("Fine"), counted("Late"), counted("Astray", { off: 400 })];
  assert.deepEqual(advise(rows, engines), [
    { engine: "Blocked", kind: "failing", rate: 80, reason: "captcha" },
    { engine: "Silent", kind: "empty", rate: 90 },
    { engine: "Astray", kind: "unrelated", rate: 80, others: 2 },
    { engine: "Late", kind: "slow", ms: 4000, others: 800 },
  ]);
  assert.deepEqual(advise([figures("Good"), figures("Fine")], [counted("Good"), counted("Fine")]), []);
});

test("nothing is suggested on too few searches, or when every engine misses", () => {
  const few = ENOUGH - 1;
  assert.deepEqual(advise([figures("Blocked", { live: few, failRate: 100, statuses: { blocked: few } })], [counted("Good"), counted("Astray", { searches: few, off: 500 })]), []);
  assert.deepEqual(advise([], [counted("One", { off: 300 }), counted("Two", { off: 300 })]), []);
});

test("of engines that find the same, one always stays", () => {
  const twins = [counted("One", { alone: 0, shared: { Two: 500 } }), counted("Two", { alone: 0, shared: { One: 500 } })];
  assert.deepEqual(advise([figures("One"), figures("Two", { failRate: 10 })], twins), [{ engine: "Two", kind: "copy", rate: 100, other: "One" }]);
  const three = ["A", "B", "C"].map((name, _, all) => counted(name, { alone: 0, shared: Object.fromEntries(all.filter(other => other !== name).map(other => [other, 500])) }));
  assert.equal(advise([], three).length, 2);
  // Covered by several others, none of which would be enough alone.
  const circle = ["A", "B", "C", "D"].map((name, _, all) => counted(name, { alone: 0, shared: Object.fromEntries(all.filter(other => other !== name).map(other => [other, 200])) }));
  assert.deepEqual(advise([], circle).map(item => item.kind), ["covered"]);
});

test("two engines with one name are told apart, and nothing is guessed about them", async t => {
  const clock = { at: Date.UTC(2026, 11, 1, 12, 5) };
  const { store } = await fixture(t, { now: () => clock.at });
  const twins = [["Purili", "store-purili-engine", "web"], ["Purili", "4get-purili-engine", "videos"], ["Brave", "store-brave-engine", "web"], ["Brave", "4get-brave-engine", "web"], ["Alpha", "alpha-engine", "web"]];
  for (let i = 0; i < ENOUGH; i++) {
    for (const [engine, engineId, searchType] of twins) store.record(run({ engine, engineId, searchType, ...(engineId === "4get-brave-engine" && { status: "captcha", resultCount: 0 }) }));
    // Both Braves only repeat what Alpha finds, and nothing says which of them did.
    store.compare("pans", [found("Pans", ["Alpha", "Brave"]), found("More pans", ["Alpha", "Purili"]), found("Pans again", ["Purili"])]);
    clock.at += 1000;
  }
  const { rows, advice } = store.snapshot();
  assert.deepEqual(rows.filter(row => row.twin).map(row => `${row.id} ${row.type}`).sort(), ["4get-brave-engine web", "4get-purili-engine videos", "store-brave-engine web", "store-purili-engine web"]);
  assert.equal("twin" in rows.find(row => row.name === "Alpha"), false);
  assert.deepEqual(advice.items.filter(item => item.engine === "Brave"), [{ engine: "Brave", id: "4get-brave-engine", kind: "failing", rate: 100, reason: "captcha", type: "web", twin: true }]);
  // A name stays marked when only one of its engines is on show.
  assert.equal(store.snapshot({ type: "videos" }).rows[0].twin, true);
});

test("comparisons are added up per search type, saved as counts only, and cleared with the history", async t => {
  const clock = { at: Date.UTC(2026, 11, 1, 12, 5) };
  const { store, directory } = await fixture(t, { now: () => clock.at });
  for (let i = 0; i < ENOUGH; i++) {
    for (const engine of ["Alpha", "Beta", "Gamma"]) store.record(run({ engine, engineId: engine, searchType: "videos" }));
    assert.equal(store.compare("PRIVATE_QUERY pans", [found("PRIVATE_TITLE pans", ["Alpha", "Beta"], { url: "https://secret.example/pans" }), found("Pans", ["Alpha"]), found("Songs", ["Gamma"]), found("Dances", ["Gamma"])]), true);
    clock.at += 1000;
  }
  const { advice } = store.snapshot();
  assert.equal(advice.searches, ENOUGH); assert.equal(advice.needed, ENOUGH);
  assert.deepEqual(advice.items, [
    { engine: "Gamma", id: "Gamma", kind: "unrelated", rate: 100, others: 0, type: "videos" },
    { engine: "Beta", id: "Beta", kind: "copy", rate: 100, other: "Alpha", type: "videos" },
  ]);
  assert.deepEqual(store.snapshot({ type: "images" }).advice, { items: [], searches: 0, needed: 0 });
  await store.flush();
  assert.doesNotMatch(await readFile(store.file, "utf8"), /PRIVATE_|secret\.example|Songs/);
  const copy = createStore({ directory, now: () => clock.at }); await copy.load();
  assert.deepEqual(copy.snapshot().advice, advice);

  // An engine that was turned off drops off the list once the others have moved on.
  clock.at += 10 * 60_000;
  for (const engine of ["Alpha", "Beta"]) copy.record(run({ engine, engineId: engine, searchType: "videos" }));
  assert.deepEqual(copy.snapshot().advice.items.map(item => item.engine), ["Beta"]);
  await copy.close();

  assert.equal(store.compare("pans", [found("Pans", ["Alpha"])]), false, "one engine has nothing to be compared with");
  await store.clear();
  assert.equal(store.snapshot().advice.searches, 0);
});

test("comparisons follow the retention setting and stay few however long it is", async t => {
  let clock = Date.UTC(2026, 11, 1);
  const { store } = await fixture(t, { now: () => clock });
  store.configure({ retentionHours: "336" });
  for (let hour = 0; hour < 400; hour++) {
    store.record(run({ engine: "Alpha" })); store.compare("pans", [found("Pans", ["Alpha", "Beta"])]);
    clock += HOUR;
  }
  await store.flush();
  const saved = JSON.parse(await readFile(store.file, "utf8")).compared;
  assert.ok(saved.length <= 25, String(saved.length));
  assert.ok(saved.every(part => part.at >= clock - 337 * HOUR));
});

test("an unreadable comparison is left out and the history still opens", async t => {
  const { store, directory } = await fixture(t);
  store.record(run({ engine: "Alpha" })); store.compare("pans", [found("Pans", ["Alpha", "Beta"])]); await store.flush();
  const data = JSON.parse(await readFile(store.file, "utf8"));
  data.compared.push({ type: "web", at: 5 }, null, { ...data.compared[0], engines: [{ name: "Broken", searches: -1 }] });
  await writeFile(store.file, JSON.stringify(data));
  const copy = createStore({ directory }); await copy.load();
  assert.equal(copy.snapshot().storage.ready, true); assert.equal(copy.snapshot().summary.live, 1); assert.equal(copy.snapshot().advice.searches, 2);
  // History saved before engines were compared.
  delete data.compared; for (const entry of data.entries) delete entry.last;
  await writeFile(store.file, JSON.stringify(data));
  const older = createStore({ directory }); await older.load();
  assert.equal(older.snapshot().summary.live, 1); assert.equal(older.snapshot().advice.searches, 0);
  await copy.close(); await older.close();
});

test("the comparing card shows nothing, shares the recorder's row and stops with it", async t => {
  const base = await mkdtemp(join(tmpdir(), "engine-quality-slot-"));
  const previous = process.env.DEGOOG_DATA_DIR;
  process.env.DEGOOG_DATA_DIR = base;
  t.after(async () => {
    interceptor.configure({ disabled: "" });
    if (previous === undefined) delete process.env.DEGOOG_DATA_DIR; else process.env.DEGOOG_DATA_DIR = previous;
    await rm(base, { recursive: true, force: true });
  });
  assert.equal(slot.id, plugin.id); assert.equal(slot.waitForResults, true); assert.equal(slot.isClientExposed, false);
  assert.equal(slot.settingsSchema, undefined);
  command.configure({}); interceptor.configure({ disabled: "" });
  assert.equal(slot.trigger("cast iron pan"), true);
  assert.equal(slot.trigger("!eq"), false); assert.equal(slot.trigger("x".repeat(5000)), false);
  assert.deepEqual(await slot.execute("pans", { results: [found("Pans", ["Alpha", "Beta"])] }), { title: "", html: "" });
  assert.deepEqual(await slot.execute("pans", {}), { title: "", html: "" });
  interceptor.configure({ disabled: "true" }); assert.equal(slot.trigger("cast iron pan"), false);

  // A recorder paused under its old name stays paused until the new switch is used.
  const context = { pluginId: "installed-id", apiBase: "/api/plugin/installed-id", template: "" };
  const settings = join(base, "plugin-settings.json");
  await writeFile(settings, JSON.stringify({ "interceptor-installed-id": { disabled: "true" } }));
  interceptor.configure({ disabled: "" });
  await interceptor.init(context); interceptor.configure({});
  assert.equal(slot.trigger("cast iron pan"), false);
  interceptor.configure({ disabled: "" }); assert.equal(slot.trigger("cast iron pan"), true);
  await writeFile(settings, JSON.stringify({ "interceptor-installed-id": { disabled: "true" }, [plugin.id]: { disabled: "" } }));
  await interceptor.init(context); assert.equal(slot.trigger("cast iron pan"), true);
});
