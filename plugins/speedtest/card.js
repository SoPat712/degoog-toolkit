/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
// degoog wraps this file in a function whose `t` reads the plugin's strings.
var pluginText = typeof t === "function" ? t : (key) => key;

(() => {
  const CARD_SELECTOR = ".speedtest-card[data-speedtest-card]";
  const CLIENT_PLUGIN_VERSION = "1.8.0";

  const SP_LANG_DICT = {
  "en": {
    "name": "Speedtest",
    "description": "Minimal internet speed test with selectable servers, latency, download-first flow, and a circular gauge.",
    "megabitsPerSec": "Megabits per second",
    "mbpsDownload": "Mbps download",
    "mbpsUpload": "Mbps upload",
    "latencyLabel": "Latency:",
    "serverLabel": "Server:",
    "autoServer": "Automatic (lowest latency)",
    "measuresLatency": "Measures latency first, then download, then upload using the selected server.",
    "readyToMeasure": "Ready to measure your connection.",
    "runAgain": "Run again",
    "start": "Start test",
    "cancel": "Cancel",
    "debugDetails": "Debug details",
    "runToCapture": "Run a speed test to capture debug details.",
    "selectingServer": "Selecting server",
    "latency": "Latency",
    "download": "Download",
    "upload": "Upload",
    "complete": "Complete",
    "error": "Error",
    "running": "Running",
    "selectingServerProgress": "Selecting the lowest-latency server...",
    "preparingServer": "Preparing {server}...",
    "testingDownload": "Testing download speed...",
    "testingUpload": "Testing upload speed...",
    "noServers": "No speed test servers are configured.",
    "serverUnavailable": "The selected speed test server is unavailable.",
    "serverNoPing": "Selected server did not respond to ping ({error}).",
    "cancelled": "Cancelled by user.",
    "extremeFast": "Your Internet connection is extremely fast.",
    "veryFast": "Your Internet connection is very fast.",
    "fast": "Your Internet connection is fast.",
    "normalFast": "Your Internet connection should handle streaming, calls, and gaming comfortably.",
    "averageFast": "Your Internet connection should handle HD streaming and everyday work well.",
    "lightFast": "Your Internet connection is fine for browsing, music, and lighter video calls.",
    "slow": "Your Internet connection may feel slow on heavier downloads or video streams.",
    "errorRestart": "The speed test could not finish with the selected server. Try again or pick another server.",
    "errorStart": "The speed test could not be started.",
    "checkingServers": "Checking servers ({done}/{total})…",
    "measuringLatency": "Measuring latency ({done}/{total})…",
    "downloadTimed": "Testing download speed ({time})…",
    "uploadTimed": "Testing upload speed ({time})…",
    "noRespondingServers": "No speed test servers responded.",
    "msLatency": "ms latency",
    "cloudflareServer": "Cloudflare (nearest)",
    "mlabServer": "M-Lab (nearest)",
    "mlabNotice": "M-Lab publishes every test as open data, including your IP address.",
    "mlabAutoNotice": "Automatic may pick M-Lab, which publishes every test as open data, including your IP address.",
    "locatingMlab": "Finding the nearest M-Lab server…"
  }
};
  function getSpTranslation(key) {
    const translated = pluginText(`plugin-speedtest.${key}`);
    if (translated !== `plugin-speedtest.${key}`) return translated;

    var attrName = "data-t-" + key.replace(/([A-Z])/g, "-$1").toLowerCase();
    var el = document.querySelector(CARD_SELECTOR);
    return (el && el.getAttribute(attrName)) || SP_LANG_DICT["en"][key] || key;
  }
  const AUTO_SERVER_ID = "auto";

  // Every server is pinged at once. Once the first answers, the others get a
  // short grace period, then the closest few are pinged again over the warm
  // connection to pick the winner.
  const SERVER_SELECTION_TIMEOUT_MS = 1500;
  const SERVER_SELECTION_GRACE_MS = 300;
  const MLAB_SELECTION_WAIT_MS = 2000;
  const SERVER_SELECTION_FINALISTS = 3;
  const LATENCY_SAMPLE_COUNT = 5;
  const LATENCY_MAX_FAILURES = 2;
  const LATENCY_TIMEOUT_MS = 2500;
  const DOWNLOAD_STREAMS = 6;
  const UPLOAD_STREAMS = 3;
  const DOWNLOAD_STREAM_DELAY_MS = 300;
  const UPLOAD_STREAM_DELAY_MS = 300;
  const DOWNLOAD_GRACE_MS = 1500;
  const UPLOAD_GRACE_MS = 3000;
  const MAX_DOWNLOAD_DURATION_MS = 15000;
  const MAX_UPLOAD_DURATION_MS = 15000;
  const DOWNLOAD_CHUNK_MB = 100;
  // Several LibreSpeed hosts (Clouvider) refuse uploads of 8 MB or more with a
  // 413 and no CORS headers, so desktop uses the same 4 MB chunks as mobile.
  const UPLOAD_PAYLOAD_BYTES = 4 * 1024 * 1024;
  const MOBILE_UPLOAD_PAYLOAD_BYTES = 4 * 1024 * 1024;
  const SMALL_CHUNK_UPLOAD_BYTES = 256 * 1024;
  const UPLOAD_WARMUP_TIMEOUT_MS = 4000;
  // A server that is down, or has had enough, answers at once.
  const AFTER_FAILURE_MS = 500;
  const UPDATE_INTERVAL_MS = 200;
  const FINAL_RESULT_WINDOW_MS = 5000;
  const THROUGHPUT_WINDOW_MS = 1600;
  const WARMUP_SEED_WINDOW_MS = 700;
  const SUSTAINED_RESULT_WINDOW_MS = 4000;
  const SUSTAINED_MIN_WINDOW_MS = 2500;
  const SUSTAINED_MIN_SAMPLE_COUNT = 6;
  const SUSTAINED_IMPROVEMENT_RATIO = 0.02;
  const SUSTAINED_IMPROVEMENT_MBPS = 2.5;
  const STABILIZE_HOLD_MS = 2400;
  const MIN_PHASE_DURATION_MS = 5000;
  const OVERHEAD_COMPENSATION_FACTOR = 1.06;
  const DEBUG_EVENT_LIMIT = 40;

  function librespeed(id, label, downloadUrl, uploadUrl, pingUrl) {
    return { id: String(id), label, downloadUrl, uploadUrl, pingUrl };
  }

  // Automatic picks the lowest-latency server among Cloudflare and the
  // LibreSpeed servers. M-Lab publishes every test, including the client's IP
  // address, as open data, so Automatic skips it unless the instance opts in.
  // The LibreSpeed entries follow the public list at
  // librespeed.org/backend-servers/servers.php, keeping only servers that
  // answer browser (CORS) requests.
  const FALLBACK_SERVERS = [
    { id: AUTO_SERVER_ID, auto: true },
    {
      id: "cloudflare",
      labelKey: "cloudflareServer",
      // Cloudflare answers from its nearest data centre and refuses single
      // downloads of 100 MB or more, so each stream asks for 25 MB at a time.
      downloadUrl: "https://speed.cloudflare.com/__down?bytes=25000000",
      uploadUrl: "https://speed.cloudflare.com/__up",
      pingUrl: "https://speed.cloudflare.com/__down?bytes=0",
      // Its CORS rules allow Content-Type but not Content-Encoding.
      plainUpload: true,
    },
    { id: "mlab", labelKey: "mlabServer", kind: "ndt7", manualOnly: true },
    librespeed(51, "Amsterdam, Netherlands (Clouvider)", "https://ams.speedtest.clouvider.net/backend/garbage.php", "https://ams.speedtest.clouvider.net/backend/empty.php", "https://ams.speedtest.clouvider.net/backend/empty.php"),
    librespeed(94, "Amsterdam, Netherlands (Sharktech)", "https://amsspeed.sharktech.net/backend/garbage.php", "https://amsspeed.sharktech.net/backend/empty.php", "https://amsspeed.sharktech.net/backend/empty.php"),
    librespeed(104, "Argalasti, Magnesia, Greece (Cosmote)", "https://argalasti.skoultsos.eu/backend/garbage.php", "https://argalasti.skoultsos.eu/backend/empty.php", "https://argalasti.skoultsos.eu/backend/empty.php"),
    librespeed(53, "Atlanta, United States (Clouvider)", "https://atl.speedtest.clouvider.net/backend/garbage.php", "https://atl.speedtest.clouvider.net/backend/empty.php", "https://atl.speedtest.clouvider.net/backend/empty.php"),
    librespeed(106, "Belgrade, Serbia (SOX)", "https://speedtest1.sox.rs/librespeed/backend/garbage.php", "https://speedtest1.sox.rs/librespeed/backend/empty.php", "https://speedtest1.sox.rs/librespeed/backend/empty.php"),
    librespeed(93, "Chicago, USA (Sharktech)", "https://chispeed.sharktech.net/backend/garbage.php", "https://chispeed.sharktech.net/backend/empty.php", "https://chispeed.sharktech.net/backend/empty.php"),
    librespeed(92, "Denver, USA (Sharktech)", "https://denspeed.sharktech.net/backend/garbage.php", "https://denspeed.sharktech.net/backend/empty.php", "https://denspeed.sharktech.net/backend/empty.php"),
    librespeed(109, "Detroit, Michigan (RackGenius)", "https://librespeed-dtw.rackgenius.com/backend/garbage.php", "https://librespeed-dtw.rackgenius.com/backend/empty.php", "https://librespeed-dtw.rackgenius.com/backend/empty.php"),
    librespeed(50, "Frankfurt, Germany (Clouvider)", "https://fra.speedtest.clouvider.net/backend/garbage.php", "https://fra.speedtest.clouvider.net/backend/empty.php", "https://fra.speedtest.clouvider.net/backend/empty.php"),
    librespeed(105, "Frankfurt, Germany (FS IT-Systeme GmbH)", "https://speed.fs-it.systems/backend/garbage.php", "https://speed.fs-it.systems/backend/empty.php", "https://speed.fs-it.systems/backend/empty.php"),
    librespeed(100, "Grand Rapids, Michigan (RackGenius)", "https://mispeed.rackgenius.com/backend/garbage.php", "https://mispeed.rackgenius.com/backend/empty.php", "https://mispeed.rackgenius.com/backend/empty.php"),
    librespeed(90, "Las Vegas, USA (Sharktech)", "https://lasspeed.sharktech.net/backend/garbage.php", "https://lasspeed.sharktech.net/backend/empty.php", "https://lasspeed.sharktech.net/backend/empty.php"),
    librespeed(49, "London, England (Clouvider)", "https://lon.speedtest.clouvider.net/backend/garbage.php", "https://lon.speedtest.clouvider.net/backend/empty.php", "https://lon.speedtest.clouvider.net/backend/empty.php"),
    librespeed(91, "Los Angeles, USA (Sharktech)", "https://laxspeed.sharktech.net/backend/garbage.php", "https://laxspeed.sharktech.net/backend/empty.php", "https://laxspeed.sharktech.net/backend/empty.php"),
    librespeed(54, "Los Angeles, United States (1) (Clouvider)", "https://la.speedtest.clouvider.net/backend/garbage.php", "https://la.speedtest.clouvider.net/backend/empty.php", "https://la.speedtest.clouvider.net/backend/empty.php"),
    librespeed(52, "New York, United States (2) (Clouvider)", "https://nyc.speedtest.clouvider.net/backend/garbage.php", "https://nyc.speedtest.clouvider.net/backend/empty.php", "https://nyc.speedtest.clouvider.net/backend/empty.php"),
    librespeed(74, "Poznan, Poland (INEA)", "https://speedtest.kamilszczepanski.com/garbage.php", "https://speedtest.kamilszczepanski.com/empty.php", "https://speedtest.kamilszczepanski.com/empty.php"),
    librespeed(79, "Prague, Czech Republic (CESNET)", "https://speedtest.cesnet.cz/backend/garbage.php", "https://speedtest.cesnet.cz/backend/empty.php", "https://speedtest.cesnet.cz/backend/empty.php"),
    librespeed(85, "Prague, Czech Republic (Turris)", "https://librespeed.turris.cz/backend/garbage.php", "https://librespeed.turris.cz/backend/empty.php", "https://librespeed.turris.cz/backend/empty.php"),
    librespeed(35, "Roma, Italy (GARR)", "https://st-be-rm2.infra.garr.it/garbage.php", "https://st-be-rm2.infra.garr.it/empty.php", "https://st-be-rm2.infra.garr.it/empty.php"),
  ];

  const uploadPayloadCache = new Map();

  function nowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }

  function abortError() {
    try {
      return new DOMException("Aborted", "AbortError");
    } catch {
      const error = new Error("Aborted");
      error.name = "AbortError";
      return error;
    }
  }

  function isAbortError(error) {
    return (
      Boolean(error) &&
      (error.name === "AbortError" ||
        /abort/i.test(String(error.message || error)))
    );
  }

  function roundToTenths(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe)) {
      return 0;
    }

    return Math.round(safe * 10) / 10;
  }





  function formatDebugMbps(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe) || safe <= 0) {
      return "--";
    }

    return `${safe.toFixed(1)} Mbps`;
  }

  function formatDebugMegabytes(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe) || safe <= 0) {
      return "--";
    }

    return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  }

  function recordMeasurementSample(samples, sample) {
    samples.push({
      time: Number(sample?.time) || 0,
      bytes: Math.max(0, Number(sample?.bytes) || 0),
      rollingMbps: Math.max(0, Number(sample?.rollingMbps) || 0),
      cumulativeMbps: Math.max(0, Number(sample?.cumulativeMbps) || 0),
    });
  }

  function summarizeTrailingWindow(samples, windowMs = FINAL_RESULT_WINDOW_MS) {
    const safeSamples = Array.isArray(samples) ? samples : [];
    if (safeSamples.length < 2) {
      return {
        mbps: 0,
        durationMs: 0,
        sampleCount: safeSamples.length,
      };
    }

    const endSample = safeSamples[safeSamples.length - 1];
    let startIndex = safeSamples.length - 1;
    while (
      startIndex > 0 &&
      endSample.time - safeSamples[startIndex - 1].time <= windowMs
    ) {
      startIndex -= 1;
    }

    const startSample = safeSamples[startIndex];
    const durationMs = Math.max(0, endSample.time - startSample.time);
    return {
      mbps:
        durationMs > 0
          ? speedFromBytes(endSample.bytes - startSample.bytes, durationMs)
          : 0,
      durationMs,
      sampleCount: safeSamples.length - startIndex,
    };
  }

  function findBestSustainedWindow(samples) {
    const safeSamples = Array.isArray(samples) ? samples : [];
    if (safeSamples.length < 2) {
      return {
        mbps: 0,
        durationMs: 0,
        sampleCount: safeSamples.length,
      };
    }

    let bestWindow = {
      mbps: 0,
      durationMs: 0,
      sampleCount: 0,
    };
    let startIndex = 0;

    for (let endIndex = 1; endIndex < safeSamples.length; endIndex += 1) {
      const endSample = safeSamples[endIndex];
      while (
        startIndex < endIndex &&
        endSample.time - safeSamples[startIndex].time > SUSTAINED_RESULT_WINDOW_MS
      ) {
        startIndex += 1;
      }

      const sampleCount = endIndex - startIndex + 1;
      const durationMs = endSample.time - safeSamples[startIndex].time;
      if (
        sampleCount < SUSTAINED_MIN_SAMPLE_COUNT ||
        durationMs < SUSTAINED_MIN_WINDOW_MS
      ) {
        continue;
      }

      const mbps = speedFromBytes(
        endSample.bytes - safeSamples[startIndex].bytes,
        durationMs
      );
      if (mbps > bestWindow.mbps) {
        bestWindow = {
          mbps,
          durationMs,
          sampleCount,
        };
      }
    }

    return bestWindow;
  }

  function sustainedImprovementThreshold(bestMbps) {
    return Math.max(
      SUSTAINED_IMPROVEMENT_MBPS,
      Math.max(0, Number(bestMbps) || 0) * SUSTAINED_IMPROVEMENT_RATIO
    );
  }

  function createEmptyDebugData() {
    return {
      runStartedAt: "",
      runtimeStartedMs: 0,
      pluginVersion: "",
      browser: "",
      device: "",
      platform: "",
      locale: "",
      viewport: "",
      screen: "",
      devicePixelRatio: "",
      userAgent: "",
      availableServerCount: 0,
      requestedServerLabel: "",
      selectedServerLabel: "",
      selectionLatencyMs: null,
      latencyMs: null,
      latencySamples: [],
      phases: {
        download: null,
        upload: null,
      },
      events: [],
    };
  }

  function ensureDebugData(card) {
    if (!card._speedtestDebugData) {
      card._speedtestDebugData = createEmptyDebugData();
    }

    return card._speedtestDebugData;
  }

  // The report names its lines in the reader's language. The event log at its end
  // stays in English, like the errors it quotes.
  function reportText(key, english) {
    const text = getSpTranslation(`report.${key}`);
    return text === `report.${key}` ? english : text;
  }

  function buildDebugText(card) {
    const debug = ensureDebugData(card);
    if (!debug.runStartedAt) {
      return [
        getSpTranslation("runToCapture"),
        "",
        reportText("preview", "This panel will show the selected server, the latency samples and how each result was calculated."),
      ].join("\n");
    }

    const unknown = reportText("unknown", "Unknown");
    const line = (key, english, value) => `${reportText(key, english)}: ${value}`;
    const lines = [
      line("started", "Started", debug.runStartedAt),
      line("pluginVersion", "Plugin version", debug.pluginVersion || unknown),
      line("browser", "Browser", debug.browser || unknown),
      line("device", "Device", debug.device || unknown),
      line("platform", "Platform", debug.platform || unknown),
      line("locale", "Locale", debug.locale || unknown),
      line("viewport", "Viewport", debug.viewport || unknown),
      line("screen", "Screen", debug.screen || unknown),
      line("pixelRatio", "Device pixel ratio", debug.devicePixelRatio || unknown),
      line("userAgent", "User agent", debug.userAgent || unknown),
      line("availableServers", "Available servers", debug.availableServerCount || 0),
      line("serverListSource", "Server list source", reportText("builtIn", "built-in")),
      line("requestedServer", "Requested server", debug.requestedServerLabel || getSpTranslation("autoServer")),
      line("selectedServer", "Selected server", debug.selectedServerLabel || reportText("pendingSelection", "Not selected yet")),
      line("selectionPing", "Selection ping", formatLatency(debug.selectionLatencyMs)),
    ];

    if (debug.latencySamples.length) {
      lines.push(line("latencySamples", "Latency samples", debug.latencySamples.map((value) => formatLatency(value)).join(", ")));
      lines.push(line("latencyMedian", "Latency median", formatLatency(debug.latencyMs)));
    }

    const seconds = (value) => `${Math.max(0, Number(value) || 0).toFixed(2)} s`;
    ["download", "upload"].forEach((phaseName) => {
      const phase = debug.phases[phaseName];
      if (!phase) {
        return;
      }

      const detail = (key, english, value) => lines.push(`  ${line(key, english, value)}`);
      lines.push("");
      lines.push(`${getSpTranslation(phaseName)}:`);
      if (phase.source) {
        detail("source", "Source", phase.source);
      }
      detail("finalResult", "Final result", formatDebugMbps(phase.finalMbps));
      detail("bestWindow", "Best sustained window", formatDebugMbps(phase.bestSustainedMbps));
      detail("trailingAverage", "Trailing window average", formatDebugMbps(phase.tailAverageMbps));
      detail("cumulative", "Cumulative at finish", formatDebugMbps(phase.finalCumulativeMbps));
      detail("rolling", "Rolling at finish", formatDebugMbps(phase.finalRollingMbps));
      detail("peakRolling", "Peak rolling", formatDebugMbps(phase.peakRollingMbps));
      detail("transferred", "Transferred after grace period", formatDebugMegabytes(phase.transferredBytes));
      detail("measuredTime", "Measured time", seconds(phase.measuredSeconds));
      detail("bestWindowLength", "Sustained window length", seconds(phase.bestWindowSeconds));
      detail("trailingWindowLength", "Trailing window length", seconds(phase.tailWindowSeconds));
      detail("trailingWindowSamples", "Trailing window samples", phase.tailSampleCount || 0);
    });

    if (debug.events.length) {
      lines.push("");
      lines.push(`${reportText("events", "Events")}:`);
      debug.events.forEach((event) => lines.push(event));
    }

    return lines.join("\n");
  }

  function detectBrowserLabel() {
    const ua = String(navigator.userAgent || "");
    const versionFrom = (pattern) => {
      const match = ua.match(pattern);
      return match?.[1] || "";
    };

    if (/Edg\//.test(ua)) {
      return `Edge ${versionFrom(/Edg\/([\d.]+)/)}`.trim();
    }
    if (/OPR\//.test(ua)) {
      return `Opera ${versionFrom(/OPR\/([\d.]+)/)}`.trim();
    }
    if (/Firefox\//.test(ua)) {
      return `Firefox ${versionFrom(/Firefox\/([\d.]+)/)}`.trim();
    }
    if (/Chrome\//.test(ua) && !/Edg\//.test(ua) && !/OPR\//.test(ua)) {
      return `Chrome ${versionFrom(/Chrome\/([\d.]+)/)}`.trim();
    }
    if (/Version\//.test(ua) && /Safari\//.test(ua) && !/Chrome\//.test(ua)) {
      return `Safari ${versionFrom(/Version\/([\d.]+)/)}`.trim();
    }

    return ua;
  }

  function detectDeviceLabel() {
    const ua = String(navigator.userAgent || "");
    const platform = String(navigator.platform || "");
    const touchPoints = Number(navigator.maxTouchPoints || 0);

    if (/iPhone/i.test(ua)) {
      return "iPhone";
    }
    if (/iPad/i.test(ua) || (platform === "MacIntel" && touchPoints > 1)) {
      return "iPad";
    }
    if (/Android/i.test(ua)) {
      return /Mobile/i.test(ua) ? "Android phone" : "Android tablet";
    }
    if (/Windows/i.test(platform)) {
      return "Windows device";
    }
    if (/Mac/i.test(platform)) {
      return "Mac";
    }
    if (/Linux/i.test(platform)) {
      return "Linux device";
    }

    return "";
  }

  function detectViewportLabel() {
    if (typeof window === "undefined") {
      return "";
    }

    const width = Number(window.innerWidth || 0);
    const height = Number(window.innerHeight || 0);
    return width > 0 && height > 0 ? `${width} x ${height}` : "";
  }

  function detectScreenLabel() {
    if (typeof screen === "undefined") {
      return "";
    }

    const width = Number(screen.width || 0);
    const height = Number(screen.height || 0);
    return width > 0 && height > 0 ? `${width} x ${height}` : "";
  }

  function renderDebug(card) {
    const output = card.querySelector("[data-speedtest-debug-output]");
    if (!output) {
      return;
    }

    output.textContent = buildDebugText(card);
  }

  function resetDebugData(card, requestedServerLabel) {
    const datasetVersion = String(card.dataset.speedtestVersion || "").trim();
    const pluginVersion =
      datasetVersion && !/^__.+__$/.test(datasetVersion)
        ? datasetVersion
        : CLIENT_PLUGIN_VERSION;

    card._speedtestDebugData = {
      ...createEmptyDebugData(),
      runStartedAt: new Date().toLocaleString(),
      runtimeStartedMs: nowMs(),
      pluginVersion,
      browser: detectBrowserLabel(),
      device: detectDeviceLabel(),
      platform: String(navigator.platform || "").trim(),
      locale: String(navigator.language || "").trim(),
      viewport: detectViewportLabel(),
      screen: detectScreenLabel(),
      devicePixelRatio: String(window.devicePixelRatio || "").trim(),
      userAgent: String(navigator.userAgent || "").trim(),
      availableServerCount: Array.isArray(card._speedtestServers)
        ? card._speedtestServers.length
        : 0,
      requestedServerLabel:
        requestedServerLabel || getSpTranslation("autoServer"),
    };
    renderDebug(card);
  }

  function appendDebugEvent(card, message) {
    const debug = ensureDebugData(card);
    const elapsedSeconds = debug.runtimeStartedMs
      ? ((nowMs() - debug.runtimeStartedMs) / 1000).toFixed(1)
      : "0.0";
    debug.events.push(`[+${elapsedSeconds}s] ${String(message).trim()}`);
    if (debug.events.length > DEBUG_EVENT_LIMIT) {
      debug.events.splice(0, debug.events.length - DEBUG_EVENT_LIMIT);
    }
    renderDebug(card);
  }

  function setDebugServerSelection(card, partial) {
    const debug = ensureDebugData(card);
    Object.assign(debug, partial);
    renderDebug(card);
  }

  function setDebugLatency(card, latencyMs, samples) {
    const debug = ensureDebugData(card);
    debug.latencyMs = Number(latencyMs) || 0;
    debug.latencySamples = Array.isArray(samples)
      ? samples.map((value) => roundToTenths(value))
      : [];
    renderDebug(card);
  }

  function setDebugPhase(card, phaseName, phaseData) {
    const debug = ensureDebugData(card);
    debug.phases[phaseName] = phaseData;
    renderDebug(card);
  }

  function median(values) {
    const sorted = values
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value))
      .sort((left, right) => left - right);

    if (!sorted.length) {
      return 0;
    }

    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
      return sorted[middle];
    }

    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function randomToken() {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function appendQuery(url, params) {
    const nextUrl = new URL(url);
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") {
        return;
      }

      nextUrl.searchParams.set(key, String(value));
    });
    return nextUrl.toString();
  }

  function createRunContext() {
    return {
      aborted: false,
      fetchControllers: new Set(),
      uploadXhrs: new Set(),
      downloadXhrs: new Set(),
      intervals: new Set(),
      timeouts: new Set(),
      sockets: new Set(),

      dispose() {
        this.fetchControllers.forEach((controller) => controller.abort());
        this.sockets.forEach((socket) => {
          try {
            socket.close();
          } catch {}
        });
        this.sockets.clear();
        this.uploadXhrs.forEach((xhr) => {
          try {
            xhr.abort();
          } catch {}
        });
        this.downloadXhrs.forEach((xhr) => {
          try {
            xhr.abort();
          } catch {}
        });
        this.intervals.forEach((id) => window.clearInterval(id));
        this.timeouts.forEach((id) => window.clearTimeout(id));
        this.fetchControllers.clear();
        this.uploadXhrs.clear();
        this.downloadXhrs.clear();
        this.intervals.clear();
        this.timeouts.clear();
      },

      abort() {
        this.aborted = true;
        this.dispose();
      },
    };
  }

  function registerInterval(run, callback, delay) {
    const id = window.setInterval(callback, delay);
    run.intervals.add(id);
    return id;
  }

  function clearRegisteredInterval(run, id) {
    window.clearInterval(id);
    run.intervals.delete(id);
  }

  function registerTimeout(run, callback, delay) {
    const id = window.setTimeout(() => {
      run.timeouts.delete(id);
      callback();
    }, delay);
    run.timeouts.add(id);
    return id;
  }

  function unregisterFetchController(run, controller) {
    if (!controller) {
      return;
    }

    run.fetchControllers.delete(controller);
  }

  function unregisterUploadXhr(run, xhr) {
    if (!xhr) {
      return;
    }

    run.uploadXhrs.delete(xhr);
  }

  function unregisterDownloadXhr(run, xhr) {
    if (!xhr) {
      return;
    }

    run.downloadXhrs.delete(xhr);
  }

  function isMobileUserAgent(ua) {
    return /Android|iPhone|iPad|iPod|Windows Phone/i.test(ua);
  }

  function isSafariUserAgent(ua) {
    return /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(ua);
  }

  function isIosLikeDevice() {
    const ua = String(navigator.userAgent || "");
    const platform = String(navigator.platform || "");
    const touchPoints = Number(navigator.maxTouchPoints || 0);
    return (
      /iPad|iPhone|iPod/i.test(ua) ||
      (platform === "MacIntel" && touchPoints > 1)
    );
  }

  function canUseUploadProgressEvents() {
    try {
      const xhr = new XMLHttpRequest();
      return Boolean(xhr.upload) && "onprogress" in xhr.upload;
    } catch {
      return false;
    }
  }

  function getUploadStrategy() {
    const ua = String(navigator.userAgent || "");
    const isMobile = isMobileUserAgent(ua);
    const isSafari = isSafariUserAgent(ua);
    const isIosSafari = isIosLikeDevice() && isSafari;
    const hasUploadProgress = canUseUploadProgressEvents();
    const useSmallChunkWorkaround = isIosSafari || !hasUploadProgress;

    if (useSmallChunkWorkaround) {
      return {
        source: isIosSafari
          ? "Best sustained window after grace (Safari small-chunk fallback)"
          : "Best sustained window after grace (small-chunk fallback)",
        debugLabel: isIosSafari
          ? "iOS Safari small-chunk fallback"
          : "Small-chunk upload fallback",
        streamCount: isMobile ? 2 : UPLOAD_STREAMS,
        streamDelayMs: UPLOAD_STREAM_DELAY_MS,
        payloadBytes: SMALL_CHUNK_UPLOAD_BYTES,
        useSmallChunkWorkaround: true,
      };
    }

    return {
      source: isMobile
        ? "Best sustained window after grace (mobile upload mode)"
        : "Best sustained window after grace",
      debugLabel: isMobile
        ? "Mobile upload mode"
        : "Standard upload mode",
      streamCount: isMobile ? 2 : UPLOAD_STREAMS,
      streamDelayMs: UPLOAD_STREAM_DELAY_MS,
      payloadBytes: isMobile
        ? MOBILE_UPLOAD_PAYLOAD_BYTES
        : UPLOAD_PAYLOAD_BYTES,
      useSmallChunkWorkaround: false,
    };
  }

  function getUploadPayload(byteLength = UPLOAD_PAYLOAD_BYTES) {
    const safeByteLength = Math.max(1, Math.floor(Number(byteLength) || 0));
    if (!uploadPayloadCache.has(safeByteLength)) {
      const oneMegabyte = 1024 * 1024;
      const chunkCount = Math.floor(safeByteLength / oneMegabyte);
      const remainderBytes = safeByteLength % oneMegabyte;
      const chunks = [];

      const createChunk = (size) => {
        const buffer = new ArrayBuffer(size);
        try {
          const view = new Uint32Array(buffer);
          const maxInt = 2 ** 32 - 1;
          for (let index = 0; index < view.length; index += 1) {
            view[index] = Math.floor(Math.random() * maxInt);
          }
        } catch {}
        return buffer;
      };

      for (let index = 0; index < chunkCount; index += 1) {
        chunks.push(createChunk(oneMegabyte));
      }

      if (remainderBytes > 0) {
        chunks.push(createChunk(remainderBytes));
      }

      uploadPayloadCache.set(
        safeByteLength,
        new Blob(chunks, {
          type: "application/octet-stream",
        })
      );
    }

    return uploadPayloadCache.get(safeByteLength);
  }

  async function warmUpUploadServer(run, server) {
    return new Promise((resolve) => {
      if (run.aborted) {
        resolve();
        return;
      }

      const xhr = new XMLHttpRequest();
      let settled = false;
      const timeoutId = registerTimeout(run, () => {
        try {
          xhr.abort();
        } catch {}
      }, UPLOAD_WARMUP_TIMEOUT_MS);

      run.uploadXhrs.add(xhr);

      const finish = () => {
        if (settled) {
          return;
        }

        settled = true;
        window.clearTimeout(timeoutId);
        run.timeouts.delete(timeoutId);
        xhr.onload = null;
        xhr.onerror = null;
        xhr.onabort = null;
        unregisterUploadXhr(run, xhr);
        resolve();
      };

      xhr.onload = finish;
      xhr.onerror = finish;
      xhr.onabort = finish;

      try {
        xhr.open(
          "POST",
          appendQuery(server.uploadUrl, {
            cors: "true",
            r: randomToken(),
          }),
          true
        );
        if (!server.plainUpload) {
          xhr.setRequestHeader("Content-Encoding", "identity");
        }
        xhr.send();
      } catch {
        finish();
      }
    });
  }

  function serverName(server) {
    if (!server) return "";
    if (server.auto) return getSpTranslation("autoServer");
    if (server.labelKey) return getSpTranslation(server.labelKey);
    return server.label || server.id;
  }

  // M-Lab is listed only when the instance turns it on in Settings.
  function getServers(card) {
    if (!Array.isArray(card._speedtestServers)) {
      const mlab = card.dataset.speedtestMlab === "true";
      card._speedtestServers = FALLBACK_SERVERS.filter(
        (server) => server.kind !== "ndt7" || mlab
      );
    }
    return card._speedtestServers;
  }

  function mlabJoinsAutomatic(card) {
    return card.dataset.speedtestMlab === "true" && card.dataset.speedtestMlabAuto === "true";
  }

  function getAutoCandidates(card) {
    const mlab = mlabJoinsAutomatic(card);
    return getServers(card).filter(
      (server) => !server.auto && (!server.manualOnly || (mlab && server.kind === "ndt7"))
    );
  }

  function populateServerSelect(card) {
    const serverSelect = card.querySelector("[data-speedtest-server-select]");
    if (!serverSelect) {
      return;
    }

    const servers = getServers(card);
    const currentValue = serverSelect.value || AUTO_SERVER_ID;
    serverSelect.innerHTML = "";

    servers.forEach((server) => {
      const option = document.createElement("option");
      option.value = server.id;
      option.textContent = serverName(server);
      serverSelect.appendChild(option);
    });

    if (servers.some((server) => server.id === currentValue)) {
      serverSelect.value = currentValue;
      return;
    }

    serverSelect.value = servers[0]?.id || AUTO_SERVER_ID;
  }

  function formatMbps(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe) || safe <= 0) {
      return "0.0";
    }

    return safe.toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  function formatLatency(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe) || safe <= 0) {
      return "--";
    }

    return `${Math.round(safe)} ms`;
  }

  function normalizeBackendError(error) {
    if (isAbortError(error)) {
      return error;
    }

    const message = String(error?.message || "").trim();
    if (
      !message ||
      /NetworkError when attempting to fetch resource/i.test(message) ||
      /Failed to fetch/i.test(message) ||
      /Load failed/i.test(message)
    ) {
      return new Error(
        "This speed test server did not respond to browser requests. Try another server."
      );
    }

    return error instanceof Error ? error : new Error(message || "Speed test request failed.");
  }

  const GAUGE_TICKS = [0, 5, 10, 50, 100, 250, 500, 750, 1000];

  function gaugeProgress(speedMbps) {
    const safe = Math.max(0, Number(speedMbps) || 0);
    if (safe <= 0) {
      return 0;
    }

    // Piecewise linear: each adjacent pair of ticks spans an equal fraction
    // of the arc (1 / (GAUGE_TICKS.length - 1)).
    const segments = GAUGE_TICKS.length - 1;
    for (let i = 1; i < GAUGE_TICKS.length; i++) {
      if (safe <= GAUGE_TICKS[i]) {
        const lo = GAUGE_TICKS[i - 1];
        const hi = GAUGE_TICKS[i];
        const t = (safe - lo) / (hi - lo);
        return ((i - 1) + t) / segments;
      }
    }

    return 1; // at or above max tick
  }

  function setArc(card, speedMbps) {
    const arc = card.querySelector("[data-speedtest-arc]");
    const tip = card.querySelector("[data-speedtest-tip]");
    if (!arc) {
      return;
    }

    const progress = gaugeProgress(speedMbps);
    const dash = (progress * 100).toFixed(2);
    // The gap must outlast the path, or a round cap from the repeating dash
    // pattern draws a stray dot at the far end of the arc.
    arc.style.strokeDasharray = `${dash} 200`;
    arc.style.opacity = progress > 0 ? "1" : "0";

    if (tip) {
      const angle = (progress * 180).toFixed(2);
      tip.style.transform = `rotate(${angle}deg)`;
      tip.style.opacity = progress > 0 ? "1" : "0";
    }
  }

  function setDisplayValue(card, value, options = {}) {
    const valueNode = card.querySelector("[data-speedtest-value]");
    if (!valueNode) {
      return;
    }

    const immediate = Boolean(options.immediate);
    if (card._speedtestFrame) {
      window.cancelAnimationFrame(card._speedtestFrame);
    }

    const nextValue = Math.max(0, Number(value) || 0);
    if (immediate) {
      card.dataset.displayMbps = String(nextValue);
      card.dataset.arcMbps = String(nextValue);
      valueNode.textContent = formatMbps(nextValue);
      setArc(card, nextValue);
      return;
    }

    const startValue = Number(card.dataset.displayMbps || 0);
    const arcStart = Number(card.dataset.arcMbps || 0);
    const arcEnd = options.emptyGauge ? 0 : nextValue;
    const startedAt = nowMs();
    const duration = options.emptyGauge ? 600 : 220;

    const update = (frameAt) => {
      const elapsed = frameAt - startedAt;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startValue + (nextValue - startValue) * eased;
      const arc = arcStart + (arcEnd - arcStart) * eased;
      card.dataset.displayMbps = String(current);
      card.dataset.arcMbps = String(arc);
      valueNode.textContent = formatMbps(current);
      setArc(card, arc);

      if (progress < 1) {
        card._speedtestFrame = window.requestAnimationFrame(update);
      }
    };

    card._speedtestFrame = window.requestAnimationFrame(update);
  }

  // One action shows at a time: Start, then Cancel while running, then Run again.
  function updateButton(card, state) {
    const button = card.querySelector("[data-speedtest-action]");
    const cancelButton = card.querySelector("[data-speedtest-cancel]");
    const serverSelect = card.querySelector("[data-speedtest-server-select]");
    if (!button) {
      return;
    }

    const running = Boolean(state.running);
    const finished = state.phase === "complete" || state.phase === "error";
    button.hidden = running;
    button.disabled = running;
    button.classList.toggle("speedtest-card__action--start", !running && !finished);
    if (serverSelect) {
      serverSelect.disabled = running;
    }
    if (cancelButton) {
      cancelButton.hidden = !running;
      cancelButton.disabled = !running;
    }

    button.textContent = getSpTranslation(finished ? "runAgain" : "start");
  }

  function renderCard(card, state) {
    const phaseNode = card.querySelector("[data-speedtest-phase]");
    const downloadNode = card.querySelector("[data-speedtest-download]");
    const uploadNode = card.querySelector("[data-speedtest-upload]");
    const latencyNode = card.querySelector("[data-speedtest-latency]");
    const serverNode = card.querySelector("[data-speedtest-server]");
    const assessmentNode = card.querySelector("[data-speedtest-assessment]");
    const statusNode = card.querySelector("[data-speedtest-status]");

    if (phaseNode) {
      const phaseMap = {
        preflight: "selectingServer",
        latency: "latency",
        download: "download",
        upload: "upload",
        // The finished gauge empties, and its number is the download result.
        complete: "download",
        error: "error"
      };
      const key = phaseMap[state.phase];
      phaseNode.textContent = key ? getSpTranslation(key) : "";
    }

    setDisplayValue(card, state.currentMbps || 0, {
      immediate: Boolean(state.running),
      emptyGauge: state.phase === "complete",
    });

    // A muted dash marks a result that hasn't been measured yet.
    const showStat = (node, value, text) => {
      if (!node) return;
      node.textContent = value > 0 ? text : "–";
      node.classList.toggle("speedtest-card__stat-value--empty", !(value > 0));
    };
    showStat(downloadNode, state.downloadMbps, formatMbps(state.downloadMbps));
    showStat(uploadNode, state.uploadMbps, formatMbps(state.uploadMbps));
    showStat(latencyNode, state.latencyMs, String(Math.round(state.latencyMs)));

    if (serverNode) {
      serverNode.textContent =
        state.serverLabel || getSpTranslation("autoServer");
    }

    // Before a run the server picker already says which server will be used;
    // the detail row only earns its place once a run has picked one.
    const serverDetail = card.querySelector("[data-speedtest-server-detail]");
    if (serverDetail) {
      serverDetail.hidden = !state.serverLabel;
    }

    if (assessmentNode) {
      assessmentNode.textContent = state.assessment || "";
      assessmentNode.hidden = !state.assessment;
    }

    if (statusNode) {
      const statusText = String(state.status || "").trim();
      statusNode.textContent = statusText;
      statusNode.hidden = !statusText;
    }

    updateButton(card, state);
    renderDebug(card);
  }

  function initialState() {
    return {
      phase: "idle",
      running: false,
      currentMbps: 0,
      uploadMbps: 0,
      downloadMbps: 0,
      latencyMs: null,
      serverLabel: "",
      assessment: "",
      status: "",
    };
  }

  function applyState(card, partial) {
    const state = {
      ...(card._speedtestState || initialState()),
      ...partial,
    };
    card._speedtestState = state;
    renderCard(card, state);
  }

  function cancelTest(card) {
    const run = card._speedtestRun;
    if (!run) {
      return;
    }

    run.abort();
    card._speedtestRun = null;
    card.dataset.speedtestRunning = "false";
    const currentState = card._speedtestState || initialState();
    applyState(card, {
      ...currentState,
      phase: "idle",
      running: false,
      currentMbps: 0,
      assessment: "",
      status: getSpTranslation("cancelled"),
    });
    appendDebugEvent(card, getSpTranslation("cancelled"));
  }

  function disposeCard(card) {
    const run = card?._speedtestRun;
    if (run) run.abort();
    card._speedtestRun = null;
    card.dataset.speedtestRunning = "false";
    if (card._speedtestFrame) {
      window.cancelAnimationFrame(card._speedtestFrame);
      card._speedtestFrame = null;
    }
  }

  function buildAssessment(downloadMbps) {
    const speed = Number(downloadMbps) || 0;

    if (speed >= 500) {
      return getSpTranslation("extremeFast");
    }

    if (speed >= 200) {
      return getSpTranslation("veryFast");
    }

    if (speed >= 100) {
      return getSpTranslation("fast");
    }

    if (speed >= 50) {
      return getSpTranslation("normalFast");
    }

    if (speed >= 25) {
      return getSpTranslation("averageFast");
    }

    if (speed >= 10) {
      return getSpTranslation("lightFast");
    }

    return getSpTranslation("slow");
  }

  async function measurePing(url, run, timeoutMs = LATENCY_TIMEOUT_MS, { noCors = false } = {}) {
    if (run.aborted) {
      throw abortError();
    }

    const controller = new AbortController();
    run.fetchControllers.add(controller);
    const startedAt = nowMs();
    let timeoutId = null;

    try {
      timeoutId = window.setTimeout(() => {
        controller.abort();
      }, timeoutMs);

      const response = await fetch(
        noCors ? appendQuery(url, { r: randomToken() }) : appendQuery(url, { cors: "true", r: randomToken() }),
        {
          cache: "no-store",
          signal: controller.signal,
          // HEAD: Chrome drops the connection after blocking an opaque HTML
          // body, which would make every sample pay for a new handshake.
          ...(noCors ? { mode: "no-cors", method: "HEAD" } : {}),
        }
      );
      // A no-cors answer is opaque: its arrival is the measurement.
      if (noCors) {
        return nowMs() - startedAt;
      }
      if (!response.ok) {
        throw new Error("Ping failed.");
      }

      await response.text();
      const elapsedMs = nowMs() - startedAt;
      // Cloudflare reports its own processing time in Server-Timing; the
      // network round trip is what remains.
      const serverMs = String(response.headers.get("server-timing") || "")
        .split(",")
        .reduce((sum, entry) => {
          const match = entry.match(/;\s*dur=([\d.]+)/);
          return match ? sum + Number(match[1]) : sum;
        }, 0);
      return serverMs > 0 && serverMs < elapsedMs ? elapsedMs - serverMs : elapsedMs;
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error("Ping timed out.");
      }

      throw normalizeBackendError(error);
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      unregisterFetchController(run, controller);
    }
  }

  function normalizeProbeError(error) {
    const message = String(error?.message || "").trim();
    return message || "No response";
  }

  async function probeServer(
    server,
    run,
    sampleCount = 1,
    timeoutMs = LATENCY_TIMEOUT_MS,
    { stopOnAnswer = false } = {}
  ) {
    const samples = [];
    const errors = [];

    for (let index = 0; index < sampleCount; index += 1) {
      try {
        samples.push(
          await measurePing(server.pingUrl, run, timeoutMs, { noCors: server.noCorsPing === true })
        );
        if (stopOnAnswer) {
          break;
        }
      } catch (error) {
        if (run.aborted) {
          throw error;
        }
        errors.push(normalizeProbeError(error));
      }
    }

    const latencyMs = samples.length ? Math.min(...samples) : Number.POSITIVE_INFINITY;
    return {
      latencyMs,
      samples: samples.map((value) => roundToTenths(value)),
      error:
        samples.length > 0 ? "" : errors[0] || "No successful ping samples",
    };
  }

  // M-Lab names its nearest server on request, so it has to be looked up before
  // it can be pinged. The lookup isn't part of the measured latency.
  async function pingCandidate(server, run) {
    let candidate = server;
    if (server.kind === "ndt7") {
      const target = await locateMlabServer(run);
      candidate = { ...server, target, pingUrl: target.pingUrl, noCorsPing: true };
    }
    const latencyMs = await measurePing(candidate.pingUrl, run, SERVER_SELECTION_TIMEOUT_MS, {
      noCors: candidate.noCorsPing === true,
    });
    return { server: candidate, latencyMs };
  }

  // Pings every candidate at once. The first ping to each server includes its
  // TLS handshake, so it ranks servers roughly; the closest few are then pinged
  // again over the open connection and the lowest wins. Slow or dead servers
  // stop counting shortly after the first answer instead of holding up the run.
  // M-Lab gets a little longer, because it is looked up first.
  async function selectBestServer(card, run, servers) {
    if (!servers.length) {
      throw new Error(getSpTranslation("noServers"));
    }

    const firstRound = await new Promise((resolve) => {
      const answered = [];
      let pending = servers.length;
      let graceTimer = null;
      let settled = false;
      let graceOver = false;
      let awaitingMlab = servers.some((server) => server.kind === "ndt7");
      let mlabTimer = null;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (graceTimer !== null) {
          window.clearTimeout(graceTimer);
          run.timeouts.delete(graceTimer);
        }
        if (mlabTimer !== null) {
          window.clearTimeout(mlabTimer);
          run.timeouts.delete(mlabTimer);
        }
        resolve(answered.slice());
      };
      const stopAwaitingMlab = () => {
        awaitingMlab = false;
        if (graceOver) settle();
      };
      const endGrace = () => {
        graceOver = true;
        if (!awaitingMlab) settle();
      };
      if (awaitingMlab) {
        mlabTimer = registerTimeout(run, stopAwaitingMlab, MLAB_SELECTION_WAIT_MS);
      }

      servers.forEach((server) => {
        pingCandidate(server, run)
          .then(({ server: candidate, latencyMs }) => {
            answered.push({ server: candidate, latencyMs });
            appendDebugEvent(card, `Checked ${serverName(server)}: ${formatLatency(latencyMs)}.`);
            applyState(card, {
              status: getSpTranslation("checkingServers")
                .replace("{done}", answered.length)
                .replace("{total}", servers.length),
            });
            if (graceTimer === null) {
              graceTimer = registerTimeout(run, endGrace, SERVER_SELECTION_GRACE_MS);
            }
          })
          .catch((error) => {
            if (!run.aborted) {
              appendDebugEvent(
                card,
                `Checked ${serverName(server)}: unavailable (${normalizeProbeError(error)}).`
              );
            }
          })
          .finally(() => {
            pending -= 1;
            if (pending === 0 || run.aborted) settle();
            else if (server.kind === "ndt7") stopAwaitingMlab();
          });
      });
    });

    if (run.aborted) {
      throw abortError();
    }
    if (!firstRound.length) {
      throw new Error(getSpTranslation("noRespondingServers"));
    }

    const finalists = firstRound
      .sort((left, right) => left.latencyMs - right.latencyMs)
      .slice(0, SERVER_SELECTION_FINALISTS);
    const confirmed = await Promise.all(
      finalists.map(async (entry) => {
        const probe = await probeServer(entry.server, run, 1, SERVER_SELECTION_TIMEOUT_MS);
        return {
          server: entry.server,
          latencyMs: Math.min(entry.latencyMs, probe.latencyMs),
        };
      })
    );
    confirmed.sort((left, right) => left.latencyMs - right.latencyMs);
    appendDebugEvent(
      card,
      `Finalists: ${confirmed
        .map((entry) => `${serverName(entry.server)} ${formatLatency(entry.latencyMs)}`)
        .join(", ")}.`
    );
    return confirmed[0];
  }

  async function measureLatency(card, run, server, initialSample) {
    const samples = [];
    if (Number.isFinite(initialSample) && initialSample > 0) {
      samples.push(initialSample);
      applyState(card, {
        phase: "latency",
        running: true,
        latencyMs: roundToTenths(median(samples)),
        serverLabel: serverName(server),
        status: getSpTranslation("measuringLatency").replace("{done}", samples.length).replace("{total}", LATENCY_SAMPLE_COUNT),
      });
    }

    // One lost ping shouldn't end a test the server is answering; only a
    // server that keeps failing does.
    let failures = 0;
    while (samples.length < LATENCY_SAMPLE_COUNT) {
      let latencyMs;
      try {
        latencyMs = await measurePing(server.pingUrl, run, LATENCY_TIMEOUT_MS, {
          noCors: server.noCorsPing === true,
        });
      } catch (error) {
        failures += 1;
        if (run.aborted || failures > LATENCY_MAX_FAILURES) {
          throw error;
        }
        appendDebugEvent(card, `Latency sample lost (${normalizeProbeError(error)}); trying again.`);
        continue;
      }
      samples.push(latencyMs);
      applyState(card, {
        phase: "latency",
        running: true,
        latencyMs: roundToTenths(median(samples)),
        serverLabel: serverName(server),
        status: getSpTranslation("measuringLatency").replace("{done}", samples.length).replace("{total}", LATENCY_SAMPLE_COUNT),
      });
    }

    return {
      latencyMs: roundToTenths(median(samples)),
      samples: samples.map((value) => roundToTenths(value)),
    };
  }

  function formatElapsedSeconds(elapsedMs) {
    return `${(Math.max(0, elapsedMs) / 1000).toFixed(1)}s`;
  }

  function speedFromBytes(totalBytes, elapsedMs) {
    if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
      return 0;
    }

    const safeElapsedMs = Math.max(1, elapsedMs);
    return (
      ((totalBytes * 8) / (safeElapsedMs / 1000)) *
      OVERHEAD_COMPENSATION_FACTOR /
      1_000_000
    );
  }

  function recordThroughputSample(samples, totalBytes, currentNow) {
    return recordThroughputSampleForWindow(
      samples,
      totalBytes,
      currentNow,
      THROUGHPUT_WINDOW_MS
    );
  }

  function recordThroughputSampleForWindow(samples, totalBytes, currentNow, windowMs) {
    samples.push({
      time: currentNow,
      bytes: Math.max(0, Number(totalBytes) || 0),
    });

    while (
      samples.length > 2 &&
      currentNow - samples[0].time > windowMs
    ) {
      samples.shift();
    }
  }

  function rollingMbpsFromSamples(samples) {
    if (!Array.isArray(samples) || samples.length < 2) {
      return 0;
    }

    const first = samples[0];
    const last = samples[samples.length - 1];
    const deltaBytes = last.bytes - first.bytes;
    const deltaMs = last.time - first.time;
    if (deltaBytes <= 0 || deltaMs <= 0) {
      return 0;
    }

    return speedFromBytes(deltaBytes, deltaMs);
  }

  function createSustainedTracker() {
    return {
      bestWindow: {
        mbps: 0,
        durationMs: 0,
        sampleCount: 0,
      },
      lastImprovementAt: 0,
    };
  }

  function updateSustainedTracker(tracker, candidateWindow, currentNow) {
    const candidateMbps = Math.max(0, Number(candidateWindow?.mbps) || 0);
    if (candidateMbps <= 0) {
      return tracker.bestWindow;
    }

    const threshold = sustainedImprovementThreshold(tracker.bestWindow.mbps);
    if (
      tracker.bestWindow.mbps === 0 ||
      candidateMbps >= tracker.bestWindow.mbps + threshold
    ) {
      tracker.bestWindow = {
        mbps: candidateMbps,
        durationMs: Math.max(0, Number(candidateWindow?.durationMs) || 0),
        sampleCount: Math.max(0, Number(candidateWindow?.sampleCount) || 0),
      };
      tracker.lastImprovementAt = currentNow;
    }

    return tracker.bestWindow;
  }

  function shouldStopPhase(tracker, elapsedMs, currentNow, maxDurationMs) {
    if (elapsedMs >= maxDurationMs) {
      return true;
    }

    if (elapsedMs < MIN_PHASE_DURATION_MS || !tracker.lastImprovementAt) {
      return false;
    }

    return currentNow - tracker.lastImprovementAt >= STABILIZE_HOLD_MS;
  }

  async function runDownloadTest(card, run, server) {
    return new Promise((resolve, reject) => {
      const rawStart = nowMs();
      const graceDeadline = rawStart + DOWNLOAD_GRACE_MS;
      const measurementDeadline = graceDeadline + MAX_DOWNLOAD_DURATION_MS;
      const localXhrs = new Set();
      const throughputSamples = [];
      const measurementSamples = [];
      const warmupSamples = [];
      const sustainedTracker = createSustainedTracker();
      let measurementStart = rawStart;
      let totalLoaded = 0;
      let warmupLoaded = 0;
      let graceDone = false;
      let finished = false;
      let lastMbps = 0;
      let stableMbps = 0;
      let peakRollingMbps = 0;
      let trailingWindow = {
        mbps: 0,
        durationMs: 0,
        sampleCount: 0,
      };

      const stopStreams = () => {
        localXhrs.forEach((xhr) => {
          try {
            xhr.onprogress = null;
            xhr.onload = null;
            xhr.onerror = null;
            xhr.onabort = null;
            xhr.abort();
          } catch {}
          unregisterDownloadXhr(run, xhr);
        });
        localXhrs.clear();
      };

      const buildPhaseResult = (fallbackMbps) => {
        const bestWindow = sustainedTracker.bestWindow || {
          mbps: 0,
          durationMs: 0,
          sampleCount: 0,
        };
        const tailAverageMbps = trailingWindow.mbps || 0;
        const finalMbps =
          bestWindow.mbps || tailAverageMbps || stableMbps || fallbackMbps || 0;
        const measuredSeconds = graceDone
          ? Math.max(0, nowMs() - measurementStart) / 1000
          : 0;

        return {
          mbps: roundToTenths(finalMbps),
          debug: {
            source: "Best sustained window after grace",
            finalMbps: roundToTenths(finalMbps),
            bestSustainedMbps: roundToTenths(bestWindow.mbps),
            tailAverageMbps: roundToTenths(tailAverageMbps),
            finalCumulativeMbps: roundToTenths(stableMbps),
            finalRollingMbps: roundToTenths(lastMbps),
            peakRollingMbps: roundToTenths(peakRollingMbps),
            transferredBytes: totalLoaded,
            measuredSeconds,
            bestWindowSeconds: bestWindow.durationMs / 1000,
            tailWindowSeconds: trailingWindow.durationMs / 1000,
            tailSampleCount: trailingWindow.sampleCount,
          },
        };
      };

      const finish = (value, error) => {
        if (finished) {
          return;
        }

        finished = true;
        clearRegisteredInterval(run, intervalId);
        stopStreams();

        if (error) {
          reject(error);
          return;
        }

        resolve(buildPhaseResult(value));
      };

      const intervalId = registerInterval(run, () => {
        if (run.aborted) {
          finish(lastMbps, abortError());
          return;
        }

        const currentNow = nowMs();
        if (currentNow - rawStart < 200) {
          return;
        }

        if (!graceDone) {
          recordThroughputSampleForWindow(
            warmupSamples,
            warmupLoaded,
            currentNow,
            WARMUP_SEED_WINDOW_MS
          );
          if (currentNow >= graceDeadline) {
            const warmupRollingMbps = rollingMbpsFromSamples(warmupSamples);
            if (warmupRollingMbps > 0) {
              lastMbps = warmupRollingMbps;
              peakRollingMbps = Math.max(peakRollingMbps, lastMbps);
              applyState(card, {
                phase: "download",
                running: true,
                currentMbps: roundToTenths(lastMbps),
                downloadMbps: roundToTenths(lastMbps),
                status: getSpTranslation("testingDownload"),
              });
            }
            graceDone = true;
            if (totalLoaded > 0) {
              totalLoaded = 0;
              measurementStart = nowMs();
            }
            throughputSamples.length = 0;
            measurementSamples.length = 0;
            recordThroughputSample(throughputSamples, 0, measurementStart);
          }
          return;
        }

        const elapsedMs = Math.max(1, currentNow - measurementStart);
        recordThroughputSample(throughputSamples, totalLoaded, currentNow);
        const rollingMbps = rollingMbpsFromSamples(throughputSamples);
        const cumulativeMbps = speedFromBytes(totalLoaded, elapsedMs);
        stableMbps = cumulativeMbps;
        lastMbps = rollingMbps > 0 ? rollingMbps : cumulativeMbps;
        peakRollingMbps = Math.max(peakRollingMbps, lastMbps);
        recordMeasurementSample(measurementSamples, {
          time: currentNow,
          bytes: totalLoaded,
          rollingMbps: lastMbps,
          cumulativeMbps,
        });
        trailingWindow = summarizeTrailingWindow(measurementSamples);
        updateSustainedTracker(
          sustainedTracker,
          findBestSustainedWindow(measurementSamples),
          currentNow
        );
        applyState(card, {
          phase: "download",
          running: true,
          currentMbps: roundToTenths(lastMbps),
          downloadMbps: roundToTenths(lastMbps),
          status: getSpTranslation("downloadTimed").replace("{time}", formatElapsedSeconds(elapsedMs)),
        });

        if (shouldStopPhase(sustainedTracker, elapsedMs, currentNow, MAX_DOWNLOAD_DURATION_MS)) {
          finish(
            sustainedTracker.bestWindow.mbps ||
              trailingWindow.mbps ||
              stableMbps ||
              lastMbps
          );
        }
      }, UPDATE_INTERVAL_MS);

      const launchStream = (streamIndex, delayMs) => {
        registerTimeout(
          run,
          () => {
            const sendNext = () => {
              if (finished || run.aborted || nowMs() >= measurementDeadline) {
                return;
              }

              const xhr = new XMLHttpRequest();
              let prevLoaded = 0;
              localXhrs.add(xhr);
              run.downloadXhrs.add(xhr);

              const cleanup = () => {
                xhr.onprogress = null;
                xhr.onload = null;
                xhr.onerror = null;
                xhr.onabort = null;
                localXhrs.delete(xhr);
                unregisterDownloadXhr(run, xhr);
              };

              xhr.onprogress = (event) => {
                const diff = event.loaded - prevLoaded;
                if (diff > 0) {
                  if (graceDone) {
                    totalLoaded += diff;
                  } else {
                    warmupLoaded += diff;
                  }
                }
                prevLoaded = event.loaded;
              };

              xhr.onload = () => {
                const isRefused = xhr.status < 200 || xhr.status >= 300;
                try {
                  xhr.abort();
                } catch {}
                cleanup();
                if (isRefused) {
                  registerTimeout(run, sendNext, AFTER_FAILURE_MS);
                } else {
                  sendNext();
                }
              };

              xhr.onerror = () => {
                cleanup();
                registerTimeout(run, sendNext, AFTER_FAILURE_MS);
              };

              xhr.onabort = cleanup;

              try {
                xhr.responseType = "arraybuffer";
              } catch {}

              try {
                xhr.open(
                  "GET",
                  appendQuery(server.downloadUrl, {
                    cors: "true",
                    r: randomToken(),
                    ckSize: String(DOWNLOAD_CHUNK_MB),
                  }),
                  true
                );
                xhr.send();
              } catch (error) {
                cleanup();
                if (!finished && !run.aborted && !isAbortError(error)) {
                  sendNext();
                }
              }
            };

            sendNext();
          },
          1 + delayMs
        );
      };

      for (let index = 0; index < DOWNLOAD_STREAMS; index += 1) {
        launchStream(index, DOWNLOAD_STREAM_DELAY_MS * index);
      }

      registerTimeout(
        run,
        () =>
          finish(
            sustainedTracker.bestWindow.mbps ||
              trailingWindow.mbps ||
              stableMbps ||
              lastMbps
          ),
        DOWNLOAD_GRACE_MS + MAX_DOWNLOAD_DURATION_MS + 1600
      );
    });
  }

  async function runUploadTest(card, run, server) {
    await warmUpUploadServer(run, server);
    if (run.aborted) {
      throw abortError();
    }

    return new Promise((resolve, reject) => {
      const uploadStrategy = getUploadStrategy();
      const rawStart = nowMs();
      const graceDeadline = rawStart + UPLOAD_GRACE_MS;
      const measurementDeadline = graceDeadline + MAX_UPLOAD_DURATION_MS;
      const localXhrs = new Set();
      const payload = getUploadPayload(uploadStrategy.payloadBytes);
      const throughputSamples = [];
      const measurementSamples = [];
      const warmupSamples = [];
      const sustainedTracker = createSustainedTracker();
      let measurementStart = rawStart;
      let totalLoaded = 0;
      let warmupLoaded = 0;
      let graceDone = false;
      let finished = false;
      let lastMbps = 0;
      let stableMbps = 0;
      let peakRollingMbps = 0;
      let trailingWindow = {
        mbps: 0,
        durationMs: 0,
        sampleCount: 0,
      };

      const stopStreams = () => {
        localXhrs.forEach((xhr) => {
          try {
            xhr.abort();
          } catch {}
          unregisterUploadXhr(run, xhr);
        });
        localXhrs.clear();
      };

      const buildPhaseResult = (fallbackMbps) => {
        const bestWindow = sustainedTracker.bestWindow || {
          mbps: 0,
          durationMs: 0,
          sampleCount: 0,
        };
        const tailAverageMbps = trailingWindow.mbps || 0;
        const finalMbps =
          bestWindow.mbps || tailAverageMbps || stableMbps || fallbackMbps || 0;
        const measuredSeconds = graceDone
          ? Math.max(0, nowMs() - measurementStart) / 1000
          : 0;

        return {
          mbps: roundToTenths(finalMbps),
          debug: {
            source: uploadStrategy.source,
            finalMbps: roundToTenths(finalMbps),
            bestSustainedMbps: roundToTenths(bestWindow.mbps),
            tailAverageMbps: roundToTenths(tailAverageMbps),
            finalCumulativeMbps: roundToTenths(stableMbps),
            finalRollingMbps: roundToTenths(lastMbps),
            peakRollingMbps: roundToTenths(peakRollingMbps),
            transferredBytes: totalLoaded,
            measuredSeconds,
            bestWindowSeconds: bestWindow.durationMs / 1000,
            tailWindowSeconds: trailingWindow.durationMs / 1000,
            tailSampleCount: trailingWindow.sampleCount,
          },
        };
      };

      const finish = (value, error) => {
        if (finished) {
          return;
        }

        finished = true;
        clearRegisteredInterval(run, intervalId);
        stopStreams();

        if (error) {
          reject(error);
          return;
        }

        resolve(buildPhaseResult(value));
      };

      const intervalId = registerInterval(run, () => {
        if (run.aborted) {
          finish(lastMbps, abortError());
          return;
        }

        const currentNow = nowMs();
        if (currentNow - rawStart < 200) {
          return;
        }

        if (!graceDone) {
          recordThroughputSampleForWindow(
            warmupSamples,
            warmupLoaded,
            currentNow,
            WARMUP_SEED_WINDOW_MS
          );
          if (currentNow >= graceDeadline) {
            const warmupRollingMbps = rollingMbpsFromSamples(warmupSamples);
            if (warmupRollingMbps > 0) {
              lastMbps = warmupRollingMbps;
              peakRollingMbps = Math.max(peakRollingMbps, lastMbps);
              applyState(card, {
                phase: "upload",
                running: true,
                currentMbps: roundToTenths(lastMbps),
                uploadMbps: roundToTenths(lastMbps),
                status: getSpTranslation("testingUpload"),
              });
            }
            graceDone = true;
            if (totalLoaded > 0) {
              totalLoaded = 0;
              measurementStart = nowMs();
            }
            throughputSamples.length = 0;
            measurementSamples.length = 0;
            recordThroughputSample(throughputSamples, 0, measurementStart);
          }
          return;
        }

        const elapsedMs = Math.max(1, currentNow - measurementStart);
        recordThroughputSample(throughputSamples, totalLoaded, currentNow);
        const rollingMbps = rollingMbpsFromSamples(throughputSamples);
        const cumulativeMbps = speedFromBytes(totalLoaded, elapsedMs);
        stableMbps = cumulativeMbps;
        lastMbps = rollingMbps > 0 ? rollingMbps : cumulativeMbps;
        peakRollingMbps = Math.max(peakRollingMbps, lastMbps);
        recordMeasurementSample(measurementSamples, {
          time: currentNow,
          bytes: totalLoaded,
          rollingMbps: lastMbps,
          cumulativeMbps,
        });
        trailingWindow = summarizeTrailingWindow(measurementSamples);
        updateSustainedTracker(
          sustainedTracker,
          findBestSustainedWindow(measurementSamples),
          currentNow
        );
        applyState(card, {
          phase: "upload",
          running: true,
          currentMbps: roundToTenths(lastMbps),
          uploadMbps: roundToTenths(lastMbps),
          status: getSpTranslation("uploadTimed").replace("{time}", formatElapsedSeconds(elapsedMs)),
        });

        if (shouldStopPhase(sustainedTracker, elapsedMs, currentNow, MAX_UPLOAD_DURATION_MS)) {
          finish(
            sustainedTracker.bestWindow.mbps ||
              trailingWindow.mbps ||
              stableMbps ||
              lastMbps
          );
        }
      }, UPDATE_INTERVAL_MS);

      appendDebugEvent(
        card,
        `Upload strategy: ${uploadStrategy.debugLabel} (${uploadStrategy.streamCount} stream${
          uploadStrategy.streamCount === 1 ? "" : "s"
        }, ${Math.round(uploadStrategy.payloadBytes / 1024)} KB payloads).`
      );

      const launchStream = (streamIndex, delayMs) => {
        registerTimeout(
          run,
          () => {
            const sendNext = () => {
              if (finished || run.aborted || nowMs() >= measurementDeadline) {
                return;
              }

              const xhr = new XMLHttpRequest();
              let prevLoaded = 0;
              localXhrs.add(xhr);
              run.uploadXhrs.add(xhr);

              const cleanup = () => {
                try {
                  xhr.upload.onprogress = null;
                  xhr.upload.onload = null;
                  xhr.upload.onerror = null;
                } catch {}
                xhr.onload = null;
                xhr.onerror = null;
                xhr.onabort = null;
                localXhrs.delete(xhr);
                unregisterUploadXhr(run, xhr);
              };

              if (uploadStrategy.useSmallChunkWorkaround) {
                const countChunk = () => {
                  if (graceDone) {
                    totalLoaded += payload.size;
                  } else {
                    warmupLoaded += payload.size;
                  }
                };

                const handleComplete = (countBytes) => {
                  if (countBytes) {
                    countChunk();
                  }
                  cleanup();
                  if (!finished && !run.aborted) {
                    sendNext();
                  }
                };

                xhr.onload = () => {
                  handleComplete(true);
                };

                xhr.onerror = () => {
                  handleComplete(true);
                };
              } else {
                xhr.upload.onprogress = (event) => {
                  const diff = event.loaded - prevLoaded;
                  if (diff > 0) {
                    if (graceDone) {
                      totalLoaded += diff;
                    } else {
                      warmupLoaded += diff;
                    }
                  }
                  prevLoaded = event.loaded;
                };

                xhr.upload.onload = () => {
                  cleanup();
                  sendNext();
                };

                xhr.upload.onerror = () => {
                  cleanup();
                  registerTimeout(run, sendNext, AFTER_FAILURE_MS);
                };
              }

              xhr.onabort = cleanup;

              try {
                xhr.open(
                  "POST",
                  appendQuery(server.uploadUrl, {
                    cors: "true",
                    r: randomToken(),
                  }),
                  true
                );
                if (!server.plainUpload) {
          xhr.setRequestHeader("Content-Encoding", "identity");
        }
                xhr.send(payload);
              } catch (error) {
                cleanup();
                if (!finished && !run.aborted && !isAbortError(error)) {
                  sendNext();
                }
              }
            };

            sendNext();
          },
          delayMs + streamIndex
        );
      };

      for (let index = 0; index < uploadStrategy.streamCount; index += 1) {
        launchStream(index, uploadStrategy.streamDelayMs * index);
      }

      registerTimeout(
        run,
        () =>
          finish(
            sustainedTracker.bestWindow.mbps ||
              trailingWindow.mbps ||
              stableMbps ||
              lastMbps
          ),
        UPLOAD_GRACE_MS + MAX_UPLOAD_DURATION_MS + 1600
      );
    });
  }

  // M-Lab's ndt7 test (github.com/m-lab/ndt-server/blob/main/spec/ndt7-protocol.md):
  // the locate service names the nearest server with short-lived URLs, then
  // each direction is one WebSocket that the server ends after about ten
  // seconds. Its result is the average over the whole transfer, as M-Lab
  // reports it.
  const MLAB_LOCATE_URL =
    "https://locate.measurementlab.net/v2/nearest/ndt/ndt7?client_name=degoog-speedtest";
  const NDT7_PROTOCOL = "net.measurementlab.ndt.v7";
  const NDT7_UPLOAD_MS = 10000;
  const NDT7_MAX_PHASE_MS = 14000;
  const NDT7_MAX_MESSAGE_BYTES = 1 << 24;

  async function locateMlabServer(run) {
    const controller = new AbortController();
    run.fetchControllers.add(controller);
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(MLAB_LOCATE_URL, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`M-Lab locate answered ${response.status}.`);
      }
      const data = await response.json();
      for (const result of data?.results || []) {
        const download = result?.urls?.["wss:///ndt/v7/download"];
        const upload = result?.urls?.["wss:///ndt/v7/upload"];
        if (download && upload) {
          const place = [result.location?.city, result.location?.country]
            .filter(Boolean)
            .join(", ");
          const host = new URL(download).host;
          return {
            download,
            upload,
            place,
            machine: String(result.machine || ""),
            // The server root answers 200 without an access token.
            pingUrl: `https://${host}/`,
          };
        }
      }
      throw new Error("M-Lab has no server available.");
    } catch (error) {
      if (run.aborted) {
        throw abortError();
      }
      throw isAbortError(error) ? new Error("M-Lab locate timed out.") : error;
    } finally {
      window.clearTimeout(timeoutId);
      unregisterFetchController(run, controller);
    }
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    // A browser may compress WebSocket messages, so the payload is random.
    for (let offset = 0; offset < length; offset += 65536) {
      crypto.getRandomValues(bytes.subarray(offset, Math.min(length, offset + 65536)));
    }
    return bytes;
  }

  function runNdt7Phase(card, run, url, direction, onLatency) {
    return new Promise((resolve, reject) => {
      let socket;
      try {
        socket = new WebSocket(url, NDT7_PROTOCOL);
      } catch (error) {
        reject(error);
        return;
      }
      socket.binaryType = "arraybuffer";
      run.sockets.add(socket);

      const upload = direction === "upload";
      let startedAt = 0;
      let clientBytes = 0;
      let serverMbps = 0;
      let finished = false;
      let messageSize = 1 << 13;
      let payload = null;
      let pumpId = null;

      const measuredMbps = () => {
        const elapsedMs = startedAt ? nowMs() - startedAt : 0;
        if (elapsedMs <= 0) return 0;
        const bytes = upload ? clientBytes - socket.bufferedAmount : clientBytes;
        return (Math.max(0, bytes) * 8) / elapsedMs / 1000;
      };

      const finish = (error) => {
        if (finished) return;
        finished = true;
        clearRegisteredInterval(run, intervalId);
        if (pumpId !== null) clearRegisteredInterval(run, pumpId);
        window.clearTimeout(capId);
        run.timeouts.delete(capId);
        run.sockets.delete(socket);
        const mbps = upload && serverMbps > 0 ? serverMbps : measuredMbps();
        const measuredSeconds = startedAt ? (nowMs() - startedAt) / 1000 : 0;
        try {
          socket.close();
        } catch {}
        if (error) {
          reject(error);
          return;
        }
        if (!(mbps > 0)) {
          reject(new Error("M-Lab ended the test before any data moved."));
          return;
        }
        resolve({
          mbps: roundToTenths(mbps),
          debug: {
            source: upload
              ? "M-Lab ndt7, bytes the server received over the whole test"
              : "M-Lab ndt7, bytes received over the whole test",
            finalMbps: roundToTenths(mbps),
            finalCumulativeMbps: roundToTenths(measuredMbps()),
            transferredBytes: clientBytes,
            measuredSeconds,
          },
        });
      };

      const pump = () => {
        if (finished || socket.readyState !== WebSocket.OPEN) return;
        if (nowMs() - startedAt >= NDT7_UPLOAD_MS) {
          finish();
          return;
        }
        while (socket.bufferedAmount < 7 * messageSize) {
          socket.send(payload);
          clientBytes += messageSize;
          if (messageSize < NDT7_MAX_MESSAGE_BYTES && messageSize < clientBytes / 16) {
            messageSize *= 2;
            payload = randomBytes(messageSize);
          }
        }
      };

      socket.onopen = () => {
        startedAt = nowMs();
        if (upload) {
          payload = randomBytes(messageSize);
          pumpId = registerInterval(run, pump, 10);
          pump();
        }
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== "string") {
          clientBytes += event.data.byteLength || 0;
          return;
        }
        if (!upload) clientBytes += event.data.length;
        try {
          const measurement = JSON.parse(event.data);
          const minRtt = Number(measurement?.TCPInfo?.MinRTT);
          if (minRtt > 0) onLatency(minRtt / 1000);
          const appBytes = Number(measurement?.AppInfo?.NumBytes);
          const appMicros = Number(measurement?.AppInfo?.ElapsedTime);
          if (upload && appBytes > 0 && appMicros > 0) {
            serverMbps = (appBytes * 8) / appMicros;
          }
        } catch {}
      };

      socket.onerror = () => finish(new Error("The M-Lab server connection failed."));
      socket.onclose = () => finish();

      const intervalId = registerInterval(run, () => {
        if (run.aborted) {
          finish(abortError());
          return;
        }
        if (!startedAt) return;
        const mbps = roundToTenths(upload && serverMbps > 0 ? serverMbps : measuredMbps());
        applyState(card, {
          phase: direction,
          running: true,
          currentMbps: mbps,
          [upload ? "uploadMbps" : "downloadMbps"]: mbps,
          status: getSpTranslation(upload ? "uploadTimed" : "downloadTimed").replace(
            "{time}",
            formatElapsedSeconds(nowMs() - startedAt)
          ),
        });
      }, UPDATE_INTERVAL_MS);

      const capId = registerTimeout(run, () => finish(), NDT7_MAX_PHASE_MS);
    });
  }

  async function runNdt7Test(card, run, server) {
    applyState(card, {
      phase: "preflight",
      status: getSpTranslation("locatingMlab"),
    });
    const target = server.target || (await locateMlabServer(run));
    const serverLabel = target.place ? `M-Lab · ${target.place}` : serverName(server);
    setDebugServerSelection(card, { selectedServerLabel: `${serverLabel} (${target.machine})` });
    appendDebugEvent(card, `M-Lab located ${target.machine || "a server"}.`);

    // Latency is timed from the browser, like every other server. M-Lab's own
    // TCPInfo.MinRTT only reaches the nearest TCP endpoint, which behind a VPN
    // exit, iCloud Private Relay or a company proxy is the relay, not the
    // viewer; it is kept as a fallback when the browser can't time the server.
    let latencyMs = null;
    let measuredInBrowser = false;
    const pingServer = { ...server, label: serverLabel, labelKey: "", pingUrl: target.pingUrl, noCorsPing: true };
    try {
      // The first request pays for DNS, TCP and TLS; it isn't a sample.
      await measurePing(target.pingUrl, run, LATENCY_TIMEOUT_MS, { noCors: true });
      const latencyResult = await measureLatency(card, run, pingServer, null);
      latencyMs = latencyResult.latencyMs;
      measuredInBrowser = true;
      setDebugLatency(card, latencyMs, latencyResult.samples);
      appendDebugEvent(
        card,
        `Latency median ${formatLatency(latencyMs)} from samples ${latencyResult.samples
          .map((value) => formatLatency(value))
          .join(", ")}.`
      );
    } catch (error) {
      if (run.aborted) {
        throw error;
      }
      appendDebugEvent(card, `Browser latency to M-Lab failed (${normalizeProbeError(error)}); using M-Lab's own measurement.`);
    }
    const onLatency = (value) => {
      if (measuredInBrowser) {
        return;
      }
      if (latencyMs === null || value < latencyMs) {
        latencyMs = roundToTenths(value);
        setDebugLatency(card, latencyMs, [latencyMs]);
        applyState(card, { latencyMs });
      }
    };

    applyState(card, {
      phase: "download",
      running: true,
      currentMbps: 0,
      serverLabel,
      status: getSpTranslation("testingDownload"),
    });
    const download = await runNdt7Phase(card, run, target.download, "download", onLatency);
    setDebugPhase(card, "download", download.debug);
    applyState(card, {
      phase: "upload",
      running: true,
      currentMbps: 0,
      downloadMbps: download.mbps,
      status: getSpTranslation("testingUpload"),
    });
    const uploadResult = await runNdt7Phase(card, run, target.upload, "upload", onLatency);
    setDebugPhase(card, "upload", uploadResult.debug);
    return {
      downloadMbps: download.mbps,
      uploadMbps: uploadResult.mbps,
      latencyMs,
      serverLabel,
    };
  }

  async function startTest(card) {
    if (card.dataset.speedtestRunning === "true") {
      return;
    }

    const previousRun = card._speedtestRun;
    if (previousRun) {
      previousRun.abort();
    }

    const run = createRunContext();
    card._speedtestRun = run;
    card.dataset.speedtestRunning = "true";

    const serverSelect = card.querySelector("[data-speedtest-server-select]");
    const selectedServerId = serverSelect?.value || AUTO_SERVER_ID;
    const selectedServerLabel =
      serverSelect?.selectedOptions?.[0]?.textContent?.trim() || "";
    const servers = getServers(card);
    const actualServers = servers.filter((server) => !server.auto);
    const autoCandidates = getAutoCandidates(card);
    const requestedServerLabel =
      selectedServerId === AUTO_SERVER_ID
        ? getSpTranslation("autoServer")
        : selectedServerLabel;

    resetDebugData(card, requestedServerLabel);
    appendDebugEvent(
      card,
      selectedServerId === AUTO_SERVER_ID
        ? "Automatic server selection requested."
        : `Manual server selected: ${requestedServerLabel}.`
    );

    applyState(card, {
      phase: "preflight",
      running: true,
      currentMbps: 0,
      uploadMbps: 0,
      downloadMbps: 0,
      latencyMs: null,
      serverLabel:
        selectedServerId === AUTO_SERVER_ID
          ? getSpTranslation("selectingServer")
          : selectedServerLabel,
      assessment: "",
      status:
        selectedServerId === AUTO_SERVER_ID
          ? getSpTranslation("selectingServerProgress")
          : getSpTranslation("preparingServer").replace("{server}", selectedServerLabel),
    });

    try {
      if (!actualServers.length) {
        throw new Error(getSpTranslation("noServers"));
      }

      let chosenServer = null;
      let selectionLatencyMs = null;

      if (selectedServerId === AUTO_SERVER_ID) {
        const selection = await selectBestServer(card, run, autoCandidates);
        chosenServer = selection.server;
        selectionLatencyMs = selection.latencyMs;
      } else {
        chosenServer = actualServers.find((server) => server.id === selectedServerId);
        if (!chosenServer) {
          throw new Error(getSpTranslation("serverUnavailable"));
        }
      }
      if (chosenServer.kind === "ndt7") {
        const result = await runNdt7Test(card, run, chosenServer);
        if (run.aborted) {
          return;
        }
        applyState(card, {
          phase: "complete",
          running: false,
          currentMbps: result.downloadMbps,
          downloadMbps: result.downloadMbps,
          uploadMbps: result.uploadMbps,
          latencyMs: result.latencyMs,
          serverLabel: result.serverLabel,
          assessment: buildAssessment(result.downloadMbps),
          status: "",
        });
        appendDebugEvent(
          card,
          `Completed with download ${formatDebugMbps(result.downloadMbps)} and upload ${formatDebugMbps(
            result.uploadMbps
          )}.`
        );
        return;
      }
      if (selectedServerId !== AUTO_SERVER_ID) {
        const manualProbe = await probeServer(chosenServer, run, 1 + LATENCY_MAX_FAILURES, LATENCY_TIMEOUT_MS, { stopOnAnswer: true });
        selectionLatencyMs = manualProbe.latencyMs;
        if (!Number.isFinite(selectionLatencyMs)) {
          throw new Error(
            getSpTranslation("serverNoPing").replace("{error}", manualProbe.error || "—")
          );
        }
      }

      const serverLabel = serverName(chosenServer);
      setDebugServerSelection(card, {
        selectedServerLabel: serverLabel,
        selectionLatencyMs,
      });
      appendDebugEvent(
        card,
        `Using ${serverLabel} with selection ping ${formatLatency(
          selectionLatencyMs
        )}.`
      );

      // A manual server's only ping so far included the TLS handshake, so it
      // isn't a latency sample; Automatic's winner was pinged again warm.
      const latencyResult = await measureLatency(
        card,
        run,
        chosenServer,
        selectedServerId === AUTO_SERVER_ID ? selectionLatencyMs : null
      );
      const latencyMs = latencyResult.latencyMs;
      setDebugLatency(card, latencyMs, latencyResult.samples);
      appendDebugEvent(
        card,
        `Latency median ${formatLatency(latencyMs)} from samples ${latencyResult.samples
          .map((value) => formatLatency(value))
          .join(", ")}.`
      );

      applyState(card, {
        phase: "download",
        running: true,
        currentMbps: 0,
        uploadMbps: 0,
        downloadMbps: 0,
        latencyMs,
        serverLabel,
        status: getSpTranslation("testingDownload"),
      });

      const downloadResult = await runDownloadTest(card, run, chosenServer);
      const downloadMbps = downloadResult.mbps;
      setDebugPhase(card, "download", downloadResult.debug);
      appendDebugEvent(
        card,
        `Download final ${formatDebugMbps(
          downloadResult.debug.finalMbps
        )} from best sustained ${formatDebugMbps(
          downloadResult.debug.bestSustainedMbps
        )}; trailing comparison ${formatDebugMbps(
          downloadResult.debug.tailAverageMbps
        )}; cumulative comparison ${formatDebugMbps(
          downloadResult.debug.finalCumulativeMbps
        )}.`
      );

      applyState(card, {
        phase: "upload",
        running: true,
        currentMbps: 0,
        downloadMbps,
        latencyMs,
        serverLabel,
        status: getSpTranslation("testingUpload"),
      });

      const uploadResult = await runUploadTest(card, run, chosenServer);
      const uploadMbps = uploadResult.mbps;
      setDebugPhase(card, "upload", uploadResult.debug);
      appendDebugEvent(
        card,
        `Upload final ${formatDebugMbps(
          uploadResult.debug.finalMbps
        )} from best sustained ${formatDebugMbps(
          uploadResult.debug.bestSustainedMbps
        )}; trailing comparison ${formatDebugMbps(
          uploadResult.debug.tailAverageMbps
        )}; cumulative comparison ${formatDebugMbps(
          uploadResult.debug.finalCumulativeMbps
        )}.`
      );

      if (run.aborted) {
        return;
      }

      applyState(card, {
        phase: "complete",
        running: false,
        currentMbps: downloadMbps,
        downloadMbps,
        uploadMbps,
        latencyMs,
        serverLabel,
        assessment: buildAssessment(downloadMbps),
        status: "",
      });
      appendDebugEvent(
        card,
        `Completed with download ${formatDebugMbps(downloadMbps)} and upload ${formatDebugMbps(
          uploadMbps
        )}.`
      );
    } catch (error) {
      if (run.aborted || isAbortError(error)) {
        return;
      }

      appendDebugEvent(
        card,
        `Error: ${
          error instanceof Error
            ? error.message
            : getSpTranslation("errorStart")
        }`
      );

      applyState(card, {
        phase: "error",
        running: false,
        status: getSpTranslation("errorStart"),
        assessment:
          getSpTranslation("errorRestart"),
      });
    } finally {
      if (card._speedtestRun === run) {
        run.dispose();
        card.dataset.speedtestRunning = "false";
        const state = card._speedtestState || initialState();
        updateButton(card, state);
      }
    }
  }

  function initCard(card) {
    if (!(card instanceof HTMLElement) || card.dataset.speedtestBound === "true") {
      return;
    }

    card.dataset.speedtestBound = "true";
    populateServerSelect(card);
    card._speedtestState = initialState();
    renderCard(card, card._speedtestState);

    const button = card.querySelector("[data-speedtest-action]");
    const cancelButton = card.querySelector("[data-speedtest-cancel]");
    const serverSelect = card.querySelector("[data-speedtest-server-select]");
    const mlabNotice = card.querySelector("[data-speedtest-mlab-notice]");
    const mlabAutoNotice = card.querySelector("[data-speedtest-mlab-auto-notice]");
    if (serverSelect && mlabNotice) {
      const syncNotice = () => {
        mlabNotice.hidden = serverSelect.value !== "mlab";
        if (mlabAutoNotice) {
          mlabAutoNotice.hidden =
            serverSelect.value !== AUTO_SERVER_ID || !mlabJoinsAutomatic(card);
        }
      };
      serverSelect.addEventListener("change", syncNotice);
      syncNotice();
    }
    if (button) {
      button.addEventListener("click", () => startTest(card));
    }
    if (cancelButton) {
      cancelButton.addEventListener("click", () => cancelTest(card));
    }
    // Only a bang search (!speed) starts a run without a click. A run opens
    // several large downloads, so a card in a background tab waits until the
    // tab is shown.
    if (card.dataset.speedtestAutostart === "true") {
      const startWhenVisible = () => {
        if (document.visibilityState === "hidden") return false;
        document.removeEventListener("visibilitychange", startWhenVisible);
        if (card.isConnected && card.dataset.speedtestRunning !== "true") startTest(card);
        return true;
      };
      if (!startWhenVisible()) document.addEventListener("visibilitychange", startWhenVisible);
    }
  }

  function initAll(root = document) {
    if (root instanceof HTMLElement && root.matches(CARD_SELECTOR)) {
      initCard(root);
    }

    root.querySelectorAll?.(CARD_SELECTOR).forEach(initCard);
  }

  function boot() {
    initAll();

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.removedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          if (node.matches(CARD_SELECTOR)) disposeCard(node);
          node.querySelectorAll?.(CARD_SELECTOR).forEach(disposeCard);
        });
        mutation.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) {
            return;
          }

          initAll(node);
        });
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
