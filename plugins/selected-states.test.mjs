import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// A selected button's label sits on a tint of the theme's accent. The accent
// itself is too faint there in several themes, so every card mixes its label
// color the same way. scripts/check-cards-devices-browser.mjs measures the cards
// that need no outside service; this covers every stylesheet.
const LABEL = "oklch(from color-mix(in oklab, var(--primary) 34%, var(--text-primary)) calc(l * 0.85 + 0.11) calc(c * 2.4) h)";
const SELECTED = /\[aria-(?:pressed|selected)="true"\]|[.-](?:is-)?(?:active|selected)(?![\w-])/;

const plugins = new URL("./", import.meta.url);
const folders = (await readdir(plugins, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

test("selected buttons never use the plain accent for their label", async () => {
  let shared = 0;
  for (const folder of folders) {
    const css = await readFile(new URL(`${folder}/style.css`, plugins), "utf8").catch(() => "");
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g);
    for (const [, selector, body] of rules) {
      if (!SELECTED.test(selector)) continue;
      assert.doesNotMatch(body, /(?:^|[;\s])color:\s*var\(--(?:primary|calc-accent)\b/, `${folder}: ${selector.trim()}`);
    }
    for (const [, value] of css.matchAll(/--[a-z]+-selected:\s*([^;]+);/g)) {
      assert.equal(value, LABEL, `${folder}: selected label color`);
      shared += 1;
    }
  }
  assert.ok(shared >= 16, `${shared} cards share the label color`);
});
