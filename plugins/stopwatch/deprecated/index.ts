import { loadPhrases, readRequest } from "../timer-request.ts";
import { listTones, loadTones, sendTone, sendToneList, usualTone } from "../tones.ts";

let template = "";

const DEFAULT_STOPWATCH_CYCLE_SECONDS = 60;
const STOPWATCH_CYCLE_OPTIONS = new Set(["60", "300", "3600"]);

let enabled = true;
let stopwatchCycleSeconds = DEFAULT_STOPWATCH_CYCLE_SECONDS;
let pluginRouteBase = "";

// Links stay on this instance when degoog is served under a sub-path.
function basePath() {
  const raw = String(globalThis.process?.env?.DEGOOG_BASE_URL || "").trim().replace(/\/+$/, "");
  try {
    const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
    return /^(?:\/[\w.~%-]+)+$/.test(path) ? path : "";
  } catch {
    return "";
  }
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

const soundUrl = (file) => `${withBasePath(pluginRouteBase)}/sounds/file?f=${encodeURIComponent(file)}`;

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the timer and stopwatch card for matching queries.",
  },
  {
    key: "stopwatchCycle",
    label: "Stopwatch ring cycle",
    type: "select",
    options: ["60", "300", "3600"],
    default: String(DEFAULT_STOPWATCH_CYCLE_SECONDS),
    description:
      "Seconds per stopwatch progress ring. A short tick plays each time a ring completes.",
  },
];

function setPluginRouteBase(ctx) {
  if (ctx?.apiBase) {
    pluginRouteBase = ctx.apiBase;
  } else if (typeof ctx?.routeUrl === "function") {
    pluginRouteBase = ctx.routeUrl();
  } else {
    const dir = typeof ctx?.dir === "string" ? ctx.dir : "";
    const folder = dir.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop();
    const prefix = ["", "api", "plugin"].join("/");
    pluginRouteBase = folder
      ? `${prefix}/${encodeURIComponent(folder)}`
      : `${prefix}/stopwatch`;
  }
}

function escAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function escHtml(value) {
  return escAttr(value);
}

function renderAlarmToneOptions(selected) {
  return listTones(soundUrl)
    .map((sound) => {
      const isSelected = sound.id === selected ? " selected" : "";
      return `<option value="${escAttr(sound.id)}"${isSelected}>${escHtml(sound.label)}</option>`;
    })
    .join("");
}

function renderAlarmToneBar() {
  if (!listTones(soundUrl).length) return "";
  return `<div class="timer-tone-bar" data-timer-tone-bar>
    <label class="timer-tone-label" for="timer-alarm-tone-select">{{ t:plugin-stopwatch.alarmTone }}</label>
    <select
      id="timer-alarm-tone-select"
      class="timer-tone-select"
      data-timer-alarm-select
      aria-label="{{ t:plugin-stopwatch.alarmTone }}"
    >${renderAlarmToneOptions(usualTone())}</select>
  </div>`;
}

function configureSettings(settings) {
  enabled = settings?.enabled !== false && settings?.enabled !== "false";
  const nextCycle = String(settings?.stopwatchCycle || DEFAULT_STOPWATCH_CYCLE_SECONDS);
  stopwatchCycleSeconds = STOPWATCH_CYCLE_OPTIONS.has(nextCycle)
    ? Number(nextCycle)
    : DEFAULT_STOPWATCH_CYCLE_SECONDS;
}

function renderTemplate(request) {
  const soundsJson = JSON.stringify(listTones(soundUrl));
  return (template || "")
    .replaceAll("{{duration_seconds}}", String(request.durationSeconds))
    .replaceAll("{{mode}}", request.mode)
    .replaceAll("{{autostart}}", request.autostart ? "true" : "false")
    .replaceAll("{{stopwatch_cycle_seconds}}", String(stopwatchCycleSeconds))
    .replaceAll("{{alarm_tone}}", escAttr(usualTone()))
    .replaceAll("{{alarm_sounds_json}}", escAttr(soundsJson))
    .replaceAll("{{alarm_tone_bar}}", renderAlarmToneBar());
}

export const slot = {
  id: "stopwatch",
  name: "Timer / Stopwatch",
  description:
    "Compact timer and stopwatch with smooth circular progress, editable timer duration, and optional sound.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["knowledge-panel", "above-results"],
  settingsSchema,

  async init(ctx) {
    setPluginRouteBase(ctx);
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    if (ctx?.dir) await loadTones(ctx.dir);
    await loadPhrases(ctx);
  },

  configure(settings) {
    configureSettings(settings);
  },

  trigger(query) {
    return enabled && Boolean(readRequest(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const request = readRequest(query);
    if (!request) return { title: "", html: "" };

    return {
      title: "",
      html: renderTemplate(request),
    };
  },
};

export const routes = [
  { method: "get", path: "sounds/list", handler: async () => sendToneList(soundUrl) },
  { method: "get", path: "sounds/file", handler: sendTone },
];

export const slotPlugin = slot;
export default slot;
