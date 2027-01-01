import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { load } from "cheerio";
import { mapTiles } from "./map-tiles.ts";
import { slot } from "./index.js";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");
const client = await read("card.js");
// The new version's map, as one script.
const newClient = (await Promise.all(["mercator", "map-links", "map"].map((name) => read(`${name}.client.js`)))).join("\n")
  .replace(/^import .*$/gm, "").replace(/^export (?:default )?/gm, "");
const words = JSON.parse(await read("locales/en.json"))["plugin-osm-slot"];

/** The same test for the old version's map and for the new one's. */
function inBoth(name, run) {
  for (const isNew of [false, true]) test(`${isNew ? "new" : "old"} version: ${name}`, () => run((options) => page({ ...options, isNew })));
}
const HERE = { lat: 41.95123, lon: 12.55987 };

async function renderedMap(settings = {}) {
  await slot.init({
    fetch: async () => Response.json({ items: [{
      id: "example", title: "Example Coffee", position: { lat: 41.9, lng: 12.5 },
      distance: 100, address: { label: "Example Street" }, categories: [{ name: "Coffee shop" }],
    }] }),
    readFile: (name) => readFile(new URL(name, import.meta.url), "utf8"),
  });
  slot.configure({ hereApiKey: "test", defaultLat: "41.9", defaultLon: "12.5", useOsmGeocoder: false, useBrowserGeolocation: false, ...settings });
  return load((await slot.execute("coffee near me", {})).html);
}

const element = (more = {}) => {
  const attributes = {}, classes = new Set();
  return {
    style: {}, dataset: {}, attributes, classes, textContent: "", innerHTML: "",
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute: (name, value) => { attributes[name] = value; },
    removeAttribute: (name) => { delete attributes[name]; },
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    ...more,
  };
};

// A page with one map. Geolocation answers when a test calls allow() or refuse().
function page({ isNew, theme = null, settings = {}, stored = {}, storage, hasSwitch = true, window: more = {}, navigator } = {}) {
  const frames = [], timers = [], asked = [], sent = [];
  const root = element({ getAttribute: () => theme });
  const layer = element(), pins = element(), status = element(), button = element(), mapSwitch = element();
  const link = element({ dataset: { mapExt: "google" }, href: "" });
  const tiles = mapTiles(settings);
  const panel = element({ querySelector: (selector) => (selector.includes('"google"') ? link : null) });
  const map = element({
    isConnected: true, clientWidth: 512, clientHeight: 280,
    dataset: { tileTemplate: tiles.light, darkTileTemplate: tiles.dark, filterDark: String(tiles.filterDark), baseMapDark: String(tiles.baseDark), mapAppearance: settings.mapAppearance || "auto", lat: "41.9", lon: "12.5", zoom: "13", placesPoints: '[{"index":0,"lat":41.9,"lon":12.5,"name":"Example Coffee"}]' },
    closest: (selector) => (selector === "[data-map-panel]" ? panel : null),
    querySelector: (selector) => ({ ".places-tile-layer": layer, ".places-pin-layer": pins, "[data-map-status]": status, "[data-map-switch]": hasSwitch ? mapSwitch : null })[selector] || null,
  });
  let ready = false;
  const context = {
    window: {
      matchMedia: (query) => ({ matches: query.includes("reduced-motion"), addEventListener() {} }),
      setTimeout: (run, delay) => timers.push({ run, delay }), clearTimeout: (id) => { if (id) timers[id - 1].run = null; },
      localStorage: storage || { getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; } },
      isSecureContext: true, ...more,
    },
    navigator: navigator || { geolocation: { getCurrentPosition: (allow, refuse) => asked.push({ allow: () => allow({ coords: { latitude: HERE.lat, longitude: HERE.lon } }), refuse: (code) => refuse({ code }) }) } },
    document: { documentElement: root, body: {}, addEventListener() {}, querySelectorAll: (selector) => (ready && selector === ".places-tile-map[data-places-map-init]" ? [map] : []) },
    fetch: (...call) => { sent.push(call); return new Promise(() => {}); },
    MutationObserver: class { constructor(run) { this.run = run; } observe(target) { if (target === root) root.changed = this.run; } },
    requestAnimationFrame: (run) => frames.push(run), cancelAnimationFrame() {},
  };
  const { state, draw, locate, switchAppearance, updateLinks } = isNew ? newMap() : oldMap();
  draw();

  function oldMap() {
    vm.runInNewContext(client.replace(/\}\)\(\);\s*$/, "globalThis.testMap = { _renderTiles, _getMapState, _locate, _switchAppearance, _updateMapLinksFromState };})();"), context);
    ready = true;
    const { _renderTiles, _getMapState, _locate, _switchAppearance, _updateMapLinksFromState } = context.testMap;
    const state = _getMapState(map);
    return {
      state, draw: () => _renderTiles(map, state), locate: (from) => _locate(map, state, from),
      switchAppearance: () => _switchAppearance(map), updateLinks: () => _updateMapLinksFromState(map, state),
    };
  }

  function newMap() {
    vm.runInNewContext(newClient, context);
    return context.mapOf(map, { say: (key) => words[key], signal: new AbortController().signal });
  }

  const flush = () => { while (frames.length) frames.shift()(0); };
  return {
    map, layer, pins, status, button, mapSwitch, link, state, asked, sent, stored, timers,
    locate: () => locate(button), updateLinks,
    toggle: () => { switchAppearance(); flush(); }, theme: (value) => { theme = value; root.changed(); flush(); },
  };
}

