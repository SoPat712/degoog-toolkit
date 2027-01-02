import { inMbps, inMs, tenths } from "./figures.client.js";
import { findNearest, firstPing, measureLatency, ping } from "./latency.client.js";
import { locateMlab } from "./mlab-server.client.js";
import { runMlabTest } from "./mlab-test.client.js";
import { AUTOMATIC, offeredServers, serverName } from "./servers.client.js";
import { measureDownload, measureUpload } from "./transfer.client.js";

const VERDICTS = [[500, "extremeFast"], [200, "veryFast"], [100, "fast"], [50, "normalFast"], [25, "averageFast"], [10, "lightFast"], [0, "slow"]];

const inSeconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

/** Shows the speed of one direction while it is measured. */
const follow = (phase, { t, show }) => ({ mbps, ms }) => show({
  phase,
  currentMbps: tenths(mbps),
  [`${phase}Mbps`]: tenths(mbps),
  status: ms ? t(`${phase}Timed`, { time: inSeconds(ms) }) : t(phase === "upload" ? "testingUpload" : "testingDownload"),
});

/** Download, then upload. `measure(phase, onSpeed)` answers with { mbps, report }. */
async function bothWays(measure, signal, told) {
  const { t, show, note } = told;
  show({ phase: "download", currentMbps: 0, status: t("testingDownload") });
  const download = await measure("download", follow("download", told));
  signal.throwIfAborted();
  note("download", download.report);
  show({ phase: "upload", currentMbps: 0, downloadMbps: download.mbps, status: t("testingUpload") });
  const upload = await measure("upload", follow("upload", told));
  signal.throwIfAborted();
  note("upload", upload.report);
  return { downloadMbps: download.mbps, uploadMbps: upload.mbps };
}

async function testMlab(server, signal, told) {
  const { t, show, log, describe } = told;
  show({ phase: "preflight", status: t("locatingMlab") });
  const found = server.downloadUrl ? server : { ...server, ...(await locateMlab(signal)) };
  const label = found.place ? `M-Lab · ${found.place}` : serverName(server, t);
  describe({ selectedServer: `${label} (${found.machine})` });
  log(`M-Lab located ${found.machine || "a server"}.`);

  // Latency is timed from the browser, like every other server. M-Lab's own TCPInfo.MinRTT only reaches the nearest TCP
  // endpoint, which behind a VPN exit, iCloud Private Relay or a company proxy is the relay, not the visitor. It is the
  // fallback when the browser can't time the server.
  let isTimed = false, fastest = Infinity;
  try {
    // The first request pays for DNS, TCP and TLS; it isn't a sample.
    await ping(found, signal);
    describe(await measureLatency({ ...found, label }, signal, null, told));
    isTimed = true;
  } catch (error) {
    signal.throwIfAborted();
    log(`Browser latency to M-Lab failed (${error.message}); using M-Lab's own measurement.`);
  }
  const onLatency = (ms) => {
    if (isTimed || ms >= fastest) return;
    fastest = tenths(ms);
    describe({ latencyMs: fastest, latencySamples: [fastest] });
    show({ latencyMs: fastest });
  };
  show({ serverLabel: label });
  return bothWays((phase, onSpeed) => runMlabTest(found, phase === "upload", signal, onSpeed, onLatency), signal, told);
}

async function testServer(server, latencyMs, first, signal, told) {
  const { t, log, describe } = told;
  const name = serverName(server, t);
  describe({ selectedServer: name, selectionMs: latencyMs });
  log(`Using ${name} with selection ping ${inMs(latencyMs)}.`);
  describe(await measureLatency(server, signal, first, told));
  return bothWays(async (phase, onSpeed) => {
    const isUpload = phase === "upload";
    const result = await (isUpload ? measureUpload : measureDownload)(server, signal, onSpeed, log);
    const { finalMbps, bestSustainedMbps, tailAverageMbps, finalCumulativeMbps } = result.report;
    log(`${isUpload ? "Upload" : "Download"} final ${inMbps(finalMbps)} from best sustained ${inMbps(bestSustainedMbps)}; trailing comparison ${inMbps(tailAverageMbps)}; cumulative comparison ${inMbps(finalCumulativeMbps)}.`);
    return result;
  }, signal, told);
}

async function chooseAndTest(choice, options, signal, told) {
  if (choice === AUTOMATIC) {
    const { server, latencyMs } = await findNearest(options, signal, told);
    return server.isMlab ? testMlab(server, signal, told) : testServer(server, latencyMs, latencyMs, signal, told);
  }
  const server = offeredServers(options).find(({ id }) => id === choice);
  if (server.isMlab) return testMlab(server, signal, told);
  // This ping includes the TLS handshake, so it isn't a latency sample; Automatic's winner was pinged again warm.
  const latencyMs = await firstPing(server, signal).catch((error) => {
    signal.throwIfAborted();
    throw new Error(told.t("serverNoPing", { error: error.message }));
  });
  return testServer(server, latencyMs, null, signal, told);
}

/**
 * One whole test. What happens goes to `told`: show(changes) for the card; log(message), describe(details) and
 * note(phase, details) for the report.
 */
export async function runTest(choice, options, signal, told) {
  const { t, show, log } = told;
  try {
    const result = await chooseAndTest(choice, options, signal, told);
    const verdict = VERDICTS.find(([least]) => result.downloadMbps >= least)[1];
    show({ ...result, phase: "complete", isRunning: false, currentMbps: result.downloadMbps, assessment: t(verdict), status: "" });
    log(`Completed with download ${inMbps(result.downloadMbps)} and upload ${inMbps(result.uploadMbps)}.`);
  } catch (error) {
    log(`Error: ${error.message}`);
    show({ phase: "error", isRunning: false, status: t("errorStart"), assessment: t("errorRestart") });
  }
}
