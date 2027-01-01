import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The phone layout with invented extensions, to prove it needs nothing from
// this repository's own cards.
const theme = new URL("../themes/literallygoogle/", import.meta.url);
const read = (path) => readFile(new URL(path, theme), "utf8");
const [core, style, phone, script, search, header] = await Promise.all([
  loadCoreFixtureStyles(), read("style.css"), read("phone.css"), read("scripts/phone-layout.js"),
  read("scripts/search.js"), read("search-templates/header.html"),
]);

const slot = (id, body, title = "") => `<div class="results-slot-panel" data-slot="${id}">
  ${title ? `<h3 class="results-slot-panel-title">${title}</h3>` : ""}<div class="results-slot-panel-body">${body}</div></div>`;
const tabs = `<div class="results-tab active" data-type="web">Web</div><div class="results-tab" data-type="images">Images</div>
  <div class="results-tab" data-type="videos">Videos</div><div class="results-tab" data-type="news">News</div>
  <div class="tools-wrap" id="tools-bar"><button type="button" class="tools-toggle" id="tools-toggle">Filter</button></div>`;
const tall = '<div style="height:600px">Tall</div>';
const page = `<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width">
<style>${core.css}\n${style}\n${core.fontsCss}</style><style media="(max-width: 767px)">${phone}</style></head><body class="has-results" style="margin:0">
<div id="results-page" data-lg-search-type="web">
  <div id="results-meta">About 176 results (0.46 seconds)</div>
  <div id="slot-full-width-above-results"></div>
  <div id="results-layout"><div id="results-main">
    <div id="at-a-glance"><div class="glance-box"><div class="glance-snippet">Quick answer</div></div></div>
    <div id="slot-above-results">
      ${slot("someone-labelled", `<div data-compact-label="More of it"><p id="short" data-compact-only hidden>Short</p><p>Answer</p><div id="details" data-compact-more>${tall}</div></div>`)}
      ${slot("someone-tall", tall, "Release feed")}
      ${slot("someone-small", '<p id="small">One line</p>')}
      ${slot("someone-tool", `<input aria-label="Type"><div style="height:300px"></div>`)}
    </div>
    <div id="results-list"><div class="result-item" id="first">Result</div></div>
  </div><div id="sidebar-col"><div class="sticky"><div id="results-sidebar">
    <div class="sidebar-panel sidebar-accordion"><button type="button" class="sidebar-accordion-toggle"><span>Engine Performance</span><svg class="accordion-chevron"></svg></button>
      <div class="sidebar-accordion-body"><div class="engine-stat-row">Engine</div></div></div>
  </div></div></div></div>
</div></body></html>`;

// Waits until nothing on the page moves any more, however slow the machine is.
const settle = (tab) => tab.evaluate(async () => {
  const start = performance.now();
  let last = "";
  let same = 0;
  while (same < 6 && performance.now() - start < 10_000) {
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 20)));
    const now = [...document.querySelectorAll("body *")].map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return `${x} ${y} ${width} ${height}`;
    }).join();
    const moving = document.getAnimations().some((animation) => animation.playState === "running" && animation.effect.getComputedTiming().iterations !== Infinity);
    same = now === last && !moving ? same + 1 : 0;
    last = now;
  }
});

