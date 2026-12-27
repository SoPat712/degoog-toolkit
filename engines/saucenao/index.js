import { load } from "cheerio";

export const type = "images";
export const input = "image";
export const site = "https://saucenao.com";
export const outgoingHosts = ["saucenao.com"];

const NAME = "SauceNAO";
const API_URL = "https://saucenao.com/search.php";
// Cloudflare stands in front of SauceNAO and shows this page instead of an answer.
const CAPTCHA = /<title>Just a moment/i;
// SauceNAO's own values for its Hide menu.
const HIDE = { suspected: "2", unsure: "3", nothing: "0" };

function failure(context, status, message, httpStatus) {
  return context?.engineError?.(status, message, { engine: NAME, httpStatus })
    ?? Object.assign(new Error(message), { status, httpStatus });
}

const text = (value) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

function httpUrl(value) {
  try {
    const url = new URL(text(value), `${site}/`);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}

// Built by hand, because not every connection method can send a FormData.
function multipart(fields, image) {
  const boundary = `----degoog${crypto.randomUUID().replaceAll("-", "")}`;
  const extension = { "image/png": "png", "image/webp": "webp" }[image.mime] ?? "jpg";
  const encoder = new TextEncoder();
  const head = encoder.encode(`${Object.entries(fields).map(([name, value]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join("")
  }--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="image.${extension}"\r\nContent-Type: ${image.mime}\r\n\r\n`);
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + image.bytes.length + tail.length);
  body.set(head, 0);
  body.set(image.bytes, head.length);
  body.set(tail, head.length + image.bytes.length);
  return { body, type: `multipart/form-data; boundary=${boundary}` };
}

function item({ title, url, thumbnail, similarity, details }) {
  const percent = Number.parseFloat(similarity);
  if (!url || !thumbnail) return [];
  return [{
    title: title || new URL(url).hostname.replace(/^www\./, ""),
    url,
    snippet: [Number.isFinite(percent) ? `${Math.round(percent)}%` : "", ...details].filter(Boolean).join(" · "),
    source: NAME,
    thumbnail,
    imageUrl: thumbnail,
  }];
}

export function parseApi(data) {
  const least = Number(data.header?.minimum_similarity);
  return (Array.isArray(data.results) ? data.results : []).flatMap(({ header = {}, data: found = {} }) => {
    if (least > 0 && Number(header.similarity) < least) return [];
    const author = [found.member_name, found.author_name, found.creator, found.pawoo_user_display_name, found.twitter_user_handle]
      .flat().map(text).find(Boolean);
    const work = text(found.source).startsWith("http") ? "" : text(found.source);
    return item({
      title: text(found.title) || text(found.eng_name) || work || author || text(found.material),
      url: [...(found.ext_urls ?? []), found.source].filter((url) => /^https?:/.test(url)).map(httpUrl).find(Boolean),
      thumbnail: httpUrl(header.thumbnail),
      similarity: header.similarity,
      details: [author, work],
    });
  });
}

export function parsePage(html) {
  const $ = load(html);
  // SauceNAO marks matches below its own limit as hidden.
  return $("#middle .result").not(".hidden, #result-hidden-notification").toArray().flatMap((node) => {
    const row = $(node);
    const image = row.find(".resultimage img").first();
    const links = row.find(".resultcontentcolumn a, .resultmiscinfo a").toArray()
      .map((link) => ({ url: httpUrl($(link).attr("href")), label: text($(link).text()), before: text($(link).prev("strong").text()) }))
      .filter(({ url }) => url && new URL(url).hostname !== "saucenao.com");
    const author = links.find(({ before }) => /^(author|member|creator|artist)/i.test(before));
    return item({
      title: text(row.find(".resulttitle").text()),
      url: links.find((link) => link !== author)?.url || author?.url,
      thumbnail: image.length ? httpUrl(image.attr("data-src") || image.attr("src")) : "",
      similarity: row.find(".resultsimilarityinfo").text(),
      details: [author?.label],
    });
  });
}

