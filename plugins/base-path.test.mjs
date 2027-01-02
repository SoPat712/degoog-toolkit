import assert from "node:assert/strict";
import test from "node:test";
import { browserFiles, pluginFolders, serverFiles } from "../scripts/plugin-sources.mjs";

// degoog can be served under a sub-path (DEGOOG_BASE_URL), and it only rewrites
// addresses in page templates, not the ones plugins build themselves.
test("browser scripts put the instance's sub-path before degoog addresses", () => {
  for (const folder of pluginFolders) {
    for (const [path, code] of browserFiles(folder)) {
      const bare = code
        .split("\n")
        .filter((line) => /["'`]\/(?:api|search|plugins|settings)[/?"'`]/.test(line))
        .filter((line) => !/__DEGOOG_BASE_URL__|startsWith|includes\(|split\(/.test(line));
      assert.deepEqual(bare, [], path);
    }
  }
});

test("server-built links include the instance's sub-path", () => {
  for (const folder of pluginFolders) {
    for (const [path, code] of serverFiles(folder)) {
      const bare = code.match(/`(?:\/search\?q=|\$\{(?:pluginRouteBase|lyricsRoute)\}[/?])/g);
      assert.equal(bare, null, path);
    }
  }
});
