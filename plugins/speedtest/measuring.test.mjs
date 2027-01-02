import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createGauge, share } from "./gauge.client.js";
import { findNearest, firstPing, measureLatency, ping } from "./latency.client.js";
import { createMeter } from "./meter.client.js";
import { locateMlab } from "./mlab-server.client.js";
import { reportText } from "./report.client.js";
import { automaticServers, offeredServers } from "./servers.client.js";
import { configure, currentOptions } from "./speedtest.ts";
import { measureDownload, measureUpload } from "./transfer.client.js";

const LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];
const SERVER = { id: "example", label: "Example", pingUrl: "https://speed.example.test/empty.php" };
const told = { t: (key) => key, show() {}, log() {} };
const pong = () => ({ ok: true, text: async () => "", headers: new Headers() });
const signal = () => new AbortController().signal;
const ids = (servers) => servers.map(({ id }) => id);

const located = () => ({ ok: true, json: async () => ({ results: [{
  machine: "mlab1-abc01.example.test",
  location: { city: "Testville", country: "XX" },
  urls: {
    "wss:///ndt/v7/download": "wss://ndt-mlab1-abc01.example.test/ndt/v7/download?access_token=secret",
    "wss:///ndt/v7/upload": "wss://ndt-mlab1-abc01.example.test/ndt/v7/upload?access_token=secret",
  },
}] }) });
const isLookup = (url) => String(url).startsWith("https://locate.measurementlab.net/");

test("M-Lab is only offered, and only joins Automatic, when the settings say so", () => {
  const servers = (settings) => {
    configure(settings);
    return [offeredServers(currentOptions()), automaticServers(currentOptions())].map((list) => ids(list).includes("mlab"));
  };
  assert.deepEqual(servers({}), [false, false]);
  assert.deepEqual(servers({ enableMlab: "true" }), [true, false]);
  assert.deepEqual(servers({ enableMlab: "true", mlabAutomatic: "true" }), [true, true]);
  assert.deepEqual(servers({ enableMlab: "false", mlabAutomatic: "true" }), [false, false]);
  configure({});
  for (const server of offeredServers({})) {
    for (const key of ["downloadUrl", "uploadUrl", "pingUrl"]) assert.match(server[key], /^https:\/\//, `${server.id} ${key}`);
  }
});

test("Automatic looks M-Lab up and uses it when it is the nearest", async () => {
  for (const isUp of [true, false]) {
    globalThis.fetch = async (url) => {
      if (isLookup(url)) {
        if (!isUp) throw new Error("offline");
        return located();
      }
      if (!String(url).startsWith("https://ndt-mlab1-abc01.example.test/")) await new Promise((done) => setTimeout(done, 40));
      return pong();
    };
    const { server } = await findNearest({ isMlabAutomatic: true }, signal(), told);
    assert.equal(server.id === "mlab", isUp);
  }
});

test("M-Lab's latency is timed from the browser, without the access token", async () => {
  const asked = [];
  globalThis.fetch = async (url, options) => {
    asked.push([String(url), options]);
    return isLookup(url) ? located() : { ok: false, status: 0, type: "opaque" };
  };
  const found = await locateMlab(signal());
  assert.equal(found.pingUrl, "https://ndt-mlab1-abc01.example.test/");
  assert.ok(Number.isFinite(await ping(found, signal())));
  const [url, { mode, method }] = asked.at(-1);
  assert.deepEqual([mode, method], ["no-cors", "HEAD"]);
  assert.doesNotMatch(url, /access_token|cors=true/);
});

test("one lost ping doesn't end the test, a server that keeps failing does", async () => {
  let calls = 0;
  const losing = (lost) => async () => {
    calls += 1;
    if (lost.includes(calls)) throw new TypeError("Failed to fetch");
    return pong();
  };

  globalThis.fetch = losing([2]);
  assert.equal((await measureLatency(SERVER, signal(), null, told)).latencySamples.length, 5);
  assert.equal(calls, 6);

  calls = 0;
  globalThis.fetch = losing([1, 2]);
  assert.ok(Number.isFinite(await firstPing(SERVER, signal())));
  assert.equal(calls, 3);

  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(firstPing(SERVER, signal()));
  await assert.rejects(measureLatency(SERVER, signal(), null, told));
  await assert.rejects(findNearest({}, signal(), told), /noRespondingServers/);
});

test("nothing is asked once the test was cancelled", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return pong(); };
  await assert.rejects(ping(SERVER, AbortSignal.abort()));
  await assert.rejects(firstPing(SERVER, AbortSignal.abort()));
  assert.equal(calls, 0);
});

