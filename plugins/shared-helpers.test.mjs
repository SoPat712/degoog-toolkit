import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

// Store plugins install one by one, so a helper that several of them use is copied into each. search-phrases.js has its
// own test for this.
for (const file of ["nominative.mjs", "place-names.js", "search-wording.js", "typed-numbers.js"]) {
  test(`every copy of ${file} is the same`, () => {
    const copies = readdirSync(new URL("./", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap(({ name }) => {
      try {
        return [[name, readFileSync(new URL(`./${name}/${file}`, import.meta.url), "utf8")]];
      } catch {
        return [];
      }
    });
    for (const [name, text] of copies) assert.equal(text, copies[0][1], `${name}/${file} differs from ${copies[0][0]}/${file}`);
  });
}
