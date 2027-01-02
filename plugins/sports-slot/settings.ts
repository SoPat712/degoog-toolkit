import { SOCCER_COMPETITIONS } from "./teams.ts";

// What the owner set, read by everything else here.

export const PLUGIN_VERSION = "0.10.0";
const DEFAULT_SOCCER_COMPETITIONS = ["WC", "PL", "PD", "CL", "BL1", "SA", "FL1"];

export let useEspnApi = true;

export let footballDataApiKey = "";

export let balldontlieApiKey = "";

export let preferredSoccerCompetitions = [...DEFAULT_SOCCER_COMPETITIONS];

export let debugMode = false;

function parseConfiguredCompetitions(rawValue) {
  const configured = String(rawValue ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);

  const valid = configured.filter((code) =>
    SOCCER_COMPETITIONS.some((competition) => competition.code === code),
  );

  return valid.length ? valid : [...DEFAULT_SOCCER_COMPETITIONS];
}

export const sharedSettingsSchema = [
  {
    key: "useEspnApi",
    label: "Use ESPN API (Recommended)",
    fieldset: "Providers",
    type: "toggle",
    default: true,
    description: "Use ESPN's zero-setup API for scores, standings, schedules, and brackets. No API keys required.",
  },
  {
    key: "footballDataApiKey",
    label: "football-data.org API key",
    fieldset: "Providers",
    type: "password",
    secret: true,
    description:
      "Used as backup for soccer clubs, fixtures, and standings. Free keys are available at football-data.org.",
  },
  {
    key: "balldontlieApiKey",
    label: "BALLDONTLIE API key",
    fieldset: "Providers",
    type: "password",
    secret: true,
    description:
      "Used as backup for NFL, NBA, and MLB results. Free accounts are available at app.balldontlie.io.",
  },
  {
    key: "soccerCompetitions",
    label: "Preferred soccer competitions",
    fieldset: "Preferences",
    type: "text",
    default: DEFAULT_SOCCER_COMPETITIONS.join(","),
    description:
      "Comma-separated football-data.org competition codes to search first for generic soccer queries (defaults: PL,PD,CL,BL1,SA,FL1).",
  },
  {
    key: "debugMode",
    label: "Debug mode",
    fieldset: "Diagnostics",
    type: "toggle",
    default: false,
    description:
      "Show the sports plugin version next to the data source footer for troubleshooting updates.",
  },
];

// degoog's settings modal saves toggles as the strings "true" / "false";
// older saves and tests may still hand over real booleans.
function parseToggleSetting(value, fallback) {
  if (value === true || value === false) return value;
  const text = String(value ?? "").trim().toLowerCase();
  if (text === "true") return true;
  if (text === "false") return false;
  return fallback;
}

export function configureSharedSettings(settings = {}) {
  useEspnApi = parseToggleSetting(settings.useEspnApi, true);
  footballDataApiKey = String(settings.footballDataApiKey ?? "").trim();
  balldontlieApiKey = String(settings.balldontlieApiKey ?? "").trim();
  preferredSoccerCompetitions = parseConfiguredCompetitions(
    settings.soccerCompetitions,
  );
  debugMode = parseToggleSetting(settings.debugMode, false);
}
