import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let enabled = true;
let defaultBpmSetting = 120;
let inOtherLanguages = () => [];

const METRONOME_CMD_RX = /^!(?:metronome|bpm|tempo)\b/i;
// A number is taken whole: with 70 digits in a row, every way to cut them up would be tried.
// "120 bpm" asks for the beat; "60 bpm heart rate" and "120 bpm songs" ask about something else.
const TEMPO_ONLY_RX = /^(?:(?:set|start|play|tap|click|track|at|to|the|tempo|bpm|\d{2,3}(?!\d))\s*)+[?!.]*$/;

function parseRequest(query) {
  const q = (query || "").trim().toLowerCase();
  if (!q) return null;

  const isBang = METRONOME_CMD_RX.test(q);
  // A bare "tempo" or "bpm" is too vague; those need a BPM number below.
  const isKeywordOnly = /^(?:(?:online\s+|google\s+|free\s+)?metronome(?:\s+online)?|tap\s+tempo)$/.test(q);
  
  const bpmMatch = q.match(/\b(?:metronome|bpm|tempo)\s+(\d{2,3})\b/) || q.match(/\b(\d{2,3})\s*(?:bpm|tempo|beats\s*per\s*minute)\b/);
  
  let bpmVal = null;
  if (bpmMatch) {
    const val = parseInt(bpmMatch[1], 10);
    if (val < 40 || val > 240) return null;
    bpmVal = val;
  }

  if (isBang || isKeywordOnly || (bpmMatch && (/\bmetronome\b/.test(q) || TEMPO_ONLY_RX.test(q)))) {
    return {
      bpm: bpmVal
    };
  }

  return null;
}

// Words that English spells the same: "guitar metronome" is an English search, which the parser above has turned down.
const ALSO_ENGLISH_RX = /^(?:(?:metronome|guitar|piano|violin|bass|beat|click|track|bpm|\d+|online|google|app|free)(?:\s+|$))+$/i;

// "metronom 90" is answered as "metronome 90 bpm".
function readRequest(query) {
  const readings = (typed) => (ALSO_ENGLISH_RX.test(typed.trim()) ? [] : inOtherLanguages(typed));
  return parseRequest(pickSearch(query, readings, parseRequest)?.search);
}

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the metronome card for matching queries.",
  },
  {
    key: "defaultBpm",
    label: "Default BPM",
    type: "range",
    default: "120",
    min: "40",
    max: "240",
    step: "1",
    description: "The default Beats Per Minute (40-240) when no BPM is specified in the query.",
  }
];

function configureSettings(settings) {
  enabled = settings?.enabled !== false && settings?.enabled !== "false";
  const bpm = parseInt(settings?.defaultBpm, 10);
  if (!isNaN(bpm) && bpm >= 40 && bpm <= 240) {
    defaultBpmSetting = bpm;
  } else {
    defaultBpmSetting = 120;
  }
}


function renderTemplate(request, _context) {
  const bpm = request.bpm || defaultBpmSetting;
  return (template || "")
    .replaceAll("{{default_bpm}}", String(bpm));
}

// Nobody asks for a beat in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "metronome",
  name: "Metronome",
  description: "Metronome widget with tempo controls, tap tempo, and beat signatures.",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    inOtherLanguages = await readSearchPhrases(ctx);
  },

  configure(settings) {
    configureSettings(settings);
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    if (!enabled) return false;
    return Boolean(readRequest(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const request = readRequest(query);
    if (!request) return { title: "", html: "" };

    return {
      title: "",
      html: renderTemplate(request, context),
    };
  },
};

export const slotPlugin = slot;
export default slot;
