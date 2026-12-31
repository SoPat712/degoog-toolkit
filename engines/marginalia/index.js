export const description = "Finds the small, old and personal websites that big search engines bury. Works without a key, but the shared one is often busy, so ask to get your own free one if you like it.";
export const type = "web";
export const site = "https://marginalia-search.com";
export const outgoingHosts = ["api2.marginalia-search.com"];

const API_URL = "https://api2.marginalia-search.com/search";
const PUBLIC_KEY = "public";
const COUNTS = new Set([10, 20, 30, 50, 100]);

function failure(context, status, message, httpStatus) {
  return context?.engineError?.(status, message, { engine: "Marginalia", httpStatus })
    ?? Object.assign(new Error(message), { status, httpStatus });
}

const text = value => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

function safeUrl(value) {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href : "";
  } catch { return ""; }
}

export default class MarginaliaEngine {
  name = "Marginalia";
  bangShortcut = "marg";
  isClientExposed = false;

  settingsSchema = [
    {
      key: "apiKey",
      label: "API key",
      type: "password",
      secret: true,
      placeholder: "public",
      description: "Leave blank to use the shared public key, which is often rate-limited. Free non-commercial keys can be requested by email from Marginalia; paste one here for a personal quota.",
    },
    {
      key: "count",
      label: "Results per page",
      type: "select",
      options: ["10", "20", "30", "50", "100"],
      default: "30",
    },
  ];

  #apiKey = "";
  #count = 30;

  configure(settings = {}) {
    if (Object.hasOwn(settings, "apiKey")) this.#apiKey = text(settings.apiKey);
    if (COUNTS.has(Number(settings.count))) this.#count = Number(settings.count);
  }

  async executeSearch(query, page = 1, _timeFilter, context) {
    const q = String(query ?? "").trim();
    if (!q) return [];
    const pageNumber = Number.isSafeInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;

    const params = new URLSearchParams({
      query: q,
      count: String(this.#count),
      page: String(pageNumber),
    });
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
        headers: {
          Accept: "application/json",
          "API-Key": this.#apiKey || PUBLIC_KEY,
        },
        ...(signal ? { signal } : {}),
      }));
      signal?.throwIfAborted();
      context?.sentinel?.(response, this.name);
      if (!response.ok) {
        const status = response.status === 429 ? "rate_limited"
          : response.status >= 500 ? "network"
            : response.status === 400 ? "parse_error" : "blocked";
        const message = response.status === 429
          ? "Marginalia rate limit reached; add a personal API key in settings"
          : `Marginalia returned HTTP ${response.status}`;
        throw failure(context, status, message, response.status);
      }
      let data;
      try { data = await wait(response.json()); }
      catch (error) {
        signal?.throwIfAborted();
        if (error?.name !== "SyntaxError") throw error;
        throw failure(context, "parse_error", "Marginalia returned invalid JSON", response.status);
      }
      signal?.throwIfAborted();
      if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.results)) {
        throw failure(context, "parse_error", "Marginalia returned an unexpected search response", response.status);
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
        throw failure(context, "parse_error", "Marginalia returned no usable web results", response.status);
      }
      const more = results.length >= this.#count;
      context?.pagination?.({ total: more ? pageNumber + 1 : pageNumber });
      return results;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }
}
