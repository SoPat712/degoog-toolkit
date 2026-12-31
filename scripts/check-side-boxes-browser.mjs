import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The boxes beside the results, in both themes: they slide open and closed, and
// pressing an engine filters the results without taking the reader away from it.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", "lg"], ["literallyapple", "la"]].map(async ([folder, prefix]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  return { folder, prefix, style: await read("style.css"), search: await read("scripts/search.js") };
}));

const ENGINES = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta"];
const box = (kind, title, body) => `<div class="sidebar-panel sidebar-accordion ${kind} degoog-panel degoog-panel--accordion open">
<button type="button" class="sidebar-accordion-toggle degoog-accordion-toggle degoog-accordion-toggle--sidebar" aria-expanded="true"><span>${title}</span><svg class="accordion-chevron" width="16" height="16"></svg></button>
<div class="sidebar-accordion-body degoog-accordion-body">${body}</div></div>`;
const engines = ENGINES.map((name) => `<div class="engine-stat-row"><div class="engine-stat-info"><div class="engine-stat-label degoog-text">${name}</div><div class="engine-stat-meta degoog-text">20 results</div></div></div>`).join("");
const related = Array.from({ length: 6 }, (_, index) => `<a class="related-search-link" href="#">example ${index}</a>`).join("");
// Every result comes from Alpha, every second one from Beta too, and so on. They
// differ in height, and the browser only learns it once they are on the screen.
const results = Array.from({ length: 36 }, (_, index) => `<div class="result-item"><a class="result-title" href="https://example.com/${index}">Result ${index}</a><div style="height:${120 + (index % 4) * 60}px"></div>
<div class="result-engines">${ENGINES.filter((_, step) => index % (step + 1) === 0).map((name) => `<span class="result-engine-tag">${name}</span>`).join("")}</div></div>`).join("");

// Core hides a closed box's contents; the shared fixture styles leave that out.
const closed = ".sidebar-accordion-body { display: none } .sidebar-accordion.open .sidebar-accordion-body { display: block }";
const html = ({ prefix, style, search }) => `<!doctype html><html data-theme="light" data-sidebar-panels-desktop="open" data-sidebar-panels-mobile="open" data-related-searches-desktop="open" data-related-searches-mobile="open">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${core.css}\n${closed}\n${style}\n${core.fontsCss}</style></head><body class="has-results" style="margin:0">
<div id="results-page" data-${prefix}-search-type="web"><div id="results-meta"></div><div id="slot-full-width-above-results"></div>
<div id="results-layout"><div id="results-main"><div id="at-a-glance"></div><div id="slot-above-results"></div><div id="results-list">${results}</div><div id="pagination"></div></div>
<div id="sidebar-col"><div class="sticky"><div id="results-sidebar">${box("streaming-engine-panel", "Engine Performance", engines)}${box("related-searches-panel", "People also search for", related)}</div></div></div></div></div>
<script>
// Core's own handler, which the theme only replaces for the engines.
for (const button of document.querySelectorAll(".sidebar-accordion-toggle")) {
  button.dataset.sidebarToggleWired = "true";
  button.addEventListener("click", () => button.setAttribute("aria-expanded", String(button.closest(".sidebar-accordion").classList.toggle("open"))));
}
</script><script>${search}</script></body></html>`;

// Presses a box and stops it halfway, so a slow machine measures the same.
const slide = (page, selector) => page.evaluate(async (selector) => {
  const node = document.querySelector(selector);
  const frame = () => new Promise(requestAnimationFrame);
  const tall = () => Math.round(node.getBoundingClientRect().height);
  const from = tall();
  node.querySelector(".sidebar-accordion-toggle").click();
  await frame();
  const [move] = node.getAnimations();
  let halfway = null;
  if (move) {
    move.pause();
    move.currentTime = move.effect.getComputedTiming().duration / 2;
    halfway = tall();
    const ended = new Promise((done) => move.addEventListener("finish", done));
    move.play();
    await ended;
  }
  await frame();
  return { from, halfway, to: tall() };
}, selector);
const between = ({ from, halfway, to }) => halfway > Math.min(from, to) + 5 && halfway < Math.max(from, to) - 5;
const state = (page, selector) => page.evaluate((selector) => {
  const node = document.querySelector(selector);
  const body = node.querySelector(".sidebar-accordion-body");
  return { open: node.classList.contains("open"), said: node.querySelector(".sidebar-accordion-toggle").getAttribute("aria-expanded"), body: body.getClientRects().length > 0, moving: node.hasAttribute("data-lg-sliding"), left: node.getAnimations().length };
}, selector);
const OPEN = { open: true, said: "true", body: true, moving: false, left: 0 };
const CLOSED = { open: false, said: "false", body: false, moving: false, left: 0 };
const shown = (page) => page.evaluate(() => [...document.querySelectorAll("#results-list .result-item")].filter((item) => item.getClientRects().length).map((item) => Number(item.textContent.match(/Result (\d+)/)[1])));
// Results only get their real height as they come on the screen, so a long jump
// down the page moves everything for a moment. A reader who scrolled there
// presses a page that is still, and so does this check, however busy the machine.
const still = (page, selector, index = 0) => page.evaluate(async ([selector, index]) => {
  const node = document.querySelectorAll(selector)[index];
  const look = () => JSON.stringify([Math.round(node.getBoundingClientRect().top), node.getAnimations().length, node.hasAttribute("data-lg-sliding")]);
  const until = performance.now() + 5000;
  for (let same = 0, last = look(); same < 6 && performance.now() < until;) {
    await new Promise(requestAnimationFrame);
    const now = look();
    same = now === last && !node.getAnimations().length ? same + 1 : 0;
    last = now;
  }
}, [selector, index]);
const reach = async (page, name) => {
  const index = ENGINES.indexOf(name);
  await page.evaluate((index) => document.querySelectorAll(".engine-stat-row")[index].scrollIntoView({ block: "center", behavior: "instant" }), index);
  await still(page, ".engine-stat-row", index);
};
const press = async (page, name) => {
  const row = page.locator(".engine-stat-row", { hasText: name });
  const top = () => row.evaluate((node) => Math.round(node.getBoundingClientRect().top));
  const before = await top();
  await row.locator(".engine-stat-meta").click();
  await page.waitForTimeout(150);
  return Math.abs(await top() - before);
};

