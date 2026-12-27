import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, THEMES } from "../scripts/build-themes.mjs";

const read = (theme, file) => readFile(new URL(`./${theme}/${file}`, import.meta.url), "utf8");

for (const [theme, outputs] of Object.entries(THEMES)) {
  test(`${theme}: the compact files match their sources`, async () => {
    for (const output of Object.keys(outputs)) {
      assert.ok(await read(theme, output) === await build(theme, output),
        `${theme}/${output} is out of date: run node scripts/build-themes.mjs`);
    }
  });

  test(`${theme}: pages load the compact files only`, async () => {
    const manifest = JSON.parse(await read(theme, "theme.json"));
    assert.equal(manifest.css, "style.min.css");
    const pages = (await Promise.all(["layout.html", "index.html", "search.html"].map((file) => read(theme, file)))).join("\n");
    const files = [...pages.matchAll(/__THEME_PATH__\/([\w./-]+\.(?:js|css))/g)].map(([, file]) => file);
    assert.ok(files.includes("scripts/page.min.js"));
    for (const file of files) assert.ok(outputs[file], `${theme} loads ${file}, which is not a compact file`);
  });
}
