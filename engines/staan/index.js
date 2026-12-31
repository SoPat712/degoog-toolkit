export const description = "Web results from a European index, for the country and language you pick. It does nothing until you add a free Staan key.";
export const type = "web";
export const site = "https://staan.ai";
export const outgoingHosts = ["api.staan.ai"];

const API_URL = "https://api.staan.ai/v2/search/web";
const MARKETS = new Set(["en-us", "en-gb", "fr-fr", "de-de", "en-fr", "en-ca", "en-au", "en-in"]);
const SAFE_SEARCH = new Set(["off", "strict"]);
const MAX_PAGE = 4;

function failure(context, status, message, httpStatus) {
  return context?.engineError?.(status, message, { engine: "Staan", httpStatus })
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

export default class StaanEngine {
  name = "Staan";
  bangShortcut = "staan";
  isClientExposed = false;

  settingsSchema = [
    {
      key: "apiKey",
      label: "API key",
      type: "password",
      secret: true,
      required: true,
      description: "Create a free API key at staan.ai. Free monthly allowance; search stays off until a key is entered.",
    },
    {
      key: "market",
      label: "Market",
      type: "select",
      options: ["en-us", "en-gb", "fr-fr", "de-de", "en-fr", "en-ca", "en-au", "en-in"],
      default: "en-us",
      description: "Language and region sent to Staan.",
    },
    {
      key: "safesearch",
      label: "Safe Search",
      type: "select",
      options: ["off", "strict"],
      default: "off",
    },
  ];

  #apiKey = "";
  #market = "en-us";
  #safesearch = "off";

  configure(settings = {}) {
    if (Object.hasOwn(settings, "apiKey")) this.#apiKey = text(settings.apiKey);
    if (typeof settings.market === "string" && MARKETS.has(settings.market)) this.#market = settings.market;
    if (typeof settings.safesearch === "string" && SAFE_SEARCH.has(settings.safesearch)) this.#safesearch = settings.safesearch;
  }

  async executeSearch(query, page = 1, _timeFilter, context) {
    const q = String(query ?? "").trim();
    if (!q || !this.#apiKey) return [];
    const pageNumber = Number.isSafeInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
    if (pageNumber > MAX_PAGE) {
      context?.pagination?.({ total: MAX_PAGE });
      return [];
    }

    const params = new URLSearchParams({
      q,
      market: this.#market,
      offset: String((pageNumber - 1) * 10),
      safesearch: this.#safesearch,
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
          Authorization: `Bearer ${this.#apiKey}`,
        },
        ...(signal ? { signal } : {}),
      }));
      signal?.throwIfAborted();
      context?.sentinel?.(response, this.name);
      if (!response.ok) {
        const status = response.status === 429 ? "rate_limited"
          : response.status >= 500 ? "network"
            : response.status === 400 ? "parse_error"
              : response.status === 401 || response.status === 403 ? "blocked" : "blocked";
        const message = response.status === 429 ? "Staan rate or monthly quota limit reached"
          : response.status === 401 || response.status === 403 ? "Staan rejected the API key"
            : `Staan returned HTTP ${response.status}`;
        throw failure(context, status, message, response.status);
      }
      let data;
      try { data = await wait(response.json()); }
      catch (error) {
        signal?.throwIfAborted();
        if (error?.name !== "SyntaxError") throw error;
        throw failure(context, "parse_error", "Staan returned invalid JSON", response.status);
      }
      signal?.throwIfAborted();
      const rows = data?.web?.results;
      if (!rows || typeof data !== "object" || data.error || !Array.isArray(rows)) {
        throw failure(context, "parse_error", "Staan returned an unexpected search response", response.status);
      }
      const seen = new Set();
      const results = rows.flatMap((item) => {
        const urlValue = safeUrl(item?.url);
        const title = text(item?.title);
        if (!urlValue || !title || seen.has(urlValue)) return [];
        seen.add(urlValue);
        const date = typeof item.published_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(item.published_date)
          ? item.published_date.slice(0, 10) : "";
        return [{
          title,
          url: urlValue,
          snippet: text(item?.snippet) || text(item?.description),
          source: this.name,
          ...(date ? { publishedAt: date } : {}),
        }];
      });
      if (rows.length && !results.length) {
        throw failure(context, "parse_error", "Staan returned no usable web results", response.status);
      }
      const total = pageNumber < MAX_PAGE && rows.length === 10 ? pageNumber + 1 : pageNumber;
      context?.pagination?.({ total });
      return results;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }
}
