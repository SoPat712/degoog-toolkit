import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let templateHtml = "";
let debugMode = false;
let mlabEnabled = false;
let mlabAutomatic = false;
let staleNaturalLanguage = false;
let inOtherLanguages = () => [];


const PLUGIN_NAME = "Speedtest";
const PLUGIN_VERSION = "1.9.0";
const PLUGIN_DESCRIPTION =
  "Minimal internet speed test with selectable servers, latency, download-first flow, and a circular gauge.";

const debugModeSetting = {
  key: "debugMode",
  label: "Debug mode",
  type: "toggle",
  default: false,
  description:
    "Show Speedtest debug details for troubleshooting server behavior and measurement output.",
};

const mlabSetting = {
  key: "enableMlab",
  label: "Offer M-Lab servers",
  type: "toggle",
  default: false,
  description:
    "Adds M-Lab's nearest server to the server list. M-Lab publishes every test it runs, including the tester's IP address, as open research data. Automatic skips it unless the next option is on.",
};

const mlabAutomaticSetting = {
  key: "mlabAutomatic",
  label: "Use M-Lab for Automatic",
  type: "toggle",
  default: false,
  visibleWhen: { key: "enableMlab", equals: "true" },
  description:
    "Lets Automatic compare M-Lab's nearest server with the others and use it when it has the lowest latency. Those tests are published too, including the tester's IP address.",
};

const SEARCH_PHRASES = [
  "speedtest",
  "speed test",
  "internet speed test",
  "network speed test",
  "wifi speed test",
  "connection speed test",
  "bandwidth test",
  "run a speedtest",
  "run speedtest",
  "run a speed test",
  "run speed test",
  "run an internet speed test",
  "test my internet",
  "test my internet speed",
  "test my connection",
  "test my connection speed",
  "test my wifi speed",
  "test my wi-fi speed",
  "test internet speed",
  "check my internet speed",
  "check my connection speed",
  "check internet speed",
  "how fast is internet",
  "how fast is the internet",
  "how fast is my internet",
  "how fast is my connection",
  "how fast is my wifi",
  "how fast is my wi-fi",
  "what is my internet speed",
  "what's my internet speed",
  "whats my internet speed",
  "what is my connection speed",
  "what's my connection speed",
  "whats my connection speed",
  "my internet speed",
  "my connection speed",
  "measure my internet",
  "measure internet speed",
  "google speed test",
  "internet speed check",
  "check my wifi speed",
  "check my wi-fi speed",
  "check wifi speed",
  "online speed test",
  "internet speed",
  "speed-test",
  "networkspeed",
  "internetspeed",
];

const NORMALIZED_SEARCH_PHRASES = new Set(
  SEARCH_PHRASES.map((phrase) => normalizeSearchPhrase(phrase)),
);

function normalizeSearchPhrase(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[?!.,]+$/g, "")
    .replace(/\s+/g, " ");
}

const isSpeedSearch = (query) => NORMALIZED_SEARCH_PHRASES.has(normalizeSearchPhrase(query));
// Words that English spells the same: "speed test wifi" is an English search, which the list above has turned down.
const ALSO_ENGLISH_RX = /^(?=.*speed)(?:(?:speed|test|speedtest|check|my|free|internet|wifi|wi-fi|lte|router|modem|network|mobile|download|upload|online|google|app)(?:\s+|$))+$/i;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function configureSettings(settings) {
  staleNaturalLanguage = String(settings?.naturalLanguage) === "true";
  debugMode = settings?.debugMode === true || settings?.debugMode === "true";
  mlabEnabled = settings?.enableMlab === true || settings?.enableMlab === "true";
  // A hidden setting keeps its saved value, so it only counts with M-Lab on.
  mlabAutomatic =
    mlabEnabled && (settings?.mlabAutomatic === true || settings?.mlabAutomatic === "true");
}

async function loadTemplate(ctx) {
  templateHtml = ctx?.template || "";
  if (!templateHtml && ctx?.readFile) {
    templateHtml = await ctx.readFile("template.html");
  }
}

