import { load } from "cheerio";

export const type = "web";
export const site = "https://neosearch.org";
export const outgoingHosts = ["neosearch.org"];

// Neosearch issues public search tokens for one hour. Refresh before expiry.
const TOKEN_TTL_MS = 45 * 60 * 1000;
const MAX_STREAM_BYTES = 4 * 1024 * 1024;
const MAX_CHALLENGE_BYTES = 64 * 1024;
const PROOF_FIELD = /^[a-f0-9]{8,128}$/i;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
// The page owns its POST token in browser mode; 4play need only navigate.
const BROWSER_READY = "#container:not([v-cloak]):not(:has(.loading-skeleton)) #resultContainer, #container:not([v-cloak]) .error-message";

function fail(context, status, message, httpStatus) {
  const options = { engine: "NeoSearch", httpStatus };
  if (context?.engineError) return context.engineError(status, message, options);
  return Object.assign(new Error(message), { name: "SentinelBreach", status, ...options });
}

function checkResponse(response, context) {
  context?.sentinel?.(response, "NeoSearch");
  if (!response.ok) {
    const status = response.status === 429 ? "rate_limited" : response.status >= 500 ? "network" : "blocked";
    throw fail(context, status, `NeoSearch returned HTTP ${response.status}`, response.status);
  }
}

function plainText(value) {
  if (typeof value !== "string") return "";
  const $ = load(value, null, false);
  $("script, style").remove();
  return $.root().text().replace(/\s+/g, " ").trim();
}

function webUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function mapLenses(lenses, context) {
  const malformed = () => fail(context, "parse_error", "NeoSearch returned an unexpected results format");
  if (!Array.isArray(lenses)) throw malformed();
  const results = [];
  const seen = new Set();
  for (const lens of lenses) {
    if (!Array.isArray(lens?.categories)) throw malformed();
    for (const category of lens.categories) {
      if (!Array.isArray(category?.links)) throw malformed();
      for (const link of category.links) {
        const url = webUrl(link?.url);
        const title = plainText(link?.title);
        if (!url || !title || seen.has(url)) continue;
        seen.add(url);
        results.push({ title, url, snippet: plainText(link.description) || plainText(link.snippet), source: "NeoSearch" });
      }
    }
  }
  return results;
}

/** Read the active lens from Neosearch's rendered page, not its Vue template. */
function readBrowserResults(html, context) {
  const $ = load(html);
  const root = $("#container:not([v-cloak])");
  const error = plainText(root.find(".error-message").html());
  if (error) {
    const limited = /100 searches|searches\/day|daily.*limit|rate.limit/i.test(error);
    throw fail(context, limited ? "rate_limited" : "network", `NeoSearch: ${error}`);
  }
  if (!root.length || root.find(".loading-skeleton").length || !root.find("#resultContainer").length) {
    throw fail(context, "parse_error", "NeoSearch returned an unrendered page. Browser mode requires a rendering transport such as 4play.");
  }
  const results = [];
  const seen = new Set();
  root.find("#resultContainer .result").each((_index, element) => {
    const card = $(element);
    const anchor = card.find("a.title[href]").first().clone();
    const url = webUrl(anchor.attr("href"));
    anchor.find("small, .relevance-indicator, script, style").remove();
    const title = anchor.text().replace(/\s+/g, " ").trim();
    if (!url || !title || seen.has(url)) return;
    seen.add(url);
    results.push({ title, url, snippet: plainText(card.find(".description").first().html()), source: "NeoSearch" });
  });
  if (!results.length && root.find("#resultContainer .result").length) {
    throw fail(context, "parse_error", "NeoSearch rendered result cards without recognizable links");
  }
  return results;
}

