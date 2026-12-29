import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser-engine.mjs";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";

// This collection's own cards on phones, tablets and computers, in both themes:
// nothing may scroll the page sideways, stick out of its card, show raw template
// text or throw, and the label of a selected button must be readable. Only cards
// that need no outside service are here; plugins/selected-states.test.mjs covers
// the rest of the stylesheets.
const root = new URL("../", import.meta.url);
const read = (path, type = "utf8") => readFile(new URL(path, root), type);
const WIDTHS = [320, 360, 402, 430, 768, 820, 1024, 1180, 1440, 1920];
const SITE = "http://degoog.test";
const CARDS = [
  ["calculator", "sqrt(144)*3"], ["tip-calculator", "tip calculator"], ["time", "time in tokyo"],
  ["stopwatch", "stopwatch"], ["metronome", "metronome"], ["undecideds", "coin flip"],
  ["minesweeper", "minesweeper"], ["snake", "snake game"], ["solitaire", "solitaire"], ["tic-tac-toe", "tic tac toe"],
  ["periodic-table", "periodic table"], ["periodic-table", "gold element"], ["until", "days until july 4"],
  ["unit-slot", "5 miles to km"], ["color-translator", "coral hex code"], ["speedtest", "speed test"],
  ["translate-slot", "translate hello to spanish"], ["translate-slot", "translate"],
  ["translate-slot", "comment dit-on bonjour en espagnol"],
];
const answers = async (address) => /translate/.test(String(address))
  ? Response.json([[["Hola", "hello", null, null, 10]], null, "en"])
  : new Response("{}", { status: 404 });

const optional = (path) => read(path).catch(() => "");
const context = (folder, template) => ({
  template, dir: "", pluginId: folder, id: folder, apiBase: `/api/plugin/${folder}`, lang: "en",
  routeUrl: (path) => `/api/plugin/${folder}/${path}`, readFile: (file) => read(`plugins/${folder}/${file}`),
  signProxyUrl: (url) => url, signFaviconUrl: () => "", fetch: answers,
  useCache: () => ({ get: async () => null, set: async () => {}, delete: async () => {}, clear: async () => {} }),
});

async function render([folder, query]) {
  const entry = await import(new URL(`plugins/${folder}/index.js`, root));
  const slot = entry.slot ?? entry.slotPlugin ?? entry.default?.slot ?? entry.default;
  const strings = JSON.parse(await read(`plugins/${folder}/locales/en.json`));
  const ctx = context(folder, await optional(`plugins/${folder}/template.html`));
  await slot.init?.(ctx);
  slot.configure?.({});
  assert.ok(await slot.trigger(query), `${folder} answers "${query}"`);
  const { html } = await slot.execute(query, { ...ctx, results: [] });
  assert.ok(html, `${folder} renders "${query}"`);
  const text = html.replace(/\{\{\s*t:([\w-]+)\.([\w.-]+)[^}]*\}\}/g, (whole, space, key) =>
    key.split(".").reduce((value, part) => value?.[part], strings[space]) ?? whole);
  return { folder, query, strings, html: text, wide: slot.position === "full-width-above-results" };
}

const cards = [];
for (const card of CARDS) cards.push(await render(card));
const core = await loadCoreFixtureStyles();

function page(theme, card) {
  const google = theme === "literallygoogle";
  const panel = card.wide
    ? `<div class="results-slot-panel-full-width" data-slot="${card.folder}">${card.html}</div>`
    : `<div class="results-slot-panel" data-slot="${card.folder}"><div class="results-slot-panel-body">${card.html}</div></div>`;
  return `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>*,*::before,*::after{box-sizing:border-box}body{margin:0}${core.css}${theme === "default" ? core.palette : ""}</style>
${theme === "default" ? "" : `<link rel="stylesheet" href="/themes/${theme}/style.css">`}
${google ? '<link rel="stylesheet" href="/themes/literallygoogle/phone.css" media="(max-width: 767px)">' : ""}
<link rel="stylesheet" href="/plugins/${card.folder}/style.css"></head><body class="has-results">
<div id="results-page" data-lg-search-type="web" data-la-search-type="web"><div id="results-meta"></div>
<div id="slot-full-width-above-results">${card.wide ? panel : ""}</div>
<div id="results-layout"><div id="results-main"><div id="at-a-glance"></div><div id="slot-above-results">${card.wide ? "" : panel}</div>
<div id="results-list"><div class="result-item">Result</div></div></div>
<div id="sidebar-col"><div class="sticky"><div id="results-sidebar"></div></div></div></div></div>
<script src="/plugins/${card.folder}/script.js"></script>${google ? '<script src="/themes/literallygoogle/scripts/phone-layout.js"></script>' : ""}</body></html>`;
}

