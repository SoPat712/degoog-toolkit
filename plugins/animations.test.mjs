import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// Properties the graphics chip animates alone. Anything else makes the browser
// style, lay out or draw the page again on every frame, for as long as the card
// is there.
const FREE = new Set(["transform", "opacity", "scale", "rotate", "translate", "animation-timing-function"]);
const ROOTS = ["../plugins/", "../themes/"].map((path) => new URL(path, import.meta.url));

test("animations that never end only move, scale or fade", async () => {
  let endless = 0;
  for (const root of ROOTS) {
    for (const entry of await readdir(root, { recursive: true })) {
      if (!entry.endsWith(".css")) continue;
      const css = (await readFile(new URL(entry, root), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
      const frames = new Map(
        [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map(([, name, body]) => [
          name,
          [...body.matchAll(/[{;]\s*([\w-]+)\s*:/g)].map(([, property]) => property),
        ]),
      );
      for (const [, value] of css.matchAll(/animation\s*:([^;}]*\binfinite\b[^;}]*)/g)) {
        for (const name of value.split(/[\s,]+/).filter((word) => frames.has(word))) {
          endless += 1;
          assert.deepEqual(frames.get(name).filter((property) => !FREE.has(property)), [], `${entry}: ${name}`);
        }
      }
    }
  }
  assert.ok(endless >= 10, "the pattern above no longer finds the animations");
});
