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
      // degoog 1.3.0 leaves the sub-path out of ctx.apiBase and ctx.routeUrl(), the next one doesn't.
      assert.doesNotMatch(code, /\$\{basePath\(\)\}\$\{/, `${path}: an address from degoog may have the sub-path already`);
    }
  }
});

test("an address from degoog gets the sub-path once, whichever degoog gave it", async (context) => {
  context.after(() => { delete process.env.DEGOOG_BASE_URL; });
  const { withBasePath: inDashboard } = await import("./engine-quality-dashboard/auth.ts");
  const { withBasePath: inSpellCheck } = await import("./spell-check/speller.ts");
  for (const withBasePath of [inDashboard, inSpellCheck]) {
    for (const base of ["", "/find", "/api", "https://example.test/find/"]) {
      process.env.DEGOOG_BASE_URL = base;
      const path = base.startsWith("http") ? "/find" : base;
      const whole = `${path}/api/plugin/example/skip`;
      for (const given of ["/api/plugin/example/skip", whole]) assert.equal(withBasePath(given), whole, `${base || "no sub-path"}, ${given}`);
    }
  }
});
