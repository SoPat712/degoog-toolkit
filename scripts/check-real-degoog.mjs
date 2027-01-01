// Runs the whole collection in a real degoog, the way the Store installs it.
// Every other test uses a stand-in for degoog, so only this one notices when a new
// degoog loads, shows or styles our plugins differently.
//
//   DEGOOG_DIR=source/degoog npm run test:degoog
//   ... -- --save today.json       writes down what every plugin answered
//   ... -- --compare today.json    and fails on anything another degoog does differently
//   ... -- --part answers          only asks the server, --part pages only opens the browser
//
// A plugin with an index.jsx has two versions in one folder. degoog 1.4 shows the new one
// in its own look and the old one in a theme that isn't marked as new, so both are asked
// every example search, and have to say the same and look the same. --only music,books
// checks just those plugins.
//
// DEGOOG_DIR is a checkout of degoog with `bun install` and `bun run build` done.
// Nothing leaves this computer: degoog-outside-answers.mjs answers for every outside
// service. Cards that need one are covered with a file of saved answers, see there.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, constants, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const exists = (path) => access(path).then(() => true, () => false);
const degoog = resolve(process.env.DEGOOG_DIR || join(root, "source/degoog"));
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at < 0 ? null : process.argv[at + 1];
};
const [saveTo, compareWith, part] = [option("--save"), option("--compare"), option("--part")];
const STORE = "sopat712-degoog-toolkit-";
const only = option("--only")?.split(",");
// A theme without anything in it: degoog's own look, with the old version of every plugin.
const OLD_LOOK = "old-look-theme";
const WIDTHS = [1280, 390];
const AT_ONCE = 6;
const store = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const folderOf = (item) => item.path.split("/").pop();
// Two plugins had their row in Settings under a short id before ids came from the folder.
const SHORT_IDS = { "engine-quality-dashboard": "engine-quality-recorder", "spell-check": "spell-check" };
const problems = [];
const hasTwoVersions = await exists(join(degoog, "src/server/extensions/toolkit"));
const moved = new Set();
if (hasTwoVersions) {
  for (const item of store.plugins) if (await exists(join(root, item.path, "index.jsx"))) moved.add(folderOf(item));
}

// The guides list the searches people are told to try, so those have to work.
async function readGuides() {
  const byName = new Map(store.plugins.map((item) => [item.name, folderOf(item)]));
  const found = new Map();
  for (const file of await readdir(join(root, "docs/plugins"))) {
    const text = await readFile(join(root, "docs/plugins", file), "utf8");
    for (const section of text.split(/^## /m).slice(1)) {
      const folder = byName.get(section.split("\n")[0].trim());
      if (!folder) continue;
      found.set(folder, {
        searches: [...section.matchAll(/^- `([^`]+)`/gm)].map((match) => match[1]),
        // "None of its own" is a row that searches the instance's other engines.
        standsAlone: /\*\*Outside services:\*\* none\./.test(section),
      });
    }
  }
  return found;
}

const ENGINE = `export const type = "web";
export default class {
  name = "Check";
  async executeSearch(query, page) {
    if (page > 1) return [];
    return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      title: "Result " + n, url: "https://site" + n + ".example.com/page", snippet: "About " + query, source: "Check",
    }));
  }
}`;

async function fillDataFolder(data) {
  for (const kind of ["plugins", "engines", "themes"]) {
    await mkdir(join(data, kind), { recursive: true });
    for (const item of store[kind]) {
      await cp(join(root, item.path), join(data, kind, STORE + folderOf(item)), {
        recursive: true, filter: (path) => !/\/screenshots(\/|$)|\.test\.mjs$/.test(path),
      });
    }
  }
  await mkdir(join(data, "themes", OLD_LOOK));
  await writeFile(join(data, "themes", OLD_LOOK, "theme.json"), '{ "name": "Old look" }');
  await mkdir(join(data, "engines/check"));
  await writeFile(join(data, "engines/check/index.js"), ENGINE);
  // Only the made-up engine answers searches; ours are there to be loaded.
  const off = store.engines.map((item) => [`${STORE}${folderOf(item)}-engine`, false]);
  await writeFile(join(data, "default-engines.json"), JSON.stringify(Object.fromEntries(off)));
}

const freePort = () => new Promise((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

const findBun = async () => {
  for (const folder of (process.env.PATH ?? "").split(delimiter)) {
    const path = join(folder, "bun");
    if (folder && await access(path, constants.X_OK).then(() => true, () => false)) return path;
  }
  throw new Error("bun isn't installed; degoog runs on it");
};

async function start(data) {
  const port = await freePort();
  const log = [];
  const child = spawn(process.env.BUN || await findBun(), ["--preload", join(root, "scripts/degoog-outside-answers.mjs"), "src/server/index.ts"], {
    cwd: degoog,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      // degoog can also send a request through curl, so it mustn't find curl.
      ...process.env, PATH: join(data, "no-programs"), DEGOOG_DATA_DIR: data, DEGOOG_PORT: String(port), DEGOOG_WIZARD: "false",
      DEGOOG_DANGEROUSLY_NO_PASSWORD: "true", DEGOOG_I18N: "en-US", NO_COLOR: "1",
    },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (text) => log.push(String(text)));
  const site = `http://127.0.0.1:${port}`;
  for (let tries = 0; ; tries++) {
    if ((await fetch(`${site}/api/extensions`).catch(() => null))?.ok) break;
    assert.ok(tries < 150 && child.exitCode === null, `degoog didn't start:\n${log.join("").slice(-2000)}`);
    await new Promise((done) => setTimeout(done, 200));
  }
  const ended = new Promise((done) => child.once("exit", done));
  return { site, log, stop: () => (child.kill(), ended) };
}

const inTurns = async (items, run) => {
  const waiting = [...items.entries()];
  const answers = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) answers[next[0]] = await run(next[1]);
  }));
  return answers;
};

