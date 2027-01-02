// Runs the whole collection in a real degoog, the way the Store installs it.
// Every other test uses a stand-in for degoog, so only this one notices when a new
// degoog loads, shows or styles our plugins differently.
//
//   DEGOOG_DIR=source/degoog npm run test:degoog
//   ... -- --save today.json       writes down what every plugin answered
//   ... -- --compare today.json    and fails on anything another degoog does differently
//   ... -- --part answers          only asks the server, --part pages only opens every page,
//                                  --part cards only compares the two versions of a plugin
//
// A plugin with an index.jsx has two versions in one folder. degoog 1.4 shows the new one
// in its own look and the old one in a theme that isn't marked as new, so both are asked
// every example search, and have to say the same, look the same and do the same when used.
// The same goes for our themes that show new versions. --look degoog, LiterallyGoogle or
// LiterallyApple compares in one look only, so the three can run side by side.
// --only music,books checks just those plugins, --share 1/3 the first of three equal parts of
// them, and --pictures folder keeps what looks different. --under /find runs degoog under a
// sub-path, as some people do behind a proxy.
//
// DEGOOG_DIR is a checkout of degoog with `bun install` and `bun run build` done.
// Nothing leaves this computer: degoog-outside-answers.mjs answers for every outside
// service. Cards that need one are covered with a file of saved answers, see there.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, constants, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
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
const does = (name) => !part || part === name;
const STORE = "sopat712-degoog-toolkit-";
const only = option("--only")?.split(",");
const [share, shares] = (option("--share") ?? "1/1").split("/").map(Number);
assert(share >= 1 && share <= shares, `--share is 1/3, 2/3 or 3/3, not ${option("--share")}`);
const under = option("--under") ?? "";
// A theme without anything in it: degoog's own look, with the old version of every plugin.
const OLD_LOOK = "old-look-theme";
// degoog renames a theme folder that doesn't end in "-theme".
const beforeOf = (folder) => `before-${folder}-theme`;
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

const START = new Date(new Date().setUTCHours(15, 0, 0, 0));
// Searches stay in here: these answer them. Two headlines that say the same would count as one.
const engine = (type) => `export const type = "${type}";
const ABOUT = ["opens a garden", "wins over Tuesday crowds", "explained by three teachers", "costs less next spring",
  "returns to the harbour", "meets its oldest fan", "gets a second chapter", "moves north for good"];
const newest = Math.min(Date.now(), ${START.getTime()});
export default class {
  name = "Check ${type}";
  async executeSearch(query, page) {
    if (page > 1) return [];
    const topic = query.replace(/(^| )[a-z]/g, (letter) => letter.toUpperCase());
    return ABOUT.map((about, at) => [about, at + 1]).map(([about, n]) => ({
      title: "How " + topic + " " + about, url: "https://site" + n + ".example.com/page", snippet: "About " + query, source: "Check",
      ${type === "web" ? "" : 'thumbnail: "https://pictures.example.com/" + n + ".png", publishedAt: new Date(newest - n * 3_600_000).toISOString().slice(0, 10),'}
      ${type === "videos" ? 'duration: n + ":30",' : ""}
    }));
  }
}`;

