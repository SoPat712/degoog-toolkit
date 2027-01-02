import { aliases, asksForSpeed, configure, currentOptions, DESCRIPTION, isConfigured, NAME, readPhrases, settingsSchema, trigger, VERSION } from "../speedtest.ts";

let templateHtml = "";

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
  const { offersMlab, isMlabAutomatic, isDebug } = currentOptions();
  return templateHtml
    .replaceAll("__PLUGIN_VERSION__", VERSION)
    .replaceAll("__AUTOSTART__", String(autostart))
    .replaceAll("__MLAB__", String(offersMlab))
    .replaceAll("__MLAB_AUTO__", String(isMlabAutomatic))
    .replaceAll("__DEBUG_HIDDEN__", isDebug ? "" : "hidden");
}

// Keep this as a single concrete default command export. degoog 0.19 tightened
// extension recognition, and exporting both a named command and the same object
// as default can keep this plugin from registering on updated deployments.
const command = {
  name: NAME,
  description: DESCRIPTION,
  isClientExposed: true,
  trigger,
  aliases,
  // The card has no settings of its own, so degoog renders one Configure row for Speedtest.
  settingsSchema,
  init: loadTemplate,
  configure,
  isConfigured,

  async execute() {
    return {
      title: "",
      html: renderCardHtml({ autostart: true }),
    };
  },
};

export const slot = {
  id: "speedtest",
  name: NAME,
  description: DESCRIPTION,
  isClientExposed: true,
  position: "at-a-glance",
  trigger: asksForSpeed,

  async init(ctx) {
    await loadTemplate(ctx);
    await readPhrases(ctx);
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
