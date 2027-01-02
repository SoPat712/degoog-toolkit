import { basePath, withBasePath } from "../auth.ts";
import { compare, configure, ID, isComparable, openHistory, periodFor, record, recorderHelp, settingsSchema, startRecorder, switchRecorder } from "../recorder.ts";

export { createClearHandler, createDataHandler, routes } from "../recorder.ts";

let template = "", apiBase = "", words;
const catalogs = {};
const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

async function readWords(ctx) {
  await Promise.all(["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async lang => {
    if (!ctx.readFile) return;
    const dictionary = JSON.parse(await ctx.readFile(`locales/${lang}.json`));
    catalogs[lang] = dictionary["plugin-engine-quality-dashboard"];
  }));
}

async function init(ctx) {
  template = ctx.template || template;
  apiBase = ctx.apiBase ? withBasePath(ctx.apiBase) : apiBase;
  words ??= readWords(ctx);
  await Promise.all([openHistory(), words]);
}

// The dashboard, the recorder and the comparison below share this row and its switch.
// degoog 1.3 and older keeps the dashboard on a row of its own.
export const plugin = {
  id: ID,
  name: "Engine quality dashboard",
  description: "Records how each search engine performs and shows it when you search !eq. Turn it off to stop recording; saved history stays.",
};

export const interceptor = {
  name: plugin.name, description: plugin.description, isClientExposed: false, priority: -100,
  settingsSchema: [recorderHelp],
  async init(ctx) { await init(ctx); await startRecorder(ctx); },
  configure: switchRecorder,
  async intercept(query) { return { query }; },
  observe: record,
};

// degoog hands the finished results to cards only, so this is a card that never
// shows anything. Images are left out because degoog has no cards there.
export const slot = {
  id: plugin.id, name: plugin.name, description: plugin.description, isClientExposed: false,
  position: "below-results", searchTypes: ["web", "news", "videos"], waitForResults: true,
  init,
  trigger: isComparable,
  async execute(query, context) {
    compare(query, context?.results);
    return { title: "", html: "" };
  },
};

export const command = {
  name: "Engine quality dashboard", description: "Admin-only engine reliability, response times and result counts, with shared server-side history.",
  settingsSchema,
  trigger: "eq", isClientExposed: false,
  init, configure,
  execute(args = "") {
    return { title: "", html: template.replaceAll("{{apiBase}}", escape(apiBase)).replaceAll("{{window}}", periodFor(args)).replaceAll("{{adminPath}}", escape(`${basePath()}/admin`)).replaceAll("{{catalogs}}", escape(JSON.stringify(catalogs))) };
  },
};
