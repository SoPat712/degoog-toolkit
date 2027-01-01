import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const PLUGINS = new URL("./", import.meta.url);
const read = (path) => readFileSync(new URL(path, PLUGINS), "utf8");
const folders = readdirSync(PLUGINS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

// degoog can be served under a sub-path (DEGOOG_BASE_URL), and it only rewrites
// addresses in page templates, not the ones plugins build themselves.
test("browser scripts put the instance's sub-path before degoog addresses", () => {
  for (const folder of folders) {
    for (const file of ["script.js", "card.js"]) {
      const path = `${folder}/${file}`;
      if (!existsSync(new URL(path, PLUGINS))) continue;
      const bare = read(path)
        .split("\n")
        .filter((line) => /["'`]\/(?:api|search|plugins|settings)[/?"'`]/.test(line))
        .filter((line) => !/__DEGOOG_BASE_URL__|startsWith|includes\(|split\(/.test(line));
      assert.deepEqual(bare, [], path);
    }
  }
});

test("server-built links include the instance's sub-path", () => {
  for (const folder of folders) {
    const path = `${folder}/deprecated/index.ts`;
    const bare = read(path).match(/`(?:\/search\?q=|\$\{(?:pluginRouteBase|lyricsRoute)\}[/?])/g);
    assert.equal(bare, null, path);
  }
});
