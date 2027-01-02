import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pluginFolders, serverFiles } from "../scripts/plugin-sources.mjs";
import { slot as define } from "./define-slot/index.js";
import { slot as maps } from "./osm-slot/index.js";
import { slot as nutrition } from "./nutrition/index.js";
import { slot as stocks } from "./stocks/index.js";
import { slot as tmdb } from "./tmdb/index.js";
import { slot as translate } from "./translate-slot/index.js";

// What a card does when an outside service hangs, stops halfway or refuses.
// degoog drops a card after 10 s, so every card has to be done before that.
const PLUGINS = new URL("./", import.meta.url);
const cache = () => {
  const kept = new Map();
  return { get: async (key) => kept.get(key) ?? null, set: async (key, value) => void kept.set(key, value), delete: async (key) => void kept.delete(key), clear: async () => kept.clear() };
};
const start = async (slot, folder, fetch) => {
  const read = (file) => readFile(new URL(`${folder}/${file}`, PLUGINS), "utf8");
  const context = { template: await read("template.html").catch(() => ""), readFile: read, useCache: cache, signProxyUrl: (url) => `/proxy?url=${encodeURIComponent(url)}`,
    signFaviconUrl: () => "", pluginId: folder, apiBase: `/api/plugin/${folder}`, routeUrl: (path) => `/api/plugin/${folder}/${path}`, fetch, locale: "en-US", lang: "en", results: [] };
  await slot.init?.(context);
  return context;
};
const json = (value) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
const hangs = (_url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));