test("the meter leaves the warm-up out and stops once the speed is steady", () => {
  const meter = createMeter(0, 1500);
  const perSecond = (mbps) => mbps * 1_000_000 / 8;
  let time = 0;
  do {
    time += 200;
    meter.add(perSecond(time <= 1500 ? 900 : 80) / 5);
    meter.read(time);
  } while (!meter.isDone(time) && time < 60_000);
  assert.ok(time > 5000 && time < 15_000, `stopped after ${time} ms`);
  const { mbps, report } = meter.result(time);
  assert.ok(Math.abs(mbps - 80 * 1.06) < 2, `${mbps} Mbps`);
  assert.equal(report.finalMbps, mbps);

  const silent = createMeter(0, 1500);
  for (let at = 200; at <= 15_000; at += 200) silent.read(at);
  assert.equal(silent.isDone(14_800), false);
  assert.equal(silent.isDone(15_000), true);
  assert.equal(silent.result(15_000).mbps, 0);
});

test("the gauge draws nothing at zero and empties at the end, with its number still there", () => {
  const parts = ["gauge-fill", "gauge-tip", "value"].map((name) => [name, { style: {} }]);
  const [arc, tip, number] = parts.map(([, part]) => part);
  const frames = [];
  globalThis.requestAnimationFrame = (draw) => frames.push(draw);
  globalThis.cancelAnimationFrame = () => {};
  const gauge = createGauge({ querySelector: (selector) => parts.find(([name]) => selector.endsWith(name))[1] });

  gauge.show(0, { isRunning: true });
  assert.deepEqual([arc.style.opacity, tip.style.opacity, number.textContent], ["0", "0", "0.0"]);
  gauge.show(1000, { isRunning: true });
  const [dash, gap] = arc.style.strokeDasharray.split(" ").map(Number);
  assert.ok(dash === 100 && gap >= 100, "no dot at the far end");

  gauge.show(311.1, { isRunning: false, isEmptied: true });
  frames.at(-1)(performance.now() + 1000);
  assert.deepEqual([arc.style.opacity, number.textContent], ["0", "311.1"]);
  assert.deepEqual([-1, 0, 5, 50, 100, 5000].map(share), [0, 0, 0.125, 0.375, 0.5, 1]);
});

test("the debug details name every line in the reader's language", async () => {
  const phase = {
    source: "test", finalMbps: 90, bestSustainedMbps: 90, tailAverageMbps: 80, finalCumulativeMbps: 70, finalRollingMbps: 60,
    peakRollingMbps: 95, transferredBytes: 5 * 1024 * 1024, measuredSeconds: 3, bestWindowSeconds: 2, tailWindowSeconds: 1, tailSampleCount: 4,
  };
  const report = { startedAt: "now", latencySamples: [12, 14], latencyMs: 13, phases: { download: phase, upload: phase }, events: ["[+0.0s] event"] };
  const counts = new Set();
  for (const language of LANGUAGES) {
    const words = JSON.parse(await readFile(new URL(`./locales/${language}.json`, import.meta.url), "utf8"))["plugin-speedtest"];
    const t = (key) => key.split(".").reduce((found, part) => found[part], words);
    assert.equal(reportText(undefined, t), `${words.runToCapture}\n\n${words.report.preview}`);
    const text = reportText(report, t);
    const labels = text.split("\n").filter((line) => line && !line.startsWith("[")).map((line) => line.split(":")[0].trim());
    const known = new Set([...Object.values(words.report), words.download, words.upload]);
    for (const label of labels) assert.ok(known.has(label), `${language}: ${label} is not translated`);
    for (const [key, value] of Object.entries(words.report)) {
      if (key !== "preview") assert.ok(text.includes(value), `${language}: ${key} is not in the report`);
    }
    counts.add(labels.length);
  }
  assert.equal(counts.size, 1);
});

test("a server that fails at once is asked again after a pause", async (context) => {
  const asked = { GET: 0, POST: 0 };
  context.after(() => { delete globalThis.XMLHttpRequest; });
  const answers = { down: 0, "has had enough": 429 };
  for (const [state, status] of Object.entries(answers)) {
    globalThis.XMLHttpRequest = class {
      upload = {};
      open(method) { this.method = method; }
      setRequestHeader() {}
      abort() {}
      send(body) {
        asked[this.method] += 1;
        this.status = status;
        setImmediate(() => {
          if (body && !status) this.upload.onerror?.();
          this.onloadend();
        });
      }
    };
    for (const [method, run] of [["GET", measureDownload], ["POST", measureUpload]]) {
      asked[method] = 0;
      const stop = new AbortController();
      setTimeout(() => stop.abort(new Error("stopped")), 1100);
      await assert.rejects(run({ downloadUrl: "https://speed.example.test/down", uploadUrl: "https://speed.example.test/up" }, stop.signal, () => {}, () => {}), /stopped/);
      assert.ok(asked[method] > 1 && asked[method] < 15, `a server that ${state === "down" ? "is down" : state}: ${asked[method]} times ${method} in 1.1 s`);
    }
  }
});
