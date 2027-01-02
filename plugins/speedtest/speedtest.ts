import { pickSearch, readSearchPhrases } from "./search-phrases.ts";

export const NAME = "Speedtest";
export const VERSION = "1.9.0";
export const DESCRIPTION =
  "Minimal internet speed test with selectable servers, latency, download-first flow, and a circular gauge.";

export const settingsSchema = [
  {
    key: "enableMlab",
    label: "Offer M-Lab servers",
    type: "toggle",
    default: false,
    description:
      "Adds M-Lab's nearest server to the server list. M-Lab publishes every test it runs, including the tester's IP address, as open research data. Automatic skips it unless the next option is on.",
  },
  {
    key: "mlabAutomatic",
    label: "Use M-Lab for Automatic",
    type: "toggle",
    default: false,
    visibleWhen: { key: "enableMlab", equals: "true" },
    description:
      "Lets Automatic compare M-Lab's nearest server with the others and use it when it has the lowest latency. Those tests are published too, including the tester's IP address.",
  },
  {
    key: "debugMode",
    label: "Debug mode",
    type: "toggle",
    default: false,
    description:
      "Show Speedtest debug details for troubleshooting server behavior and measurement output.",
  },
];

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

const PHRASES = new Set(SEARCH_PHRASES.map(plain));

function plain(search) {
  return search.trim().toLowerCase().replace(/[?!.,]+$/g, "").replace(/\s+/g, " ");
}

const isSpeedSearch = (query) => PHRASES.has(plain(query));

// Words that English spells the same: "speed test wifi" is an English search, which the list above has turned down.
const ALSO_ENGLISH_RX = /^(?=.*speed)(?:(?:speed|test|speedtest|check|my|free|internet|wifi|wi-fi|lte|router|modem|network|mobile|download|upload|online|google|app)(?:\s+|$))+$/i;

// Nobody asks for a speed test in this many characters, and matching a page of pasted text is slow.
const MAX_QUERY_LENGTH = 400;

let options = { offersMlab: false, isMlabAutomatic: false, isDebug: false };
let staleNaturalLanguage = false;
let inOtherLanguages = () => [];

const isOn = (setting) => String(setting) === "true";

export function configure(settings) {
  staleNaturalLanguage = isOn(settings?.naturalLanguage);
  const offersMlab = isOn(settings?.enableMlab);
  // A hidden setting keeps its saved value, so it only counts with M-Lab on.
  options = { offersMlab, isMlabAutomatic: offersMlab && isOn(settings?.mlabAutomatic), isDebug: isOn(settings?.debugMode) };
}

export const currentOptions = () => options;

export async function readPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx);
}

export function asksForSpeed(query) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return false;
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return Boolean(pickSearch(query, readings, isSpeedSearch));
}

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
// Ordinary searches get the card instead. Keeping those phrases out of
// the command matcher is intentional: command mode replaces normal web results,
// while the card lets searches such as "speedtest" show both the tool and the
// regular result stream.
export const trigger = "speed";
export const aliases = ["speedtest", "speed-test", "networkspeed", "internetspeed"];

// Older versions had a "Natural language" setting that was on by default, and
// a saved "on" outlives the setting. degoog would then turn any search that
// starts with "speed" or "speedtest" into `!speed`: the test starts unasked
// and the results wait for the slowest engine. degoog matches plain searches
// only against configured commands, so this opts out of that (and of the
// `!help` list); the bangs themselves don't depend on it.
export const isConfigured = async () => !staleNaturalLanguage;
