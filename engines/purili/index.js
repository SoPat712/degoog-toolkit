export const description = "Web results from Purili's own index instead of Google's or Bing's. No key needed. It also has a setting that turns off Purili's spelling correction.";
export const type = "web";
export const site = "https://puri.li";
export const outgoingHosts = ["puri.li"];

const API_URL = "https://puri.li/api/search";

function failure(context, status, message, httpStatus) {
  return context?.engineError?.(status, message, { engine: "Purili", httpStatus })
    ?? Object.assign(new Error(message), { status, httpStatus });
}

const text = value => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const enabled = value => value === true || value === "true";

function safeUrl(value) {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href : "";
  } catch { return ""; }
}

export default class PuriliEngine {
  name = "Purili";
  bangShortcut = "puri";
  isClientExposed = false;

  settingsSchema = [{
    key: "exact",
    label: "Disable spelling correction",
    type: "toggle",
    default: "false",
    description: "Use 1 to ask Purili not to correct the query spelling.",
  }];

  #exact = false;

  configure(settings = {}) {
    if (Object.hasOwn(settings, "exact")) this.#exact = enabled(settings.exact);
  }

  async executeSearch(query, page = 1, _timeFilter, context) {
    const q = String(query ?? "").trim();
    if (!q) return [];
    const pageNumber = Number.isSafeInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;

    const params = new URLSearchParams({ q, page: String(pageNumber) });
    if (this.#exact) params.set("exact", "1");
    const url = `${API_URL}?${params}`;

    const signal = context?.signal;
    signal?.throwIfAborted();
    let onAbort;
    const cancellation = signal && new Promise((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
    });
    cancellation?.catch(() => {});
    const wait = task => cancellation ? Promise.race([task, cancellation]) : task;

    try {
      const response = await wait((context?.fetch ?? fetch)(url, {
        headers: { Accept: "application/json" },
        // Core injects its configured timeout when the context omits a signal.
        ...(signal ? { signal } : {}),
      }));
      signal?.throwIfAborted();
      context?.sentinel?.(response, this.name);
      if (!response.ok) {
        const status = response.status === 429 ? "rate_limited"
          : response.status >= 500 ? "network"
            : response.status === 400 ? "parse_error" : "blocked";
        throw failure(context, status, `Purili returned HTTP ${response.status}`, response.status);
      }
      let data;
      try { data = await wait(response.json()); }
      catch (error) {
        signal?.throwIfAborted();
        if (error?.name !== "SyntaxError") throw error;
        throw failure(context, "parse_error", "Purili returned invalid JSON", response.status);
      }
      signal?.throwIfAborted();
      if (!data || typeof data !== "object" || Array.isArray(data) || data.error
        || !Array.isArray(data.results)) {
        throw failure(context, "parse_error", "Purili returned an unexpected search response", response.status);
      }

      const seen = new Set();
      const results = data.results.flatMap((item) => {
        const urlValue = safeUrl(item?.url);
        const title = text(item?.title);
        if (!urlValue || !title || seen.has(urlValue)) return [];
        seen.add(urlValue);
        return [{
          title,
          url: urlValue,
          snippet: text(item?.description) || text(item?.snippet),
          source: this.name,
        }];
      });
      if (data.results.length && !results.length) {
        throw failure(context, "parse_error", "Purili returned no usable web results", response.status);
      }

      const totalPages = Number.isSafeInteger(data.totalPages) && data.totalPages > 0
        ? data.totalPages
        : data.hasNext === true ? pageNumber + 1 : pageNumber;
      context?.pagination?.({ total: Math.max(pageNumber, totalPages) });
      return results;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }
}
