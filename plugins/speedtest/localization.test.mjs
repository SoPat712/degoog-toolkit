import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import command, { slot } from "./index.js";

// Mirrors degoog core's command registry (commands/registry.ts): built-ins load
// first, onLoad reserves a trigger before checking whether the command is
// disabled, and getCommandMap() lets later aliases replace earlier entries.
const CORE_BUILTIN_TRIGGERS = ["speedtest"];

function coreBangMap(commands) {
  const seenTriggers = new Set();
  const loaded = [];
  for (const entry of commands) {
    if (seenTriggers.has(entry.trigger)) continue;
    seenTriggers.add(entry.trigger);
    loaded.push(entry);
  }
  const map = new Map();
  for (const entry of loaded) {
    map.set(entry.trigger, entry.id);
    for (const alias of entry.aliases ?? []) map.set(alias, entry.id);
  }
  return { loaded: loaded.map((entry) => entry.id), map };
}

test("Speedtest primary trigger avoids the core built-in and keeps one settings owner", () => {
  assert.equal(command.trigger, "speed");
  assert.ok(!CORE_BUILTIN_TRIGGERS.includes(command.trigger));
  assert.ok(command.aliases.includes("speedtest"));
  assert.ok(command.settingsSchema.some((field) => field.key === "debugMode"));
  assert.equal(command.naturalLanguagePhrases, undefined);
  assert.equal(slot.settingsSchema, undefined);
});

test("Speedtest registers next to the built-in and owns both bangs", () => {
  const { loaded, map } = coreBangMap([
    { id: "speedtest-command", trigger: "speedtest", aliases: [] },
    { id: "plugin", trigger: command.trigger, aliases: command.aliases },
  ]);
  assert.deepEqual(loaded, ["speedtest-command", "plugin"]);
  assert.equal(map.get("speed"), "plugin");
  assert.equal(map.get("speedtest"), "plugin");
});

async function loadRuntime(lang, { fetch: fetchImpl } = {}) {
  const source = await readFile(new URL("./card.js", import.meta.url), "utf8");
  const data = JSON.parse(await readFile(new URL(`./locales/${lang}.json`, import.meta.url), "utf8"))["plugin-speedtest"];
  const calls = { fetch: 0, frames: [] };
  class HTMLElement {}
  const context = vm.createContext({
    HTMLElement,
    AbortController,
    setTimeout: () => 0,
    clearTimeout: () => {},
    performance: { now: () => 0 },
    navigator: { userAgent: "node" },
    URL,
    fetch: fetchImpl || (() => {
      calls.fetch += 1;
      return new Promise(() => {});
    }),
    t: (key) => key.replace("plugin-speedtest.", "").split(".").reduce((value, part) => value?.[part], data) ?? key,
    window: {
      requestAnimationFrame: (callback) => calls.frames.push(callback),
      cancelAnimationFrame: () => {},
      setTimeout: () => 0,
      clearTimeout: () => {},
    },
    document: {
      readyState: "loading",
      visibilityState: "visible",
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
    },
  });
  vm.runInContext(source.replace('  if (document.readyState === "loading")', '  globalThis.check = { initialState, updateButton, initCard, getServers, setArc, FALLBACK_SERVERS, measurePing, measureLatency, probeServer, locateMlabServer, getAutoCandidates, selectBestServer, setDisplayValue, createRunContext, buildDebugText };\n  if (document.readyState === "loading")'), context);
  return { check: context.check, data, calls, HTMLElement };
}

function fakeButton() {
  const classes = new Set();
  const listeners = {};
  return {
    classes,
    listeners,
    classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    addEventListener: (type, listener) => { listeners[type] = listener; },
  };
}