test("the map has a location button for everyone, and a switch only where a dark map exists", async () => {
  for (const [settings, hasSwitch] of [
    [{}, true],
    [{ customTileUrl: "https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=test" }, true],
    [{ customTileUrl: "https://tiles.example.test/{z}/{x}/{y}.png", customDarkTileUrl: "https://tiles.example.test/dark/{z}/{x}/{y}.png" }, true],
    [{ customTileUrl: "https://tiles.example.test/{z}/{x}/{y}.png" }, false],
    [{ customTileUrl: "https://tiles.example.test/{z}/{x}/{y}.png", customDarkTileUrl: "https://tiles.example.test/{z}/{x}/{y}.png" }, false],
    [{ customTileUrl: "https://api.maptiler.com/maps/streets-v4-dark/{z}/{x}/{y}.png?key=test" }, false],
  ]) {
    const $ = await renderedMap(settings);
    const map = $(".places-tile-map");
    assert.equal(map.find(".places-map-corner > button[data-map-locate]").attr("aria-label"), "{{ t:plugin-osm-slot.showMyLocation }}");
    assert.equal(map.find('button[data-map-switch][aria-label="{{ t:plugin-osm-slot.darkMap }}"]').length, hasSwitch ? 1 : 0, JSON.stringify(settings));
    assert.equal(map.find("[data-map-status]").attr("role"), "status");
    // role="img" would hide the buttons inside from screen readers.
    assert.equal(map.attr("role"), "group");
  }
});

inBoth("the location is asked on a press, centers the map with the dot, and is sent nowhere", (page) => {
  const p = page();
  p.updateLinks();
  const linkBefore = p.link.href;
  assert.match(linkBefore, /41\.9\b/);
  assert.equal(p.asked.length, 0);
  p.locate();
  assert.equal(p.button.attributes["aria-busy"], "true");
  assert.equal(p.status.textContent, "Locating…");
  p.locate();
  assert.equal(p.asked.length, 1, "a press while waiting doesn't ask again");
  p.asked[0].allow();
  assert.equal(p.button.attributes["aria-busy"], undefined);
  assert.equal(p.status.textContent, "You are here");
  assert.equal(p.state.lat, HERE.lat);
  assert.equal(p.state.zoomFloat, 14);
  assert.equal(p.map.dataset.mapCentered, "true");
  assert.match(p.pins.innerHTML, /class="places-here"/);
  assert.equal(p.sent.length, 0);
  p.updateLinks();
  assert.equal(p.link.href, linkBefore, "links to other map sites keep the earlier view");
  assert.doesNotMatch(p.link.href, /41\.95|12\.55/);
});