export default class SauceNaoEngine {
  name = NAME;
  isClientExposed = false;

  settingsSchema = [
    {
      key: "privacy",
      label: "Where the picture goes",
      type: "info",
      description: "Every picture you search with goes to SauceNAO. It sees your server's address, not yours. Words typed next to the picture are not sent.",
    },
    {
      // degoog keeps an engine off until its required settings have a value.
      key: "access",
      label: "How to ask SauceNAO",
      type: "select",
      options: ["", "key", "page"],
      optionLabels: ["Not chosen, keep it off", "With a key (recommended)", "Without a key, through its search page"],
      required: true,
      description: "SauceNAO asks programs to stay off its search page, so it can block your server if you go without a key.",
    },
    {
      key: "apiKey",
      label: "API key",
      type: "password",
      secret: true,
      required: true,
      visibleWhen: { key: "access", equals: "key" },
      description: "Make a free account at saucenao.com and copy the key from its API page.",
    },
    {
      key: "adult",
      label: "Adult pictures",
      type: "select",
      options: ["suspected", "unsure", "nothing"],
      optionLabels: ["Hide known and suspected ones", "Hide everything not known to be safe", "Show everything"],
      default: "suspected",
    },
  ];

  #access = "";
  #apiKey = "";
  #adult = "suspected";

  configure(settings = {}) {
    if (Object.hasOwn(settings, "access")) this.#access = ["key", "page"].includes(settings.access) ? settings.access : "";
    if (Object.hasOwn(settings, "apiKey")) this.#apiKey = text(settings.apiKey);
    if (Object.hasOwn(HIDE, settings.adult)) this.#adult = settings.adult;
  }

  async executeSearch(_query, page = 1, _timeFilter, context) {
    context?.pagination?.({ total: 1 });
    const image = context?.image;
    // A key that was saved earlier still arrives after switching to the page.
    const key = this.#access === "key" ? this.#apiKey : "";
    if (!image || page > 1 || !(key || this.#access === "page")) return [];
    const signal = context.signal;
    const { body, type: contentType } = multipart({
      hide: HIDE[this.#adult],
      ...(key ? { output_type: 2, numres: 24, api_key: key } : {}),
    }, image);
    const response = await (context.fetch ?? fetch)(API_URL, {
      method: "POST",
      headers: {
        Accept: key ? "application/json" : "text/html,application/xhtml+xml",
        "Content-Type": contentType,
        ...(context.userAgent ? { "User-Agent": context.userAgent() } : {}),
      },
      body,
      ...(signal ? { signal } : {}),
    });
    if (response.status === 429) throw failure(context, "rate_limited", "SauceNAO's limit is reached; wait a little, or until tomorrow", 429);
    const answer = await response.text();
    signal?.throwIfAborted();
    if (CAPTCHA.test(answer.slice(0, 20_000))) throw failure(context, "captcha", "SauceNAO asked for a captcha", response.status);
    if (key && [401, 403].includes(response.status)) throw failure(context, "blocked", "SauceNAO refused the key; check it in the engine's settings", response.status);
    context.sentinel?.(response, NAME);
    if (!response.ok) throw failure(context, "blocked", `SauceNAO returned HTTP ${response.status}`, response.status);

    let results;
    if (key) {
      let data;
      try { data = JSON.parse(answer); } catch { throw failure(context, "parse_error", "SauceNAO sent an unexpected answer", response.status); }
      // Below zero is a fault on our side, above zero one on theirs that can still carry results.
      if (Number(data?.header?.status) < 0) throw failure(context, "blocked", `SauceNAO: ${text(load(String(data.header.message ?? "")).text()) || "the search failed"}`);
      results = parseApi(data ?? {});
    } else {
      if (!answer.includes('id="middle"')) throw failure(context, "parse_error", "SauceNAO changed its results page", response.status);
      results = parsePage(answer);
    }
    const seen = new Set();
    return results.filter(({ url }) => !seen.has(url) && seen.add(url));
  }
}
