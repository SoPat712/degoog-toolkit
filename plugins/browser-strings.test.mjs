import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// degoog files a plugin's strings under its installed ID, so asking for them by
// the plugin's own name (`window.scopedT("plugin-<name>")`) finds nothing and the
// card stays in English. Plugin scripts get the right strings as `t`, with the
// name in the key: t("plugin-<name>.<key>").
const root = new URL("../", import.meta.url);

async function scripts(folder) {
  const names = await readdir(new URL(`${folder}/`, root), { recursive: true });
  return names
    .filter((name) => /\.m?js$/.test(name) && !/\.test\.mjs$|(^|\/)node_modules\//.test(name))
    .map((name) => `${folder}/${name}`);
}

for (const folder of ["plugins", "themes"]) {
  test(`${folder} never look up a plugin's strings by its own name`, async () => {
    const files = await scripts(folder);
    assert.ok(files.length > 0);
    for (const file of files) {
      const source = await readFile(new URL(file, root), "utf8");
      assert.doesNotMatch(source, /\bscopedT\b/, `${file}: use degoog's t("plugin-<name>.<key>") instead`);
    }
  });
}

test("browser scripts ask for strings by names the plugin has", async () => {
  for (const file of await scripts("plugins")) {
    const source = await readFile(new URL(file, root), "utf8");
    if (!source.includes("pluginText")) continue;
    const plugin = `plugin-${file.split("/")[1]}`;
    const names = [...source.matchAll(/`(plugin-[\w-]+)\.\$\{/g)].map((match) => match[1]);
    assert.ok(names.length > 0, `${file}: no string lookups found`);
    assert.deepEqual([...new Set(names)], [plugin], file);
    const catalog = JSON.parse(await readFile(new URL(`plugins/${file.split("/")[1]}/locales/en.json`, root), "utf8"));
    assert.ok(catalog[plugin], `${file}: ${plugin} is not in the locale files`);
  }
});