// degoog hands every plugin script its ID and a reader for the plugin's strings.
const script = (card, code) => `(function(t){const __PLUGIN_ID__=${JSON.stringify(card.folder)};${code}
})(((strings) => (key) => key.split(".").reduce((value, part) => value?.[part], strings) ?? key)(${JSON.stringify(card.strings)}));`;

const inspect = () => {
  const card = document.querySelector("[data-slot]");
  const edge = card.getBoundingClientRect();
  const shown = (node) => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== "hidden";
  };
  // Inside a scroller or a clipped box, content may be wider than the card.
  const contained = (node) => {
    for (let parent = node.parentElement; parent && parent !== card.parentElement; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowX !== "visible") return true;
    }
    return getComputedStyle(node).position === "fixed";
  };
  const outside = [...card.querySelectorAll("*")].filter((node) => {
    const box = node.getBoundingClientRect();
    return !node.ownerSVGElement && shown(node) && (box.right > edge.right + 1.5 || box.left < edge.left - 1.5) && !contained(node);
  });
  return {
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    height: Math.round(edge.height),
    outside: outside.slice(0, 3).map((node) => `${node.tagName}.${node.getAttribute("class")}`),
    raw: (card.innerText.match(/\{\{|t:plugin|undefined|NaN|\[object/g) || []).slice(0, 3),
    phoneParts: document.querySelectorAll(".lg-row, [data-compact-state], [data-lg-kind]").length,
    shortParts: [...card.querySelectorAll("[data-compact-only]")].filter(shown).length,
  };
};

// WCAG contrast of the worst label on each selected button, painted on a canvas
// so that every color syntax and see-through layer counts as it is drawn.
const selectedLabels = () => {
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const flatten = (colors) => {
    for (const color of colors) {
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
    }
    return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };
  const luminance = (color) => {
    const [red, green, blue] = color.map((value) => (value / 255 <= 0.04045 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const labels = [];
  const selected = ':is(button, [role="tab"]):is([aria-pressed="true"], [aria-selected="true"], [class$="active"], [class*="active "])';
  for (const button of document.querySelectorAll(`[data-slot] ${selected}`)) {
    for (const node of [button, ...button.querySelectorAll("*")]) {
      const text = [...node.childNodes].filter((child) => child.nodeType === 3).map((child) => child.data.trim()).join("");
      if (!text || node.ownerSVGElement || !node.getClientRects().length) continue;
      const layers = [];
      for (let layer = node; layer; layer = layer.parentElement) layers.unshift(getComputedStyle(layer).backgroundColor);
      const [dark, light] = [flatten(layers), flatten([...layers, getComputedStyle(node).color])].map(luminance).sort((a, b) => a - b);
      labels.push({ text, contrast: (light + 0.05) / (dark + 0.05) });
    }
  }
  return labels;
};

// A page hears of its new width with the next frame, which can take a slow
// machine a while.
const settle = (tab) => tab.evaluate(() => new Promise((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)));
}));

const browser = await launchBrowser();
const problems = [];
let looks = 0;
const labels = { literallygoogle: 0, literallyapple: 0, default: 0 };
try {
  const jobs = Object.keys(labels).flatMap((theme) => cards.map((card) => [theme, card]));
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [theme, card] = job;
      const google = theme === "literallygoogle";
      // Reduced motion, so a turning arrow is never measured halfway.
      const tab = await browser.newPage({ viewport: { width: WIDTHS[0], height: 900 }, hasTouch: true, reducedMotion: "reduce" });
      const where = `${theme}, "${card.query}"`;
      tab.on("pageerror", (error) => problems.push(`${where}: ${error.message}`));
      await tab.route("**/*", async (route) => {
        const { origin, pathname } = new URL(route.request().url());
        if (origin !== SITE) return route.abort();
        if (pathname === "/search") return route.fulfill({ contentType: "text/html", body: page(theme, card) });
        const file = /^\/(plugins|themes)\//.test(pathname) && await read(`.${pathname}`, null).catch(() => null);
        if (!file) return route.fulfill({ status: 404, body: "" });
        const js = pathname.endsWith(".js");
        const body = js ? script(card, file.toString()) : file;
        return route.fulfill({ body, contentType: js ? "text/javascript" : pathname.endsWith(".css") ? "text/css" : "application/octet-stream" });
      });
      await tab.goto(`${SITE}/search?q=${encodeURIComponent(card.query)}`);
      const check = async (note) => {
        const seen = await tab.evaluate(inspect);
        looks += 1;
        const say = (what) => problems.push(`${where}, ${note}: ${what}`);
        if (seen.sideways > 0) say(`page scrolls sideways by ${seen.sideways}px`);
        if (seen.outside.length) say(`sticks out: ${seen.outside.join(", ")}`);
        if (seen.raw.length) say(`raw text: ${seen.raw.join(", ")}`);
        if (seen.height < 40) say(`only ${seen.height}px tall`);
        return seen;
      };
      // degoog's own layout isn't in the fixture, only its colors.
      for (const width of theme === "default" ? [] : WIDTHS) {
        await tab.setViewportSize({ width, height: 900 });
        await settle(tab);
        const seen = await check(`${width}px`);
        if ((width >= 768 || !google) && (seen.phoneParts || seen.shortParts)) problems.push(`${where}, ${width}px: phone parts showing`);
        const row = tab.locator("[data-compact-state] .lg-row");
        if (width >= 768 || !google || !(await row.count())) continue;
        await row.click();
        await settle(tab);
        const open = await check(`${width}px opened`);
        if (open.height <= seen.height) problems.push(`${where}, ${width}px: the row opened nothing`);
        await row.click();
        await settle(tab);
        const closed = await check(`${width}px closed again`);
        if (closed.height !== seen.height) problems.push(`${where}, ${width}px: ${seen.height}px became ${closed.height}px`);
      }
      // What only an iPhone gets, which no engine here is: it zooms the page in on
      // a field with text under 16px.
      if (theme !== "default") {
        const sheets = [`plugins/${card.folder}/style.css`, `themes/${theme}/style.css`];
        const rules = (await Promise.all(sheets.map(optional))).flatMap((css) => [...css.matchAll(/@supports \(-webkit-touch-callout: none\) \{([\s\S]*?\n)\}/g)].map((found) => found[1]));
        const sheet = await tab.addStyleTag({ content: rules.join("\n") });
        for (const width of [320, 402]) {
          await tab.setViewportSize({ width, height: 900 });
          await settle(tab);
          const row = tab.locator("[data-compact-state] .lg-row");
          if (google && await row.count()) await row.click();
          await settle(tab);
          await check(`${width}px iPhone`);
          const small = await tab.evaluate(() => [...document.querySelectorAll('[data-slot] :is(input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="hidden"]), select, textarea)')]
            .filter((node) => parseFloat(getComputedStyle(node).fontSize) < 16).map((node) => node.className || node.id));
          if (small.length) problems.push(`${where}, ${width}px iPhone: text under 16px in ${[...new Set(small)].join(", ")}`);
          if (google && await row.count()) await row.click();
        }
        await sheet.evaluate((node) => node.remove());
      }
      await tab.setViewportSize({ width: 1440, height: 900 });
      await settle(tab);
      await tab.addStyleTag({ content: "*{transition:none!important}" });
      for (const mode of ["light", "dark"]) {
        await tab.evaluate((value) => { document.documentElement.dataset.theme = value; }, mode);
        for (const { text, contrast } of await tab.evaluate(selectedLabels)) {
          labels[theme] += 1;
          if (contrast < 4.5) problems.push(`${where}, ${mode}: selected "${text}" has a contrast of ${contrast.toFixed(2)}, needs 4.5`);
        }
      }
      await tab.close();
    }
  };
  await Promise.all([work(), work(), work()]);
} finally {
  await browser.close();
}
assert.deepEqual(problems, []);
assert.ok(labels.default > 0 && new Set(Object.values(labels)).size === 1, `every theme shows the same selected buttons: ${JSON.stringify(labels)}`);
console.log(`Cards on devices: ${cards.length} cards, ${WIDTHS.length} widths, both themes, ${looks} looks, ${labels.default} selected labels in each of three themes, no problems.`);
