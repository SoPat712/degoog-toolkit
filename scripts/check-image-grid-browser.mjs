import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The Images tab of both themes: two columns on a phone however core deals its
// three, pictures in their own shape that stay put once they show, and a tab
// row that ends in the Sources button and never loses the open tab.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", "lg"], ["literallyapple", "la"]].map(async ([folder, prefix]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  return { folder, prefix, style: await read("style.css"), search: await read("scripts/search.js") };
}));
// The shared fixture has no media styles; these are core's.
const grid = `.image-grid { display: flex; gap: 0.25rem; padding: 1rem 0; } .image-column { flex: 1; display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; }
.image-card { position: relative; overflow: hidden; } .image-thumb-wrap { width: 100%; overflow: hidden; } .image-thumb { display: block; width: 100%; aspect-ratio: auto 4/3; }
.image-info { position: absolute; inset: auto 0 0; opacity: 0; } .degoog-icon-btn { color: var(--text-secondary); }`;
const TABS = ["web", "tab:engine:images", "tab:engine:videos", "tab:engine:news", "tab:engine:file", "tab:engine:music"];
const tabNodes = (active) => TABS.map((type) => `<div class="results-tab degoog-tab${type === active ? " active" : ""}" data-type="${type}">${type.split(":").at(-1)}</div>`).join("");
const page = ({ prefix, style }) => `<!doctype html><html data-theme="light" data-related-searches-mobile="open"><head><meta name="viewport" content="width=device-width">
<style>${core.css}\n${grid}\n${style}\n${core.fontsCss}</style></head><body class="has-results" style="margin:0"><div id="results-page" data-${prefix}-search-type="images">
  <div id="results-header"><div class="results-search-bar" id="results-search-bar"><svg class="search-icon" stroke="var(--search-bar-icon)"></svg>
    <button class="degoog-icon-btn degoog-search-image-pick"></button></div></div>
  <div id="results-tabs">${tabNodes("tab:engine:images")}<div id="tools-bar" hidden></div></div>
  <div id="results-meta">About 24 results (0.46 seconds)</div>
  <div id="results-layout" class="media-mode"><div id="results-main"><div id="results-list"></div></div>
    <div id="sidebar-col"><div id="results-sidebar"><div id="image-engine-panel">
      <div class="engine-stat-row"><span class="engine-stat-label">Demo</span><span class="engine-stat-meta">24 results · 80ms</span></div>
      </div></div></div></div></div></body></html>`;

// What core does: at least three columns, each card to the shortest by core's count.
const addCards = (count) => {
  const list = document.querySelector("#results-list");
  let grid = list.querySelector(".image-grid");
  if (!grid) {
    grid = document.createElement("div");
    grid.className = "image-grid";
    grid.innerHTML = '<div class="image-column"></div>'.repeat(3);
    list.append(grid);
  }
  const start = grid.querySelectorAll(".image-card").length;
  const shapes = ["300 150", "300 300", "300 420", "300 225", "300 1200", "600 90"];
  for (let index = start; index < start + count; index++) {
    const card = document.createElement("div");
    card.className = "image-card";
    card.dataset.idx = String(index);
    const [width, height] = shapes[index % shapes.length].split(" ");
    card.innerHTML = `<div class="image-thumb-wrap"><img class="image-thumb" alt=""></div><div class="image-info"><span class="image-title">Picture ${index}</span>
      <span class="image-source-row"><img class="image-favicon" alt="" hidden><span class="image-source">www.example.com</span></span></div>`;
    const src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`)}`;
    // Out of order, as from a real proxy.
    setTimeout(() => { card.querySelector("img").src = src; }, (index * 71) % 300);
    grid.children[index % 3].append(card);
  }
};
const readGrid = () => [...document.querySelectorAll(".image-column")].filter((column) => column.offsetWidth)
  .map((column) => ({ cards: [...column.children].map((card) => Number(card.dataset.idx)) }));
const readRow = () => {
  const box = (query) => document.querySelector(query).getBoundingClientRect();
  const scroll = document.querySelector(".lg-results-tabs__scroll");
  const active = document.querySelector(".results-tab.active");
  return { active: active?.dataset.type, folded: active?.classList.contains("lg-tab-overflow"), end: innerWidth - box("#lg-image-sources-pill").right,
    gap: box("#lg-image-sources-pill").left - box("#lg-tabs-more").right, spare: scroll.clientWidth - scroll.scrollWidth };
};