const browser = await launchBrowser();
try {
  const open = async (width, attrs = "") => {
    const tab = await browser.newPage({ viewport: { width, height: 764 }, hasTouch: true });
    const errors = [];
    tab.on("pageerror", (error) => errors.push(error.message));
    await tab.setContent(page.replace("<html ", `<html ${attrs} `));
    await tab.addScriptTag({ content: script });
    return { tab, errors };
  };
  // Letter spacing stands in for the wider or narrower fonts of other devices.
  const openTabs = async (width, more, spacing) => {
    const tab = await browser.newPage({ viewport: { width, height: 764 }, hasTouch: true });
    await tab.setContent(page.replace('<div id="results-meta">', `<div id="results-tabs" style="padding:0 16px;letter-spacing:${spacing}px">${tabs}</div>
      <div id="tools-panel" class="tools-panel" hidden></div><div id="results-meta">`));
    await tab.evaluate((html) => document.querySelector("#tools-bar").insertAdjacentHTML("beforebegin", html), more);
    await tab.addScriptTag({ content: search });
    await tab.addScriptTag({ content: script });
    await tab.waitForSelector(".lg-results-tabs__list > .results-tab");
    await settle(tab);
    return { tab };
  };
  const openGlance = async (body) => {
    const tab = await browser.newPage({ viewport: { width: 402, height: 764 }, hasTouch: true });
    const only = page.replace(/<div id="slot-above-results">[\s\S]*?<div id="results-list">/, '<div id="slot-above-results"></div><div id="results-list">');
    await tab.setContent(only.replace('<div class="glance-box"><div class="glance-snippet">Quick answer</div></div>', `<div class="glance-box">${body}</div>`));
    await tab.addScriptTag({ content: script });
    return tab;
  };
  const kinds = (tab) => tab.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-slot]")].map((node) => [node.dataset.slot, node.getAttribute("data-lg-kind")])));
  const height = (tab, selector) => tab.evaluate((query) => Math.round(document.querySelector(query).getBoundingClientRect().height), selector);

  const { tab, errors } = await open(402);
  assert.deepEqual(await kinds(tab), {
    "someone-labelled": "answer", "someone-tall": "row", "someone-small": "box", "someone-tool": "answer",
  });

  // A labelled card shows its short version and opens in place.
  const labelled = '[data-slot="someone-labelled"]';
  assert.equal(await tab.locator(`${labelled} .lg-row`).innerText(), "More of it");
  assert.ok(await tab.locator("#short").isVisible());
  assert.ok(!(await tab.locator("#details").isVisible()));
  await tab.locator(`${labelled} .lg-row`).click();
  assert.ok(await tab.locator("#details").isVisible());
  assert.equal(await tab.locator(`${labelled} .lg-row`).getAttribute("aria-expanded"), "true");

  // Any other tall box becomes a named row; a short one shows as it is.
  const other = '[data-slot="someone-tall"]';
  assert.match(await tab.locator(`${other} > .lg-row`).innerText(), /^Release feed/);
  assert.equal(await height(tab, other), 44);
  await tab.locator(`${other} > .lg-row`).click();
  await settle(tab);
  assert.ok((await height(tab, other)) > 600);
  await tab.locator(`${other} > .lg-row`).press("Enter");
  await settle(tab);
  assert.equal(await height(tab, other), 44);
  assert.ok(await tab.locator("#small").isVisible());

  // A pressed row lights up inside its card and Safari's own grey box stays away.
  // An extension's card may have no padding; there the page's margin is the limit.
  for (const row of await tab.locator(".lg-row:visible, [data-lg-kind=engines] > .sidebar-accordion-toggle:visible").all()) {
    await row.hover();
    await tab.mouse.down();
    await settle(tab);
    const look = await row.evaluate((node) => {
      const fill = getComputedStyle(node, "::before");
      const panel = node.closest("[data-lg-kind]");
      const [box, card] = [node, panel.dataset.lgKind === "answer" ? document.body : panel].map((el) => el.getBoundingClientRect());
      const side = (name) => parseFloat(fill[name]);
      return {
        name: node.innerText,
        color: fill.backgroundColor,
        own: getComputedStyle(node).webkitTapHighlightColor ?? "rgba(0, 0, 0, 0)",
        room: [box.top + side("top") - card.top, card.bottom - box.bottom + side("bottom"), box.left + side("left") - card.left, card.right - box.right + side("right")],
      };
    });
    await tab.mouse.move(1, 1);
    await tab.mouse.up();
    assert.notEqual(look.color, "rgba(0, 0, 0, 0)", `${look.name}: no pressed look`);
    assert.equal(look.own, "rgba(0, 0, 0, 0)", look.name);
    assert.ok(look.room.every((gap) => gap >= 4), `${look.name}: ${look.room}`);
  }

  // With an answer on the page the quick answer steps aside.
  assert.ok(!(await tab.locator("#at-a-glance .glance-box").isVisible()));
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

  // A card that arrives late gets the same treatment.
  await tab.evaluate(() => {
    document.getElementById("slot-above-results").insertAdjacentHTML("beforeend", '<div class="results-slot-panel" data-slot="someone-late"><div class="results-slot-panel-body"><h4>Late feed</h4><div style="height:500px"></div></div></div>');
  });
  await tab.waitForSelector('[data-slot="someone-late"] > .lg-row');

  // Turned sideways past 767px, nothing of it is left.
  await tab.setViewportSize({ width: 852, height: 402 });
  await tab.waitForFunction(() => !document.querySelector(".lg-row"));
  assert.equal(await tab.evaluate(() => document.querySelectorAll("[data-lg-kind], [data-compact-state], [data-lg-open], .lg-row-icon").length), 0);
  assert.ok(!(await tab.locator("#short").isVisible()));
  assert.ok(await tab.locator("#details").isVisible());
  assert.deepEqual(errors, []);

  // Tablets, computers and the Classic setting never change.
  for (const [width, attrs] of [[768, ""], [1280, ""], [402, 'data-phone-layout="classic"']]) {
    const { tab: plain } = await open(width, attrs);
    assert.equal(await plain.evaluate(() => document.querySelectorAll(".lg-row, [data-lg-kind], [data-compact-state], .lg-phone, .lg-compact").length), 0, `${width} ${attrs}`);
    assert.ok(!(await plain.locator("#short").isVisible()));
  }

  // The side column's loading placeholder is no card: it gets no button to read it with.
  const { tab: loading } = await open(402);
  await loading.evaluate(() => {
    document.querySelector("#results-sidebar").innerHTML = '<div class="skeleton-sidebar" aria-hidden="true"><div class="sidebar-panel skeleton-sidebar-panel degoog-panel" style="height:300px"></div></div>';
  });
  await settle(loading);
  assert.deepEqual(await loading.evaluate(() => [document.querySelectorAll("#results-sidebar .lg-row").length, document.querySelector(".skeleton-sidebar").getClientRects().length]), [0, 0]);
  await loading.close();

  // A card of the new extension system draws itself, sometimes a moment after the page did and
  // in the side column too. Each time it throws away whatever it didn't draw.
  const { tab: redrawn } = await open(402);
  for (const again of ["first", "whole", "inside"]) {
    await redrawn.evaluate((how) => {
      const side = document.querySelector("#results-sidebar");
      const card = '<div class="own-card" data-compact-label="More of it"><p>Answer</p><div data-compact-row></div><div data-compact-more>Details</div></div>';
      if (how === "first") side.insertAdjacentHTML("beforeend", `<div class="sidebar-panel sidebar-accordion open"><div class="sidebar-accordion-body">${card}</div></div>`);
      if (how === "whole") side.querySelector(".own-card").outerHTML = card;
      if (how === "inside") side.querySelector(".own-card .lg-row").remove();
    }, again);
    await settle(redrawn);
    assert.deepEqual(await redrawn.evaluate(() => {
      const card = document.querySelector(".own-card");
      return [card.getAttribute("data-compact-state"), card.querySelectorAll(".lg-row").length];
    }), ["closed", 1], `a side card drawn again: ${again}`);
  }
  await redrawn.close();

  // The tab row: nothing overlaps, scrolls or leaves the screen, whatever the
  // phone's width and however long the words are.
  const extra = (names) => names.map((name) => `<div class="results-tab" data-type="tab:engine:${name.toLowerCase()}">${name}</div>`).join("");
  const rows = [
    [430, ["File", "Music", "Science"]], [402, ["File", "Music", "Science"]], [360, ["File", "Music", "Science"]],
    [320, ["File", "Music", "Science"]], [402, ["Wissenschaftliches", "Nachrichtendienste"]], [360, []],
  ].flatMap((row) => [-0.4, 0, 0.5, 1].map((spacing) => [...row, spacing]));
  const checkRow = async ([width, names, spacing]) => {
    const { tab: row } = await openTabs(width, extra(names), spacing);
    const look = await row.evaluate(() => {
      const box = (node) => node.getBoundingClientRect();
      const rail = document.querySelector(".lg-results-tabs__scroll");
      const shown = [...document.querySelectorAll(".results-tab:not(.lg-tab-overflow), #lg-tabs-more:not([hidden])")].filter((node) => node.getClientRects().length);
      const filter = document.querySelector("#tools-toggle");
      return {
        ends: Math.max(...shown.map((node) => box(node).right)), starts: Math.min(...shown.map((node) => box(node).left)),
        filter: [box(filter).left, box(filter).right, box(filter).width, box(filter).height], over: rail.scrollWidth - rail.clientWidth,
        named: shown.length, folded: document.querySelectorAll(".lg-tab-overflow").length, more: !document.querySelector("#lg-tabs-more").hidden,
      };
    });
    const at = `tabs at ${width}px, ${names.join() || "no extra tabs"}, spacing ${spacing}: ${JSON.stringify(look)}`;
    assert.ok(look.over <= 0 && look.starts >= 16 && look.filter[1] <= width - 15, at);
    // The icon sits at the end of its 44px button.
    assert.ok(look.ends + 8 <= look.filter[1] - 20 && look.filter[2] >= 44 && look.filter[3] >= 43, at);
    assert.equal(look.more, look.folded > 0, at);
    assert.ok(look.named >= (spacing > 0 ? 2 : 3), at);
    await row.close();
  };
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (rows.length) await checkRow(rows.pop());
  }));

  // The filter button marks itself with a circle, not the browser's grey box. Its
  // sheet names both filters, and its rows are one group of the related searches' kind.
  for (const [width, dir] of [[402, "ltr"], [320, "rtl"]]) {
    const { tab: menu } = await openTabs(width, "", 0);
    const look = await menu.evaluate((direction) => {
      document.documentElement.dir = direction;
      const field = (name, value, open, options) => `<div class="tools-field"><button type="button" class="tools-field-toggle" aria-expanded="${open}"><span class="tools-field-label">${name}</span><span class="tools-field-value">${value}</span></button>
        <div class="tools-field-menu" style="display:${open ? "block" : "none"}">${options}</div></div>`;
      const panel = document.querySelector("#tools-panel");
      panel.className = "tools-panel lg-filters-dropdown lg-sheet";
      panel.hidden = false;
      panel.style.display = "flex";
      panel.innerHTML = field("Time", "Any time", true, '<button class="tools-option active">Any time</button><button class="tools-option">Hour</button>') + field("Language", "Any language", false, "");
      const button = document.querySelector("#tools-toggle");
      button.classList.add("is-open");
      for (const move of panel.getAnimations({ subtree: true })) move.finish();
      const box = (node) => node.getBoundingClientRect();
      const mark = getComputedStyle(button, "::before");
      const end = direction === "rtl" ? box(button).left + parseFloat(mark.left) : box(button).left + parseFloat(mark.left) + parseFloat(mark.width);
      return {
        rows: [...panel.querySelectorAll(".tools-field-toggle, .tools-option")].map((row) => [box(row).left - box(panel).left, box(panel).right - box(row).right, box(row).height, getComputedStyle(row).borderStartStartRadius, getComputedStyle(row).borderEndEndRadius]),
        steps: [...panel.querySelectorAll(".tools-field-toggle, .tools-option")].map((row, index, all) => index ? Math.round((box(row).top - box(all[index - 1]).bottom) * 10) / 10 : 2),
        colors: [getComputedStyle(panel).backgroundColor, ...new Set([...panel.querySelectorAll(".tools-field-toggle, .tools-option")].map((row) => getComputedStyle(row).backgroundColor))],
        mark: [mark.width, mark.height, mark.borderRadius, mark.backgroundColor], room: direction === "rtl" ? end : innerWidth - end,
        sheet: [box(panel).left, innerWidth - box(panel).right, innerHeight - box(panel).bottom],
        labels: [...panel.querySelectorAll(".tools-field-label")].map((label) => label.getClientRects().length),
        flash: [button, panel.querySelector(".tools-option")].map((node) => getComputedStyle(node).webkitTapHighlightColor ?? "none"),
      };
    }, dir);
    const at = `filter menu at ${width}px, ${dir}: ${JSON.stringify(look)}`;
    assert.equal(look.rows.length, 4, at);
    assert.ok(look.sheet.every((gap) => Math.abs(gap) < 0.5) && look.labels.join() === "1,1", at);
    for (const [start, end, height] of look.rows) assert.ok(Math.abs(start - 16) < 0.5 && Math.abs(end - 16) < 0.5 && height >= 44, at);
    assert.ok(look.rows[0][3] === "16px" && look.rows.at(-1)[4] === "16px" && look.rows.slice(1).every((row) => row[3] === "4px"), at);
    assert.ok(look.steps.every((step) => step === 2) && look.colors.length === 2 && look.colors[0] !== look.colors[1], at);
    assert.ok(look.mark[0] === "36px" && look.mark[1] === "36px" && look.mark[2] === "50%" && look.mark[3] !== "rgba(0, 0, 0, 0)" && look.room >= 0, at);
    assert.ok(look.flash.every((color) => color === "none" || color === "rgba(0, 0, 0, 0)"), at);
    await menu.close();
  }

  // The top is one row, with or without Apps Pocket's launcher, and typing
  // gives the bar the room of the buttons beside it.
  const launcher = '<div class="apps-pocket-wrapper"><button type="button" class="header-link apps-pocket-launcher" aria-label="Apps">A</button>$1</div>';
  for (const [width, apps, dir] of [[402, true, "ltr"], [402, false, "ltr"], [320, true, "ltr"], [375, true, "rtl"]]) {
    const top = await browser.newPage({ viewport: { width, height: 764 }, hasTouch: true });
    const row = header.replace(/\{\{[^}]*\}\}/g, "Label").replace(/(<a\s+href="\/settings"[\s\S]*?<\/a>)/, apps ? launcher : "$1");
    await top.setContent(page.replace("<html ", `<html dir="${dir}" `).replace('<div id="results-meta">', `<div id="results-header">${row}</div><div id="results-meta">`));
    await top.addScriptTag({ content: script });
    await top.fill("#results-search-input", "a search with quite a few words in it");
    await top.evaluate(() => document.activeElement.blur());
    await settle(top);
    const measure = () => top.evaluate(() => {
      const nodes = [".lg-logo-mark", "#results-search-bar", ".apps-pocket-launcher", "#nav-settings-results"].map((query) => document.querySelector(query)).filter(Boolean);
      const boxes = nodes.filter((node) => getComputedStyle(node).visibility !== "hidden").map((node) => node.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      return {
        seen: boxes.length, height: document.querySelector("#results-header").getBoundingClientRect().height,
        apart: boxes.slice(1).every((box, index) => box.left >= boxes[index].right - 0.5),
        middles: Math.max(...boxes.map((box) => box.top + box.height / 2)) - Math.min(...boxes.map((box) => box.top + box.height / 2)),
        ends: [boxes[0].left, innerWidth - boxes.at(-1).right], bar: document.querySelector("#results-search-bar").getBoundingClientRect().width,
        words: document.querySelector("#results-search-input").getBoundingClientRect().width, letters: document.querySelector(".logo-letter").getClientRects().length,
      };
    });
    const still = await measure();
    const at = `top at ${width}px ${dir}, ${apps ? "with" : "without"} apps: ${JSON.stringify(still)}`;
    assert.ok(still.apart && still.middles <= 1 && still.height <= 53 && still.letters === 0, at);
    assert.equal(still.seen, apps ? 4 : 3, at);
    assert.ok(still.ends.every((end) => end >= 0) && still.words >= (width < 360 ? 70 : 125), at);
    await top.focus("#results-search-input");
    await settle(top);
    const typing = await measure();
    assert.ok(typing.seen === 2 && typing.apart && typing.bar >= still.bar + 28 && typing.ends.every((end) => end >= 15), `typing: ${JSON.stringify(typing)}; ${at}`);

    // The open list: its icons stand under the bar's own, and it ends above
    // whatever a keyboard leaves of the screen.
    await top.evaluate(() => {
      document.querySelector("#search-bar-actions-results").insertAdjacentHTML("afterend", '<span class="degoog-search-image-pick-host"><button type="button" class="degoog-icon-btn degoog-search-image-pick"><svg width="20" height="20"></svg></button></span>');
      const list = document.querySelector("#ac-dropdown-results");
      list.style.cssText = "display:block;position:absolute;top:100%";
      list.innerHTML = '<div class="ac-item" style="height:40px;box-sizing:border-box"><span class="ac-item-icon"></span><span class="degoog-ac-text">words</span></div>'.repeat(10);
    });
    const list = () => top.evaluate(() => {
      const middle = (query) => { const box = document.querySelector(query).getBoundingClientRect(); return box.left + box.width / 2; };
      const bar = document.querySelector("#results-search-bar").getBoundingClientRect();
      const box = document.querySelector("#ac-dropdown-results").getBoundingClientRect();
      const tap = document.querySelector(".degoog-search-image-pick").getBoundingClientRect();
      return { icons: Math.abs(middle(".search-icon") - middle(".ac-item-icon")), tap: [tap.width, tap.height], height: box.height, bottom: box.bottom,
        camera: Math.min(bar.right - middle(".degoog-search-image-pick"), middle(".degoog-search-image-pick") - bar.left) };
    });
    const whole = await list();
    assert.ok(whole.icons <= 0.5 && Math.abs(whole.camera - 23.5) <= 1 && whole.tap[0] >= 40 && whole.tap[1] >= 40 && whole.height === 400, `list: ${JSON.stringify(whole)}; ${at}`);
    await top.setViewportSize({ width, height: 384 });
    await top.waitForFunction(() => document.querySelector("#ac-dropdown-results").getBoundingClientRect().height < 400);
    const cut = await list();
    assert.ok(cut.height === 320 && cut.bottom <= 376, `list above a keyboard: ${JSON.stringify(cut)}; ${at}`);
    await top.close();
  }

  // The placeholder is as tall as the answer that replaces it.
  const answer = await openGlance('<div class="skeleton-glance"><div class="skeleton-line skeleton-line--title"></div><div class="skeleton-line skeleton-line--snippet"></div><div class="skeleton-line skeleton-line--snippet"></div><div class="skeleton-line skeleton-line--snippet-short"></div></div>');
  const waiting = await height(answer, "#at-a-glance > *");
  const words = "A long answer that goes on for quite a few lines before it ends. ".repeat(6);
  await answer.evaluate((text) => {
    document.getElementById("at-a-glance").innerHTML = `<div class="results-slot-panel" data-slot="glance"><div class="results-slot-panel-body"><div class="glance-box"><div class="glance-snippet">${text}</div><a class="glance-link" href="https://example.com/">${text}</a></div></div></div>`;
  }, words);
  await answer.waitForSelector("#at-a-glance .lg-row");
  const closed = await height(answer, "#at-a-glance > *");
  assert.ok(Math.abs(closed - waiting) <= 4, `placeholder ${waiting}px, answer ${closed}px`);
  const [link, button] = await answer.evaluate(() => [".glance-link", "#at-a-glance .lg-row"].map((query) => {
    const box = document.querySelector(query).getBoundingClientRect();
    return { left: box.left, right: box.right, bottom: box.bottom };
  }));
  assert.ok(link.right <= button.left + 8, `the source runs under its button: ${link.right}, ${button.left}`);
  await answer.locator("#at-a-glance .lg-row").click();
  await settle(answer);
  assert.ok((await height(answer, "#at-a-glance > *")) > closed + 60);
  assert.equal(await answer.locator("#at-a-glance .lg-row").innerText(), "Show less");

  // Rows grow and shrink to their new height, turn round on a second tap, and
  // switch at once for people who asked for less motion. Core sizes some panels
  // by their flex basis and opens its own accordions.
  const openMoving = async (reducedMotion) => {
    const tab = await browser.newPage({ viewport: { width: 402, height: 764 }, hasTouch: true, reducedMotion });
    await tab.setContent(page.replace("</style>", ".results-slot-panel { flex: 1 1 100%; } .sidebar-accordion:not(.open) > .sidebar-accordion-body { display: none; }</style>"));
    await tab.addScriptTag({ content: script });
    await tab.evaluate(() => {
      const toggle = document.querySelector(".sidebar-accordion-toggle");
      toggle.addEventListener("click", () => toggle.parentElement.classList.toggle("open"));
    });
    return tab;
  };
  let moving = await openMoving("no-preference");
  const accordion = "#results-sidebar > .sidebar-accordion";
  // Heights halfway through each step, and once it is over.
  const tap = (panel, row, taps = 1) => moving.evaluate(async ([query, button, times]) => {
    const node = document.querySelector(query);
    const heightOf = () => Math.round(node.getBoundingClientRect().height);
    const heights = [heightOf()];
    for (let count = 0; count < times; count += 1) {
      node.querySelector(button).click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const move = node.getAnimations()[0];
      if (!move) break;
      move.pause();
      move.currentTime = move.effect.getTiming().duration / 2;
      heights.push(heightOf());
    }
    const move = node.getAnimations()[0];
    move?.finish();
    await move?.finished;
    await new Promise((done) => setTimeout(done, 50));
    return [...heights, heightOf()];
  }, [panel, row, taps]);
  const between = ([from, half, to], at) => assert.ok(half > Math.min(from, to) + 4 && half < Math.max(from, to) - 4, `${at}: ${from}, ${half}, ${to}`);
  for (const [panel, row] of [[other, ".lg-row"], [labelled, ".lg-row"], [accordion, ".sidebar-accordion-toggle"]]) {
    const opening = await tap(panel, row);
    between(opening, `${panel} opening`);
    const closing = await tap(panel, row);
    between(closing, `${panel} closing`);
    assert.equal(closing[2], opening[0], `${panel} closes to where it began`);
    const [start, , , end] = await tap(panel, row, 2);
    assert.equal(end, start, `${panel} after two taps`);
    assert.equal(await moving.evaluate(() => document.querySelectorAll("[data-lg-moving]").length), 0);
  }
  await moving.close();
  // An AI answer far taller than the screen: the row, "Read more" and "Show less"
  // all slide, and only over what the screen shows, or it would rush past.
  moving = await openMoving("no-preference");
  const answered = '[data-slot="long-ai"]';
  await moving.evaluate((html) => {
    document.querySelector("#at-a-glance").innerHTML = html;
    const [body, more, less] = ["body", "expand", "collapse"].map((part) => document.querySelector(`.glance-ai-${part}`));
    const cut = (short) => {
      body.classList.toggle("glance-ai-body--clamped", short);
      more.hidden = !short;
      less.hidden = short;
    };
    more.addEventListener("click", () => cut(false));
    less.addEventListener("click", () => cut(true));
  }, `<style>.glance-ai-body--clamped { max-height: 160px; overflow: hidden; }</style>${slot("long-ai", `<div class="glance-ai"><div class="glance-ai-title">AI Summary</div>
    <div class="glance-ai-body glance-ai-body--clamped"><div class="glance-snippet" style="height:2400px">Answer</div></div>
    <button class="glance-ai-expand">Read more</button><button class="glance-ai-collapse" hidden>Show less</button></div>`)}`);
  await moving.locator(`${answered} > .lg-row`).waitFor();
  between(await tap(answered, ".lg-row"), "an AI answer opening");
  for (const [button, at] of [[".glance-ai-expand", "Read more"], [".glance-ai-collapse", "Show less"], [".glance-ai-expand", "Read more again"], [".lg-row", "a long answer closing"], [".lg-row", "a long answer opening"]]) {
    const steps = await tap(answered, button);
    between(steps, at);
    assert.ok(Math.max(steps[0], steps[2]) > 2400 && steps[1] < 764 + 60, `${at} slides over the screen only: ${steps}`);
  }
  await moving.close();
  // Asked for from the start: WebKit tells an open page a frame late.
  moving = await openMoving("reduce");
  assert.equal((await tap(other, ".lg-row")).length, 2, "less motion: the row opens at once");
  await moving.close();

  // An AI answer's own "Show less" hangs half out of the bottom edge: clear of
  // the question box above it, and as far from the card's edge below it.
  const chat = await browser.newPage({ viewport: { width: 402, height: 764 }, hasTouch: true });
  await chat.setContent(page.replace('<div class="glance-box"><div class="glance-snippet">Quick answer</div></div>', `<style>
    .glance-ai { position: relative; padding: 16px; }
    .glance-ai:has(.glance-ai-collapse:not([hidden])) { margin-bottom: 16px; padding-bottom: 24px; }
    .glance-ai-collapse { position: absolute; left: 50%; bottom: 0; height: 26px; transform: translate(-50%, 50%); }</style>
    ${slot("someone-ai", `<div class="glance-ai"><div class="glance-ai-title">AI Summary</div><div class="glance-snippet">${words}</div>
      <textarea style="display:block;height:80px"></textarea><button class="glance-ai-collapse">Show less</button></div>`)}`));
  await chat.addScriptTag({ content: script });
  await chat.locator('[data-slot="someone-ai"] > .lg-row').click();
  await settle(chat);
  const [box, less, card] = await chat.evaluate(() => ["textarea", ".glance-ai-collapse", '[data-slot="someone-ai"]'].map((query) => {
    const { top, bottom } = document.querySelector(query).getBoundingClientRect();
    return { top, bottom };
  }));
  const room = [less.top - box.bottom, card.bottom - less.bottom];
  assert.ok(room.every((gap) => gap >= 10 && gap <= 18), `room around Show less: ${room}`);

  console.log("Phone layout: any extension's cards fold, open and restore; the top and the tabs fit.");
} finally {
  await browser.close();
}
