import { inMs, tenths } from "./figures.client.js";
import { limitedBy } from "./limited.client.js";
import { locateMlab } from "./mlab-server.client.js";
import { automaticServers, serverName } from "./servers.client.js";

// Every server is pinged at once. Once the first answers, the others get a short grace period, then the closest few are
// pinged again over the warm connection to pick the winner. M-Lab gets a little longer, because it is looked up first.
const SELECTION_TIMEOUT_MS = 1500;
const GRACE_MS = 300;
const MLAB_WAIT_MS = 2000;
const FINALISTS = 3;
const TIMEOUT_MS = 2500;
const SAMPLES = 5;
const MOST_FAILURES = 2;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** An address the browser has no answer for yet. */
export function fresh(url, params) {
  const address = new URL(url);
  for (const [key, value] of Object.entries({ ...params, r: `${Date.now()}-${Math.random().toString(16).slice(2)}` })) address.searchParams.set(key, value);
  return String(address);
}

// Cloudflare reports its own processing time in Server-Timing; the network round trip is what remains.
const serverTime = (response) => String(response.headers.get("server-timing") ?? "")
  .split(",")
  .reduce((sum, entry) => sum + Number(entry.match(/;\s*dur=([\d.]+)/)?.[1] ?? 0), 0);

export async function ping({ pingUrl, isOpaque }, signal, timeoutMs = TIMEOUT_MS) {
  signal.throwIfAborted();
  const limit = limitedBy(signal, timeoutMs);
  const start = performance.now();
  try {
    if (isOpaque) {
      // HEAD: Chrome drops the connection after blocking an opaque HTML body, which would make every sample pay for a
      // new handshake. The answer can't be read: its arrival is the measurement.
      await fetch(fresh(pingUrl), { cache: "no-store", signal: limit.signal, mode: "no-cors", method: "HEAD" });
      return performance.now() - start;
    }
    const response = await fetch(fresh(pingUrl, { cors: "true" }), { cache: "no-store", signal: limit.signal });
    if (!response.ok) throw new Error("Ping failed.");
    await response.text();
    const ms = performance.now() - start, serverMs = serverTime(response);
    return serverMs < ms ? ms - serverMs : ms;
  } catch (error) {
    if (limit.signal.aborted) throw new Error("Ping timed out.");
    if (error instanceof TypeError) throw new Error("This speed test server did not respond to browser requests. Try another server.");
    throw error;
  } finally {
    limit.clear();
  }
}

/** A server picked by hand may lose as many pings as one that is being measured. */
export async function firstPing(server, signal) {
  let failure;
  for (let tries = 0; tries <= MOST_FAILURES; tries++) {
    try {
      return await ping(server, signal);
    } catch (error) {
      signal.throwIfAborted();
      failure ??= error;
    }
  }
  throw failure;
}

/** The server with the lowest latency, as { server, latencyMs }. */
export async function findNearest(options, signal, { t, show, log }) {
  const servers = automaticServers(options);
  const answers = [];

  const check = async (server) => {
    try {
      // M-Lab names its nearest server on request. The lookup isn't part of the measured latency.
      const found = server.isMlab ? { ...server, ...(await locateMlab(signal)) } : server;
      const latencyMs = await ping(found, signal, SELECTION_TIMEOUT_MS);
      answers.push({ server: found, latencyMs });
      log(`Checked ${serverName(server, t)}: ${inMs(latencyMs)}.`);
      show({ status: t("checkingServers", { done: answers.length, total: servers.length }) });
    } catch (error) {
      log(`Checked ${serverName(server, t)}: unavailable (${error.message}).`);
      throw error;
    }
  };

  const checks = servers.map(check);
  const all = Promise.allSettled(checks);
  const grace = Promise.any(checks).then(() => wait(GRACE_MS), () => {});
  const mlab = Promise.race([Promise.allSettled(checks.filter((_, at) => servers[at].isMlab)), wait(MLAB_WAIT_MS)]);
  await Promise.race([all, Promise.all([grace, mlab])]);
  signal.throwIfAborted();
  if (!answers.length) throw new Error(t("noRespondingServers"));

  const byLatency = (a, b) => a.latencyMs - b.latencyMs;
  const finalists = await Promise.all([...answers].sort(byLatency).slice(0, FINALISTS).map(async ({ server, latencyMs }) => {
    const again = await ping(server, signal, SELECTION_TIMEOUT_MS).catch(() => Infinity);
    return { server, latencyMs: Math.min(latencyMs, again) };
  }));
  signal.throwIfAborted();
  finalists.sort(byLatency);
  log(`Finalists: ${finalists.map(({ server, latencyMs }) => `${serverName(server, t)} ${inMs(latencyMs)}`).join(", ")}.`);
  return finalists[0];
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The median of a few pings, as { latencyMs, latencySamples }. `first` is one that was already taken. */
export async function measureLatency(server, signal, first, { t, show, log }) {
  const samples = [];
  const keep = (sample) => {
    samples.push(sample);
    show({
      phase: "latency",
      latencyMs: tenths(median(samples)),
      serverLabel: serverName(server, t),
      status: t("measuringLatency", { done: samples.length, total: SAMPLES }),
    });
  };
  if (first) keep(first);

  // One lost ping shouldn't end a test the server is answering; only a server that keeps failing does.
  let failures = 0;
  while (samples.length < SAMPLES) {
    try {
      keep(await ping(server, signal));
    } catch (error) {
      failures += 1;
      if (signal.aborted || failures > MOST_FAILURES) throw error;
      log(`Latency sample lost (${error.message}); trying again.`);
    }
  }
  const latencyMs = tenths(median(samples));
  log(`Latency median ${inMs(latencyMs)} from samples ${samples.map((sample) => inMs(tenths(sample))).join(", ")}.`);
  return { latencyMs, latencySamples: samples.map(tenths) };
}
