import { placeTooltip } from "./bars.client.js";
import { integer } from "./format.client.js";
import { words } from "./words.client.js";

function signIn() {
  let token;
  try { token = sessionStorage.getItem("degoog-settings-token"); } catch {}
  return { Accept: "application/json", ...(token && { "x-settings-token": token }) };
}

const ask = (url, { headers, ...options }) => fetch(url, { credentials: "same-origin", cache: "no-store", redirect: "error", headers: { ...signIn(), ...headers }, ...options });

const isSignedOut = ({ status }) => status === 401 || status === 403;

function hideHistory({ state }, error) {
  state.bar = state.data = null;
  state.isLocked = !error;
  state.notice = { text: error, isError: true };
}

// Where engines come from, asked for once two of them share a name.
async function loadOrigins({ state }) {
  if (state.origins) return;
  state.origins = new Map();
  try {
    const response = await fetch(`${window.__DEGOOG_BASE_URL__ || ""}/api/engines`, { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
    const { engines } = await response.json();
    const isSame = (a, b) => a.displayName === b.displayName && a.origin?.label === b.origin?.label;
    const known = engines.filter(engine => engine.origin?.label && engines.filter(other => isSame(engine, other)).length === 1);
    state.origins = new Map(known.map(({ id, origin }) => [id, String(origin.label)]));
  } catch {}
}

function showHistory(ctx, data) {
  const { state } = ctx, { storage } = data, t = words(ctx);
  const focused = document.activeElement;
  state.data = data;
  state.isLocked = false;
  state.notice = {
    text: [
      storage.error && t(storage.errorCode === "read_error" ? "storageReadError" : "storageWriteError"),
      !data.recording && t("recordingPaused"),
      storage.dropped && t("dropped", { count: integer(storage.dropped) }),
      data.windowClamped && t("retentionLimited", { hours: data.retentionHours }),
    ].filter(Boolean).join(" "),
    isError: Boolean(storage.error || storage.dropped),
  };
  if (data.rows.some(({ twin }) => twin)) void loadOrigins(ctx);
  queueMicrotask(() => {
    placeTooltip(ctx);
    // A row that moved up or down has lost the keyboard focus.
    if (focused !== document.activeElement && ctx.el.contains(focused)) focused.focus({ preventScroll: true });
  });
}

function save(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: "engine-quality.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function load(ctx, { isDownload = false } = {}) {
  const { state, routeUrl } = ctx, t = words(ctx);
  state.asking?.abort();
  const asking = state.asking = new AbortController();
  try {
    const choices = new URLSearchParams({ window: state.period, type: state.type });
    const response = await ask(`${routeUrl(isDownload ? "export" : "snapshot")}?${choices}`, { signal: asking.signal });
    if (isSignedOut(response)) return hideHistory(ctx);
    if (!response.ok) throw new Error(response.status === 503 ? t("authUnavailable") : t("loadError", { status: response.status }));
    const data = await response.json();
    if (isDownload) save(data);
    else showHistory(ctx, data);
  } catch (error) {
    if (!asking.signal.aborted) hideHistory(ctx, error.message || t("connectionError"));
  } finally {
    if (state.asking === asking) state.asking = null;
  }
}

export async function clearHistory(ctx) {
  const { state, routeUrl } = ctx, t = words(ctx);
  if (!window.confirm(t("clearConfirm"))) return;
  state.asking?.abort();
  state.isClearing = true;
  state.notice = { text: t("clearing") };
  try {
    const response = await ask(routeUrl("clear"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "clear-history" }) });
    if (isSignedOut(response)) return hideHistory(ctx);
    if (!response.ok || (await response.json()).cleared !== true) throw new Error("clear failed");
    state.type = "all";
    state.search = "";
    await load(ctx);
    if (state.data) state.notice = { ...state.notice, text: [t("cleared"), state.notice.text].filter(Boolean).join(" ") };
  } catch {
    state.notice = { text: t("clearError"), isError: true };
  } finally {
    state.isClearing = false;
  }
}
