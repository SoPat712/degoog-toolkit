// Which results of an image or video search a strip can show.

const SITE_NAMES = {
  "dailymotion.com": "Dailymotion",
  "facebook.com": "Facebook",
  "instagram.com": "Instagram",
  "rumble.com": "Rumble",
  "tiktok.com": "TikTok",
  "twitch.tv": "Twitch",
  "vimeo.com": "Vimeo",
  "youtu.be": "YouTube",
  "youtube.com": "YouTube",
};

function safeLink(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

export function siteName(url) {
  try {
    const host = new URL(url).hostname.replace(/^(?:www|m)\./, "");
    return SITE_NAMES[host] || host;
  } catch {
    return "";
  }
}

// Every usable result in rank order, links de-duplicated. Images need a
// thumbnail; videos need a title. `proxied` keeps only same-origin signed
// proxy URLs. The strip shows the first few and keeps the rest as spares.
export function pickMedia(kind, results, proxied) {
  const picked = [];
  const seen = new Set();
  for (const result of Array.isArray(results) ? results : []) {
    if (!result || typeof result !== "object") continue;
    const href = safeLink(result.url);
    const title = String(result.title || "").replace(/\s+/g, " ").trim();
    if (!href || seen.has(href)) continue;
    if (kind === "videos") {
      if (!title) continue;
      const duration = String(result.duration || "").trim();
      picked.push({
        href,
        title,
        thumb: proxied(result.thumbnail),
        duration: /^\d{1,2}(?::[0-5]\d){1,2}$/.test(duration) ? duration : "",
        favicon: proxied(result.favicon),
        site: siteName(href),
      });
    } else {
      const thumb = proxied(result.thumbnail) || proxied(result.imageUrl);
      if (!thumb) continue;
      picked.push({ href, title, thumb, favicon: proxied(result.favicon), site: siteName(href) });
    }
    seen.add(href);
  }
  return picked;
}
