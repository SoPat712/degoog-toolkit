import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser-engine.mjs";

// A timer rings on a phone whose browser only plays sound that a tap started,
// the way Safari does: a player nobody tapped for refuses to play.
const root = new URL("../plugins/stopwatch/", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");
const { slot } = await import(new URL("index.js", root));
const strings = JSON.parse(await read("locales/en.json"));
await slot.init({ template: await read("template.html"), readFile: read, pluginId: "stopwatch", apiBase: "/api/plugin/stopwatch", routeUrl: (path) => `/api/plugin/stopwatch/${path}`, dir: "" });
const strict = () => {
  let tapping = false;
  for (const type of ["touchend", "click"]) {
    window.addEventListener(type, () => { tapping = true; setTimeout(() => { tapping = false; }); }, true);
  }
  window.heard = [];
  window.Audio = class {
    constructor(url) { this.url = url; this.paused = true; this.muted = false; this.allowed = false; }
    async play() {
      this.allowed ||= tapping;
      if (!this.allowed) throw new DOMException("The request is not allowed", "NotAllowedError");
      this.paused = false;
      if (this.muted) return;
      window.heard.push("tone");
      setTimeout(() => { this.paused = true; this.onended?.(); }, 100);
    }
    pause() { this.paused = true; }
    addEventListener(type, run) { this[`on${type}`] = run; }
  };
  window.AudioContext = window.webkitAudioContext = class {
    constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; }
    async resume() { if (tapping) this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    createOscillator() { return { connect() {}, stop() {}, frequency: {}, start: () => { if (this.state === "running") window.heard.push("beep"); } }; }
    createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  };
  delete window.requestIdleCallback;
};
const browser = await launchBrowser();
try {
  const open = async (tone) => {
    const { html } = await slot.execute("2 second timer", { locale: "en" });
    const tab = await browser.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true });
    const errors = [];
    tab.on("pageerror", (error) => errors.push(error.message));
    await tab.setContent(`<style>${await read("style.css")}</style><button id="elsewhere">Elsewhere</button><div data-slot="stopwatch">${html}</div>`);
    await tab.evaluate(strict);
    await tab.evaluate((wanted) => {
      const card = document.querySelector("[data-timer-widget]");
      card.dataset.alarmSounds = JSON.stringify([{ id: "chime", url: "https://example.test/chime.mp3" }]);
      card.dataset.alarmTone = wanted;
      card.dataset.autostart = "false";
    }, tone);
    await tab.addScriptTag({ content: `((t) => { const __PLUGIN_ID__ = "stopwatch"; ${await read("card.js")}\n})(((strings) => (key) => key.split(".").reduce((value, part) => value?.[part], strings) ?? key)(${JSON.stringify(strings)}));` });
    return { tab, errors };
  };
  for (const [tone, sound] of [["chime", "tone"], ["beep", "beep"]]) {
    const { tab, errors } = await open(tone);
    await tab.locator('[data-timer-action="toggle-play"]').tap();
    await tab.waitForFunction((wanted) => window.heard.filter((one) => one === wanted).length >= 2, sound, { timeout: 15_000 });
    const card = tab.locator("[data-timer-widget]");
    assert.equal(await card.getAttribute("data-alarming"), "true");
    assert.notEqual(await tab.locator("[data-timer-display]").evaluate((node) => getComputedStyle(node).animationName), "none", "the time blinks when it is up");
    await tab.locator('[data-timer-action="toggle-play"]').tap();
    assert.equal(await card.getAttribute("data-alarming"), "false");
    assert.deepEqual(errors, []);
    await tab.close();
  }
  // Typed in the card: a phone's number pad has no colon.
  const { tab } = await open("beep");
  await tab.locator("[data-timer-display]").click();
  const field = tab.locator("input[data-timer-display]");
  assert.equal(await field.evaluate((node) => node.inputMode), "text");
  await field.fill("1:30");
  await field.press("Enter");
  assert.match(await tab.locator("[data-timer-display]").innerText(), /^1:30/);
  console.log("Timer sound: rings, repeats, blinks and takes 1:30 where only a tap may start sound.");
} finally {
  await browser.close();
}
