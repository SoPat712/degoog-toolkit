export const description = "Search with a photo: products, places, plants, artworks, or pages that have the same picture. Google doesn't offer an API for this, so it goes through SerpApi. Needs their free key, sadly. I recommend using a Google Voice number for signing up.";
export const type = "images";
export const input = "image";
export const site = "https://lens.google.com";
export const outgoingHosts = ["serpapi.com"];

const API = "https://serpapi.com";
const NAME = "Google Lens";
// SerpApi's own limit for an uploaded picture.
const MAX_BYTES = 500 * 1024;
const KINDS = { similar: ["visual_matches"], exact: ["exact_matches"], both: ["exact_matches", "visual_matches"] };

function failure(context, status, message, httpStatus) {
  return context?.engineError?.(status, message, { engine: NAME, httpStatus })
    ?? Object.assign(new Error(message), { status, httpStatus });
}

const text = (value) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

function httpUrl(value) {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}

// degoog already shrinks a picture to 1024 pixels, but the file can still be over the limit, most often from
// Safari. An older Bun has no Image, and then the picture stays as it is.
async function shrink(image) {
  const Picture = globalThis.Bun?.Image;
  if (image.bytes.length <= MAX_BYTES || !Picture) return image;
  try {
    for (const quality of [85, 70, 50]) {
      const bytes = await new Picture(image.bytes)
        .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality })
        .bytes();
      if (bytes.length <= MAX_BYTES) return { bytes, mime: "image/jpeg" };
    }
  } catch { /* the size check below explains it */ }
  return image;
}

// Built by hand, because not every connection method can send a FormData.
function multipart(fields, image) {
  const boundary = `----degoog${crypto.randomUUID().replaceAll("-", "")}`;
  const extension = { "image/png": "png", "image/webp": "webp" }[image.mime] ?? "jpg";
  const encoder = new TextEncoder();
  const head = encoder.encode(`${Object.entries(fields).map(([name, value]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join("")
  }--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="image.${extension}"\r\nContent-Type: ${image.mime}\r\n\r\n`);
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + image.bytes.length + tail.length);
  body.set(head, 0);
  body.set(image.bytes, head.length);
  body.set(tail, head.length + image.bytes.length);
  return { body, type: `multipart/form-data; boundary=${boundary}` };
}

export default class GoogleLensEngine {
  name = NAME;
  isClientExposed = false;

  settingsSchema = [
    {
      key: "privacy",
      label: "Where the picture goes",
      type: "info",
      description: "Every picture you search with goes to SerpApi, which asks Google Lens about it, together with any words you type next to it. They see your server's address, not yours.",
    },
    {
      key: "apiKey",
      label: "SerpApi key",
      type: "password",
      secret: true,
      required: true,
      description: "Make a free key at serpapi.com. Nothing is searched until you enter it.",
    },
    {
      key: "results",
      label: "Results",
      type: "select",
      options: ["similar", "exact", "both"],
      optionLabels: ["Similar pictures", "Pages with the same picture", "Both"],
      default: "similar",
      description: "Similar pictures finds things that look like yours. Pages with the same picture finds where that exact photo is posted. Both does the two and uses two searches.",
    },
  ];

  #apiKey = "";
  #results = "similar";

  configure(settings = {}) {
    if (Object.hasOwn(settings, "apiKey")) this.#apiKey = text(settings.apiKey);
    if (Object.hasOwn(KINDS, settings.results)) this.#results = settings.results;
  }

  async #ask(url, init, context) {
    const signal = context?.signal;
    const response = await (context?.fetch ?? fetch)(url, { ...init, ...(signal ? { signal } : {}) });
    const data = await response.json().catch(() => null);
    signal?.throwIfAborted();
    if (response.status === 401) throw failure(context, "blocked", "SerpApi refused the key; check it in the engine's settings", 401);
    if (response.status === 429) throw failure(context, "rate_limited", "Your SerpApi searches are used up, or too many ran at once", 429);
    if (!response.ok) {
      // SerpApi's own words, which never contain the key.
      const reason = text(data?.error).slice(0, 200) || `HTTP ${response.status}`;
      throw failure(context, response.status >= 500 ? "network" : "blocked", `SerpApi: ${reason}`, response.status);
    }
    if (!data || typeof data !== "object") throw failure(context, "parse_error", "SerpApi sent an unexpected answer", response.status);
    return data;
  }

  async #search(kind, imageId, query, context) {
    const params = new URLSearchParams({ engine: "google_lens", type: kind, image_id: imageId, api_key: this.#apiKey });
    const language = text(context?.lang).slice(0, 2).toLowerCase();
    if (/^[a-z]{2}$/.test(language)) params.set("hl", language);
    // Lens takes extra words for similar pictures only.
    if (query && kind === "visual_matches") params.set("q", query);
    const data = await this.#ask(`${API}/search.json?${params}`, { headers: { Accept: "application/json" } }, context);
    // An empty answer carries an error text too, but its search succeeded.
    if (!Array.isArray(data[kind])) {
      if (data.error && data.search_metadata?.status !== "Success") throw failure(context, "network", `SerpApi: ${text(data.error).slice(0, 200)}`);
      return [];
    }
    return data[kind].flatMap((match) => {
      const url = httpUrl(match?.link);
      const thumbnail = httpUrl(match?.thumbnail) || httpUrl(match?.image);
      if (!url || !thumbnail) return [];
      const imageUrl = httpUrl(match.image);
      return [{
        title: text(match.title) || text(match.source) || new URL(url).hostname,
        url,
        snippet: [text(match.source), text(match.price?.value)].filter(Boolean).join(" · "),
        source: NAME,
        thumbnail,
        ...(imageUrl ? { imageUrl } : {}),
      }];
    });
  }

  async executeSearch(query, page = 1, _timeFilter, context) {
    context?.pagination?.({ total: 1 });
    if (!context?.image || !this.#apiKey || page > 1) return [];
    const image = await shrink(context.image);
    context.signal?.throwIfAborted();
    if (image.bytes.length > MAX_BYTES) {
      throw failure(context, "blocked", "The picture is over 500 KB, which is all SerpApi takes; crop it and try again");
    }
    const { body, type: contentType } = multipart({ api_key: this.#apiKey }, image);
    const upload = await this.#ask(`${API}/image`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": contentType },
      body,
    }, context);
    const imageId = text(upload.image_id);
    if (!imageId) throw failure(context, "parse_error", `SerpApi didn't take the picture${upload.error ? `: ${text(upload.error).slice(0, 200)}` : ""}`);

    const found = await Promise.allSettled(KINDS[this.#results].map((kind) => this.#search(kind, imageId, text(query), context)));
    if (found.every((answer) => answer.status === "rejected")) throw found[0].reason;
    const seen = new Set();
    return found.flatMap((answer) => answer.value ?? []).filter(({ url }) => !seen.has(url) && seen.add(url));
  }
}