const browser = await launchBrowser();
// Firefox can't pose as a phone.
const mobile = browser.browserType().name() !== "firefox";
try {
  await Promise.all(themes.flatMap((theme) => [402, 360].map(async (width) => {
    const at = `${theme.folder}, ${width}px`;
    const tab = await browser.newPage({ viewport: { width, height: 764 }, hasTouch: true, ...(mobile && { isMobile: true }) });
    tab.setDefaultTimeout(15_000);
    await tab.setContent(page(theme));
    await tab.evaluate(() => document.fonts.ready);
    await tab.addScriptTag({ content: `(() => {${theme.search}\n})();` });
    await tab.evaluate(() => {
      // A picture that shows may not move within its column.
      window.moved = [];
      const seen = new Map();
      const look = () => {
        for (const wrap of document.querySelectorAll(".image-thumb-wrap.loaded")) {
          const box = wrap.getBoundingClientRect();
          const column = wrap.closest(".image-column");
          const was = seen.get(wrap);
          if (was && was.column === column && box.top < innerHeight && (Math.abs(was.top - box.top) > 1 || Math.abs(was.height - box.height) > 1)) window.moved.push(wrap.closest(".image-card").dataset.idx);
          seen.set(wrap, { column, top: box.top, height: box.height });
        }
        window.looking = requestAnimationFrame(look);
      };
      look();
    });
    await tab.evaluate(addCards, 24);
    await tab.evaluate(() => window.dispatchEvent(new Event("degoog-results-ready")));
    await tab.waitForFunction(() => [...document.querySelectorAll(".image-card")].slice(0, 6).every((card) => card.querySelector(".loaded")));
    await tab.evaluate(addCards, 24);
    await tab.waitForFunction(() => [...document.querySelectorAll(".image-thumb")].every((img) => img.complete && img.naturalWidth));
    await tab.waitForTimeout(700);

    let columns = await tab.evaluate(readGrid);
    assert.equal(columns.length, 2, `${at}: two columns`);
    assert.deepEqual(columns.flatMap(({ cards }) => cards).sort((a, b) => a - b), Array.from({ length: 48 }, (_, index) => index), `${at}: every card is in one of them`);
    assert.ok(columns.every(({ cards }) => cards.every((card, index) => !index || card > cards[index - 1])), `${at}: in result order`);
    assert.ok(columns.every(({ cards }) => cards.length > 18), `${at}: shared evenly`);
    assert.deepEqual(await tab.evaluate(() => window.moved), [], `${at}: a picture that shows stays where it is`);
    const shapes = await tab.locator(".image-card").evaluateAll((cards) => cards.filter((card) => card.getBoundingClientRect().top < innerHeight).map((card) => {
      const img = card.querySelector(".image-thumb");
      return [card.querySelector(".lg-thumb-natural") !== null, img.offsetHeight / img.offsetWidth, img.naturalHeight / img.naturalWidth];
    }));
    assert.ok(shapes.filter(([own]) => own).length >= shapes.length - 1, `${at}: pictures on screen have their own shape`);
    for (const [own, shown, real] of shapes) if (own) assert.ok(Math.abs(shown - Math.min(1.6, Math.max(0.45, real))) < 0.03, `${at}: shape ${shown} of ${real}`);

    // Turned on its side the phone has room for core's three columns.
    await tab.evaluate(() => cancelAnimationFrame(window.looking));
    await tab.setViewportSize({ width: 764, height: width });
    await tab.waitForFunction(() => [...document.querySelectorAll(".image-column")].every((column) => column.childElementCount > 10));
    await tab.setViewportSize({ width, height: 764 });
    await tab.waitForFunction(() => !document.querySelectorAll(".image-column")[2].childElementCount);
    columns = await tab.evaluate(readGrid);
    assert.equal(columns.length, 2, `${at}: two columns again`);

    let row = await tab.evaluate(readRow);
    const check = (when) => {
      assert.equal(row.active, "tab:engine:images", `${at}, ${when}: Images is the open tab`);
      assert.equal(row.folded, false, `${at}, ${when}: and stays in the row`);
      assert.ok(row.spare >= 0 && row.gap >= 0, `${at}, ${when}: the row fits (${JSON.stringify(row)})`);
      assert.ok(row.end >= 0 && row.end <= 24, `${at}, ${when}: Sources ends the row (${row.end}px from the edge)`);
    };
    check("at first");
    // More engines answer, some of them badly: the button grows.
    await tab.evaluate(() => {
      const panel = document.querySelector("#image-engine-panel");
      for (let index = 0; index < 14; index++) panel.insertAdjacentHTML("beforeend", `<div class="engine-stat-row"><span class="engine-stat-label">Demo ${index}</span><span class="engine-stat-meta">24 results · 80ms</span></div>`);
    });
    await tab.waitForFunction(() => document.querySelector(".lg-image-sources-pill__label").textContent.includes("15"));
    await tab.waitForTimeout(200);
    row = await tab.evaluate(readRow);
    check("with 15 sources");
    // Coming back to the page, core throws its tabs away and builds them again, none of them open.
    await tab.evaluate((nodes) => {
      document.querySelectorAll('.results-tab:not([data-type="web"])').forEach((node) => node.remove());
      const box = document.createElement("div");
      box.innerHTML = nodes;
      box.querySelectorAll('.results-tab:not([data-type="web"])').forEach((node) => document.querySelector("#results-tabs").append(node));
    }, tabNodes(""));
    await tab.waitForTimeout(200);
    row = await tab.evaluate(readRow);
    check("after coming back");

    assert.ok(await tab.locator(".image-source").evaluateAll((nodes) => nodes.every((node) => node.textContent === "example.com")), `${at}: sites without www.`);
    if (theme.folder === "literallygoogle") {
      const colors = await tab.evaluate(() => [getComputedStyle(document.querySelector(".degoog-search-image-pick")).color, getComputedStyle(document.querySelector(".search-icon")).stroke]);
      assert.equal(colors[0], colors[1], `${at}: the picture search button matches the magnifier`);
    }
    await tab.close();
  })));
  console.log("Phones get two columns of whole pictures and a tab row that keeps its place.");
} finally {
  await browser.close();
}