// Every other search has a quick answer on top, because cards go around it.
const QUICK_ANSWER = `export const slot = {
  id: "check-glance", name: "Check glance", description: "A quick answer.", position: "at-a-glance", isClientExposed: false,
  trigger: (query) => query.length % 2 === 0,
  execute: async () => ({ title: "", html: '<div class="glance-box"><div class="glance-snippet">The quick answer.</div></div>' }),
};`;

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
  // Each of our themes that shows new versions, once more the way it was: with the old ones.
  for (const item of store.themes) {
    const from = join(data, "themes", STORE + folderOf(item));
    const { toolkit, ...settings } = JSON.parse(await readFile(join(from, "theme.json"), "utf8"));
    if (!toolkit) continue;
    await cp(from, join(data, "themes", beforeOf(folderOf(item))), { recursive: true });
    await writeFile(join(data, "themes", beforeOf(folderOf(item)), "theme.json"), JSON.stringify({ ...settings, name: `${settings.name} before` }));
  }
  for (const type of ["web", "news", "images", "videos"]) {
    await mkdir(join(data, "engines", `check-${type}`));
    await writeFile(join(data, "engines", `check-${type}`, "index.js"), engine(type));
  }
  await mkdir(join(data, "plugins", "check-glance"));
  await writeFile(join(data, "plugins", "check-glance", "index.js"), QUICK_ANSWER);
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
      DEGOOG_DANGEROUSLY_NO_PASSWORD: "true", NO_COLOR: "1", ...(under && { DEGOOG_BASE_URL: under }),
      ...(does("cards") && { DEGOOG_CHECK_SLOW_CLOCK: "1" }),
    },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (text) => log.push(String(text)));
  const site = `http://127.0.0.1:${port}${under}`;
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
// Words of an old version that its script replaces before anybody can read them.
const PLACEHOLDERS = {
  "metronome": /moderato/gi,
  "periodic-table": /hover over an element to view details|click for more info|reactive nonmetal|ancient egypt|solid|gas|#[sp][¹²]/gi,
  "sports-slot": /today/gi,
  "unit-slot": /datarate/gi,
};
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
  .replace(/<(?:"[^"]*"|'[^']*'|[^>"'])+>|&#?\w+;/g, " ").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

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
    const said = before[1].replace(PLACEHOLDERS[folder] ?? "", "");
    const [gone, added] = [missing(said, now[1]), missing(now[1], before[1])];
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
// Chance and time are the same for both versions, so the same clicks have to give the same card.
const sameLuck = () => {
  let seed = 1;
  const next = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  globalThis.startOver = () => { seed = 1; };
  Math.random = next;
  crypto.getRandomValues = (list) => {
    for (const at of list.keys()) list[at] = next() * 2 ** 32;
    return list;
  };
  // Nothing of the page is left to look at under a game that fills the screen.
  Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("Not in this check"));
};
const CONTROLS = "button, input, select, textarea, summary, [role=button], [role=tab], [tabindex='0']";
const MOST_CONTROLS = 25;

async function operate(control) {
  const kind = await control.evaluate((node) => (node.tagName === "INPUT" ? node.type : node.tagName.toLowerCase()));
  if (kind === "select") return control.evaluate((node) => {
    node.selectedIndex = node.options.length - 1;
    for (const type of ["input", "change"]) node.dispatchEvent(new Event(type, { bubbles: true }));
  });
  if (kind === "range") return control.evaluate((node) => {
    node.value = (Number(node.min) + Number(node.max)) / 2;
    for (const type of ["input", "change"]) node.dispatchEvent(new Event(type, { bubbles: true }));
  });
  if (["number", "text", "search", "textarea"].includes(kind)) return control.fill("7", { timeout: 1000 });
  return control.click({ timeout: 1000 });
}

// In the sidebar and the box on top degoog doesn't write whose card it is. The new version is in an element
// with its name, and both start with the same class.
async function findCard(page, { folder, query, root: rootClass }) {
  // A command has the whole list to itself.
  if (query.startsWith("!")) return { card: page.locator("#results-list"), root: null };
  const mine = page.locator(`[data-ext^="${STORE}${folder}"] [class]`).first();
  const root = rootClass ?? ((await mine.count()) ? await mine.evaluate((node) => node.classList[0]) : null);
  const named = page.locator(`[data-slot^="${STORE}${folder}"]`).first();
  if (!root || (await named.count())) return { card: named, root };
  const panel = page.locator("[data-slot-order]").filter({ has: page.locator(`.${root}`) }).first();
  // On a phone the sidebar starts folded.
  const fold = panel.locator("[data-sidebar-toggle-wired][aria-expanded=false]").first();
  if (await fold.isVisible()) await fold.click();
  return { card: panel.locator(".sidebar-accordion-body, .results-slot-panel-body").first(), root };
}

// What a card comes after on the page: the quick answer, the first result, the sidebar.
const placeOf = (card) => card.evaluate((node) => {
  const top = (element) => element.getBoundingClientRect().top;
  const marks = { "the quick answer": "#at-a-glance > *", "the first result": "#results-list > *", "the sidebar": "#results-sidebar > *" };
  return Object.entries(marks)
    .filter(([, selector]) => [...document.querySelectorAll(selector)].some((mark) => mark.checkVisibility() && !mark.contains(node) && top(mark) < top(node) - 1))
    .map(([name]) => name).join(" and ") || "nothing";
});

