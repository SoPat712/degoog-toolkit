import { inMbps, inMs } from "./figures.client.js";

const MOST_EVENTS = 40;

const inMegabytes = (bytes) => (bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : "--");
const inSeconds = (value = 0) => `${value.toFixed(2)} s`;
const bySize = (width, height) => (width > 0 && height > 0 ? `${width} x ${height}` : "");

// Chrome's name is in every browser that is built on it, and Safari's in Chrome's.
const BROWSERS = [["Edge", /Edg\/([\d.]+)/], ["Opera", /OPR\/([\d.]+)/], ["Firefox", /Firefox\/([\d.]+)/], ["Chrome", /Chrome\/([\d.]+)/], ["Safari", /Version\/([\d.]+).*Safari\//]];

function browserName(userAgent) {
  const [name, pattern] = BROWSERS.find(([, each]) => each.test(userAgent)) ?? [];
  return name ? `${name} ${userAgent.match(pattern)[1]}` : userAgent;
}

function deviceName({ userAgent, platform, maxTouchPoints }) {
  if (/iPhone/i.test(userAgent)) return "iPhone";
  if (/iPad/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "iPad";
  if (/Android/i.test(userAgent)) return /Mobile/i.test(userAgent) ? "Android phone" : "Android tablet";
  if (/Windows/i.test(platform)) return "Windows device";
  if (/Mac/i.test(platform)) return "Mac";
  return /Linux/i.test(platform) ? "Linux device" : "";
}

export const startReport = (details) => ({
  startedAt: new Date().toLocaleString(),
  startedMs: performance.now(),
  browser: browserName(navigator.userAgent),
  device: deviceName(navigator),
  platform: navigator.platform,
  locale: navigator.language,
  viewport: bySize(window.innerWidth, window.innerHeight),
  screen: bySize(screen.width, screen.height),
  pixelRatio: window.devicePixelRatio,
  userAgent: navigator.userAgent,
  latencySamples: [],
  phases: {},
  events: [],
  ...details,
});

/** The report with one more line in its log. That stays in English, like the errors it quotes. */
export function withEvent(report, message) {
  const seconds = ((performance.now() - report.startedMs) / 1000).toFixed(1);
  return { ...report, events: [...report.events, `[+${seconds}s] ${message}`].slice(-MOST_EVENTS) };
}

export function reportText(report, t) {
  if (!report) return [t("runToCapture"), "", t("report.preview")].join("\n");

  const line = (key, value) => `${t(`report.${key}`)}: ${value || t("report.unknown")}`;
  const phase = (name) => {
    const found = report.phases[name];
    if (!found) return [];
    return [
      "",
      `${t(name)}:`,
      ...[
        line("source", found.source),
        line("finalResult", inMbps(found.finalMbps)),
        line("bestWindow", inMbps(found.bestSustainedMbps)),
        line("trailingAverage", inMbps(found.tailAverageMbps)),
        line("cumulative", inMbps(found.finalCumulativeMbps)),
        line("rolling", inMbps(found.finalRollingMbps)),
        line("peakRolling", inMbps(found.peakRollingMbps)),
        line("transferred", inMegabytes(found.transferredBytes)),
        line("measuredTime", inSeconds(found.measuredSeconds)),
        line("bestWindowLength", inSeconds(found.bestWindowSeconds)),
        line("trailingWindowLength", inSeconds(found.tailWindowSeconds)),
        line("trailingWindowSamples", String(found.tailSampleCount ?? 0)),
      ].map((each) => `  ${each}`),
    ];
  };

  return [
    line("started", report.startedAt),
    ...["pluginVersion", "browser", "device", "platform", "locale", "viewport", "screen", "pixelRatio", "userAgent", "availableServers"].map((key) => line(key, report[key])),
    line("serverListSource", t("report.builtIn")),
    line("requestedServer", report.requestedServer),
    line("selectedServer", report.selectedServer || t("report.pendingSelection")),
    line("selectionPing", inMs(report.selectionMs)),
    ...(report.latencySamples.length ? [
      line("latencySamples", report.latencySamples.map(inMs).join(", ")),
      line("latencyMedian", inMs(report.latencyMs)),
    ] : []),
    ...phase("download"),
    ...phase("upload"),
    ...(report.events.length ? ["", `${t("report.events")}:`, ...report.events] : []),
  ].join("\n");
}
