import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { serverSource } from "../scripts/plugin-sources.mjs";

const pluginsDir = path.resolve("plugins");
const readPlugin = (folder, file = "script.js") =>
  readFile(path.join(pluginsDir, folder, file), "utf8");
// Heavy plugins keep their runtime in card.js behind a small script.js loader.
const readRuntime = (folder) =>
  readPlugin(folder, "card.js").catch((error) => {
    if (error?.code !== "ENOENT") throw error;
    return readPlugin(folder);
  });

test("widget runtimes avoid work before their cards exist", async () => {
  const [calculator, color] = await Promise.all([
    readRuntime("calculator"),
    readRuntime("color-translator"),
  ]);

  const calculatorInit = calculator.slice(
    calculator.indexOf("function initAll()"),
    calculator.indexOf("function handleZoom"),
  );
  assert.match(calculatorInit, /querySelectorAll\(ROOT_SELECTOR\)/);
  assert.match(calculatorInit, /if \(roots\.length === 0\) return/);
  assert.ok(
    calculatorInit.indexOf("roots.length") <
      calculatorInit.indexOf("ensureRuntime()"),
  );

  const colorBoot = color.slice(
    color.indexOf("function boot()"),
    color.indexOf("if (document.readyState"),
  );
  assert.match(colorBoot, /querySelector\("\[data-color-translator-card\]"\)/);
  assert.match(colorBoot, /initAndLoadNames\(\)/);
  assert.match(color, /function initAndLoadNames\(\) \{\s*init\(\);\s*ensureHexToName\(\)\.then/);
});

test("streamed cards initialize from added nodes instead of rescanning the page", async () => {
  for (const folder of ["currency-slot", "unit-slot", "weather-slot", "stocks"]) {
    const source = await readRuntime(folder);
    assert.match(source, /record\.addedNodes\.forEach\(scan\)/, folder);
    assert.doesNotMatch(source, /new MutationObserver\(scan\)/, folder);
  }

  const weather = await readRuntime("weather-slot");
  const stocks = await readRuntime("stocks");
  assert.match(weather, /record\.removedNodes\.forEach\(cleanup\)/);
  assert.match(weather, /resizeObserver\.disconnect\(\)/);
  assert.match(weather, /if \(card\._wxsInit\) \{\s*bindWeatherResize\(card\)/);
  assert.match(stocks, /record\.removedNodes\.forEach\(cleanup\)/);
  assert.match(stocks, /_stocksLiveCleanup\?\.\(\)/);
  assert.match(stocks, /function initOrRebindCard/);
  assert.match(stocks, /setupLiveUpdates\(card, symbol\)/);
});

test("remaining interactive cards avoid full-page mutation rescans", async () => {
  for (const folder of ["translate-slot", "until"]) {
    const source = await readRuntime(folder);
    assert.match(source, /record\.addedNodes\.forEach/, folder);
    assert.match(source, /scan\(node\)/, folder);
    assert.doesNotMatch(source, /new MutationObserver\(init\)/, folder);
  }

  for (const folder of [
    "metronome",
    "minesweeper",
    "snake",
    "tic-tac-toe",
    "tip-calculator",
    "stopwatch",
  ]) {
    const source = await readRuntime(folder);
    const lifecycle = source.slice(
      source.indexOf("function checkWidget()"),
      source.indexOf("new MutationObserver", source.indexOf("function checkWidget()")),
    );
    assert.match(lifecycle, /isConnected\) return/, folder);
  }
});

test("weather omits unused hourly series from upstream and rendered payloads", async () => {
  const source = serverSource("weather-slot");
  for (const start of ["const hourlyVars", "const dailyVars", "const hourly24"]) assert.ok(source.includes(start), start);
  const hourlyVars = source.slice(
    source.indexOf("const hourlyVars"),
    source.indexOf("const dailyVars"),
  );
  const hourlyPayload = source.slice(
    source.indexOf("const hourly24"),
    source.indexOf("return {", source.indexOf("const hourly24")),
  );

  assert.doesNotMatch(hourlyVars, /"precipitation",/);
  // The short version's icons are drawn on the server, so these stay there.
  assert.doesNotMatch(hourlyPayload, /weather_code|is_day/);
  assert.doesNotMatch(
    hourlyPayload,
    /\b(?:time|precipAmt|clouds|code|icon):\s*\[\]/,
  );
  assert.match(source, /cloudsMid:/);
});

test("stock cards hydrate their initial chart and tear down removed cards", async () => {
  const server = serverSource("stocks");
  const [client, template] = await Promise.all([
    readRuntime("stocks"),
    readPlugin("stocks", "template.html"),
  ]);

  assert.match(server, /const \[snapshot, response\] = await Promise\.all/);
  assert.match(server, /initial_chart:/);
  assert.match(template, /data-initial-chart="\{\{initial_chart\}\}"/);
  assert.match(client, /JSON\.parse\(chart\.dataset\.initialChart/);
  assert.match(client, /chartCache\.set\(chartKey\(symbol, "1d"\)/);
});

test("Places pans existing map layers instead of rebuilding tiles per pointer move", async () => {
  const source = await readRuntime("osm-slot");
  const mouseMove = source.slice(
    source.indexOf("function onMouseMove"),
    source.indexOf("function onMouseUp"),
  );
  const touchMove = source.slice(
    source.indexOf("function onTouchMove"),
    source.indexOf("function onTouchEnd"),
  );

  assert.match(source, /function _applyDragTransform/);
  assert.match(source, /translate3d\(/);
  assert.match(mouseMove, /updateDrag\(/);
  assert.match(touchMove, /updateDrag\(/);
  assert.doesNotMatch(mouseMove, /_renderTiles\(/);
  assert.doesNotMatch(touchMove, /_renderTiles\(/);
  assert.match(source, /state\.offsetX \/ dragScale/);
});

test("Sports shares standings work and overlaps independent ESPN requests", async () => {
  const source = serverSource("sports-slot");
  const handler = source.slice(
    source.indexOf("async function handleEspnQuery"),
    source.indexOf("async function executeSportsQuery"),
  );

  assert.equal(
    handler.match(/fetchEspnStandings\(sport, league\)/g)?.length,
    1,
  );
  assert.match(handler, /const standingsPromise = fetchEspnStandings/);
  assert.ok(
    [...handler.matchAll(/await Promise\.all\(/g)].length >= 2,
    "matchup and league enrichment should overlap standings",
  );
});

test("Minesweeper contains localized footer actions in narrow cards", async () => {
  const css = await readPlugin("minesweeper", "style.css");
  assert.match(css, /\.ms-card\s*\{[^}]*container-type:\s*inline-size/s);
  assert.match(css, /@container \(max-width:\s*340px\)/);
  assert.match(css, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /data-ms-action="reset"[^}]*grid-column:\s*1 \/ -1/s);
});

test("always-loaded plugin scripts stay within a compressed transfer budget", async () => {
  let scriptTotal = 0;
  let scriptLargest = 0;
  let styleTotal = 0;
  let styleLargest = 0;
  for (const entry of await readdir(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const bytes = await readFile(path.join(pluginsDir, entry.name, "script.js"));
      const compressed = gzipSync(bytes).length;
      scriptTotal += compressed;
      scriptLargest = Math.max(scriptLargest, compressed);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    try {
      const bytes = await readFile(path.join(pluginsDir, entry.name, "style.css"));
      const compressed = gzipSync(bytes).length;
      styleTotal += compressed;
      styleLargest = Math.max(styleLargest, compressed);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  assert.ok(
    scriptTotal <= 175_000,
    `plugin scripts gzip to ${scriptTotal} bytes`,
  );
  assert.ok(
    scriptLargest <= 18_000,
    `largest plugin script gzips to ${scriptLargest} bytes`,
  );
  assert.ok(
    styleTotal <= 106_000,
    `plugin styles gzip to ${styleTotal} bytes`,
  );
  assert.ok(
    styleLargest <= 15_000,
    `largest plugin style gzips to ${styleLargest} bytes`,
  );
});

const loaders = [];
for (const { name } of (await readdir(pluginsDir, { withFileTypes: true })).filter((entry) => entry.isDirectory())) {
  const source = await readPlugin(name).catch(() => "");
  if (source.includes("function makeWatcher()")) loaders.push({ name, source });
}

test("every card loader has the same shared watcher", () => {
  assert.ok(loaders.length >= 25);
  const shared = ({ source }) => source.slice(source.indexOf("  var attempts = 0;")).replace(/warn\("\[[^\]]+\]/, "warn(\"[name]");
  for (const loader of loaders) assert.equal(shared(loader), shared(loaders[0]), loader.name);
});

test("all loaders share one watcher, which skips results and loads only the card that came", () => {
  const imports = [];
  const observers = [];
  let looks = 0;
  const context = vm.createContext({
    console,
    document: { documentElement: {}, querySelector: () => null },
    MutationObserver: class {
      constructor(callback) { this.notify = callback; observers.push(this); }
      observe() { this.on = true; }
      disconnect() { this.on = false; }
    },
  });
  for (const { name, source } of loaders) {
    context[`load_${name.replaceAll("-", "_")}`] = (url) => { imports.push(`${name} ${url}`); return Promise.resolve({}); };
    vm.runInContext(source.replace("import(url)", `load_${name.replaceAll("-", "_")}(url)`), context);
  }
  assert.equal(observers.length, 1);

  const node = (own) => ({
    nodeType: 1,
    matches: (selector) => selector.split(",").some((part) => part.trim() === own),
    querySelector: () => { looks++; return null; },
  });
  observers[0].notify([{ addedNodes: [node(".result-item"), node(".image-card"), { nodeType: 3 }] }]);
  assert.equal(looks, 0, "results are not looked through");
  assert.deepEqual(imports, []);

  observers[0].notify([{ addedNodes: [node(".tmdb-result")] }, { addedNodes: [node(".tmdb-result")] }]);
  assert.deepEqual(imports, ["tmdb ./card.js"]);
  observers[0].notify([{ addedNodes: [node(".tmdb-result"), node("[data-snake-widget]")] }]);
  assert.deepEqual(imports, ["tmdb ./card.js", "snake ./card.js"]);
  assert.equal(observers[0].on, true, "the others are still waiting");
});
