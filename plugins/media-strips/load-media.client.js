// Asks the instance's own image and video engines, through degoog's /api/search.
import { pickMedia } from "./pick-media.client.js";

const READY_EVENT = "degoog-results-ready";
// Start anyway if degoog never announces results: they may have been there
// before this file loaded.
const SETTLE_FALLBACK_MS = 1500;
const FETCH_TIMEOUT_MS = 12_000;
const CACHE_LIMIT = 12;

const mediaCache = new Map();

function basePath() {
  const value = window.__DEGOOG_BASE_URL__;
  return typeof value === "string" ? value.replace(/\/+$/, "") : "";
}

function authHeaders() {
  const auth = window.__DEGOOG_SEARCH_AUTH__;
  return auth && auth.n && auth.s ? { "x-search-nonce": auth.n, "x-search-sig": auth.s } : {};
}

// Signed same-origin proxy URLs only; core cannot proxy data: URIs.
function proxied(url) {
  if (typeof url !== "string" || !url) return "";
  try {
    const parsed = new URL(url, location.href);
    return parsed.origin === location.origin &&
      parsed.pathname.startsWith(`${basePath()}/api/proxy/`) &&
      !/^data:/i.test(parsed.searchParams.get("url") || "")
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

function resultsShown() {
  const list = document.getElementById("results-list");
  return !!list && list.children.length > 0 && !list.querySelector('[class*="skeleton"]');
}

function whenResultsShown() {
  return new Promise((resolve) => {
    if (resultsShown()) {
      resolve();
      return;
    }
    const finish = () => {
      window.removeEventListener(READY_EVENT, finish);
      clearTimeout(timer);
      resolve();
    };
    window.addEventListener(READY_EVENT, finish);
    const timer = setTimeout(finish, SETTLE_FALLBACK_MS);
  });
}

async function search(query, kind) {
  const response = await fetch(`${basePath()}/api/search`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
    body: JSON.stringify({ query, type: kind }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`search returned ${response.status}`);
  const data = await response.json();
  return pickMedia(kind, data?.results, proxied);
}

// One search per query and kind for the page's lifetime. degoog asks for panels
// more than once per search, and on a fast repeat search the answers arrive in
// either order; every copy reuses this answer, and none of them cancels it.
// Failures are not kept, so a later copy tries again.
export function loadMedia(query, kind) {
  const key = `${kind}|${query.toLowerCase()}`;
  let entry = mediaCache.get(key);
  if (!entry) {
    entry = whenResultsShown().then(() => search(query, kind));
    entry.catch(() => {
      if (mediaCache.get(key) === entry) mediaCache.delete(key);
    });
    mediaCache.set(key, entry);
    while (mediaCache.size > CACHE_LIMIT) mediaCache.delete(mediaCache.keys().next().value);
  }
  return entry;
}