// Every outside picture is this one.
const PICTURE = { contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><path fill="#36c" d="M0 0h320v180H0z"/></svg>' };

// Presses everything there is to press in a card, one after another, and notes what it shows each time.
async function useCard(browser, site, view) {
  const { query, width, locale } = view;
  // All pages of a context share one clock.
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale, colorScheme: "dark", reducedMotion: "reduce" });
  await context.grantPermissions(["clipboard-write"]).catch(() => {});
  await context.addInitScript(sameLuck);
  await context.route("**/api/proxy/image?*", (route) => route.fulfill(PICTURE));
  const page = await context.newPage();
  await page.clock.install({ time: START });
  // A countdown starts with the page, which never takes equally long to load.
  await page.clock.setFixedTime(START);
  await page.goto(`${site}/search?q=${encodeURIComponent(query)}`);
  await settle(page);
  const { card, root: found } = await findCard(page, view);
  const steps = [];
  const note = async (after) => {
    // A card may move when something in it is pointed at, and then something else is under the mouse.
    await page.mouse.move(0, 0);
    steps.push({
      after,
      text: (await card.innerText()).replace(/\s+/g, " ").trim(),
      box: await card.boundingBox(),
      file: await card.screenshot({ animations: "disabled" }),
    });
  };
  if (await card.count() && await card.isVisible()) {
    await page.clock.pauseAt(new Date(START.getTime() + 60_000));
    await note("it opens");
    steps[0].place = await placeOf(card);
    const controls = card.locator(CONTROLS).filter({ visible: true });
    for (let at = 0; at < Math.min(MOST_CONTROLS, await controls.count()); at++) {
      const control = controls.nth(at);
      const name = await control.evaluate((node) => `${node.tagName.toLowerCase()} ${node.getAttribute("aria-label") || node.innerText || node.name || ""}`.replace(/\s+/g, " ").trim().slice(0, 50));
      await page.evaluate(() => globalThis.startOver());
      await operate(control).catch(() => {});
      await page.clock.runFor(3000);
      await new Promise((done) => setTimeout(done, 60));
      // A word in a card can start a search of its own, and then the card comes back a moment later.
      for (let tries = 0; tries < 30 && !(await card.isVisible()); tries++) {
        await page.clock.runFor(100);
        await new Promise((done) => setTimeout(done, 100));
      }
      // A press can close the card or leave the page.
      if (!(await card.count()) || !(await card.isVisible())) {
        steps.push({ after: `${at + 1}. ${name}`, text: "nothing, the card is gone" });
        break;
      }
      await note(`${at + 1}. ${name}`);
    }
  }
  await context.close();
  return { steps, root: found };
}

