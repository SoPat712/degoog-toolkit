import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The phone sheets of both themes, Sources and About this result: a tap beside
// an open sheet only closes it, and the sheet slides out as it slid in.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", "lg"], ["literallyapple", "la"]].map(async ([folder, prefix]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  return { folder, prefix, style: await read("style.css"), search: await read("scripts/search.js"), about: await read("scripts/result-about.js") };
}));

const result = (index) => `<div class="result-item"><div class="result-item-inner"><div class="result-body">
  <div class="result-url-row"><div class="lg-result-site"><span class="lg-result-site-name"></span>
    <div class="lg-result-site-line"><cite class="result-cite">example.com › page</cite></div></div></div>
  <a class="result-title" href="https://example.com/page-${index}">Result ${index}</a><p class="result-snippet">Words</p></div></div></div>`;
const page = ({ prefix, style }, type) => `<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width">
<style>${core.css}\n${style}\n${core.fontsCss}</style></head><body class="has-results" style="margin:0"><div id="results-page" data-${prefix}-search-type="${type}">
  <div id="results-tabs" style="padding:0 16px"><div class="results-tab${type === "web" ? " active" : ""}" data-type="web">Web</div>
    <div class="results-tab${type === "images" ? " active" : ""}" data-type="images">Images</div></div>
  <div id="results-meta">About 24 results (0.46 seconds)</div>
  <div id="results-layout"><div id="results-main"><button id="below" style="display:block;width:100%;height:120px">Below</button>
    <div id="results-list">${type === "web" ? [1, 2, 3].map(result).join("") : ""}</div></div>
    <div id="sidebar-col"><div id="results-sidebar"><div id="image-engine-panel"><div class="engine-stat-row">
      <span class="engine-stat-label">Demo</span><span class="engine-stat-meta">24 results · 80ms</span></div></div></div></div></div>
</div></body></html>`;

const browser = await launchBrowser();
// Firefox can't hold back `display: none` yet, so there a sheet closes at once.
const slides = browser.browserType().name() !== "firefox";
try {
  const check = async (theme, type, opener, sheet) => {
    const at = `${theme.folder}, ${sheet}`;
    const tab = await browser.newPage({ viewport: { width: 402, height: 764 }, hasTouch: true });
    tab.setDefaultTimeout(15_000);
    await tab.setContent(page(theme, type));
    // Degoog wraps every theme script on its own, too.
    for (const script of [theme.search, theme.about]) await tab.addScriptTag({ content: `(() => {${script}\n})();` });
    await tab.locator(opener).first().waitFor();
    await tab.evaluate(() => {
      window.pressed = 0;
      document.querySelector("#below").addEventListener("click", () => window.pressed++);
    });
    const shown = tab.locator(`${sheet}:not([hidden])`);
    const tap = async (query) => {
      const box = await tab.locator(query).first().boundingBox();
      await tab.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    const open = async () => {
      await tab.locator(opener).first().tap();
      await shown.waitFor();
      await tab.waitForFunction((query) => document.querySelector(`${query}:not([hidden])`).getAnimations().length === 0, sheet);
    };

    await open();
    await tab.evaluate((query) => {
      const node = document.querySelector(`${query}:not([hidden])`);
      window.tops = new Set();
      const look = () => {
        const box = node.getBoundingClientRect();
        if (node.hidden && box.height) window.tops.add(Math.round(box.top));
        if (!node.hidden || box.height) requestAnimationFrame(look);
        else window.gone = true;
      };
      look();
    }, sheet);
    await tap("#below");
    await tab.waitForFunction(() => window.gone);
    assert.equal(await tab.evaluate(() => window.pressed), 0, `${at}: the tap reached the button below`);
    assert.equal(await tab.evaluate(() => window.tops.size > 1), slides, `${at}: slides out`);
    await tab.waitForFunction(() => !document.querySelector("#lg-sheet-scrim").getClientRects().length);
    await tap("#below");
    assert.equal(await tab.evaluate(() => window.pressed), 1, `${at}: the page works again`);

    // The button that opened the sheet lies under the scrim as well.
    await open();
    await tap(opener);
    await tab.waitForFunction(() => !document.querySelector("#lg-sheet-scrim").getClientRects().length);
    assert.equal(await shown.count(), 0, `${at}: opened again by the tap that closed it`);
    await tab.close();
  };
  await Promise.all(themes.flatMap((theme) => [
    check(theme, "images", "#lg-image-sources-pill", "#lg-image-sources-panel"),
    check(theme, "web", ".lg-result-about-toggle", "#results-list .lg-result-about-panel"),
  ]));
  console.log("The phone sheets close on one tap, slide out and leave the page below alone.");
} finally {
  await browser.close();
}
