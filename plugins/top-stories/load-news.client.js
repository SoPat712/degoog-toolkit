// Asks the instance's own news engines, through degoog's /api/search.

const READY_EVENT = "degoog-results-ready";
// Start anyway if degoog never announces results: they may have been there
// before this file loaded.
const SETTLE_FALLBACK_MS = 1500;
const FETCH_TIMEOUT_MS = 12_000;
const CACHE_LIMIT = 12;

const newsCache = new Map();

function basePath() {
  const value = window.__DEGOOG_BASE_URL__;
  return typeof value === "string" ? value.replace(/\/+$/, "") : "";
}

function authHeaders() {
  const auth = window.__DEGOOG_SEARCH_AUTH__;
  return auth && auth.n && auth.s ? { "x-search-nonce": auth.n, "x-search-sig": auth.s } : {};
}

// Signed same-origin proxy URLs only; core cannot proxy data: URIs.
export function proxied(url) {
  if (typeof url !== "string" || !url) return "";
  try {
    const parsed = new URL(url, location.href);
    const target = parsed.searchParams.get("url") || "";
    return parsed.origin === location.origin &&
      parsed.pathname.startsWith(`${basePath()}/api/proxy/`) &&
      !/^data:/i.test(target)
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

async function searchNews(query) {
  const response = await fetch(`${basePath()}/api/search`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders() },
    body: JSON.stringify({ query, type: "news" }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`news search returned ${response.status}`);
  const data = await response.json();
  return {
    results: Array.isArray(data?.results) ? data.results : [],
    engines: (Array.isArray(data?.engineTimings) ? data.engineTimings : [])
      .map((timing) => String(timing?.name || ""))
      .filter(Boolean),
  };
}

// One news search per query for the page's lifetime. degoog asks for panels
// more than once per search and may replace the block at any time; every copy
// reuses this answer. Failures are not kept, so a later copy tries again.
export function loadNews(query) {
  const key = query.toLowerCase();
  let entry = newsCache.get(key);
  if (!entry) {
    entry = whenResultsShown().then(() => searchNews(query));
    entry.catch(() => {
      if (newsCache.get(key) === entry) newsCache.delete(key);
    });
    newsCache.set(key, entry);
    while (newsCache.size > CACHE_LIMIT) newsCache.delete(newsCache.keys().next().value);
  }
  return entry;
}
