import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The page stays put while it fills in, in both themes: the box above the
// results keeps the room it had last time, a card that lands late slides the
// results down, and a reader further down the page keeps their place.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", "lg"], ["literallyapple", "la"]].map(async ([folder, prefix]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  const phone = folder === "literallygoogle" ? [await read("phone.css"), await read("scripts/phone-layout.js")] : ["", ""];
  return { folder, prefix, style: await read("style.css"), search: await read("scripts/search.js"), phone };
}));
const html = ({ prefix, style, search, phone }) => `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>${core.css}\n${style}\n${core.fontsCss}</style><style media="(max-width: 767px)">${phone[0]}</style></head><body class="has-results" style="margin:0">
<div id="results-page" data-${prefix}-search-type="web"><div id="results-meta"></div><div id="slot-full-width-above-results"></div>
<div id="results-layout"><div id="results-main"><div id="at-a-glance"></div><div id="slot-above-results"></div><div id="results-list"></div><div id="pagination"></div></div>
<div id="sidebar-col"><div class="sticky"><div id="results-sidebar"></div></div></div></div></div>
<script>${search}</script><script>${phone[1]}</script></body></html>`;

const frames = (page, count = 3) => page.evaluate(async (left) => {
  while (left--) await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
}, count);
const top = (page) => page.evaluate(() => Math.round(document.querySelector("#results-list > *").getBoundingClientRect().top));
const rest = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => {}))));
// What core does when a search starts, when it waits for the box, and when things arrive.
const startSearch = () => { document.querySelector("#results-list").innerHTML = '<div class="skeleton-results"><div class="skeleton-card" style="height:120px"></div></div>'; };
const askForBox = () => { document.querySelector("#at-a-glance").insertAdjacentHTML("beforeend", '<div class="glance-box" id="core"><div class="skeleton-glance"><div class="skeleton-line"></div></div></div>'); };
const boxLands = (height) => { document.querySelector("#at-a-glance").innerHTML = `<div class="results-slot-panel" data-slot="someone-answer"><div class="results-slot-panel-body"><div class="glance-snippet" style="height:${height}px;max-height:none">Answer</div></div></div>`; };
const resultsLand = (count) => {
  document.querySelector("#results-list").innerHTML = Array.from({ length: count }, (_, index) => `<div class="result-item" style="height:140px"><a class="result-title" href="https://example.com/${index}">Result ${index}</a></div>`).join("");
  window.dispatchEvent(new Event("degoog-results-ready"));
};
const cardLands = (height) => { document.querySelector("#slot-above-results").insertAdjacentHTML("afterbegin", `<div class="results-slot-panel" data-slot="someone-card"><div class="results-slot-panel-body"><p style="height:${height}px;margin:0">Late card</p></div></div>`); };
const sliding = () => [...document.querySelectorAll("#results-list, #results-list > *")].flatMap((node) => node.getAnimations())
  .filter((one) => one.effect.getKeyframes().some((frame) => frame.transform?.startsWith("translateY"))).length;

const browser = await launchBrowser();
try {
  for (const theme of themes) {
    for (const width of [390, 820, 1280]) {
      const name = `${theme.folder} at ${width}px`;
      const open = async (options = {}) => {
        const context = await browser.newContext({ viewport: { width, height: 800 }, ...options });
        const page = await context.newPage();
        page.errors = [];
        page.on("pageerror", (error) => page.errors.push(error.message));
        await page.route("**/*", (route) => (new URL(route.request().url()).pathname === "/search"
          ? route.fulfill({ contentType: "text/html", body: html(theme) }) : route.fulfill({ status: 204, body: "" })));
        page.visit = () => page.goto("https://page.test/search?q=example");
        await page.visit();
        return page;
      };

      const page = await open();
      await page.evaluate(startSearch);
      await frames(page);
      assert.equal(await page.locator("#at-a-glance > *").count(), 0, `${name}: nothing is held before the box was ever seen`);
      await page.evaluate(boxLands, 60);
      await page.evaluate(resultsLand, 20);
      await page.waitForFunction(() => localStorage.getItem("lg-glance-heights"));
      await rest(page);
      const settled = await top(page);

      await page.visit();
      await page.evaluate(startSearch);
      await frames(page);
      const held = await top(page);
      await page.evaluate(askForBox);
      await frames(page);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#at-a-glance > *")].map((node) => node.id)), ["core"], `${name}: core's own placeholder takes over`);
      assert.ok(Math.abs(await top(page) - held) <= 2, `${name}: core's placeholder is as tall as the held one`);
      await page.evaluate(resultsLand, 20);
      await page.evaluate(boxLands, 60);
      await rest(page);
      assert.ok(Math.abs(await top(page) - settled) <= 2 && Math.abs(held - settled) <= 2, `${name}: results stay put, ${held} then ${settled}`);

      await page.waitForTimeout(700);
      const before = await top(page);
      await page.evaluate(cardLands, 100);
      await frames(page, 1);
      assert.ok(await page.evaluate(sliding), `${name}: a late card slides the results down`);
      await rest(page);
      const after = await top(page);
      assert.ok(after - before > 90, `${name}: and they end below it, ${before} then ${after}`);

      await page.evaluate(() => window.scrollTo(0, 900));
      await frames(page);
      const place = () => page.evaluate(() => Math.round(document.querySelectorAll("#results-list > .result-item")[8].getBoundingClientRect().top));
      const reading = await place();
      await page.evaluate(cardLands, 130);
      await frames(page);
      await rest(page);
      assert.ok(Math.abs(await place() - reading) <= 2, `${name}: a reader keeps their place, ${reading} then ${await place()}`);

      // Something the visitor opened moves at once, and a search without the box gives the room back.
      await page.evaluate(() => window.scrollTo(0, 0));
      await frames(page);
      await page.keyboard.press("Shift");
      await page.evaluate(cardLands, 100);
      await frames(page, 1);
      assert.equal(await page.evaluate(sliding), 0, `${name}: nothing slides right after a key or a click`);
      await page.visit();
      await page.evaluate(startSearch);
      await page.evaluate(resultsLand, 20);
      await page.waitForFunction(() => !document.querySelector("#at-a-glance").childElementCount);
      assert.deepEqual(page.errors, [], name);
      await page.context().close();

      const calm = await open({ reducedMotion: "reduce" });
      await calm.evaluate(resultsLand, 20);
      await frames(calm);
      await calm.evaluate(cardLands, 100);
      await frames(calm, 1);
      assert.equal(await calm.evaluate(sliding), 0, `${name}: reduced motion moves nothing`);
      await calm.context().close();
    }
  }
  console.log("The page stays put while it fills in: the box keeps its room, late cards slide in, readers keep their place.");
} finally {
  await browser.close();
}
