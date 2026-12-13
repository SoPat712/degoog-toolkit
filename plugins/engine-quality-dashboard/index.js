import { join } from "node:path";
import { sharedStore, WINDOWS } from "./store.js";
import { authorize, basePath, jsonResponse } from "./auth.js";

let template = "", apiBase = "", store, initialized;
let catalogs = {};
let defaultWindow = "24h";
let dashboardActive = false, recorderActive = false;
let allowWithoutPassword = false;
const guard = request => authorize(request, { allowWithoutPassword });
const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

async function init(ctx) {
  template = ctx.template || template;
  apiBase = ctx.apiBase ? `${basePath()}${ctx.apiBase}` : apiBase;
  if (!initialized) {
    store = sharedStore(join(process.env.DEGOOG_DATA_DIR || join(process.cwd(), "data"), "engine-quality-dashboard"));
    initialized = Promise.all([store.load(), ...["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async lang => {
      if (!ctx.readFile) return;
      const dictionary = JSON.parse(await ctx.readFile(`locales/${lang}.json`));
      catalogs[lang] = dictionary["plugin-engine-quality-dashboard"];
    })]);
  }
  await initialized;
}

function configure(settings = {}) {
  defaultWindow = Object.hasOwn(WINDOWS, settings.defaultWindow) ? settings.defaultWindow : "24h";
  dashboardActive = settings.disabled !== "true";
  allowWithoutPassword = settings.allowWithoutPassword === "true";
  store?.configure(settings);
}

export function createDataHandler(getStore, check = guard, download = false) {
  return async request => {
    const status = await check(request);
    if (status !== 200) return jsonResponse({ error: status === 503 ? "Admin session verification is unavailable. Try again shortly." : "Sign in to admin settings to view engine statistics." }, status);
    const current = getStore();
    if (!current) return jsonResponse({ error: "Engine history is not initialized." }, 503);
    const params = new URL(request.url).searchParams;
    const window = params.get("window") || "24h", type = params.get("type") || "all";
    if (!Object.hasOwn(WINDOWS, window) || type.length > 64 || /[\u0000-\u001f]/.test(type)) return jsonResponse({ error: "Invalid history filter." }, 400);
    await current.flush();
    return jsonResponse({ ...current.snapshot({ window, type }), recording: dashboardActive && recorderActive }, 200, download ? { "Content-Disposition": 'attachment; filename="engine-quality.json"' } : {});
  };
}

function sameOriginHost(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;
  try {
    const expected = new URL(request.url);
    const actual = new URL(origin);
    const expectedHost = request.headers.get("host") || expected.host;
    if (!["http:", "https:"].includes(actual.protocol) || actual.username || actual.password || actual.pathname !== "/" || actual.search || actual.hash) return false;
    if (actual.host === expectedHost) return true;
    // Reverse proxies often rewrite Host to the upstream name (nginx's default is
    // `proxy_set_header Host $proxy_host`). Then trust the proxy's X-Forwarded-Host,
    // or the browser's own Fetch Metadata, which page script cannot set and which
    // core's settings guard also relies on. Neither can be sent cross-site without
    // a CORS preflight, and every clear must still pass the JSON confirmation check.
    const forwardedHost = (request.headers.get("x-forwarded-host") || "").split(",")[0].trim();
    return (forwardedHost !== "" && actual.host === forwardedHost) || request.headers.get("sec-fetch-site") === "same-origin";
  } catch { return false; }
}

async function clearRequestBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) return { error: "Clear requests must use application/json.", status: 415 };
  let body;
  try { body = await request.text(); } catch { return { error: "Clear request body could not be read.", status: 400 }; }
  if (body.length > 512) return { error: "Clear request body is too large.", status: 413 };
  try {
    const payload = JSON.parse(body);
    if (!payload || Array.isArray(payload) || Object.keys(payload).length !== 1 || payload.confirm !== "clear-history") throw new Error("invalid marker");
  } catch { return { error: "Clear request confirmation is invalid.", status: 400 }; }
  return null;
}