test("Speedtest shows one translated action at a time", async () => {
  for (const lang of ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"]) {
    const { check, data } = await loadRuntime(lang);
    assert.equal(check.initialState().status, "");
    const button = fakeButton();
    const cancel = fakeButton();
    const card = {
      querySelector: (selector) => ({
        "[data-speedtest-action]": button,
        "[data-speedtest-cancel]": cancel,
      })[selector] ?? null,
    };
    check.updateButton(card, check.initialState());
    assert.equal(button.textContent, data.start);
    assert.equal(button.hidden, false);
    assert.equal(cancel.hidden, true);
    assert.ok(button.classes.has("speedtest-card__action--start"));
    check.updateButton(card, { running: true });
    assert.equal(button.hidden, true);
    assert.equal(cancel.hidden, false);
    check.updateButton(card, { phase: "complete" });
    assert.equal(button.textContent, data.runAgain);
    assert.equal(button.hidden, false);
    assert.ok(!button.classes.has("speedtest-card__action--start"));
  }
});

test("the diagnostics report names every line in the reader's language", async () => {
  const phase = {
    source: "test", finalMbps: 90, bestSustainedMbps: 90, tailAverageMbps: 80, finalCumulativeMbps: 70, finalRollingMbps: 60,
    peakRollingMbps: 95, transferredBytes: 5 * 1024 * 1024, measuredSeconds: 3, bestWindowSeconds: 2, tailWindowSeconds: 1, tailSampleCount: 4,
  };
  const label = (line) => line.split(":")[0].trim();
  let english;
  for (const lang of ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"]) {
    const { check, data } = await loadRuntime(lang);
    assert.equal(check.buildDebugText({}), `${data.runToCapture}\n\n${data.report.preview}`);
    const text = check.buildDebugText({
      _speedtestDebugData: {
        runStartedAt: "now", latencySamples: [12, 14], latencyMs: 13, phases: { download: phase, upload: phase }, events: ["[+0.0s] event"],
      },
    });
    const labels = text.split("\n").filter((line) => line && !line.startsWith("[")).map(label);
    const known = new Set([...Object.values(data.report), data.download, data.upload]);
    for (const name of labels) assert.ok(known.has(name), `${lang}: ${name} is not translated`);
    for (const [key, value] of Object.entries(data.report)) {
      if (key !== "preview") assert.ok(text.includes(value), `${lang}: ${key} is not in the report`);
    }
    english ??= labels;
    assert.equal(labels.length, english.length);
  }
});

test("only the bang command's card starts on its own", async () => {
  command.configure({});
  await command.init({ template: '<div data-a="__AUTOSTART__" data-m="__MLAB__"></div>' });
  assert.match((await command.execute("")).html, /data-a="true" data-m="false"/);
  await slot.init({ template: '<div data-a="__AUTOSTART__" data-m="__MLAB__"></div>' });
  assert.match((await slot.execute("speed test")).html, /data-a="false"/);
  command.configure({ enableMlab: "true" });
  assert.match((await slot.execute("speed test")).html, /data-m="true"/);
  command.configure({});

  const { check, HTMLElement } = await loadRuntime("en");
  const card = Object.assign(new HTMLElement(), {
    dataset: { speedtestAutostart: "true" },
    isConnected: true,
    classList: { toggle() {} },
    querySelector: () => null,
  });
  check.initCard(card);
  assert.equal(card.dataset.speedtestRunning, "true");
});

