import { loadPhrases, readTempo } from "../tempo.ts";

let template = "";
let enabled = true;
let defaultBpmSetting = 120;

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

function renderTemplate(request) {
  return template.replaceAll("{{default_bpm}}", String(request.bpm || defaultBpmSetting));
}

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
    await loadPhrases(ctx);
  },

  configure(settings) {
    configureSettings(settings);
  },

  trigger(query) {
    return enabled && Boolean(readTempo(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const request = readTempo(query);
    if (!request) return { title: "", html: "" };

    return {
      title: "",
      html: renderTemplate(request),
    };
  },
};

export const slotPlugin = slot;
export default slot;