// `!speed` and `!speedtest` ask for a test outright, so that card starts on
// its own. A plain search such as "speed test" may only be looking for
// information, so its card waits for Start.
function renderCardHtml({ autostart = false } = {}) {
  if (!templateHtml) {
    return `<div class="speedtest-card"><p>${escapeHtml(PLUGIN_NAME)}</p></div>`;
  }
  return templateHtml
    .replaceAll("__PLUGIN_VERSION__", escapeHtml(PLUGIN_VERSION))
    .replaceAll("__AUTOSTART__", autostart ? "true" : "false")
    .replaceAll("__MLAB__", mlabEnabled ? "true" : "false")
    .replaceAll("__MLAB_AUTO__", mlabAutomatic ? "true" : "false")
    .replaceAll("__DEBUG_HIDDEN__", debugMode ? "" : "hidden");
}

// The command owns the settings schema. The companion slot intentionally has
// no schema, so degoog still renders one Configure row for Speedtest.
//
// Trigger choice:
// degoog core ships a built-in `speedtest` command. Built-ins load first and
// the command registry reserves a trigger before it checks whether that
// command is disabled, so a plugin whose primary trigger is `speedtest` is
// skipped entirely (no `!speed`, no Configure row), even when the operator
// has disabled the built-in. The primary trigger is therefore `speed`, which
// core does not claim. `speedtest` stays as an alias: core builds its bang map
// in load order and later aliases replace earlier entries, so `!speedtest`
// (and the built-in's natural-language rewrite to `!speedtest`) reaches this
// plugin whether or not the built-in is enabled.
//
// Ordinary searches use the companion slot below. Keeping those phrases out of
// the command matcher is intentional: command mode replaces normal web results,
// while the slot lets searches such as "speedtest" show both the tool and the
// regular result stream.
//
// Server list:
//   The full server catalog is hardcoded in script.js (client-side).
//   index.js does not inject server data into the template; the client
//   uses its built-in list directly.
//
// Keep this as a single concrete default command export. degoog 0.19 tightened
// extension recognition, and exporting both a named command and the same object
// as default can keep this plugin from registering on updated deployments.
const command = {
  name: PLUGIN_NAME,
  description: PLUGIN_DESCRIPTION,
  isClientExposed: true,
  trigger: "speed",
  aliases: ["speedtest", "speed-test", "networkspeed", "internetspeed"],
  settingsSchema: [mlabSetting, mlabAutomaticSetting, debugModeSetting],

  async init(ctx) {
    await loadTemplate(ctx);
  },

  configure(settings) {
    configureSettings(settings);
  },

  // Older versions had a "Natural language" setting that was on by default, and
  // a saved "on" outlives the setting. degoog would then turn any search that
  // starts with "speed" or "speedtest" into `!speed`: the test starts unasked
  // and the results wait for the slowest engine. degoog matches plain searches
  // only against configured commands, so this opts out of that (and of the
  // `!help` list); the bangs themselves don't depend on it.
  async isConfigured() {
    return !staleNaturalLanguage;
  },

  async execute() {
    return {
      title: "",
      html: renderCardHtml({ autostart: true }),
    };
  },
};

// Nobody asks for a speed test in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "speedtest",
  name: PLUGIN_NAME,
  description: PLUGIN_DESCRIPTION,
  isClientExposed: true,
  position: "at-a-glance",

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
    return Boolean(pickSearch(query, readings, isSpeedSearch));
  },

  async init(ctx) {
    await loadTemplate(ctx);
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  async execute() {
    return {
      title: "",
      html: renderCardHtml(),
    };
  },
};

// The card and its command share one row in Settings, on degoog versions that can do that.
// The id is the one degoog gives the card anyway, so saved settings stay where they are.
const installedAs = decodeURIComponent(new URL("..", import.meta.url).pathname).split("/").filter(Boolean).pop().toLowerCase();

export const plugin = {
  id: installedAs.endsWith("-slot") ? installedAs : `${installedAs}-slot`,
  name: slot.name,
  description: slot.description,
};

export default command;
