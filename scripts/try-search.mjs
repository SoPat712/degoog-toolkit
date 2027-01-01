// Shows which plugins open a card for a search: npm run try -- "wie spät ist es in rom"
// Uses no internet, so it shows what a plugin reacts to, not the finished card.
import { readdir, readFile } from "node:fs/promises";

const plugins = new URL("../plugins/", import.meta.url);
const queries = process.argv.slice(2);
if (!queries.length) {
  console.log('Give one or more searches in quotes: npm run try -- "wie spät ist es in rom"');
  process.exit(1);
}

const offline = async () => new Response("{}", { status: 503 });
const makeCache = () => {
  const kept = new Map();
  return {
    get: async (key) => kept.get(key) ?? null,
    set: async (key, value) => { kept.set(key, value); },
    delete: async (key) => { kept.delete(key); },
    clear: async () => { kept.clear(); },
  };
};

async function loadPlugin(folder) {
  const base = new URL(`${folder}/`, plugins);
  const files = await readdir(base);
  if (!files.includes("index.js")) return null;
  const module = await import(new URL("index.js", base));
  const slot = module.slot || module.slotPlugin;
  if (typeof slot?.trigger !== "function") return null;
  const readPluginFile = (name) => readFile(new URL(name, base), "utf8");
  await slot.init?.({
    template: files.includes("template.html") ? await readPluginFile("template.html") : "",
    pluginId: folder,
    id: folder,
    apiBase: `/api/plugin/${folder}`,
    routeUrl: (path) => `/api/plugin/${folder}/${path}`,
    readFile: readPluginFile,
    fetch: offline,
    signProxyUrl: (url) => url,
    signFaviconUrl: () => "",
    useCache: makeCache,
    createCache: makeCache,
  });
  // A made-up home, so searches that leave the place out are answered too.
  slot.configure?.({ defaultCity: "Rome", defaultPlace: "Rome", defaultLocation: "Rome" });
  const reader = files.includes("search-phrases.ts") ? await import(new URL("search-phrases.ts", base)) : null;
  const readings = reader ? await reader.readSearchPhrases({ readFile: readPluginFile, pluginId: folder }) : () => [];
  // Some plugins look at every search and decide once the results are in.
  const decidesLater = Boolean(await slot.trigger("qzx vbnw lkjh"));
  return { name: slot.name || folder, slot, readings, decidesLater };
}

const folders = (await readdir(plugins, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map(({ name }) => name);
const loaded = (await Promise.all(folders.map(loadPlugin))).filter(Boolean);

for (const query of queries) {
  const opens = [];
  const depends = [];
  for (const { name, slot, readings, decidesLater } of loaded) {
    if (!(await slot.trigger(query))) continue;
    const reading = readings(query)[0];
    const line = reading ? `${name}, read as "${reading.search}" (${reading.lang})` : name;
    (decidesLater && !reading ? depends : opens).push(line);
  }
  console.log(`\n${query}`);
  console.log(opens.length ? opens.map((line) => `  opens ${line}`).join("\n") : "  opens no card");
  if (depends.length) console.log(`  up to the search results: ${depends.join(", ")}`);
}
