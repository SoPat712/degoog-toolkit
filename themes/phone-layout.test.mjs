import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { THEMES } from "../scripts/build-themes.mjs";

const theme = new URL("./literallygoogle/", import.meta.url);
const read = (path) => readFile(new URL(path, theme), "utf8");

test("the phone layout only loads its styles below 768px", async () => {
  const [html, script] = await Promise.all([read("search.html"), read("scripts/phone-layout.js")]);
  assert.match(html, /phone\.min\.css\?v=__APP_VERSION__" media="\(max-width: 767px\)"/);
  assert.match(script, /matchMedia\("\(max-width: 767px\)"\)/);
  // It reads what search.js set up, so it runs after it.
  const scripts = THEMES.literallygoogle["scripts/page.min.js"];
  assert.ok(scripts.indexOf("scripts/search.js") < scripts.indexOf("scripts/phone-layout.js"));
});

test("Classic is one setting away", async () => {
  const [settings, script] = await Promise.all([read("theme.json").then(JSON.parse), read("scripts/phone-layout.js")]);
  const field = settings.settingsSchema.find(({ key }) => key === "phoneLayout");
  assert.deepEqual(field.options, ["compact", "classic"]);
  assert.equal(field.default, "compact");
  assert.equal(settings.dataAttrsFromSettings.phoneLayout, "phone-layout");
  assert.match(script, /getAttribute\("data-phone-layout"\) !== "classic"/);
});

test("the phone layout holds Engine Performance through search.js's own names", async () => {
  const [search, phone] = await Promise.all([read("scripts/search.js"), read("scripts/phone-layout.js")]);
  for (const name of ["data-lg-sidebar-user-engine", "data-sidebar-panels-mobile", "data-lg-search-type"]) {
    assert.ok(search.includes(`"${name}"`), name);
    assert.ok(phone.includes(`"${name}"`), name);
  }
});

test("row words exist in every theme language and reach the page", async () => {
  const html = await read("search.html");
  for (const file of await readdir(new URL("locales/", theme))) {
    const strings = JSON.parse(await read(`locales/${file}`))["theme-literallygoogle"];
    for (const key of ["readAll", "showLess", "resultCount", "secondsShort"]) {
      assert.ok(strings[key], `${file}: ${key}`);
      assert.ok(html.includes(`theme-literallygoogle.${key} }}`), key);
    }
    assert.ok(strings.resultCount.includes("{count}"), file);
    assert.ok(strings.secondsShort.includes("{time}"), file);
  }
});

test("the phone layout stays small", async () => {
  assert.ok(gzipSync(await read("phone.css")).length <= 6_000);
  assert.ok(gzipSync(await read("scripts/phone-layout.js")).length <= 7_300);
});
