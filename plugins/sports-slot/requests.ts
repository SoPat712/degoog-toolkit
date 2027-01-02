import { AsyncLocalStorage } from "node:async_hooks";
import { createProviderJsonCache } from "./provider-cache.ts";

// Asking the providers, with answers kept as long as they are still good.

export const ESPN_LIVE_REFRESH_MS = 10_000;

export const BALLDONTLIE_FREE_REFRESH_MS = 12_000;

// degoog drops a card after 10 s, and the other providers need time after the first one hangs.
const PROVIDER_TIMEOUT_MS = 4_000;
let pluginFetch = (...args) => fetch(...args);

export const providerTrace = new AsyncLocalStorage();

export let providerJsonCache = createProviderJsonCache({ cache: null, load: fetchUncachedJson });

export function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") {
    return ctx.useCache(namespace, ttlMs);
  }
  return typeof ctx?.createCache === "function"
    ? ctx.createCache(ttlMs)
    : null;
}

export async function cacheGet(cache, key) {
  return cache ? await cache.get(key) : null;
}

export async function cacheSet(cache, key, value, ttlMs) {
  if (cache) await cache.set(key, value, ttlMs);
}

export function loadRequests(ctx) {
  if (typeof ctx?.fetch === "function") {
    pluginFetch = (...args) => ctx.fetch(...args);
  }
  const fetcher = pluginFetch;
  providerJsonCache = createProviderJsonCache({
    cache: createExtensionCache(ctx, "ext:sports-slot:providers", ESPN_LIVE_REFRESH_MS),
    load: (url, options) => fetchUncachedJson(url, options, fetcher),
  });
}

export async function fetchJson(url, options = {}) {
  const result = await providerJsonCache.get(url, options);
  const trace = providerTrace.getStore();
  if (trace && result.ttlMs > 0 && result.ttlMs <= BALLDONTLIE_FREE_REFRESH_MS) {
    trace.expiresAt = Math.min(trace.expiresAt, result.expiresAt);
  }
  return result.data;
}

// ESPN answers 403 to Bun's default User-Agent, so every provider request
// names itself. Caller headers win, compared case-insensitively.
const PROVIDER_USER_AGENT = "Mozilla/5.0 (compatible; degoog-sports)";

function withProviderHeaders(options = {}, accept = "application/json") {
  const source = options.headers;
  const headers = {};
  if (source && typeof source.forEach === "function" && !Array.isArray(source)) {
    source.forEach((value, name) => { headers[name] = value; });
  } else if (Array.isArray(source)) {
    for (const [name, value] of source) headers[name] = value;
  } else if (source && typeof source === "object") {
    Object.assign(headers, source);
  }
  const present = new Set(Object.keys(headers).map((name) => name.toLowerCase()));
  if (!present.has("user-agent")) headers["User-Agent"] = PROVIDER_USER_AGENT;
  if (!present.has("accept")) headers.Accept = accept;
  return { ...options, headers };
}

async function fetchUncachedJson(url, options = {}, fetcher = pluginFetch) {
  const response = await fetcher(url, {
    ...withProviderHeaders(options),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const data = await response.json();
  if (data?.error || (Array.isArray(data?.errors) && data.errors.length)) {
    throw new Error("Sports provider returned an error");
  }
  return data;
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = PROVIDER_TIMEOUT_MS) {
  // The limit runs until the answer has been read, not only until it starts.
  return pluginFetch(url, {
    ...withProviderHeaders(options, "*/*"),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export function remainingProviderRefreshMs() {
  const expiresAt = providerTrace.getStore()?.expiresAt;
  return Number.isFinite(expiresAt) ? Math.max(1000, expiresAt - Date.now()) : 0;
}
