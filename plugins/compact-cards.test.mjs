import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// The compact phone layout contract: themes/literallygoogle/design.md,
// "Phone layout (<768px)".
const pluginsDir = new URL("./", import.meta.url);
const LABEL = /data-compact-label="\{\{ t:plugin-([\w-]+)\.([\w{}]+) \}\}"/g;

async function markupOf(folder) {
  const files = await readdir(new URL(`${folder}/`, pluginsDir), { recursive: true });
  const own = files.filter((file) => /\.(?:html|js|mjs|ts)$/.test(file) && !file.endsWith(".test.mjs"));
  return (await Promise.all(own.map((file) => readFile(new URL(`${folder}/${file}`, pluginsDir), "utf8")))).join("\n");
}

const folders = (await readdir(pluginsDir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const markup = new Map(await Promise.all(folders.map(async (folder) => [folder, await markupOf(folder)])));

test("short parts stay hidden until a theme asks for them", () => {
  let seen = 0;
  for (const [folder, source] of markup) {
    for (const [tag] of source.matchAll(/<[a-z][^<>]*\sdata-compact-only\b[^<>]*>/g)) {
      seen += 1;
      assert.match(tag, /\shidden(?:[\s>=])/, `${folder}: ${tag}`);
    }
  }
  assert.ok(seen >= 10, `${seen} short parts`);
});

test("a card with details names the row that opens them, in every language", async () => {
  for (const [folder, source] of markup) {
    const labels = [...source.matchAll(LABEL)];
    if (/\sdata-compact-more[\s>"]/.test(source)) assert.ok(source.includes("data-compact-label"), folder);
    for (const [, name, key] of labels) {
      if (key.includes("{")) continue;
      for (const file of await readdir(new URL(`${name}/locales/`, pluginsDir))) {
        const strings = JSON.parse(await readFile(new URL(`${name}/locales/${file}`, pluginsDir), "utf8"));
        assert.ok(strings[`plugin-${name}`]?.[key]?.trim(), `${name}/${file}: ${key}`);
      }
    }
  }
});

test("tools are marked as answers, so a phone shows them whole", () => {
  for (const folder of ["calculator", "metronome", "minesweeper", "snake", "solitaire", "speedtest", "stopwatch", "tic-tac-toe", "time", "tip-calculator", "undecideds"]) {
    assert.match(markup.get(folder), /data-compact="answer"/, folder);
  }
});

test("a translation has a short version; an empty translator shows whole", async () => {
  const { slot } = await import("./translate-slot/index.js");
  const template = await readFile(new URL("translate-slot/template.html", pluginsDir), "utf8");
  await slot.init({
    template,
    fetch: async () => Response.json([[["Hola", "hello", null, null, 10]], null, "en"]),
  });
  slot.configure({});
  const { html } = await slot.execute("translate hello to spanish", {});
  assert.match(html, /<div class="trc-card" data-compact-label=/);
  assert.match(html, /<strong class="trc-short-output">Hola<\/strong>/);
  assert.doesNotMatch(html, /\{\{compact_attribute\}\}/);
});

test("the periodic table shows the table, or the element that was asked for", async () => {
  const { slot } = await import("./periodic-table/index.js");
  await slot.init({ template: await readFile(new URL("periodic-table/template.html", pluginsDir), "utf8") });
  const table = (await slot.execute("periodic table", {})).html;
  const gold = (await slot.execute("gold element", {})).html;
  assert.match(table, /periodic-table\.compactMore \}\}/);
  assert.match(table, /data-default-element=""/);
  assert.match(gold, /periodic-table\.compactElement \}\}/);
  assert.match(gold, /data-default-element="[^"]+"/);
});