inBoth("pressing again while centered redraws nothing; a closer zoom is kept", (page) => {
  const p = page();
  p.state.zoomFloat = 16;
  p.locate(); p.asked[0].allow();
  assert.equal(p.state.zoomFloat, 16);
  p.layer.innerHTML = "unchanged";
  p.locate(); p.asked[1].allow();
  assert.equal(p.layer.innerHTML, "unchanged");
  assert.equal(p.map.dataset.mapCentered, "true");
});

inBoth("every way it can fail is said on the map and leaves the button usable", (page) => {
  for (const [code, words] of [[1, /blocked for this site/], [2, /could not be found/], [3, /Timed out/]]) {
    const p = page();
    p.locate(); p.asked[0].refuse(code);
    assert.match(p.status.textContent, words);
    assert.ok(p.status.classes.has("places-map-status-shown"));
    assert.equal(p.button.attributes["aria-busy"], undefined);
    assert.equal(p.state.lat, 41.9);
    p.timers.at(-1).run();
    assert.equal(p.status.textContent, "", "the message leaves the map again");
  }
  const insecure = page({ window: { isSecureContext: false } });
  insecure.locate();
  assert.match(insecure.status.textContent, /https/);
  assert.equal(insecure.asked.length, 0, "a browser would refuse, so it isn't asked");
  const missing = page({ navigator: {} });
  missing.locate();
  assert.match(missing.status.textContent, /could not be found/);
});

inBoth("an unanswered prompt stops the wait; a late answer counts unless a newer press replaced it", (page) => {
  const p = page();
  p.locate();
  p.timers.find(({ delay }) => delay === 30000).run();
  assert.match(p.status.textContent, /Timed out/);
  assert.equal(p.button.attributes["aria-busy"], undefined);
  p.asked[0].allow();
  assert.equal(p.map.dataset.mapCentered, "true");

  const again = page();
  again.locate();
  again.timers.find(({ delay }) => delay === 30000).run();
  again.locate();
  again.asked[0].refuse(1);
  assert.equal(again.status.textContent, "Locating…");
  again.asked[1].allow();
  assert.equal(again.status.textContent, "You are here");
});

inBoth("the switch starts from the page, changes the map only, and is remembered", (page) => {
  const p = page({ theme: "light" });
  assert.equal(p.map.dataset.mapTheme, "light");
  assert.equal(p.mapSwitch.attributes["aria-pressed"], "false");
  p.toggle();
  assert.equal(p.map.dataset.mapTheme, "dark");
  assert.equal(p.mapSwitch.attributes["aria-pressed"], "true");
  assert.deepEqual(p.stored, { "places-map-appearance": "dark" });
  assert.equal(page({ theme: "light", stored: p.stored }).map.dataset.mapTheme, "dark", "the next search");
  p.toggle();
  assert.equal(p.map.dataset.mapTheme, "light");
  assert.deepEqual(p.stored, {}, "back to what the page shows: follow the page again");
  p.theme("dark");
  assert.equal(p.map.dataset.mapTheme, "dark");
});

inBoth("the switch wins over the plugin's own setting, and changes the tiles where they differ", (page) => {
  const p = page({ settings: { mapAppearance: "dark", customTileUrl: "https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=test" } });
  assert.match(p.layer.innerHTML, /streets-v4-dark/);
  p.toggle();
  assert.equal(p.map.dataset.mapTheme, "light");
  assert.doesNotMatch(p.layer.innerHTML, /streets-v4-dark/);
});

inBoth("a remembered choice needs the switch on the map, a known value and working storage", (page) => {
  const stored = { "places-map-appearance": "dark" };
  assert.equal(page({ theme: "light", stored, hasSwitch: false }).map.dataset.mapTheme, "light");
  assert.equal(page({ theme: "light", stored: { "places-map-appearance": "pink" } }).map.dataset.mapTheme, "light");
  const blocked = () => { throw new Error("blocked"); };
  const p = page({ theme: "light", storage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
  p.toggle();
  assert.equal(p.map.dataset.mapTheme, "dark");
});
