import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ELEMENTS, findElement } from "./elements.client.js";
import { slot } from "./index.js";
import { elementIn } from "./which-element.ts";

const read = (file) => readFile(new URL(file, import.meta.url), "utf8");
const STYLES = ["style.css", "index.css"];

test("HTML tag names and ambiguous bare symbols do not open the table", () => {
  for (const query of ["li element", "br element", "LI element", "b element", "p element", "th element", "u element", "Es", "es", "He", "In", "C"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  for (const query of ["Li element", "Br element", "element gold", "iron element", "oxygen", "neon", "Fe", "atomic number 1"]) {
    assert.equal(slot.trigger(query), true, query);
  }
});

test("both spellings of element 13 open on it", async () => {
  await slot.init({ template: "[{{default_element}}]" });
  for (const query of ["aluminum", "aluminium", "atomic number of aluminum", "aluminum element", "ptable aluminum", "chemical symbol for aluminum"]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal((await slot.execute(query, {})).html, "[aluminium]", query);
  }
});

test("the card knows every element that a search can name", () => {
  for (const element of ELEMENTS) {
    for (const query of [`element ${element.name}`, `atomic mass of ${element.symbol}`, `atomic number ${element.number}`]) {
      assert.equal(findElement(elementIn(query)), element, query);
    }
  }
  assert.equal(findElement(elementIn("periodic table")), undefined);
});

test("things named after the periodic table are not the table", () => {
  for (const query of [
    "periodic table song", "periodic table blanket", "periodic table shower curtain", "periodic table mug",
    "periodic table t shirt", "periodic table jokes", "periodic table of rock", "periodic table of videos",
  ]) {
    assert.equal(slot.trigger(query), false, query);
  }
  for (const query of [
    "periodic table", "periodic table of elements", "periodic table of the elements", "periodic table of chemical elements",
    "interactive periodic table", "periodic table with charges", "printable periodic table", "elements table",
    "how many elements are in the periodic table",
  ]) {
    assert.equal(slot.trigger(query), true, query);
  }
});

test("questions about a property the card shows open the table", async () => {
  for (const query of ["atomic mass of carbon", "Atomic mass of Carbon?", "melting point of iron", "boiling point of Hg", "carbon atomic mass", "electron configuration of oxygen", "atomic weight for sodium"]) {
    assert.equal(slot.trigger(query), true, query);
  }
  for (const query of ["melting point of chocolate", "boiling point of water", "atomic mass of in", "atomic number of 6", "lead singer", "iron man"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  slot.init({ template: '<div data-default-element="{{default_element}}"></div>' });
  const { html } = await slot.execute("atomic mass of carbon", {});
  assert.match(html, /data-default-element="carbon"/);
  // The styles of the short version on a phone read it in both versions.
  assert.match(await read("card.client.jsx"), /data-default-element=\{asked\}/);
});

test("narrow cells drop element names and the phone sheet uses plain rows", async () => {
  const [template, ...styles] = await Promise.all(["template.html", ...STYLES].map(read));
  for (const css of styles) {
    assert.match(css, /@container pt-table \(max-width: 1220px\) \{\s*\.pt-element-name \{\s*display: none;/);
    assert.match(css, /\.pt-placeholder-cell \.pt-element-sym \{[^}]*white-space: nowrap/);
  }
  assert.doesNotMatch(template, /class="pt-info-label">[^<]*:<\/span>/);
});

test("element categories and states use plugin-prefixed classes", async () => {
  const [script, ...styles] = await Promise.all(["card.js", ...STYLES].map(read));
  const generic = /^\s*\.(?:state-[a-z]+|alkali-metal|alkaline-earth-metal|transition-metal|lanthanide|actinide|post-transition-metal|metalloid|reactive-nonmetal|noble-gas|unknown)\b/m;
  for (const css of styles) {
    assert.doesNotMatch(css, generic);
    assert.match(css, /^\.pt-cat-unknown \{/m);
    assert.match(css, /^\.pt-state-gas \{/m);
  }
  assert.match(script, /`pt-element pt-cat-\$\{el\.cat\}`/);
  assert.match(script, /pt-state-indicator pt-state-\$\{/);
  assert.doesNotMatch(script, /"state-indicator|`state-indicator/);
});

test("only the grid scrolls and a faded edge marks hidden columns", async () => {
  const [template, script, ...styles] = await Promise.all(["template.html", "card.js", ...STYLES].map(read));
  const scroller = template.indexOf("data-pt-scroller");
  assert.ok(template.indexOf("data-pt-detail-display") < scroller, "detail panel sits outside the scroller");
  assert.ok(scroller < template.indexOf("data-pt-grid"), "grid sits inside the scroller");
  for (const css of styles) {
    assert.match(css, /\.pt-table-container\.pt-more-right \{[^}]*mask-image/);
    assert.match(css, /\.pt-table-container\.pt-more-left \{[^}]*mask-image/);
  }
  assert.match(script, /classList\.toggle\("pt-more-right"/);
  assert.match(script, /scrollerObserver\?\.disconnect\(\)/);
});

test("temperature presets and orbital letters stay legible", async () => {
  for (const css of await Promise.all(STYLES.map(read))) {
    assert.match(css, /\.pt-preset-btn \{[^}]*white-space: nowrap/);
    for (const block of ["s", "p", "d", "f"]) {
      assert.match(css, new RegExp(`\\.subshell-${block} \\{ color: color-mix\\(in srgb, var\\(--pt-[a-z]+\\) 45%, var\\(--text-primary\\)\\); \\}`));
    }
  }
});
