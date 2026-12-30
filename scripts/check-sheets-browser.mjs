import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The bottom sheets of both themes: Sources, About this result and the picture
// preview, and the filters of LiterallyGoogle's phone layout, with their lists. A tap beside one with a scrim only closes it, all of them slide in and
// out, and a drag down closes them from where the finger let go.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", "lg"], ["literallyapple", "la"]].map(async ([folder, prefix]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  return { folder, prefix, style: await read("style.css"), search: await read("scripts/search.js"), about: await read("scripts/result-about.js"),
    preview: await read("search-templates/media-preview.html") };
}));

const result = (index) => `<div class="result-item"><div class="result-item-inner"><div class="result-body">
  <div class="result-url-row"><div class="lg-result-site"><span class="lg-result-site-name"></span>
    <div class="lg-result-site-line"><cite class="result-cite">example.com › page</cite></div></div></div>
  <a class="result-title" href="https://example.com/page-${index}">Result ${index}</a><p class="result-snippet">Words</p></div></div></div>`;
const page = ({ prefix, style, preview }, type) => `<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width">
<style>${core.css}\n${style}\n${core.fontsCss}</style></head><body class="has-results" style="margin:0"><div id="results-page" class="${prefix === "lg" ? "lg-phone" : ""}" data-${prefix}-search-type="${type}">
  <div id="results-tabs" style="padding:0 16px"><div class="results-tab${type === "web" ? " active" : ""}" data-type="web">Web</div>
    <div class="results-tab${type === "images" ? " active" : ""}" data-type="images">Images</div>
    <div class="tools-wrap" id="tools-bar"><button type="button" class="tools-toggle" id="tools-toggle">Filter</button></div></div>
  <div id="tools-panel" class="tools-panel" style="display: none"><div class="tools-field"><button type="button" class="tools-field-toggle" aria-expanded="false">
    <span class="tools-field-label">Time</span><span class="tools-field-value">Any time</span></button><div class="tools-field-menu" style="display: none"><button type="button" class="tools-option">Hour</button></div></div>
    <div class="tools-field"><button type="button" class="tools-field-toggle" aria-expanded="false">
    <span class="tools-field-label">Language</span><span class="tools-field-value">Any language</span></button></div></div>
  <div id="results-meta">About 24 results (0.46 seconds)</div>
  <div id="results-layout" class="${type === "images" ? "media-mode" : ""}"><div id="results-main"><button id="below" style="display:block;width:100%;height:120px">Below</button>
    <div id="results-list">${type === "web" ? [1, 2, 3].map(result).join("") : ""}</div></div>
    <div id="sidebar-col"><div id="results-sidebar"><div id="image-engine-panel"><div class="engine-stat-row">
      <span class="engine-stat-label">Demo</span><span class="engine-stat-meta">24 results · 80ms</span></div></div></div></div>
    <div id="media-preview-panel">${preview}</div></div>
</div></body></html>`;

// Steps through a sheet's own movement and returns where its top edge was. A busy
// machine can draw one frame of the whole slide, so nothing here waits for time.
const addSteps = (tab) => tab.evaluate(() => {
  window.steps = (sheet) => {
    const moves = sheet.getAnimations();
    moves.forEach((move) => move.pause());
    const tops = [0, 0.25, 0.5, 0.75, 0.99].map((part) => {
      for (const move of moves) move.currentTime = part * move.effect.getComputedTiming().endTime;
      return sheet.getClientRects().length ? Math.round(sheet.getBoundingClientRect().top) : null;
    });
    moves.forEach((move) => move.finish());
    return tops.filter((top) => top !== null);
  };
});

// A finger on the middle of the sheet, moved down in steps. Every engine takes
// these events, unlike the TouchEvent constructor.
const drag = (tab, query, distance, duration, from = "h2, .mp2-host") => tab.evaluate(async ({ query, distance, duration, from }) => {
  const sheet = document.querySelector(query);
  const target = sheet.querySelector(from);
  const frame = () => new Promise(requestAnimationFrame);
  const top = () => Math.round(sheet.getBoundingClientRect().top);
  let now = 0;
  const send = (type, clientY) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const touches = [{ clientY }];
    Object.defineProperties(event, { touches: { value: touches }, changedTouches: { value: touches }, timeStamp: { value: now } });
    target.dispatchEvent(event);
  };
  send("touchstart", 300);
  for (let step = 1; step <= 5; step++) {
    now = (duration * step) / 5;
    send("touchmove", 300 + (distance * step) / 5);
    await frame();
  }
  const held = top();
  send("touchend", 300 + distance);
  const tops = window.steps(sheet);
  await frame();
  return { held, tops, rest: top() };
}, { query, distance, duration, from });

