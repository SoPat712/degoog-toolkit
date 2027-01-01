import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

// Store plugins install one by one, so a helper that several of them use is copied into each. search-phrases.ts has its
// own test for this.
for (const file of ["nominative.ts", "place-names.ts", "search-wording.ts", "typed-numbers.ts"]) {
  test(`every copy of ${file} is the same`, () => {
    const copies = readdirSync(new URL("./", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap(({ name }) => {
      try {
        return [[name, readFileSync(new URL(`./${name}/${file}`, import.meta.url), "utf8")]];
      } catch {
        return [];
      }
    });
    assert.ok(copies.length > 1);
    for (const [name, text] of copies) assert.equal(text, copies[0][1], `${name}/${file} differs from ${copies[0][0]}/${file}`);
  });
}