// What a card says, without what a new design may change: order, punctuation and repeats.
const words = (text) => [...new Set(text.toLowerCase().match(/[\p{L}\p{N}#]+/gu))].sort();
const missing = (from, to) => words(from).filter((word) => !words(to).includes(word)).join(" ");

const json = async (address, body) => {
  const answer = await fetch(address, body && {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  assert.ok(answer.ok, `${new URL(address).pathname} answered ${answer.status}`);
  return answer.json();
};

const ours = (id) => String(id).startsWith(STORE) || Object.values(SHORT_IDS).includes(String(id));
// Clocks, prices and games change between two runs; words and markup shouldn't.
const wording = (html) => html
  .replace(/sig=[^"&]+/g, "sig")
  .replace(/<[^>]+>/g, " ").replace(/\d+/g, "#").replace(/\s+/g, " ").trim().slice(0, 4000);

async function readRows(site) {
  const { plugins, engines, themes } = await json(`${site}/api/extensions`);
  return Object.fromEntries([...plugins, ...engines, ...themes].filter((row) => ours(row.id)).map((row) => [
    row.id, { name: row.displayName, fields: (row.settingsSchema ?? []).map((field) => `${field.key}:${field.type}`).sort() },
  ]));
}

const ownCard = (answer, folder) => Object.entries(answer).some(([id, text]) => text && (id === "command" || id.startsWith(STORE + folder)));

// "isNew" collects the cards that a new version drew.
async function askServer(site, query, isNew = new Set()) {
  if (query.startsWith("!")) {
    const answer = await json(`${site}/api/command?q=${encodeURIComponent(query)}`);
    return { command: wording(`${answer.title ?? ""} ${answer.html ?? ""}`) };
  }
  const { results } = await json(`${site}/api/search?q=${encodeURIComponent(query)}`);
  // degoog asks for cards three times: at once, with the results, and for the glance box.
  const calls = [["slots", { query }], ["slots", { query, results }], ["slots/glance", { query, results }]];
  const said = await Promise.all(calls.map(([path, body]) => json(`${site}/api/${path}`, body)));
  const panels = said.flatMap((answer) => answer.panels).filter((panel) => panel.html);
  for (const { id, html } of panels) if (html.includes("data-ext=")) isNew.add(id);
  return Object.fromEntries(panels.map((panel) => [panel.id, wording(panel.html)]));
}

// The old version is what the new one has to live up to. It is asked second, in a theme
// that isn't marked as new.
async function compareVersions(site, searches) {
  const both = searches.filter(({ folder, query }) => moved.has(folder) && !query.startsWith("!"));
  await json(`${site}/api/theme/active`, { id: OLD_LOOK });
  // What people saved is kept under the row's id and the field's key, so neither may change.
  for (const [id, row] of Object.entries(await readRows(site))) {
    if (![...moved].some((folder) => id === SHORT_IDS[folder] || id.startsWith(STORE + folder))) continue;
    const fields = report.rows[id]?.fields;
    if (!fields) problems.push(`Settings, ${id}: the new version is kept somewhere else, so what people saved is lost`);
    else for (const field of row.fields) if (!fields.includes(field)) problems.push(`Settings, ${id}: the new version has no ${field}`);
  }
  await inTurns(both, async ({ folder, query }) => {
    const isNew = new Set();
    const mine = ([id]) => id.startsWith(STORE + folder);
    const [now] = Object.entries(report.answers[query]).filter(mine);
    const [before] = Object.entries(await askServer(site, query, isNew)).filter(mine);
    if (!before && !now) return;
    if (!now || !before) return problems.push(`${folder} "${query}": only the ${now ? "new" : "old"} version has a card`);
    if (!fresh.get(query).has(now[0])) return problems.push(`${folder} "${query}": the old version answered, so the new one didn't load`);
    if (isNew.has(before[0])) return problems.push(`${folder} "${query}": an old theme gets the new version`);
    const [gone, added] = [missing(before[1], now[1]), missing(now[1], before[1])];
    if (gone) problems.push(`${folder} "${query}": the new version doesn't say: ${gone}`);
    if (added) changes.push(`${folder} "${query}": only the new version says: ${added}`);
  });
  await json(`${site}/api/theme/active`, { id: null });
  console.log(`${moved.size} plugins have a new version; ${both.length} searches asked of both.`);
}
const changes = [];
const fresh = new Map();

// A panel is ours when its plugin's folder is in the address of its files or its name.
const readPanels = () => [...document.querySelectorAll("[data-slot], [data-ext]")].map((panel) => {
  const box = panel.getBoundingClientRect();
  return { id: panel.dataset.slot || panel.dataset.ext, width: Math.round(box.width), height: Math.round(box.height),
    raw: (panel.innerText.match(/\{\{|t:plugin|undefined|NaN|\[object/g) || [])[0] };
});

// Both versions of a card, in degoog's own look. Two equal pictures are equal files.
async function comparePictures(browser, site, pages) {
  const pictures = new Map();
  for (const id of [null, OLD_LOOK]) {
    await json(`${site}/api/theme/active`, { id });
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: "dark", reducedMotion: "reduce" });
      await inTurns(pages, async ({ folder, query }) => {
        const page = await context.newPage();
        await page.goto(`${site}/search?q=${encodeURIComponent(query)}`);
        await settle(page);
        const card = page.locator(`[data-slot^="${STORE}${folder}"]`).first();
        const name = `${folder} "${query}" (${width}px)`;
        if (await card.count()) pictures.set(`${name} ${id}`, { size: await card.boundingBox(), file: await card.screenshot() });
        await page.close();
      });
    }
  }
  for (const { folder, query } of pages) {
    for (const width of WIDTHS) {
      const name = `${folder} "${query}" (${width}px)`;
      const [now, before] = [null, OLD_LOOK].map((id) => pictures.get(`${name} ${id}`));
      if (!now || !before) continue;
      const size = ({ size: box }) => `${Math.round(box.width)}x${Math.round(box.height)}`;
      if (size(now) !== size(before)) problems.push(`${name}: the card is ${size(now)}, the old one is ${size(before)}`);
      else if (!now.file.equals(before.file)) changes.push(`${name}: same size, but not the same picture`);
    }
  }
  await json(`${site}/api/theme/active`, { id: null });
}

// Cards arrive one by one, and some keep asking for news, so the network never rests.
const settle = async (page) => {
  let [before, calm] = ["", 0];
  for (let tries = 0; tries < 50 && calm < 5; tries++) {
    const now = JSON.stringify(await page.evaluate(readPanels));
    calm = now === before ? calm + 1 : 0;
    before = now;
    await new Promise((done) => setTimeout(done, 100));
  }
};

async function look(context, site, { folder, query, theme, width }) {
  const where = `${folder} "${query}" (${theme.name}, ${width}px)`;
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${where}: ${error.message}`));
  page.on("response", (answer) => {
    const { pathname } = new URL(answer.url());
    // A plugin says 401 to a visitor who isn't signed in, and 502 when its outside service is down.
    if (answer.url().startsWith(site) && answer.status() >= 400 && ![401, 502, 503].includes(answer.status()) && !pathname.startsWith("/api/proxy/")) {
      problems.push(`${where}: ${pathname} answered ${answer.status()}`);
    }
  });
  await page.goto(`${site}${query === null ? "/" : `/search?q=${encodeURIComponent(query)}`}`);
  const themed = (await page.content()).match(new RegExp(`/themes/(${STORE}[a-z-]+)/`))?.[1] ?? null;
  if (themed !== theme.id) problems.push(`${where}: this page is in ${themed ?? "degoog's own look"}`);
  const panels = [];
  if (query !== null) {
    await page.waitForSelector(query.startsWith("!") ? "#results-list *" : "#results-list .result-item, [data-slot], [data-ext]", { timeout: 15_000 })
      .catch(() => problems.push(`${where}: nothing on the page after 15 s`));
    await settle(page);
    panels.push(...(await page.evaluate(readPanels)).filter((panel) => ours(panel.id)));
    for (const panel of panels) if (panel.raw) problems.push(`${where}: shows ${panel.raw}`);
    // A card whose browser code is broken still looks fine until it is used.
    const button = page.locator(`:is([data-slot^="${STORE}"], [data-ext^="${STORE}"]) button:visible:enabled`).first();
    if (await button.count()) await button.click({ timeout: 3000 }).catch(() => {});
    await page.evaluate(() => new Promise((done) => setTimeout(done, 150)));
  }
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (sideways > 1) problems.push(`${where}: the page scrolls sideways by ${sideways}px`);
  await page.close();
  return [`${folder} | ${query ?? "home page"} | ${theme.name} | ${width}`, panels.map(({ id, width: w, height }) => ({ id, width: w, height }))];
}

function compare(before, now) {
  const differences = [];
  const both = (part) => new Set([...Object.keys(before[part]), ...Object.keys(now[part])]);
  for (const id of both("rows")) {
    if (JSON.stringify(before.rows[id]) !== JSON.stringify(now.rows[id])) {
      differences.push(`Settings, ${id}: ${JSON.stringify(before.rows[id])} is now ${JSON.stringify(now.rows[id])}`);
    }
  }
  for (const query of part === "pages" ? [] : both("answers")) {
    const [was, is] = [before.answers[query] ?? {}, now.answers[query] ?? {}];
    for (const id of new Set([...Object.keys(was), ...Object.keys(is)])) {
      if (was[id] !== is[id]) differences.push(`"${query}", ${id}:\n    was ${(was[id] ?? "nothing").slice(0, 160)}\n    is  ${(is[id] ?? "nothing").slice(0, 160)}`);
    }
  }
  for (const place of part === "answers" ? [] : both("looks")) {
    const [was, is] = [before.looks[place] ?? [], now.looks[place] ?? []];
    for (const id of new Set([...was, ...is].map((panel) => panel.id))) {
      const [old, fresh] = [was, is].map((list) => list.find((panel) => panel.id === id));
      if (!old || !fresh) differences.push(`${place}: ${id} is ${fresh ? "new" : "gone"}`);
      else if (Math.abs(old.width - fresh.width) > 4 || Math.abs(old.height - fresh.height) > 4) {
        differences.push(`${place}: ${id} was ${old.width}x${old.height}, is ${fresh.width}x${fresh.height}`);
      }
    }
  }
  return differences;
}

const data = await mkdtemp(join(tmpdir(), "degoog-check-"));
await fillDataFolder(data);
const running = await start(data);
const browser = part === "answers" ? null : await (await import("./browser-engine.mjs")).launchBrowser();
const report = { rows: {}, answers: {}, looks: {} };
try {
  const { site } = running;
  const { defaults } = await json(`${site}/api/engines`);
  const asked = Object.keys(defaults).filter((id) => ours(id) && defaults[id]);
  assert.deepEqual(asked, [], "a search here must never reach a real search engine");
  const guides = await readGuides();
  if (only) for (const folder of guides.keys()) if (!only.includes(folder)) guides.delete(folder);
  report.rows = await readRows(site);
  for (const item of [...store.plugins, ...store.engines, ...store.themes]) {
    const folder = folderOf(item);
    if (!Object.keys(report.rows).some((row) => row === SHORT_IDS[folder] || row.startsWith(STORE + folder))) {
      problems.push(`${item.name} isn't in Settings, so degoog didn't load it`);
    }
  }

  const searches = [...guides].flatMap(([folder, guide]) => guide.searches.map((query) => ({ folder, query, guide })));
  if (part !== "pages") await inTurns(searches, async ({ folder, query, guide }) => {
    fresh.set(query, new Set());
    const answer = await askServer(site, query, fresh.get(query)).catch((error) => ({ failed: error.message }));
    report.answers[query] = answer;
    if (answer.failed) problems.push(`${folder} "${query}": ${answer.failed}`);
    else if (guide.standsAlone && !ownCard(answer, folder)) {
      problems.push(`${folder} "${query}": no answer, though it needs no outside service`);
    }
  });

  if (part !== "pages" && moved.size) await compareVersions(site, searches);

  if (part !== "answers") {
    const { themes } = await json(`${site}/api/themes`);
    const first = [...guides].filter(([, guide]) => guide.searches.length).map(([folder, guide]) => ({ folder, query: guide.searches[0] }));
    const looks = [{ id: null, name: "degoog" }, ...themes.filter((theme) => ours(theme.id))];
    for (const theme of looks) {
      await json(`${site}/api/theme/active`, { id: theme.id });
      const pages = [];
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: "dark" });
        // Only Chromium asks before a page may copy something.
        await context.grantPermissions(["clipboard-write"]).catch(() => {});
        pages.push(...[{ folder: "home", query: null }, ...first].map((page) => ({ ...page, theme, width, context })));
      }
      Object.assign(report.looks, Object.fromEntries(await inTurns(pages, (page) => look(page.context, site, page))));
    }
  }

  if (part !== "answers" && moved.size) {
    await comparePictures(browser, site, searches.filter(({ folder, query }) => moved.has(folder) && !query.startsWith("!")));
  }

  const complaints = running.log.join("").split("\n").filter((line) => /Failed to load|TypeError|ReferenceError|SyntaxError/.test(line) && !/ECONNREFUSED/.test(line));
  problems.push(...new Set(complaints.map((line) => `degoog's log: ${line.trim().slice(0, 240)}`)));

  console.log(`${store.plugins.length} plugins, ${store.engines.length} engines and ${store.themes.length} themes in a real degoog: `
    + `${Object.keys(report.answers).length} searches asked, ${Object.keys(report.looks).length} pages opened, `
    + `${Object.values(report.looks).flat().length} cards seen.`);
  const quiet = [...guides].filter(([folder, guide]) => guide.searches.some((query) => report.answers[query])
    && !guide.searches.some((query) => ownCard(report.answers[query], folder))).map(([folder]) => folder);
  if (quiet.length) console.log(`No card without their outside service, so only loading was checked: ${quiet.join(", ")}.`);
} finally {
  await browser?.close();
  await running.stop();
  await rm(data, { recursive: true, force: true });
}

if (saveTo) await writeFile(saveTo, JSON.stringify(report, null, 1));
if (compareWith) problems.push(...compare(JSON.parse(await readFile(compareWith, "utf8")), report));
for (const change of changes) console.log(`  ${change}`);
for (const problem of problems) console.log(`- ${problem}`);
console.log(problems.length ? `\n${problems.length} problems.` : "\nEverything works.");
process.exitCode = problems.length ? 1 : 0;