export function createClearHandler(getStore, check = guard) {
  return async request => {
    let status;
    try { status = await check(request); } catch { status = 503; }
    if (status !== 200) return jsonResponse({ error: status === 503 ? "Admin session verification is unavailable. Try again shortly." : "Sign in to admin settings to clear engine statistics." }, status);
    if (request.headers.get("sec-fetch-site") === "cross-site" || !sameOriginHost(request)) return jsonResponse({ error: "A same-origin request is required to clear engine statistics." }, 403);
    const invalid = await clearRequestBody(request);
    if (invalid) return jsonResponse({ error: invalid.error }, invalid.status);
    let current;
    try { current = getStore(); } catch { return jsonResponse({ error: "Engine history is not initialized." }, 503); }
    if (!current) return jsonResponse({ error: "Engine history is not initialized." }, 503);
    try {
      await current.clear();
      return jsonResponse({ cleared: true });
    } catch { return jsonResponse({ error: "Engine history could not be cleared." }, 503); }
  };
}

const metadata = {
  name: "Engine quality dashboard",
  description: "Admin-only engine reliability, response times and result counts, with shared server-side history.",
  settingsSchema: [
    { key: "retentionHours", label: "History retention (hours)", type: "number", default: "48", description: "Keep hourly statistics for 1–336 hours. Statistics are stored on the server; queries and result URLs are never recorded." },
    { key: "defaultWindow", label: "Default period", type: "select", default: "24h", options: Object.keys(WINDOWS) },
    { key: "allowWithoutPassword", label: "Open without an admin password", type: "toggle", default: "false", description: "Only for instances run with DEGOOG_DANGEROUSLY_NO_PASSWORD, whose admin area is already open. Anyone who can reach the instance can then view, download and clear these statistics. An instance with a password still requires an admin login." },
    { key: "dashboardHelp", label: "Open dashboard", type: "info", description: "Search !eq to open. Viewing, downloading and clearing history require a logged-in admin session, unless the instance has no admin password and the option above is on." },
  ],
};

// degoog lists this hook as its own row and only gives a row an on/off switch
// when it has a setting, so the info field is what makes that switch appear.
// The switch is the one way to pause recording; saved history stays.
export const interceptor = {
  name: "Engine quality recorder", isClientExposed: false, priority: -100,
  description: "Records how each search engine performs for the Engine quality dashboard (!eq). Turn it off to stop recording; saved history stays.",
  settingsSchema: [
    { key: "recorderHelp", label: "What it records", type: "info", description: "For each search: which engines answered, how long they took, failures and result counts. Queries and result URLs are never recorded. Retention and the default period are set on the Engine quality dashboard row." },
  ],
  async init(ctx) { await init(ctx); recorderActive = true; },
  configure(settings = {}) { recorderActive = settings.disabled !== "true"; },
  async intercept(query) { return { query }; },
  observe(report) { if (dashboardActive && recorderActive) store?.record(report); },
};

export const command = {
  name: "Engine quality dashboard", description: metadata.description,
  settingsSchema: metadata.settingsSchema,
  trigger: "eq", isClientExposed: false,
  init, configure,
  execute(args = "") {
    const window = Object.hasOwn(WINDOWS, args.trim()) ? args.trim() : defaultWindow;
    return { title: "", html: template.replaceAll("{{apiBase}}", escape(apiBase)).replaceAll("{{window}}", window).replaceAll("{{adminPath}}", escape(`${basePath()}/admin`)).replaceAll("{{catalogs}}", escape(JSON.stringify(catalogs))) };
  },
};

export const routes = [
  { method: "get", path: "snapshot", rateLimit: true, handler: createDataHandler(() => store) },
  { method: "get", path: "export", rateLimit: true, handler: createDataHandler(() => store, guard, true) },
  { method: "post", path: "clear", rateLimit: true, handler: createClearHandler(() => store) },
];