const browser = await launchBrowser();
try {
  const check = async (theme, type, opener, sheet, shut = "[hidden]") => {
    const at = `${theme.folder}, ${sheet}`;
    const tab = await browser.newPage({ viewport: { width: 402, height: 764 }, hasTouch: true });
    tab.setDefaultTimeout(15_000);
    await tab.setContent(page(theme, type));
    await addSteps(tab);
    // Degoog wraps every theme script on its own, too.
    for (const script of [theme.search, theme.about]) await tab.addScriptTag({ content: `(() => {${script}\n})();` });
    await tab.locator(opener).first().waitFor();
    await tab.evaluate(() => {
      window.pressed = 0;
      document.querySelector("#below").addEventListener("click", () => window.pressed++);
    });
    const up = `${sheet}:not(${shut})`;
    const shown = tab.locator(up);
    const tap = async (query) => {
      const box = await tab.locator(query).first().boundingBox();
      await tab.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    const open = async () => {
      await tab.locator(opener).first().tap();
      await shown.waitFor();
      await tab.waitForFunction((query) => document.querySelector(query).getAnimations().length === 0, up);
    };

    await open();
    await tab.evaluate(([query, shut]) => {
      const node = document.querySelector(query);
      const closed = new MutationObserver(() => {
        if (!node.matches(shut)) return;
        closed.disconnect();
        window.tops = window.steps(node);
      });
      closed.observe(node, { attributes: true, attributeFilter: ["hidden", "style"] });
    }, [up, shut]);
    await tap("#below");
    await tab.waitForFunction(() => window.tops);
    assert.equal(await tab.evaluate(() => window.pressed), 0, `${at}: the tap reached the button below`);
    assert.ok(await tab.evaluate(() => new Set(window.tops).size > 2), `${at}: slides out`);
    await tab.waitForFunction(() => getComputedStyle(document.querySelector("#lg-sheet-scrim")).visibility === "hidden");
    await tap("#below");
    assert.equal(await tab.evaluate(() => window.pressed), 1, `${at}: the page works again`);

    // The button that opened the sheet lies under the scrim as well.
    await open();
    await tap(opener);
    await tab.waitForFunction(() => getComputedStyle(document.querySelector("#lg-sheet-scrim")).visibility === "hidden");
    assert.equal(await shown.count(), 0, `${at}: opened again by the tap that closed it`);

    await open();
    const rest = await tab.evaluate((query) => Math.round(document.querySelector(query).getBoundingClientRect().top), up);
    const back = await drag(tab, up, 60, 400);
    assert.equal(back.held, rest + 60, `${at}: follows the finger`);
    assert.equal(back.rest, rest, `${at}: a short drag springs back`);
    const gone = await drag(tab, up, 130, 300);
    assert.equal(await shown.count(), 0, `${at}: a long drag closes it`);
    assert.ok(new Set(gone.tops).size > 2 && gone.tops.every((top) => top >= gone.held - 1), `${at}: slides on from the finger, ${gone.held}: ${gone.tops}`);
    await tab.close();
  };
  // The picture preview has no scrim, so it opens and closes with core's class.
  const checkPreview = async (theme, width) => {
    const at = `${theme.folder}, picture preview at ${width}px`;
    const sheet = "#media-preview-panel";
    const tab = await browser.newPage({ viewport: { width, height: 764 }, hasTouch: true });
    tab.setDefaultTimeout(15_000);
    await tab.setContent(page(theme, "images"));
    await addSteps(tab);
    await tab.addScriptTag({ content: `(() => {${theme.search}\n})();` });
    const move = (open) => tab.evaluate(async (open) => {
      const panel = document.querySelector("#media-preview-panel");
      panel.querySelector("#media-preview-close").onclick = () => panel.classList.remove("open");
      // Shown once closed, as on the results page before the first picture opens.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      panel.classList.toggle("open", open);
      const seen = getComputedStyle(panel).visibility === "visible";
      const tops = window.steps(panel);
      await new Promise(requestAnimationFrame);
      const { opacity, visibility } = getComputedStyle(panel);
      return { tops, seen, opacity, visible: visibility === "visible", rest: Math.round(panel.getBoundingClientRect().top) };
    }, open);
    const risen = await move(true);
    const { rest } = risen;
    assert.ok(new Set(risen.tops).size > 2, `${at}: slides in, ${risen.tops}`);
    assert.ok(risen.tops.every((top, i) => !i || top <= risen.tops[i - 1]), `${at}: only moves up, ${risen.tops}`);
    const left = await move(false);
    assert.ok(new Set(left.tops).size > 2, `${at}: slides out, ${left.tops}`);
    assert.ok(risen.seen && left.seen, `${at}: visible while it moves`);
    assert.equal(left.opacity, "1", `${at}: slides instead of fading`);
    assert.equal(left.visible, false, `${at}: gone once it has left`);

    await move(true);
    const back = await drag(tab, sheet, 60, 400);
    assert.equal(back.held, rest + 60, `${at}: follows the finger`);
    assert.equal(back.rest, rest, `${at}: a short drag springs back`);
    // The sheet scrolls in one theme and the part below its bar in the other.
    const scroll = (top) => tab.evaluate((top) => {
      const body = document.querySelector("#media-preview-panel .mp2-body");
      if (!body.querySelector(".tall")) body.insertAdjacentHTML("beforeend", '<div class="tall" style="flex:none;height:1200px">Tall</div>');
      body.scrollTop = body.parentElement.scrollTop = top;
      return body.scrollTop + body.parentElement.scrollTop;
    }, top);
    assert.equal(await scroll(80), 80, `${at}: tall content scrolls`);
    const full = await drag(tab, sheet, 0, 300);
    const still = await drag(tab, sheet, 200, 300, ".tall");
    assert.equal(still.held, full.held, `${at}: scrolled content scrolls back instead of closing`);
    await scroll(0);
    const gone = await drag(tab, sheet, 200, 300);
    assert.equal(await tab.locator(`${sheet}.open`).count(), 0, `${at}: a long drag closes it`);
    assert.ok(new Set(gone.tops).size > 2 && gone.tops.every((top) => top >= gone.held - 1), `${at}: slides on from the finger, ${gone.held}: ${gone.tops}`);
    await tab.close();
  };
  // The tabs that don't fit wait in More's menu, which opens right under its button.
  const checkMore = async (theme, width) => {
    const at = `${theme.folder}, More at ${width}px`;
    const tab = await browser.newPage({ viewport: { width, height: 764 } });
    const errors = [];
    tab.on("pageerror", (error) => errors.push(error.message));
    const names = ["Videos", "News", "File", "Music", "Science", "Podcasts", "Recipes", "Software", "Dictionaries", "Encyclopedias"];
    await tab.setContent(page(theme, "web").replace('<div class="tools-wrap"', `${names.map((name) => `<div class="results-tab" data-type="tab:${name}">${name}</div>`).join("")}<div class="tools-wrap"`));
    await tab.addScriptTag({ content: `(() => {${theme.search}\n})();` });
    await tab.locator("#lg-tabs-more").click();
    const { menu, more, row } = await tab.evaluate(() => {
      const box = (query) => { const { top, bottom, left, right, height } = document.querySelector(query).getBoundingClientRect(); return { top, bottom, left, right, height }; };
      return { menu: box(".lg-tabs-more-menu"), more: box("#lg-tabs-more"), row: box("#results-tabs") };
    });
    const where = JSON.stringify({ menu, more, row });
    assert.deepEqual(errors, [], at);
    assert.ok(menu.height > 40 && menu.top >= more.bottom && menu.top - Math.max(more.bottom, row.bottom) <= 12, `${at}: opens under its button, ${where}`);
    assert.ok(menu.left < more.right && menu.right > more.left && menu.left >= 0 && menu.right <= width, `${at}: beside nothing else, ${where}`);
    await tab.close();
  };
  // With reduced motion a sheet and its lists switch at once, both ways.
  const checkCalm = async (theme, type, opener, sheet, list) => {
    const at = `${theme.folder}, ${sheet} with reduced motion`;
    const context = await browser.newContext({ viewport: { width: 402, height: 764 }, hasTouch: true, reducedMotion: "reduce" });
    const tab = await context.newPage();
    await tab.setContent(page(theme, type));
    for (const script of [theme.search, theme.about]) await tab.addScriptTag({ content: `(() => {${script}\n})();` });
    await tab.locator(opener).first().waitFor();
    const press = (query, node) => tab.evaluate(([query, node]) => {
      document.querySelector(query).click();
      const target = document.querySelector(node);
      const { visibility, display } = getComputedStyle(target);
      return [target.getAnimations().length, visibility === "visible" && display !== "none"];
    }, [query, node]);
    assert.deepEqual(await press(opener, sheet), [0, true], `${at}: opens`);
    if (list) {
      const toggleList = (display) => tab.evaluate(([list, display]) => {
        document.querySelector(list).style.display = display;
        return document.querySelector(list).getAnimations().length;
      }, [list, display]);
      assert.equal(await toggleList("block"), 0, `${at}: a list opens`);
      assert.equal(await toggleList("none"), 0, `${at}: a list closes`);
    }
    assert.deepEqual(await press("#lg-sheet-scrim", sheet), [0, false], `${at}: closes`);
    await context.close();
  };
  await Promise.all(themes.flatMap((theme) => [
    checkCalm(theme, "images", "#lg-image-sources-pill", "#lg-image-sources-panel"),
    checkCalm(theme, "web", ".lg-result-about-toggle", "#results-list .lg-result-about-panel"),
    ...(theme.prefix === "lg" ? [checkCalm(theme, "web", "#tools-toggle", "#tools-panel", ".tools-field-menu")] : []),
  ]));
  await Promise.all(themes.flatMap((theme) => [402, 820, 1280].map((width) => checkMore(theme, width))));
  await Promise.all(themes.flatMap((theme) => [checkPreview(theme, 402), checkPreview(theme, 820)]));
  await Promise.all(themes.flatMap((theme) => [
    check(theme, "images", "#lg-image-sources-pill", "#lg-image-sources-panel"),
    check(theme, "web", ".lg-result-about-toggle", "#results-list .lg-result-about-panel"),
    ...(theme.prefix === "lg" ? [check(theme, "web", "#tools-toggle", "#tools-panel", '[style*="display: none"]')] : []),
  ]));
  console.log("The bottom sheets close on one tap or a drag, slide both ways and leave the page below alone.");
} finally {
  await browser.close();
}
