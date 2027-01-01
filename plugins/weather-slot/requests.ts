const TIMEOUT_MS = 5000;
const FORECAST_TTL_MS = 5 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

let cache = null;
let fetchOutside = (...args) => fetch(...args);

export function loadRequests(ctx) {
  if (typeof ctx?.fetch === "function") fetchOutside = (...args) => ctx.fetch(...args);
  if (typeof ctx?.useCache === "function") cache = ctx.useCache("ext:weather-slot:responses", FORECAST_TTL_MS);
  else cache = typeof ctx?.createCache === "function" ? ctx.createCache(FORECAST_TTL_MS) : null;
}

export const recall = async (key) => (cache ? await cache.get(key) : null);

/** A forecast is kept for five minutes, anything else for as long as is said. */
export async function remember(key, value, forMs) {
  if (cache) await cache.set(key, value, forMs);
}

// The limit runs until the answer has been read, not only until it starts.
export async function ask(context, url, init = {}) {
  const fetcher = typeof context?.fetch === "function" ? context.fetch : fetchOutside;
  const failed = (why) => console.warn(`[weather-slot] ${new URL(url).hostname} did not answer: ${why}`);
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response && !response.ok) failed(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${TIMEOUT_MS / 1000} s` : error?.message || error);
    throw error;
  }
}