const browser = await launchBrowser();
try {
  await Promise.all(themes.flatMap((theme) => [390, 820, 1280].map(async (width) => {
    const name = `${theme.folder} at ${width}px`;
    const open = async (search = "?q=example", options = {}) => {
      const context = await browser.newContext({ viewport: { width, height: 700 }, ...options });
      const page = await context.newPage();
      page.errors = [];
      page.on("pageerror", (error) => page.errors.push(error.message));
      await page.route("**/*", (route) => (new URL(route.request().url()).pathname === "/search"
        ? route.fulfill({ contentType: "text/html", body: html(theme) }) : route.fulfill({ status: 204, body: "" })));
      await page.goto(`https://page.test/search${search}`);
      await page.evaluate(() => window.dispatchEvent(new Event("degoog-results-ready")));
      await page.waitForTimeout(200);
      return page;
    };

    const page = await open();
    for (const selector of [".streaming-engine-panel", ".related-searches-panel"]) {
      await page.evaluate((selector) => document.querySelector(selector).scrollIntoView({ block: "start" }), selector);
      await page.evaluate(() => window.scrollBy({ top: -120, behavior: "instant" }));
      await page.waitForTimeout(100);
      const full = (await page.locator(selector).boundingBox()).height;
      const closing = await slide(page, selector);
      assert.ok(between(closing), `${name}: ${selector} slides closed: ${JSON.stringify(closing)}`);
      const ended = await state(page, selector);
      assert.deepEqual(ended, CLOSED, `${name}: ${selector} ends closed: ${JSON.stringify(ended)}`);
      const opening = await slide(page, selector);
      assert.ok(between(opening), `${name}: ${selector} slides open: ${JSON.stringify(opening)}`);
      assert.deepEqual(await state(page, selector), OPEN, `${name}: ${selector} ends open`);
      assert.ok(Math.abs(opening.to - full) <= 1, `${name}: ${selector} is as tall as before`);
      // Pressed again on its way, it turns around and still ends up right.
      for (const times of [2, 3]) {
        await page.evaluate(async ([selector, times]) => {
          for (let left = times; left; left -= 1) {
            document.querySelector(`${selector} .sidebar-accordion-toggle`).click();
            await new Promise((done) => setTimeout(done, 60));
          }
        }, [selector, times]);
        await still(page, selector);
        assert.deepEqual(await state(page, selector), times === 2 ? OPEN : CLOSED, `${name}: ${selector} after ${times} quick presses`);
      }
      await slide(page, selector);
    }

    await reach(page, "Epsilon");
    assert.equal((await shown(page)).length, 10, `${name}: ten results on a page`);
    assert.ok(await press(page, "Epsilon") <= 1, `${name}: a pressed engine stays under the pointer`);
    assert.deepEqual(await shown(page), [0, 5, 10, 15, 20, 25, 30, 35], `${name}: only that engine's results are left`);
    assert.ok(await press(page, "Delta") <= 1, `${name}: a second engine stays too`);
    assert.ok(await press(page, "Delta") <= 1, `${name}: and when it is taken away again`);
    assert.ok(await press(page, "Epsilon") <= 1, `${name}: clearing the filter stays too`);
    assert.deepEqual(await shown(page), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], `${name}: without a filter the first page is back`);
    assert.deepEqual(page.errors.filter((one) => !one.startsWith("ResizeObserver")), [], `${name}: no errors`);
    await page.context().close();

    const later = await open("?q=example&page=2");
    await reach(later, "Epsilon");
    await press(later, "Epsilon");
    assert.equal(await later.locator(".engine-stat-row[aria-pressed=true]").count(), 1, `${name}: a later page keeps the filter`);
    assert.equal(new URL(later.url()).searchParams.get("page"), "2", `${name}: and stays on that page`);
    await later.context().close();

    const calm = await open(undefined, { reducedMotion: "reduce" });
    assert.equal((await slide(calm, ".streaming-engine-panel")).halfway, null, `${name}: nothing slides with reduced motion`);
    assert.deepEqual(await state(calm, ".streaming-engine-panel"), CLOSED, `${name}: and the box still closes`);
    await calm.context().close();
  })));
  console.log("Side box checks passed in both themes at 3 widths.");
} finally {
  await browser.close();
}
