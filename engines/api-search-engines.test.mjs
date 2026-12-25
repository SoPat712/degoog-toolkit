import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import Staan from "./staan/index.js";
import Marginalia from "./marginalia/index.js";
import Purili from "./purili/index.js";
import * as puriliModule from "./purili/index.js";
import * as marginaliaModule from "./marginalia/index.js";
import * as staanModule from "./staan/index.js";

const puriliRow = {
  id: "crawled-0-1",
  title: "  Example &amp; test  ",
  url: "https://example.test/one",
  description: "A  Purili\nresult.",
  source: "crawled",
};
const marginaliaRow = { url: "https://example.test/two", title: "Marginalia result", description: "A small-web page." };
const staanRow = {
  title: "Staan result",
  url: "https://example.test/three",
  snippet: "European index snippet.",
  published_date: "2026-12-20T10:00:00Z",
};

const body = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json" },
});

for (const [name, module, engine, path, settings] of [
  ["Purili", puriliModule, new Purili(), "engines/purili", ["exact"]],
  ["Marginalia", marginaliaModule, new Marginalia(), "engines/marginalia", ["apiKey", "count"]],
  ["Staan", staanModule, new Staan(), "engines/staan", ["apiKey", "market", "safesearch"]],
]) {
  test(`${name}: Store listing, author, hosts, and settings are declared`, async () => {
    assert.equal(module.type, "web");
    assert.match(module.site, /^https:\/\//);
    assert.ok(module.outgoingHosts.length);
    assert.equal(engine.isClientExposed, false);
    assert.ok(engine.bangShortcut);
    assert.deepEqual(engine.settingsSchema.map((setting) => setting.key), settings);
    const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url)));
    const listing = manifest.engines.find((item) => item.path === path);
    assert.equal(listing?.name, name);
    assert.match(listing.description, /.+/);
    const author = JSON.parse(await readFile(new URL(`./${name.toLowerCase()}/author.json`, import.meta.url)));
    assert.equal(author.name, "SoPat712");
    assert.equal(author.url, "https://github.com/SoPat712");
    const source = await readFile(new URL(`./${name.toLowerCase()}/index.js`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /setTimeout\s*\(|AbortSignal\.timeout|new AbortController/);
  });
}

test("Purili: sends query, page, and exact flag; maps valid results and pagination", async () => {
  const engine = new Purili();
  engine.configure({ exact: "true" });
  let requested;
  let pages;
  const results = await engine.executeSearch("  privacy search  ", 2, undefined, {
    pagination: (value) => { pages = value; },
    sentinel: (response, name) => assert.deepEqual([response.status, name], [200, "Purili"]),
    fetch: async (url, init) => {
      requested = new URL(url);
      assert.equal(init.headers.Accept, "application/json");
      assert.equal(Object.hasOwn(init, "signal"), false);
      return body({
        results: [puriliRow, { ...puriliRow, title: "Duplicate" }, { title: "Unsafe", url: "javascript:alert(1)" }, { title: "No URL" }],
        totalPages: 7,
        hasNext: true,
        page: 2,
      });
    },
  });
  assert.equal(requested.origin, "https://puri.li");
  assert.equal(requested.pathname, "/api/search");
  assert.equal(requested.searchParams.get("q"), "privacy search");
  assert.equal(requested.searchParams.get("page"), "2");
  assert.equal(requested.searchParams.get("exact"), "1");
  assert.deepEqual(pages, { total: 7 });
  assert.deepEqual(results, [{ title: "Example &amp; test", url: "https://example.test/one", snippet: "A Purili result.", source: "Purili" }]);
  engine.configure({ exact: "false" });
  await engine.executeSearch("test", 1, undefined, { fetch: async (url) => { assert.equal(new URL(url).searchParams.has("exact"), false); return body({ results: [] }); } });
});