// A slider's fraction of a pixel may be rounded the other way. Nobody sees two shades in 255.
const SAME_SHADE = 8;
const looksTheSame = (page, one, other) => one.equals(other) || page.evaluate(async ([files, limit]) => {
  const [a, b] = await Promise.all(files.map(async (file) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${file}`)).blob());
    const canvas = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
    canvas.drawImage(picture, 0, 0);
    return canvas.getImageData(0, 0, picture.width, picture.height).data;
  }));
  return a.every((shade, at) => Math.abs(shade - b[at]) <= limit);
}, [[one, other].map((file) => file.toString("base64")), SAME_SHADE]);

// Every search on a computer and a phone, and the first of each plugin in German and in every other
// place its settings offer. Where a card sits is one setting for everybody, so those take turns.
async function viewsOf(site, pages) {
  const { plugins } = await json(`${site}/api/extensions`);
  const cards = pages.filter(({ query }) => !query.startsWith("!"));
  const firsts = cards.filter(({ folder }, at) => cards.findIndex((page) => page.folder === folder) === at);
  const rounds = [[
    ...pages.flatMap((page) => WIDTHS.map((width) => ({ ...page, width, locale: "en-US" }))),
    ...firsts.map((page) => ({ ...page, width: WIDTHS[0], locale: "de-DE" })),
  ]];
  for (const page of firsts) {
    const row = plugins.find(({ id, settingsSchema }) => id.startsWith(`${STORE}${page.folder}`) && settingsSchema?.some(({ key }) => key === "slotPosition"));
    const places = row?.settingsSchema.find(({ key }) => key === "slotPosition").options ?? [];
    places.filter((place) => place !== row.settings.slotPosition).forEach((place, at) => {
      const view = { ...page, locale: "en-US", place, row: row.id, usual: row.settings.slotPosition };
      (rounds[at + 1] ??= []).push(...WIDTHS.map((width) => ({ ...view, width })));
    });
  }
  return rounds;
}

const viewName = ({ folder, query, width, locale, place }) => `${folder} "${query}" (${[`${width}px`, locale !== "en-US" && locale, place].filter(Boolean).join(", ")})`;

// `ids` are one theme twice: [with the new versions, with the old ones].
async function compareCards(browser, site, pages, { name: look, ids, rounds }) {
  const seen = new Map();
  const views = rounds.flat();
  for (const round of rounds) {
    for (const { row, place } of round) if (place) await json(`${site}/api/extensions/${row}/settings`, { slotPosition: place });
    for (const id of ids) {
      await json(`${site}/api/theme/active`, { id });
      await inTurns(round, async (view) => {
        const { steps, root } = await useCard(browser, site, view).catch((error) => {
          problems.push(`${look}: ${viewName(view)} in ${id ?? "degoog's own look"}: ${error.message.split("\n")[0]}`);
          return { steps: null, root: view.root };
        });
        seen.set(`${viewName(view)} ${id}`, steps);
        view.root = root;
      });
    }
    for (const { row, usual } of round) if (usual) await json(`${site}/api/extensions/${row}/settings`, { slotPosition: usual });
  }
  const keep = option("--pictures");
  if (keep) await mkdir(keep, { recursive: true });
  const size = ({ box }) => `${Math.round(box.width)}x${Math.round(box.height)}`;
  let presses = 0;
  const judge = await browser.newPage();
  for (const view of views) {
    const [now, before] = ids.map((id) => seen.get(`${viewName(view)} ${id}`));
    const where = `${look}: ${viewName(view)}`;
    if (!now || !before) continue;
    if (!now.length && !before.length) changes.push(`${where}: no card in either version`);
    else if (!now.length || !before.length) problems.push(`${where}: only the ${now.length ? "new" : "old"} version has a card on the page`);
    if (!now.length || !before.length) continue;
    presses += now.length - 1;
    for (const [at, step] of before.entries()) {
      const mine = now[at];
      const then = `${where}, after ${step.after}`;
      if (!mine || mine.after !== step.after) {
        problems.push(`${then}: the new version has ${mine ? `"${mine.after}"` : "nothing"} to press there`);
        break;
      }
      const found = mine.text !== step.text ? [problems, `says "${difference(mine.text, step.text)}", the old one "${difference(step.text, mine.text)}"`]
        : !mine.box ? null
        : mine.place !== step.place ? [problems, `it comes after ${mine.place}, the old one after ${step.place}`]
        : size(mine) !== size(step) ? [problems, `the card is ${size(mine)}, the old one is ${size(step)}`]
        : !(await looksTheSame(judge, mine.file, step.file)) && [changes, "same words and size, but not the same picture"];
      if (!found) continue;
      found[0].push(`${then}: ${found[1]}`);
      if (keep) for (const [which, { file }] of [["new", mine], ["old", step]]) if (file) await writeFile(join(keep, `${where} ${at} ${which}.png`.replace(/[/"]/g, "")), file);
      // After other words the next presses start from another card. After a stray pixel they don't.
      if (found[0] === problems) break;
    }
  }
  console.log(`${look}: ${views.length} views of ${pages.length} cards used the same way in both versions: ${presses} presses.`);
  await json(`${site}/api/theme/active`, { id: null });
}

// What one text says and the other doesn't, from the first letter that differs.
const difference = (text, other) => {
  let at = 0;
  while (at < text.length && text[at] === other[at]) at++;
  return text.slice(Math.max(0, at - 15), at + 60);
};

// Cards arrive one by one, and some keep asking for news, so the network never rests.
const settle = async (page) => {
  // On a busy computer a card can take longer than half a second to start its own script.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  let [before, calm] = ["", 0];
  for (let tries = 0; tries < 50 && calm < 5; tries++) {
    const now = JSON.stringify(await page.evaluate(readPanels));
    calm = now === before ? calm + 1 : 0;
    before = now;
    await new Promise((done) => setTimeout(done, 100));
  }
};

// degoog 1.3.0 leaves the sub-path out of the addresses in a theme's stylesheet.
const isLeftOut = (pathname) => !hasTwoVersions && /^\/themes\/.+\.woff2$/.test(pathname);

async function look(context, site, { folder, query, theme, width }) {
  const where = `${folder} "${query}" (${theme.name}, ${width}px)`;
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${where}: ${error.message}`));
  page.on("response", (answer) => {
    const { origin, pathname } = new URL(answer.url());
    if (origin === new URL(site).origin && !answer.url().startsWith(site) && !isLeftOut(pathname)) problems.push(`${where}: ${pathname} lacks the sub-path`);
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
  for (const query of does("answers") ? both("answers") : []) {
    const [was, is] = [before.answers[query] ?? {}, now.answers[query] ?? {}];
    for (const id of new Set([...Object.keys(was), ...Object.keys(is)])) {
      if (was[id] !== is[id]) differences.push(`"${query}", ${id}:\n    was ${(was[id] ?? "nothing").slice(0, 160)}\n    is  ${(is[id] ?? "nothing").slice(0, 160)}`);
    }
  }
  for (const place of does("pages") ? both("looks") : []) {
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

// Inside degoog's own folder, as in its container: there the builder also reads degoog's tsconfig.json.
await mkdir(join(degoog, "data"), { recursive: true });
const data = await mkdtemp(join(degoog, "data", "check-"));
await fillDataFolder(data);
const running = await start(data);
const browser = !does("pages") && !does("cards") ? null : await (await import("./browser-engine.mjs")).launchBrowser();
const report = { rows: {}, answers: {}, looks: {} };
try {
  const { site } = running;
  const { defaults } = await json(`${site}/api/engines`);
  const asked = Object.keys(defaults).filter((id) => ours(id) && defaults[id]);
  assert.deepEqual(asked, [], "a search here must never reach a real search engine");
  const guides = await readGuides();
  if (only) for (const folder of guides.keys()) if (!only.includes(folder)) guides.delete(folder);
  for (const [at, folder] of [...guides.keys()].entries()) if (at % shares !== share - 1) guides.delete(folder);
  report.rows = await readRows(site);
  for (const item of [...store.plugins, ...store.engines, ...store.themes]) {
    const folder = folderOf(item);
    if (!Object.keys(report.rows).some((row) => row === SHORT_IDS[folder] || row.startsWith(STORE + folder))) {
      problems.push(`${item.name} isn't in Settings, so degoog didn't load it`);
    }
  }

  const searches = [...guides].flatMap(([folder, guide]) => guide.searches.map((query) => ({ folder, query, guide })));
  if (does("answers")) await inTurns(searches, async ({ folder, query, guide }) => {
    fresh.set(query, new Set());
    const answer = await askServer(site, query, fresh.get(query)).catch((error) => ({ failed: error.message }));
    report.answers[query] = answer;
    if (answer.failed) problems.push(`${folder} "${query}": ${answer.failed}`);
    else if (guide.standsAlone && !ownCard(answer, folder)) {
      problems.push(`${folder} "${query}": no answer, though it needs no outside service`);
    }
  });

  if (does("answers") && moved.size) await compareVersions(site, searches);

  if (does("pages")) {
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

  if (does("cards") && moved.size) {
    const pages = searches.filter(({ folder }) => moved.has(folder));
    const rounds = await viewsOf(site, pages);
    const { themes } = await json(`${site}/api/themes`);
    const looks = [{ name: "degoog", ids: [null, OLD_LOOK], rounds }];
    for (const item of store.themes) {
      const ids = [`${STORE}${folderOf(item)}-theme`, beforeOf(folderOf(item))];
      // A theme changes how a card looks, not what it does in another language.
      const themed = rounds.map((round) => round.filter(({ locale }) => locale === "en-US"));
      if (themes.some(({ id }) => id === ids[1])) looks.push({ name: item.name, ids, rounds: themed });
    }
    const wanted = option("--look");
    assert(!wanted || looks.some(({ name }) => name === wanted), `no look called ${wanted}`);
    for (const each of looks) if (!wanted || each.name === wanted) await compareCards(browser, site, pages, each);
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