/** Evaluate the small module NeoSearch returns as a search proof. */
async function readChallengeProof(response, context, wait) {
  const source = await wait(response.text());
  if (new TextEncoder().encode(source).byteLength > MAX_CHALLENGE_BYTES) {
    throw fail(context, "parse_error", "NeoSearch search challenge is too large", response.status);
  }
  let proof;
  try {
    if (!/^\s*export\s+default\s+/m.test(source)) throw new Error("missing default export");
    const body = source.replace(/^\s*export\s+default\s+/m, "return ");
    const evaluate = new AsyncFunction("crypto", "TextEncoder", "TextDecoder", body);
    proof = await wait(evaluate(globalThis.crypto, TextEncoder, TextDecoder));
  } catch {
    throw fail(context, "parse_error", "NeoSearch returned an invalid search challenge", response.status);
  }
  if (!proof || typeof proof.id !== "string" || typeof proof.answer !== "string"
    || !PROOF_FIELD.test(proof.id) || !PROOF_FIELD.test(proof.answer)) {
    throw fail(context, "parse_error", "NeoSearch returned an invalid search challenge", response.status);
  }
  return proof;
}

/** Read the complete lenses message without waiting for summaries or plugins. */
async function readResults(response, context, wait) {
  const reader = response.body?.getReader();
  if (!reader) throw fail(context, "parse_error", "NeoSearch returned no result stream", response.status);
  const decoder = new TextDecoder();
  let buffer = "";
  let bytes = 0;
  let pluginOnly = false;
  const parseLine = (line) => {
    if (!line.trim()) return null;
    let data;
    try { data = JSON.parse(line); }
    catch { throw fail(context, "parse_error", "NeoSearch returned invalid streamed JSON", response.status); }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw fail(context, "parse_error", "NeoSearch returned an invalid stream message", response.status);
    }
    if (data.error) throw fail(context, "network", "NeoSearch reported an upstream search error", response.status);
    if (data.plugin?.name) pluginOnly = true;
    return Object.hasOwn(data, "lenses") ? mapLenses(data.lenses, context) : null;
  };
  try {
    while (true) {
      const { done, value } = await wait(reader.read());
      context?.signal?.throwIfAborted();
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_STREAM_BYTES) throw fail(context, "parse_error", "NeoSearch result stream is too large", response.status);
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n")) !== -1) {
        const results = parseLine(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (results !== null) return results;
      }
      if (done) {
        const results = parseLine(buffer);
        if (results !== null) return results;
        // Instant tools, such as weather, can intentionally replace web results.
        if (pluginOnly) return [];
        throw fail(context, "parse_error", "NeoSearch stream ended before web results arrived", response.status);
      }
    }
  } finally {
    // Some transports have slow cancellation acknowledgements; don't delay results.
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export default class NeoSearchEngine {
  name = "NeoSearch";
  bangShortcut = "neo";
  isClientExposed = false;
  #token;
  #country = "";
  #transport = "";
  #format = "auto";

  settingsSchema = [{
    key: "resultsFormat",
    label: "Results format",
    type: "select",
    options: ["auto", "api", "browser"],
    default: "auto",
    description: "Auto uses the rendered page with 4play, and the faster streaming API with other transports. Browser mode returns the active lens and uses the region saved in that browser.",
  }, {
    key: "country",
    label: "Search region",
    type: "text",
    default: "",
    placeholder: "us",
    description: "API mode only: optional two-letter country code, such as us or gb. Blank uses the search region, the language's region, or Neosearch's default. Set the deadline with Timeout (ms). The public service limits daily searches.",
  }];

  configure(settings = {}) {
    if (typeof settings.outgoingTransport === "string") this.#transport = settings.outgoingTransport;
    if (["auto", "api", "browser"].includes(settings.resultsFormat)) this.#format = settings.resultsFormat;
    if (typeof settings.country === "string") {
      const country = settings.country.trim().toLowerCase();
      if (!country || /^[a-z]{2}$/.test(country)) this.#country = country;
    }
  }

  async executeSearch(query, page = 1, _timeFilter, context) {
    context?.pagination?.({ total: 1 });
    const text = String(query ?? "").trim();
    if (!text || page > 1) return [];

    const signal = context?.signal;
    signal?.throwIfAborted();
    let onAbort;
    const cancellation = signal && new Promise((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
    });
    cancellation?.catch(() => {});
    const wait = (task) => cancellation ? Promise.race([task, cancellation]) : task;
    const doFetch = context?.fetch ?? fetch;
    const request = (url, options) => wait(Promise.resolve(doFetch(url, options)).then((response) => {
      // A transport may finish after the caller's deadline has already won the race.
      if (signal?.aborted) {
        response.body?.cancel().catch(() => {});
        signal.throwIfAborted();
      }
      return response;
    }));
    const init = signal ? { signal } : {};
    let response;
    try {
      const browserMode = this.#format === "browser" || (this.#format === "auto" && /(?:^|-)lolcat-4play(?:-transport)?$/.test(this.#transport));
      if (browserMode) {
        response = await request(`${site}/?${new URLSearchParams({ q: text })}`, {
          ...init, headers: { Accept: "text/html" }, match: { domMatch: BROWSER_READY },
        });
        checkResponse(response, context);
        const html = await wait(response.text());
        signal?.throwIfAborted();
        if (new TextEncoder().encode(html).byteLength > MAX_STREAM_BYTES) {
          throw fail(context, "parse_error", "NeoSearch result page is too large", response.status);
        }
        return readBrowserResults(html, context);
      }
      if (!this.#token || Date.now() >= this.#token.expires) {
        response = await request(`${site}/`, { ...init, headers: { Accept: "text/html" } });
        checkResponse(response, context);
        const html = await wait(response.text());
        signal?.throwIfAborted();
        const meta = load(html);
        const value = (meta('meta[name="search-token"]').attr("content") || meta('meta[name="xsrf-token"]').attr("content"))?.trim();
        if (!value || !/^[a-f0-9]{64}$/i.test(value)) {
          throw fail(context, "parse_error", "NeoSearch homepage is missing its search token", response.status);
        }
        this.#token = { value, expires: Date.now() + TOKEN_TTL_MS };
      }
      signal?.throwIfAborted();
      const token = this.#token;
      let loc = this.#country || undefined;
      if (!loc && typeof context?.region === "string" && /^[a-z]{2}$/i.test(context.region)) loc = context.region.toLowerCase();
      if (!loc && context?.lang) {
        try { loc = new Intl.Locale(context.lang.replace(/_/g, "-")).region?.toLowerCase(); }
        catch { /* Leave location detection to Neosearch for unknown language tags. */ }
      }
      if (loc && !/^[a-z]{2}$/.test(loc)) loc = undefined;
      const body = JSON.stringify({ q: text, generate: "auto", ...(loc ? { loc } : {}) });
      const headers = { "Content-Type": "application/json", "X-Search-Token": token.value };
      const challenge = await request(`${site}/search/challenge`, {
        ...init,
        method: "POST",
        headers: { Accept: "text/javascript", ...headers },
        body,
      });
      if (challenge.status === 403 && this.#token === token) this.#token = undefined;
      checkResponse(challenge, context);
      signal?.throwIfAborted();
      const proof = await readChallengeProof(challenge, context, wait);
      signal?.throwIfAborted();
      response = await request(`${site}/search`, {
        ...init,
        method: "POST",
        headers: {
          Accept: "application/x-ndjson",
          ...headers,
          "X-Search-Challenge": proof.id,
          "X-Search-Answer": proof.answer,
        },
        body,
      });
      // Refresh on the next user request, without silently retrying this search.
      if (response.status === 403 && this.#token === token) this.#token = undefined;
      checkResponse(response, context);
      signal?.throwIfAborted();
      return await readResults(response, context, wait);
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    } finally {
      // Also close a body received just as the caller cancels, before parsing starts.
      response?.body?.cancel().catch(() => {});
      signal?.removeEventListener("abort", onAbort);
    }
  }
}