test("Purili: errors, malformed responses, cancellation, and retries match host conventions", async () => {
  const engine = new Purili();
  for (const [httpStatus, status] of [[400, "parse_error"], [403, "blocked"], [429, "rate_limited"], [503, "network"]]) {
    let reported;
    await assert.rejects(engine.executeSearch("test", 1, undefined, {
      fetch: async () => new Response("", { status: httpStatus }),
      engineError: (kind, message, options) => { reported = { kind, options }; return Object.assign(new Error(message), { status: kind }); },
    }), { status });
    assert.deepEqual(reported, { kind: status, options: { engine: "Purili", httpStatus } });
  }
  const sentinelError = new Error("sentinel failed");
  await assert.rejects(engine.executeSearch("test", 1, undefined, {
    fetch: async () => body({ results: [] }),
    sentinel: () => { throw sentinelError; },
  }), (error) => error === sentinelError);
  for (const response of [
    new Response("{bad", { status: 200 }),
    body({ results: {} }),
    body({ error: "bad" }),
  ]) {
    await assert.rejects(engine.executeSearch("test", 1, undefined, { fetch: async () => response }), { status: "parse_error" });
  }
  assert.equal((await engine.executeSearch("test", 1, undefined, { fetch: async () => body({ results: [] }) })).length, 0);
  assert.deepEqual(await engine.executeSearch("   ", 1, undefined, { fetch: async () => { throw new Error("no fetch"); } }), []);
  const controller = new AbortController();
  const reason = new Error("cancelled");
  controller.abort(reason);
  await assert.rejects(engine.executeSearch("test", 1, undefined, { signal: controller.signal, fetch: async () => { throw new Error("no fetch"); } }), (error) => error === reason);
});

test("Marginalia: uses public key by default, accepts a personal key, and maps results", async () => {
  const engine = new Marginalia();
  engine.configure({ count: "10" });
  let requested;
  let headers;
  let pages;
  const results = await engine.executeSearch("sourdough starter", 2, undefined, {
    pagination: (value) => { pages = value; },
    fetch: async (url, init) => {
      requested = new URL(url);
      headers = init.headers;
      return body({ results: [marginaliaRow] });
    },
  });
  assert.equal(requested.origin, "https://api2.marginalia-search.com");
  assert.equal(requested.pathname, "/search");
  assert.equal(requested.searchParams.get("query"), "sourdough starter");
  assert.equal(requested.searchParams.get("count"), "10");
  assert.equal(requested.searchParams.get("page"), "2");
  assert.equal(headers["API-Key"], "public");
  assert.deepEqual(pages, { total: 2 });
  assert.deepEqual(results, [{ title: marginaliaRow.title, url: marginaliaRow.url, snippet: marginaliaRow.description, source: "Marginalia" }]);

  engine.configure({ apiKey: " test-key ", count: "30" });
  await engine.executeSearch("test", 1, undefined, {
    fetch: async (url, init) => {
      assert.equal(new URL(url).searchParams.get("count"), "30");
      assert.equal(init.headers["API-Key"], "test-key");
      return body({ results: [] });
    },
  });
});

test("Marginalia: reports rate limits, bad payloads, and supports cancellation", async () => {
  const engine = new Marginalia();
  let reported;
  await assert.rejects(engine.executeSearch("test", 1, undefined, {
    fetch: async () => new Response("QPM Limit Exceeded", { status: 429 }),
    engineError: (kind, message, options) => { reported = { kind, message, options }; return Object.assign(new Error(message), { status: kind }); },
  }), { status: "rate_limited" });
  assert.match(reported.message, /personal API key/);
  assert.deepEqual(reported.options, { engine: "Marginalia", httpStatus: 429 });
  for (const response of [new Response("{bad", { status: 200 }), body({ results: {} }), body({}), body({ results: [{ title: "Bad", url: "file:///etc/passwd" }] })]) {
    await assert.rejects(engine.executeSearch("test", 1, undefined, { fetch: async () => response }), { status: "parse_error" });
  }
  for (const [http, status] of [[401, "blocked"], [500, "network"]]) {
    await assert.rejects(engine.executeSearch("test", 1, undefined, { fetch: async () => new Response("", { status: http }) }), { status });
  }
  const controller = new AbortController();
  const reason = new Error("cancelled");
  controller.abort(reason);
  await assert.rejects(engine.executeSearch("test", 1, undefined, { signal: controller.signal, fetch: async () => body({ results: [] }) }), (error) => error === reason);
});