/** Runs `task` with every time limit a hundred times shorter, and keeps what it logs. */
async function hurried(task) {
  const { timeout } = AbortSignal;
  const { setTimeout: later } = globalThis;
  const { warn, error } = console;
  const lines = [];
  // Counted from the limits that ran out and not with a clock, or a busy computer would look like a slow card.
  let waited = 0;
  const after = (run, ms = 0, ...rest) => {
    const due = waited + ms;
    return later(() => {
      waited = Math.max(waited, due);
      run(...rest);
    }, ms / 100);
  };
  AbortSignal.timeout = (ms) => {
    const controller = new AbortController();
    after(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
    return controller.signal;
  };
  globalThis.setTimeout = after;
  console.warn = console.error = (...parts) => lines.push(parts.join(" "));
  try {
    const result = await task();
    return { result, seconds: waited / 1000, lines };
  } finally {
    AbortSignal.timeout = timeout;
    globalThis.setTimeout = later;
    Object.assign(console, { warn, error });
  }
}

test("a definition doesn't wait for word lists that hang", async () => {
  const fetch = async (url, init) => (/powerthesaurus/.test(url) ? hangs(url, init)
    : json([{ word: "serendipity", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A lucky find." }] }] }]));
  const context = await start(define, "define-slot", fetch);
  const { result, seconds } = await hurried(() => define.execute("define serendipity", context));
  assert.match(result.html, /A lucky find/);
  assert.ok(seconds < 9, `${seconds} s`);
});

test("stocks reach the second source before degoog gives up on the card", async () => {
  const fetch = async (url, init) => (/yahoo/.test(url) ? hangs(url, init)
    : new Response("Symbol,Date,Time,Open,High,Low,Close,Volume,Name,Prev\nAAPL.US,2026-12-28,16:00:00,250,255,249,254,1000000,APPLE,250\n"));
  const context = await start(stocks, "stocks", fetch);
  const { result, lines } = await hurried(() => stocks.execute("AAPL stock", context));
  assert.match(result.html, /254/);
  assert.ok(lines.some((line) => /^\[stocks\] .*yahoo.* did not answer: nothing in 3 s$/.test(line)), lines.join("\n"));
});

test("a translation asks the next provider when the first one hangs", async () => {
  const asked = [];
  const fetch = async (url, init) => {
    asked.push(new URL(url).hostname);
    return asked.length === 1 ? hangs(url, init) : json(/googleapis/.test(url) ? [[["bonjour", "hello"]], null, "en"] : { responseData: { translatedText: "bonjour" }, responseStatus: 200 });
  };
  const context = await start(translate, "translate-slot", fetch);
  const { result, lines } = await hurried(() => translate.execute("translate hello to french", context));
  assert.match(result.html, /bonjour/);
  assert.equal(new Set(asked).size, 2);
  assert.ok(lines.some((line) => /did not answer: Provider timed out/.test(line)), lines.join("\n"));
});

test("maps ask a server that hangs once, then the next one", async () => {
  const asked = [];
  const fetch = async (url, init) => {
    asked.push(new URL(url).hostname);
    if (/geocode\.search\.hereapi/.test(url)) return hangs(url, init);
    if (/nominatim/.test(url)) return json([{ lat: "41.88", lon: "-87.63", display_name: "Chicago, Illinois, United States", addresstype: "city", type: "city", class: "place", importance: 0.8, address: { city: "Chicago", country_code: "us" } }]);
    return json({ items: [] });
  };
  const context = await start(maps, "osm-slot", fetch);
  maps.configure({ hereApiKey: "example" });
  await hurried(() => maps.execute("coffee near chicago", context));
  assert.equal(asked.filter((host) => host === "geocode.search.hereapi.com").length, 1, asked.join(", "));
  assert.ok(asked.some((host) => /nominatim/.test(host)));
  maps.configure({});
});

test("an answer that stops halfway is given up on too", async () => {
  const halfway = async (_url, init) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"results": ['));
      init.signal.addEventListener("abort", () => controller.error(init.signal.reason));
    },
  }));
  for (const [slot, folder, query, settings] of [[tmdb, "tmdb", "breaking bad", { tmdbApiKey: "example-key", apiKey: "example-key" }], [nutrition, "nutrition", "calories in a banana", { apiKey: "example-key" }]]) {
    const context = await start(slot, folder, halfway);
    context.results = [{ title: "Breaking Bad", url: "https://www.themoviedb.org/tv/1396-breaking-bad", snippet: "" }];
    slot.configure(settings);
    const { seconds } = await hurried(() => slot.execute(query, context));
    assert.ok(seconds < 60, `${folder}: ${seconds} s`);
    slot.configure({});
  }
});

test("a refused key is named in the log, and the key itself never is", async () => {
  const refuse = async () => new Response("{}", { status: 401 });
  for (const [slot, folder, query, settings] of [[tmdb, "tmdb", "breaking bad", { tmdbApiKey: "example-key", apiKey: "example-key" }], [nutrition, "nutrition", "calories in an apple", { apiKey: "example-key" }]]) {
    const context = await start(slot, folder, refuse);
    context.results = [{ title: "Breaking Bad", url: "https://www.themoviedb.org/tv/1396-breaking-bad", snippet: "" }];
    slot.configure(settings);
    const { lines } = await hurried(() => slot.execute(query, context));
    assert.ok(lines.some((line) => line.includes("the API key was refused")), `${folder}: ${lines.join("\n")}`);
    assert.ok(!lines.some((line) => line.includes("example-key")), folder);
    slot.configure({});
  }
});

test("no card stops its time limit before the answer has been read", () => {
  for (const [path, code] of pluginFolders.flatMap(serverFiles)) {
    const early = code.match(/return await \w+\([^;]*signal[^;]*;\s*\} finally \{\s*(?:if \([^)]*\) )?clearTimeout/);
    // Music's own deadline covers the whole card, reading included.
    if (!path.startsWith("music/")) assert.equal(early, null, `${path}: ${early?.[0]}`);
  }
});

test("routes that ask outside services share the instance's rate limit", async () => {
  // Asked every few seconds by an open card, many times on one page, or nothing outside at all.
  const free = new Set(["stocks/quote", "sports-slot/refresh", "sports-slot/logo", "tmdb/asset", "tmdb/brand-icon", "currency-slot/search-index"]);
  for (const folder of ["tmdb", "translate-slot", "stocks", "currency-slot", "sports-slot", "define-slot", "osm-slot"]) {
    const { routes } = await import(new URL(`${folder}/index.js`, PLUGINS));
    for (const route of routes) assert.equal(route.rateLimit === true, !free.has(`${folder}/${route.path}`), `${folder}/${route.path}`);
  }
});