test("M-Lab is listed only when enabled and skipped by Automatic by default", async () => {
  const { check } = await loadRuntime("en");
  const ids = (mlab) => check.getServers({ dataset: { speedtestMlab: mlab } }).map((server) => server.id);
  assert.ok(!ids("false").includes("mlab"));
  assert.ok(ids("true").includes("mlab"));
  assert.ok(ids("false").includes("cloudflare"));
  const mlab = check.FALLBACK_SERVERS.find((server) => server.id === "mlab");
  assert.equal(mlab.manualOnly, true);
  const automatic = (speedtestMlab, speedtestMlabAuto) =>
    check.getAutoCandidates({ dataset: { speedtestMlab, speedtestMlabAuto } }).map((server) => server.id);
  assert.ok(!automatic("true", "false").includes("mlab"));
  assert.ok(!automatic("false", "true").includes("mlab"));
  assert.ok(automatic("true", "true").includes("mlab"));
  assert.ok(!automatic("true", "true").includes("auto"));
  for (const server of check.FALLBACK_SERVERS.filter((entry) => !entry.auto && entry.kind !== "ndt7")) {
    for (const key of ["downloadUrl", "uploadUrl", "pingUrl"]) {
      assert.match(server[key], /^https:\/\//, `${server.id} ${key}`);
    }
  }
});

test("a saved natural-language setting can't turn plain searches into a run", async () => {
  command.configure({});
  assert.equal(await command.isConfigured(), true);
  command.configure({ naturalLanguage: "true" });
  assert.equal(await command.isConfigured(), false);
  assert.match((await slot.execute("speed test")).html, /./);
  command.configure({});
});

test("the finished gauge empties but keeps the download number", async () => {
  const { check, calls } = await loadRuntime("en");
  const arc = { style: {} };
  const value = {};
  const card = {
    dataset: {},
    querySelector: (selector) => ({ "[data-speedtest-arc]": arc, "[data-speedtest-value]": value })[selector] ?? null,
  };
  check.setDisplayValue(card, 300, { immediate: true });
  assert.equal(arc.style.opacity, "1");
  check.setDisplayValue(card, 311.1, { emptyGauge: true });
  calls.frames.at(-1)(1000);
  assert.equal(value.textContent, "311.1");
  assert.equal(arc.style.opacity, "0");
});

test("M-Lab joins Automatic only while M-Lab itself is offered", async () => {
  await slot.init({ template: "__MLAB__ __MLAB_AUTO__" });
  const flags = async (settings) => {
    command.configure(settings);
    return (await slot.execute("speed test")).html;
  };
  assert.equal(await flags({ enableMlab: "true" }), "true false");
  assert.equal(await flags({ enableMlab: "true", mlabAutomatic: "true" }), "true true");
  assert.equal(await flags({ enableMlab: "false", mlabAutomatic: "true" }), "false false");
  command.configure({});
});

test("Automatic looks M-Lab up, compares it and keeps the server it found", async () => {
  const answer = (mlabUp) => async (url) => {
    if (String(url).startsWith("https://locate.measurementlab.net/")) {
      if (!mlabUp) throw new Error("offline");
      return { ok: true, json: async () => ({ results: [{ machine: "m", urls: {
        "wss:///ndt/v7/download": "wss://mlab.example.test/ndt/v7/download?access_token=secret",
        "wss:///ndt/v7/upload": "wss://mlab.example.test/ndt/v7/upload?access_token=secret",
      } }] }) };
    }
    if (!String(url).startsWith("https://mlab.example.test/")) await new Promise((resolve) => setTimeout(resolve, 40));
    return { ok: true, text: async () => "", headers: { get: () => null } };
  };
  const card = { dataset: {}, querySelector: () => null, classList: { toggle() {} } };
  const other = { id: "other", label: "Other", pingUrl: "https://other.example.test/" };
  for (const mlabUp of [true, false]) {
    const { check } = await loadRuntime("en", { fetch: answer(mlabUp) });
    const mlab = check.FALLBACK_SERVERS.find((server) => server.id === "mlab");
    const { server } = await check.selectBestServer(card, check.createRunContext(), [other, mlab]);
    assert.equal(server.id, mlabUp ? "mlab" : "other");
    if (mlabUp) assert.equal(server.target.pingUrl, "https://mlab.example.test/");
  }
});

test("M-Lab latency is timed from the browser with a token-free HEAD request", async () => {
  const requests = [];
  const { check } = await loadRuntime("en", {
    fetch: async (url, init = {}) => {
      requests.push({ url: String(url), init });
      if (String(url).startsWith("https://locate.measurementlab.net/")) {
        return {
          ok: true,
          json: async () => ({
            results: [{
              machine: "mlab1-abc01.example.test",
              location: { city: "Testville", country: "XX" },
              urls: {
                "wss:///ndt/v7/download": "wss://ndt-mlab1-abc01.example.test/ndt/v7/download?access_token=secret",
                "wss:///ndt/v7/upload": "wss://ndt-mlab1-abc01.example.test/ndt/v7/upload?access_token=secret",
              },
            }],
          }),
        };
      }
      // An opaque no-cors answer: status 0, not ok, unreadable.
      return { ok: false, status: 0, type: "opaque", headers: { get: () => null } };
    },
  });
  const run = check.createRunContext();
  const target = await check.locateMlabServer(run);
  // The relay a VPN or iCloud Private Relay puts in front of the viewer would
  // be what M-Lab's own TCPInfo measures, so the browser times the server.
  assert.equal(target.pingUrl, "https://ndt-mlab1-abc01.example.test/");
  assert.ok(!target.pingUrl.includes("access_token"));

  const elapsed = await check.measurePing(target.pingUrl, run, 1000, { noCors: true });
  assert.ok(Number.isFinite(elapsed));
  const ping = requests.at(-1);
  assert.equal(ping.init.mode, "no-cors");
  assert.equal(ping.init.method, "HEAD");
  assert.ok(!ping.url.includes("cors=true"));
});

test("one lost latency ping doesn't fail the test, a server that keeps failing does", async () => {
  const card = { dataset: {}, querySelector: () => null, querySelectorAll: () => [] };
  const server = { id: "example", label: "Example", pingUrl: "https://speed.example.test/empty.php" };
  const answer = { ok: true, text: async () => "", headers: { get: () => null } };

  let calls = 0;
  const flaky = await loadRuntime("en", {
    fetch: async () => {
      calls += 1;
      if (calls === 2) throw new TypeError("Failed to fetch");
      return answer;
    },
  });
  const result = await flaky.check.measureLatency(card, flaky.check.createRunContext(), server, null);
  assert.equal(result.samples.length, 5);
  assert.equal(calls, 6);

  // A server picked by hand gets the same allowance before the run starts.
  calls = 0;
  const probe = await flaky.check.probeServer(server, flaky.check.createRunContext(), 3, 1000, { stopOnAnswer: true });
  assert.equal(probe.samples.length, 1);
  assert.equal(calls, 1);
  calls = 1;
  const retried = await flaky.check.probeServer(server, flaky.check.createRunContext(), 3, 1000, { stopOnAnswer: true });
  assert.equal(retried.samples.length, 1);
  assert.equal(calls, 3);

  const down = await loadRuntime("en", { fetch: async () => { throw new TypeError("Failed to fetch"); } });
  await assert.rejects(down.check.measureLatency(card, down.check.createRunContext(), server, null));
});

test("the gauge draws nothing at zero and no dot at the far end", async () => {
  const { check } = await loadRuntime("en");
  const arc = { style: {} };
  const tip = { style: {} };
  const card = { querySelector: (selector) => (selector === "[data-speedtest-arc]" ? arc : tip) };
  check.setArc(card, 0);
  assert.equal(arc.style.opacity, "0");
  assert.equal(tip.style.opacity, "0");
  check.setArc(card, 100);
  assert.equal(arc.style.opacity, "1");
  const [dash, gap] = arc.style.strokeDasharray.split(" ").map(Number);
  assert.ok(dash + gap > 100 && gap >= 100, arc.style.strokeDasharray);
});

test("Speedtest waits for a click before starting a run", async () => {
  const { check, data, calls, HTMLElement } = await loadRuntime("en");
  const button = fakeButton();
  const cancel = fakeButton();
  const card = Object.assign(new HTMLElement(), {
    dataset: {},
    classList: { toggle() {} },
    querySelector: (selector) => ({
      "[data-speedtest-action]": button,
      "[data-speedtest-cancel]": cancel,
    })[selector] ?? null,
  });

  check.initCard(card);
  calls.frames.splice(0).forEach((frame) => frame(0));
  assert.equal(calls.fetch, 0);
  assert.notEqual(card.dataset.speedtestRunning, "true");
  assert.equal(button.textContent, data.start);

  button.listeners.click();
  assert.equal(card.dataset.speedtestRunning, "true");
  cancel.listeners.click();
  assert.equal(card.dataset.speedtestRunning, "false");
});
