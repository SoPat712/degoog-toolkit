export const type = "images";
export const input = "image";
export const site = "https://www.pinterest.com";
export const outgoingHosts = ["api.pinterest.com"];

const NAME = "Pinterest Visual Search";
// The address Pinterest's own browser button uses to look up a picture.
const API_URL = "https://api.pinterest.com/v3/visual_search/extension/image/";
const PAGE_SIZE = 50;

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

export default class PinterestVisualEngine {
  name = NAME;
  isClientExposed = false;

  settingsSchema = [
    {
      key: "privacy",
      label: "Where the picture goes",
      type: "info",
      description: "Every picture you search with goes to Pinterest. It sees your server's address, not yours. Words typed next to the picture are not sent.",
    },
    {
      // degoog keeps an engine off until its required settings have a value.
      key: "accept",
      label: "Use it anyway?",
      type: "select",
      options: ["", "yes"],
      optionLabels: ["No, keep it off", "Yes, use it"],
      required: true,
      description: "Pinterest's terms don't allow automated use without its permission. It can block your server, or change this at any time.",
    },
    {
      key: "opens",
      label: "Results open",
      type: "select",
      options: ["site", "pin"],
      optionLabels: ["The website the picture came from", "The pin on Pinterest"],
      default: "site",
      description: "A picture without a website always opens its pin.",
    },
  ];

  #accepted = false;
  #opens = "site";

  configure(settings = {}) {
    if (Object.hasOwn(settings, "accept")) this.#accepted = settings.accept === "yes";
    if (["site", "pin"].includes(settings.opens)) this.#opens = settings.opens;
  }

  #result(pin) {
    const id = text(pin?.id);
    const thumbnail = httpUrl(pin?.image_medium_url) || httpUrl(pin?.image_large_url);
    // A pin with a promoter is an ad.
    if (!/^\d+$/.test(id) || !thumbnail || pin.type !== "pin" || pin.promoter) return [];
    const page = `https://www.pinterest.com/pin/${id}/`;
    const link = httpUrl(pin.link);
    const domain = link ? new URL(link).hostname.replace(/^www\./, "") : "";
    const description = text(pin.description);
    return [{
      title: text(pin.title) || description.slice(0, 120) || domain || "Pinterest",
      url: this.#opens === "site" && link ? link : page,
      snippet: description || domain,
      source: NAME,
      thumbnail,
      imageUrl: httpUrl(pin.image_large_url) || thumbnail,
    }];
  }

  async executeSearch(_query, page = 1, _timeFilter, context) {
    context?.pagination?.({ total: 1 });
    const image = context?.image;
    if (!image || !this.#accepted || page > 1) return [];
    const signal = context.signal;
    // The whole picture: a box from corner to corner.
    const { body, type: contentType } = multipart({ x: 0, y: 0, w: 1, h: 1, base_scheme: "https", page_size: PAGE_SIZE }, image);
    const response = await (context.fetch ?? fetch)(API_URL, {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Accept-Language": context.buildAcceptLanguage?.() || "en-US,en;q=0.9",
        "Content-Type": contentType,
        ...(context.userAgent ? { "User-Agent": context.userAgent() } : {}),
      },
      body,
      ...(signal ? { signal } : {}),
    });
    context.sentinel?.(response, NAME);
    if (!response.ok) throw failure(context, response.status === 429 ? "rate_limited" : "blocked", `Pinterest returned HTTP ${response.status}`, response.status);
    const data = await response.json().catch(() => null);
    signal?.throwIfAborted();
    if (!Array.isArray(data?.data)) throw failure(context, "parse_error", "Pinterest sent an unexpected answer", response.status);
    const seen = new Set();
    return data.data.flatMap((pin) => this.#result(pin)).filter(({ url }) => !seen.has(url) && seen.add(url));
  }
}
