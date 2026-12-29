import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Every search runs through every card's trigger, on the one thread that serves
// everybody. No search may keep it busy.
const PLUGINS = new URL("./", import.meta.url);
const folders = readdirSync(PLUGINS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const start = async (slot, folder) => {
  const nothing = { get: async () => null, set: async () => {}, delete: async () => {}, clear: async () => {} };
  await slot.init?.({ template: "", readFile: (file) => readFile(new URL(`${folder}/${file}`, PLUGINS), "utf8"), useCache: () => nothing, fetch: async () => new Response("{}"),
    pluginId: folder, apiBase: `/api/plugin/${folder}`, routeUrl: (path) => `/api/plugin/${folder}/${path}`, signProxyUrl: (url) => url, signFaviconUrl: () => "" });
};

test("a page of pasted text and tricky searches are turned down at once", async () => {
  const fill = (part) => part.repeat(Math.ceil(20_000 / part.length));
  const long = ["1+", "120 bpm ", "word ", "12 ", "how many calories in ", "- ( "].map(fill);
  const tricky = [`120 bpm ${"1".repeat(70)}x`, `graph ${"( ".repeat(60)}x`, `${"( ".repeat(60)}2+3`, `${"- ".repeat(60)}(2+3)*4`];
  for (const folder of folders) {
    const module = await import(new URL(`${folder}/index.js`, PLUGINS));
    const slot = module.slot || module.slotPlugin;
    if (!slot?.trigger) continue;
    await start(slot, folder);
    slot.trigger("hello world");
    for (const query of [...long, ...tricky]) {
      const began = performance.now();
      await slot.trigger(query);
      const took = performance.now() - began;
      assert.ok(took < 500, `${folder} took ${Math.round(took)} ms for ${query.slice(0, 30)}…`);
    }
  }
});
