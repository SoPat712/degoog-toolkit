import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The phone layout with invented extensions, to prove it needs nothing from
// this repository's own cards.
const theme = new URL("../themes/literallygoogle/", import.meta.url);
const read = (path) => readFile(new URL(path, theme), "utf8");
const [core, style, phone, script] = await Promise.all([
  loadCoreFixtureStyles(), read("style.css"), read("phone.css"), read("scripts/phone-layout.js"),
]);

const slot = (id, body, title = "") => `<div class="results-slot-panel" data-slot="${id}">
  ${title ? `<h3 class="results-slot-panel-title">${title}</h3>` : ""}<div class="results-slot-panel-body">${body}</div></div>`;
const tall = '<div style="height:600px">Tall</div>';
const page = `<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width">
<style>${core}\n${style}</style><style media="(max-width: 767px)">${phone}</style></head><body class="has-results">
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
  assert.equal(await height(tab, other), 48);
  await tab.locator(`${other} > .lg-row`).click();
  assert.ok((await height(tab, other)) > 600);
  await tab.locator(`${other} > .lg-row`).press("Enter");
  assert.equal(await height(tab, other), 48);
  assert.ok(await tab.locator("#small").isVisible());

  // A pressed row lights up inside its card and Safari's own grey box stays away.
  // An extension's card may have no padding; there the page's margin is the limit.
  for (const row of await tab.locator(".lg-row:visible, [data-lg-kind=engines] > .sidebar-accordion-toggle:visible").all()) {
    await row.hover();
    await tab.mouse.down();
    await tab.waitForTimeout(200);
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
  console.log("Phone layout: any extension's cards fold, open and restore.");
} finally {
  await browser.close();
}