test("Staan: requires an API key, sends bearer auth, market, safe search, and offset", async () => {
  const unconfigured = new Staan();
  assert.deepEqual(await unconfigured.executeSearch("test", 1, undefined, { fetch: async () => { throw new Error("no fetch"); } }), []);

  const engine = new Staan();
  engine.configure({ apiKey: " secret-key ", market: "fr-fr", safesearch: "strict" });
  let requested;
  let headers;
  let pages;
  const results = await engine.executeSearch("open source llms", 2, undefined, {
    pagination: (value) => { pages = value; },
    fetch: async (url, init) => {
      requested = new URL(url);
      headers = init.headers;
      return body({ web: { results: [staanRow, { ...staanRow, title: "Duplicate" }] } });
    },
  });
  assert.equal(requested.origin, "https://api.staan.ai");
  assert.equal(requested.pathname, "/v2/search/web");
  assert.equal(requested.searchParams.get("q"), "open source llms");
  assert.equal(requested.searchParams.get("market"), "fr-fr");
  assert.equal(requested.searchParams.get("safesearch"), "strict");
  assert.equal(requested.searchParams.get("offset"), "10");
  assert.equal(headers.Authorization, "Bearer secret-key");
  assert.deepEqual(pages, { total: 2 });
  assert.deepEqual(results, [{ title: "Staan result", url: "https://example.test/three", snippet: "European index snippet.", source: "Staan", publishedAt: "2026-12-20" }]);

  engine.configure({ market: "not-a-market", safesearch: "moderate" });
  await engine.executeSearch("test", 1, undefined, { fetch: async (url) => { assert.equal(new URL(url).searchParams.get("market"), "fr-fr"); return body({ web: { results: [] } }); } });
  assert.deepEqual(await engine.executeSearch("test", 5, undefined, { fetch: async () => { throw new Error("past offset limit"); } }), []);
});

test("Staan: reports bad keys, limits, malformed JSON, and forwards cancellation", async () => {
  const engine = new Staan();
  engine.configure({ apiKey: "test-key" });
  for (const [httpStatus, status, fragment] of [[400, "parse_error"], [401, "blocked", /API key/], [429, "rate_limited"], [503, "network"]]) {
    let reported;
    await assert.rejects(engine.executeSearch("test", 1, undefined, {
      fetch: async () => new Response("", { status: httpStatus }),
      engineError: (kind, message, options) => { reported = { kind, message, options }; return Object.assign(new Error(message), { status: kind }); },
    }), { status });
    assert.deepEqual(reported.options, { engine: "Staan", httpStatus });
    if (fragment) assert.match(reported.message, fragment);
  }
  for (const response of [new Response("{bad", { status: 200 }), body({ web: { results: {} } }), body({}), body({ web: { results: [{ title: "Bad", url: "javascript:alert(1)" }] } })]) {
    await assert.rejects(engine.executeSearch("test", 1, undefined, { fetch: async () => response }), { status: "parse_error" });
  }
  const controller = new AbortController();
  const reason = new Error("cancelled");
  let calls = 0;
  await assert.rejects(engine.executeSearch("test", 1, undefined, {
    signal: controller.signal,
    fetch: async (_url, init) => { calls++; assert.equal(init.signal, controller.signal); controller.abort(reason); throw reason; },
  }), (error) => error === reason);
  assert.equal(calls, 1);
});
