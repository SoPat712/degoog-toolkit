import {
  _fetchFor, _localeTag, _ownFetchFor, _tmdb, _tvCredits, findTitle, jellyfinExternalUrl, jellyfinUrl, loadFilm, loadPerson, loadShow, loadTitles,
  pluginRuntimeContext, tmdbApiKey, tmdbLanguage, youtubeBaseUrl,
} from "./titles.ts";

// Draws the panels of a film, a series and a person as HTML. The card shows one, and the routes answer with the next.

let localeBanks = {};

const ROUTE_FALLBACK_STRINGS = {
  overview: "Overview",
  cast: "Cast",
  seasons: "Seasons",
  season: "Season",
  episodes: "episodes",
  episode: "episode",
  movies: "Movies",
  tvShows: "TV Shows",
  filmsTv: "Films & TV",
  knownFor: "Known For",
  birthday: "Birthday",
  deathday: "Died",
  birthplace: "Birthplace",
  biography: "Biography",
  photos: "Photos",
  credits: "Credits",
  viewImage: "View image",
  personProfile: "Person",
  person: "person",
  people: "people",
  noEpisodes: "No episodes listed.",
  tmdbVotes: "TMDB votes",
  trailer: "Trailer",
  watchTrailer: "Watch trailer",
  openWith: "Open with",
  openTitle: "Choose where to open",
};

function _routeTranslation(key, context) {
  const tag = _localeTag(context).toLowerCase();
  const base = tag.split("-")[0];
  const bank =
    localeBanks[tag] ||
    localeBanks[base] ||
    localeBanks.en ||
    {};
  return bank[key] || localeBanks.en?.[key] || ROUTE_FALLBACK_STRINGS[key] || key;
}

function t(key, context) {
  if (context?.isCard) return context.t(`plugin-tmdb.${key}`);
  if (context?.resolveTranslations) return _routeTranslation(key, context);
  return `{{ t:plugin-tmdb.${key} }}`;
}

// The card writes "5 Seasons", a view opened from it "5 seasons".
const _small = (label, context) => (context?.isCard ? label : label.toLowerCase());

function text(key, context, values = {}) {
  return _routeTranslation(key, context).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

const CLIENT_KEYS = ["back", "backTo", "navigationError", "retry", "imagePreview", "closeImage", "close", "openWith", "loadingEpisodes", "episodesError", "episode", "episodes"];

function clientLabels(ctx) {
  return ` data-tmdb-i18n="${_esc(JSON.stringify(Object.fromEntries(CLIENT_KEYS.map(key => [key, text(key, ctx)]))))}"`;
}

const DEPARTMENTS = ["Acting", "Directing", "Writing", "Production", "Camera", "Editing", "Sound", "Art", "Costume & Make-Up", "Visual Effects", "Lighting", "Crew"];

function departmentLabel(value, ctx) {
  const index = DEPARTMENTS.indexOf(value);
  return index < 0 ? value : text(`department${index}`, ctx);
}

let pluginRouteBase = "";

// Links stay on this instance when degoog is served under a sub-path.
function basePath() {
  const raw = String(globalThis.process?.env?.DEGOOG_BASE_URL || "").trim().replace(/\/+$/, "");
  try {
    const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
    return /^(?:\/[\w.~%-]+)+$/.test(path) ? path : "";
  } catch {
    return "";
  }
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

const IMAGE_BASE = "https://image.tmdb.org/t/p";
const LOCAL_BRAND_ICON_PREFIX = "tmdb-brand-icon:";
const JELLYFIN_LOGO = `${LOCAL_BRAND_ICON_PREFIX}jellyfin`;
const SEERR_LOGO = `${LOCAL_BRAND_ICON_PREFIX}seerr`;

const LOCAL_BRAND_ICON_FILES = {
  tmdb: "assets/tmdb.svg",
  imdb: "assets/imdb.svg",
  rottenTomatoes: "assets/rotten-tomatoes.svg",
  letterboxd: "assets/letterboxd.svg",
  jellyfin: "assets/jellyfin.svg",
  seerr: "assets/seerr.svg",
};

let localBrandIcons = new Map();
const TMDB_LOGO = `${LOCAL_BRAND_ICON_PREFIX}tmdb`;
const IMDB_LOGO = `${LOCAL_BRAND_ICON_PREFIX}imdb`;
const ROTTEN_TOMATOES_LOGO = `${LOCAL_BRAND_ICON_PREFIX}rottenTomatoes`;
const LETTERBOXD_LOGO = `${LOCAL_BRAND_ICON_PREFIX}letterboxd`;

// Brand icons are bundled under assets/ and served by the brand-icon route, so
// the asset proxy only needs raster media hosts. Never add a general-purpose
// CDN here: anything this route returns is served from the degoog origin.
const ASSET_PROXY_HOSTS = new Set([
  "image.tmdb.org",
  "i.ytimg.com",
  "img.youtube.com",
]);

// Raster types only. SVG (and anything else that can carry script) is refused
// even from allowed hosts, since the response is same-origin with degoog.
const ASSET_PROXY_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);

const _esc = (s) => {
  if (typeof s !== "string") return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const _ctx = (ctx) => ctx || pluginRuntimeContext || null;

const _setPluginRouteBase = (ctx) => {
  if (ctx?.apiBase) {
    pluginRouteBase = ctx.apiBase;
  } else if (typeof ctx?.routeUrl === "function") {
    pluginRouteBase = ctx.routeUrl();
  } else {
    const dir = typeof ctx?.dir === "string" ? ctx.dir : "";
    const folder = dir.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop();
    const prefix = ["", "api", "plugin"].join("/");
    pluginRouteBase = folder ? `${prefix}/${encodeURIComponent(folder)}` : `${prefix}/tmdb`;
  }
};

const _encodeAssetUrl = (url) =>
  Buffer.from(String(url), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

const _decodeAssetUrl = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "";
  }
};

const _isConfiguredJellyfinAsset = (url) => {
  try {
    const parsed = new URL(url);
    if (jellyfinUrl && parsed.origin === new URL(jellyfinUrl).origin) return true;
    if (jellyfinExternalUrl && parsed.origin === new URL(jellyfinExternalUrl).origin) return true;
  } catch {
    // Ignore invalid url or missing jellyfinUrl/jellyfinExternalUrl
  }
  return false;
};

const _normalizeAssetUrl = (url) => {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === "https:";
    const isJellyfin = _isConfiguredJellyfinAsset(parsed.toString());
    if (!isHttps && !(isJellyfin && parsed.protocol === "http:")) return "";
    if (ASSET_PROXY_HOSTS.has(parsed.hostname) || isJellyfin) {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
};

const _localAssetProxyUrl = (url) =>
  `${withBasePath(pluginRouteBase)}/asset?u=${encodeURIComponent(_encodeAssetUrl(url))}`;

const _proxiedAssetUrl = (url, ctx) => {
  if (url?.startsWith(LOCAL_BRAND_ICON_PREFIX)) {
    const name = url.slice(LOCAL_BRAND_ICON_PREFIX.length);
    return localBrandIcons.has(name)
      ? `${withBasePath(pluginRouteBase)}/brand-icon?name=${encodeURIComponent(name)}`
      : "";
  }
  const clean = _normalizeAssetUrl(url);
  if (!clean) return "";
  const signerCtx =
    typeof ctx?.signProxyUrl === "function" ? ctx : pluginRuntimeContext;
  if (typeof signerCtx?.signProxyUrl === "function") {
    try {
      const signed = signerCtx.signProxyUrl(clean);
      if (typeof signed === "string" && signed.trim()) return signed;
    } catch {
      // Fall through to the plugin-local proxy route.
    }
  }
  return _localAssetProxyUrl(clean);
};

const _imgUrl = (path, size, ctx) => {
  if (!path || typeof path !== "string") return "";
  const p = path.trim();
  if (!p) return "";
  return _proxiedAssetUrl(
    `${IMAGE_BASE}/${size}${p.startsWith("/") ? p : "/" + p}`,
    ctx,
  );
};

const _formatRuntime = (mins, ctx) => {
  if (!mins) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return text(h > 0 ? "runtimeHoursMinutes" : "runtimeMinutes", ctx, { hours: h, minutes: m });
};
/** TMDB `YYYY-MM-DD` → e.g. Sep 19, 2016 */
const _formatMediumDate = (iso, context) => {
  if (!iso || typeof iso !== "string") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (Number.isNaN(dt.getTime())) return "";
  const lang = _localeTag(context);
  return dt.toLocaleDateString(lang, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/** One-line facts for the rail: episodes · total runtime · air-date span (server + client). */
const _seasonFactsLine = (facts, ctx) => {
  if (!facts || typeof facts !== "object") return "";
  const ep =
    facts.episodeCount > 0
      ? `${facts.episodeCount} ${text(facts.episodeCount === 1 ? "episode" : "episodes", ctx)}`
      : "";
  const rt =
    typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
  const dr = typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
  return [dr, rt, ep].filter(Boolean).join(" \u00B7 ");
};
/** Bidi-safe markup: DOM order date → runtime → episodes (same as on-screen order in LTR). */
const _seasonFactsHtml = (facts, context) => {
  if (!facts || typeof facts !== "object") return "";
  const ep =
    facts.episodeCount > 0
      ? `${facts.episodeCount} ${facts.episodeCount !== 1 ? t("episodes", context) : t("episode", context)}`
      : "";
  const rt =
    typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
  const dr = typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
  const seg = (t) =>
    `<span class="tmdb-season-facts__seg" dir="ltr">${_esc(t)}</span>`;
  const parts = [];
  if (dr) parts.push(seg(dr));
  if (rt) parts.push(seg(rt));
  if (ep) parts.push(seg(ep));
  if (parts.length === 0) {
    return `<span class="tmdb-season-facts__seg" dir="ltr">\u2014</span>`;
  }
  return parts.join(
    `<span class="tmdb-season-facts__sep" aria-hidden="true">\u00B7</span>`,
  );
};

const _seasonFactsFromTvSeasonSummary = (season, context) => {
  const episodeCount = Number(season?.episode_count) || 0;
  const air =
    typeof season?.air_date === "string" ? season.air_date.trim() : "";
  const dateRange = air ? _formatMediumDate(air, context) : "";
  return {
    episodeCount,
    dateRange,
    runtimeTotal: "",
  };
};

const _seasonFactsFromSeasonApi = (seasonData, ctx) => {
  const episodes = Array.isArray(seasonData?.episodes)
    ? seasonData.episodes
    : [];
  const episodeCount =
    episodes.length > 0
      ? episodes.length
      : Number(seasonData?.episode_count) || 0;
  const dates = episodes
    .map((e) => (e.air_date || "").trim())
    .filter(Boolean)
    .sort();
  let dateRange = "";
  if (dates.length > 0) {
    const first = _formatMediumDate(dates[0], ctx);
    const last = _formatMediumDate(dates[dates.length - 1], ctx);
    dateRange =
      first && last && dates[0] !== dates[dates.length - 1]
        ? `${first} \u2013 ${last}`
        : first || last;
  } else {
    const air =
      typeof seasonData?.air_date === "string"
        ? seasonData.air_date.trim()
        : "";
    dateRange = air ? _formatMediumDate(air, ctx) : "";
  }
  let runtimeSum = 0;
  for (const ep of episodes) {
    const r = ep.runtime;
    if (typeof r === "number" && r > 0) runtimeSum += r;
  }
  const runtimeTotal = runtimeSum > 0 ? _formatRuntime(runtimeSum, ctx) : "";
  return {
    episodeCount,
    dateRange,
    runtimeTotal,
  };
};

const _ratingStr = (vote) => {
  if (!vote) return "";
  return `${Math.round(vote * 10) / 10}\u202F/\u202F10`;
};
/** Jellyfin web UI URL for a library item (movies + TV). */
const _jellyfinHrefForItem = (item) => {
  if (!item?.Id) return "";
  const base = jellyfinExternalUrl || jellyfinUrl;
  if (!base) return "";
  return `${base}/web/index.html#!/details?id=${item.Id}`;
};

/** Fetch availability status and ratings from Seerr (Overseerr/Jellyseerr). */
const _youtubeKey = (key) => {
  const clean = String(key || "").trim();
  return /^[A-Za-z0-9_-]{6,}$/.test(clean) ? clean : "";
};
/** Trailer callout linking to YouTube or a configured compatible frontend. */
const _buildTrailerLink = (video, movieTitle, ctx) => {
  if (!video || !video.key) return "";
  const key = _youtubeKey(video.key);
  if (!key) return "";
  const fallbackTitle = String(movieTitle || t("trailer", ctx)).trim() || t("trailer", ctx);
  const clipName =
    String(video.name || "").trim() || `${fallbackTitle} ${_small(t("trailer", ctx), ctx)}`;
  const safeTitle = _esc(clipName);
  const href = _esc(
    `${youtubeBaseUrl}/watch?v=${encodeURIComponent(key)}`,
  );
  const thumb = _proxiedAssetUrl(
    `https://i.ytimg.com/vi/${key}/hqdefault.jpg`,
    ctx,
  );
  const thumbHtml = thumb
    ? `<img src="${_esc(thumb)}" alt="" loading="lazy" style="display:block;width:100%;height:100%;object-fit:cover;">`
    : `<span aria-hidden="true" style="font-size:2rem;line-height:1;">&#9658;</span>`;
  return (
    `<div class="tmdb-trailer tmdb-trailer--hero">` +
    `<a class="tmdb-trailer-frame tmdb-trailer-frame--hero tmdb-trailer-link" href="${href}" ` +
    `target="_blank" rel="noopener noreferrer" title="${safeTitle}" aria-label="${_esc(t("watchTrailer", ctx))}: ${safeTitle}" ` +
    `style="position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;color:var(--text-primary);text-decoration:none;background:var(--bg-light, rgba(255,255,255,0.04));">` +
    thumbHtml +
    `<span style="position:absolute;inset:auto 0 0 0;padding:0.65rem 0.8rem;background:linear-gradient(180deg, transparent, rgba(0,0,0,0.72));color:white;font-weight:700;">${_esc(t("watchTrailer", ctx))} &#8599;</span>` +
    `</a>` +
    `</div>`
  );
};

// Sits where a trailer would, so it shares the trailer's frame and sizing.
const _buildHeroBackdrop = (src, ctx) => {
  const clean = (src && String(src).trim()) || "";
  if (!clean) return "";
  return (
    `<div class="tmdb-trailer tmdb-hero-backdrop">` +
    `<img class="tmdb-trailer-frame" src="${_esc(clean)}" alt="" loading="lazy" ` +
    `data-tmdb-modal-src="${_esc(clean)}" data-tmdb-image-fallback="combo" ` +
    `role="button" tabindex="0" aria-label="${_esc(t("viewImage", ctx))}">` +
    `</div>`
  );
};

const _buildImageCombo = (poster, bd1, bd2, ctx) => {
  const posterClean = (poster && String(poster).trim()) || "";
  const bdList = [bd1, bd2]
    .map((b) => (b && String(b).trim()) || "")
    .filter(Boolean);
  const imgs = posterClean ? [posterClean, ...bdList] : [...bdList];

  const imgHtml = (src, cls) => {
    if (!src || !String(src).trim()) return "";
    return (
      `<img src="${_esc(src)}" alt="" loading="lazy" ` +
      `class="tmdb-combo-img ${cls}" data-tmdb-modal-src="${_esc(src)}" ` +
      `data-tmdb-image-fallback="combo" role="button" tabindex="0" ` +
      `aria-label="${_esc(t("viewImage", ctx))}">`
    );
  };

  const wrapTile = (inner) =>
    inner ? `<div class="tmdb-combo-tile-wrap">${inner}</div>` : "";

  if (imgs.length === 0) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--empty">` +
      `<div class="tmdb-combo-placeholder"></div>` +
      `</div>`
    );
  }

  const n = imgs.length;

  if (n === 1) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--single" data-tmdb-img-count="1">` +
      imgHtml(imgs[0], "tmdb-combo-poster") +
      `</div>`
    );
  }

  if (n === 2) {
    const posterFirst = posterClean ? " tmdb-img-combo--poster-first" : "";
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--double${posterFirst}" data-tmdb-img-count="2">` +
      wrapTile(imgHtml(imgs[0], "tmdb-combo-poster")) +
      wrapTile(imgHtml(imgs[1], "tmdb-combo-backdrop")) +
      `</div>`
    );
  }

  if (n === 3 && posterClean) {
    const sideImgs = imgs
      .slice(1)
      .map((b) => wrapTile(imgHtml(b, "tmdb-combo-backdrop")))
      .join("");
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--triple tmdb-img-combo--poster-first" data-tmdb-img-count="3">` +
      `<div class="tmdb-img-main">${imgHtml(posterClean, "tmdb-combo-poster")}</div>` +
      `<div class="tmdb-img-side">${sideImgs}</div>` +
      `</div>`
    );
  }

  if (n === 3) {
    return (
      `<div class="tmdb-img-combo tmdb-img-combo--triple tmdb-img-combo--triple-no-poster" data-tmdb-img-count="3">` +
      imgs
        .map((s, i) =>
          wrapTile(
            imgHtml(s, i === 0 ? "tmdb-combo-poster" : "tmdb-combo-backdrop"),
          ),
        )
        .join("") +
      `</div>`
    );
  }

  return (
    `<div class="tmdb-img-combo tmdb-img-combo--single" data-tmdb-img-count="1">` +
    imgHtml(imgs[0], "tmdb-combo-poster") +
    `</div>`
  );
};

const _formatCastCountLabel = (n, context) => `${n} ${n === 1 ? t("person", context) : t("people", context)}`;

const _buildCastStrip = (cast, ctx) => {
  if (!Array.isArray(cast) || cast.length === 0) return "";
  return cast
    .map((c) => {
      const name = _esc(c.name || "");
      const character = c.character ? _esc(c.character) : "";
      const photoUrl = _imgUrl(c.profile_path, "w185", ctx);
      const imgHtml = photoUrl
        ? `<img src="${_esc(photoUrl)}" alt="" loading="lazy" class="tmdb-cast-photo" data-tmdb-image-fallback="cast">`
        : "";
      const initial = _esc((c.name || "").trim().charAt(0).toUpperCase());
      const fallback = `<span class="tmdb-cast-initial"${imgHtml ? ' style="display:none"' : ""}>${initial}</span>`;
      // Clickable when we have a TMDB person id — script.js handles the nav.
      const clickable = typeof c.id === "number" && c.id > 0;
      const navAttrs = clickable
        ? ` data-tmdb-nav="person" data-tmdb-id="${c.id}" data-tmdb-name="${name}" role="button" tabindex="0"`
        : "";
      const cls = clickable
        ? "tmdb-cast-card tmdb-cast-card--clickable"
        : "tmdb-cast-card";
      return (
        `<div class="${cls}"${navAttrs}>` +
        `<div class="tmdb-cast-photo-wrap">${imgHtml}${fallback}</div>` +
        `<span class="tmdb-cast-name">${name}</span>` +
        (character ? `<span class="tmdb-cast-char">${character}</span>` : "") +
        `</div>`
      );
    })
    .join("");
};
/** Horizontal cast strip + overlay carousel arrows (see script.js + style.css). */
const _buildCastCarousel = (stripHtml, ctx, moreAttrs = "") => {
  if (!stripHtml) return "";
  return (
    `<div class="tmdb-cast-carousel"${moreAttrs}>` +
    `<button type="button" class="tmdb-cast-nav tmdb-cast-nav--prev" data-tmdb-cast-nav="prev" aria-label="${_esc(t("previousCast", ctx))}">` +
    `<span class="tmdb-cast-nav-icon" aria-hidden="true">\u2039</span>` +
    `</button>` +
    `<button type="button" class="tmdb-cast-nav tmdb-cast-nav--next" data-tmdb-cast-nav="next" aria-label="${_esc(t("nextCast", ctx))}">` +
    `<span class="tmdb-cast-nav-icon" aria-hidden="true">\u203A</span>` +
    `</button>` +
    `<div class="tmdb-cast-scroll"><div class="tmdb-cast-strip">${stripHtml}</div></div>` +
    `</div>`
  );
};

// A long-running show lists everyone who ever appeared, 800 people and more.
// Laying them all out takes phones seconds, so a panel starts with the first
// ones and card.js asks for the next batch as the strip is swiped.
const CAST_FIRST = 24;
const CAST_BATCH = 60;
/** Cast heading + horizontal carousel in a rounded panel. */
const _buildCastSection = (cast, ctx, source = null) => {
  const batched = source && cast.length > CAST_FIRST + 6;
  const castStrip = _buildCastStrip(batched ? cast.slice(0, CAST_FIRST) : cast, ctx);
  if (!castStrip) return "";
  const castCountLabel = _formatCastCountLabel(cast.length, ctx);
  return (
    `<div class="tmdb-section tmdb-section--cast">` +
    `<div class="tmdb-cast-panel">` +
    `<div class="tmdb-section-heading">${_esc(t("cast", ctx))}` +
    ` <span class="tmdb-section-count">${castCountLabel}</span>` +
    `</div>` +
    _buildCastCarousel(
      castStrip,
      ctx,
      batched
        ? ` data-tmdb-cast-type="${source.type}" data-tmdb-cast-id="${_esc(source.id)}" data-tmdb-cast-next="${CAST_FIRST}"`
        : "",
    ) +
    `</div>` +
    `</div>`
  );
};

// Renders the episode list for a season. Returned by the `season` route and
// injected into the right-column TV panel episodes slot.
// CSS grid: still | title/meta/synopsis; synopsis clamped (~2 lines) — full text on TMDB via card links.
const _renderEpisodes = (seasonData, tvId, ctx) => {
  const episodes = Array.isArray(seasonData?.episodes)
    ? seasonData.episodes
    : [];
  if (episodes.length === 0) {
    return `<p class="tmdb-episodes-empty">${_esc(t("noEpisodes", ctx))}</p>`;
  }
  const resolvedTvId =
    tvId != null && tvId !== "" ? tvId : seasonData?.show_id || "";
  const items = episodes
    .map((ep) => {
      const num = ep.episode_number;
      const seasonNum =
        ep.season_number != null ? ep.season_number : seasonData?.season_number;
      const name = _esc(
        ep.name || (num != null ? `${t("episode", ctx)} ${num}` : t("episode", ctx)),
      );
      const air = _formatMediumDate(ep.air_date, ctx) || ep.air_date || "";
      const runtime = ep.runtime ? _formatRuntime(ep.runtime, ctx) : "";
      const rating = ep.vote_average ? _ratingStr(ep.vote_average) : "";
      const stillUrl = _imgUrl(ep.still_path, "w300", ctx);
      const stillHtml = stillUrl
        ? `<img src="${_esc(stillUrl)}" alt="" loading="lazy" class="tmdb-episode-still">`
        : "";
      const overviewRaw = ep.overview ? String(ep.overview).trim() : "";
      const overviewEscaped = overviewRaw ? _esc(overviewRaw) : "";
      const overviewHtml = overviewEscaped
        ? `<p class="tmdb-episode-overview">${overviewEscaped}</p>`
        : "";
      const meta = [air, runtime, rating].filter(Boolean).join(" \u00B7 ");
      const numLabel = num != null ? `E${num}` : "";
      const canLink = resolvedTvId && seasonNum != null && num != null;
      const href = canLink
        ? _esc(
            `https://www.themoviedb.org/tv/${resolvedTvId}/season/${seasonNum}/episode/${num}`,
          )
        : "";
      const thumbOpen = canLink
        ? `<a href="${href}" target="_blank" rel="noopener" class="tmdb-episode-thumb tmdb-episode-thumb--link">`
        : `<div class="tmdb-episode-thumb">`;
      const thumbClose = canLink ? `</a>` : `</div>`;
      const headOpen = canLink
        ? `<a href="${href}" target="_blank" rel="noopener" class="tmdb-episode-head tmdb-episode-head--link">`
        : `<div class="tmdb-episode-head">`;
      const headClose = canLink ? `</a>` : `</div>`;
      return (
        `<div class="tmdb-episode${canLink ? " tmdb-episode--clickable" : ""}">` +
        `<div class="tmdb-episode-flow">` +
        thumbOpen +
        stillHtml +
        thumbClose +
        `<div class="tmdb-episode-copy">` +
        headOpen +
        `<div class="tmdb-episode-header">` +
        (numLabel
          ? `<span class="tmdb-episode-num">${_esc(numLabel)}</span>`
          : "") +
        `<span class="tmdb-episode-title">${name}</span>` +
        `</div>` +
        (meta ? `<div class="tmdb-episode-meta">${_esc(meta)}</div>` : "") +
        headClose +
        overviewHtml +
        `</div>` +
        `</div>` +
        `</div>`
      );
    })
    .join("");
  return `<div class="tmdb-episodes-list">${items}</div>`;
};

const _buildSeasonsRail = (details, ctx) => {
  const seasons = details?.seasons;
  if (!Array.isArray(seasons) || seasons.length === 0) return "";
  const relevant = seasons.filter((s) => s.season_number > 0);
  if (relevant.length === 0) return "";
  const firstSeason = relevant[0];
  const tabs = relevant
    .map((season, idx) => {
      const seasonNum = season.season_number;
      const label = _esc(season.name || `${t("season", ctx)} ${seasonNum}`);
      const epCount = season.episode_count || 0;
      const overviewRaw = String(season.overview || "")
        .replace(/\s+/g, " ")
        .trim();
      const overviewAttr = encodeURIComponent(overviewRaw);
      const airDateRaw = String(season.air_date || "").trim();
      return (
        `<button type="button" class="tmdb-season-tab${idx === 0 ? " is-active" : ""}" ` +
        `data-tmdb-season-tab data-tmdb-season-tv="${details.id}" ` +
        `data-tmdb-season-number="${seasonNum}" data-tmdb-season-overview-uri="${overviewAttr}" ` +
        `data-tmdb-season-episode-count="${epCount}" ` +
        `data-tmdb-season-air-date="${_esc(airDateRaw)}" ` +
        `aria-selected="${idx === 0 ? "true" : "false"}">` +
        `<span class="tmdb-season-tab-label">${label}</span>` +
        `</button>`
      );
    })
    .join("");
  const initialOverview = _esc(
    String(firstSeason.overview || "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const initialFactsObj = _seasonFactsFromTvSeasonSummary(firstSeason, ctx);
  const initialFactsLine = _seasonFactsLine(initialFactsObj, ctx);
  const initialFactsHtml = _seasonFactsHtml(initialFactsObj, ctx);
  const count = relevant.length;
  return (
    `<div class="tmdb-seasons-rail" data-tmdb-seasons-rail data-tmdb-season-tv="${details.id}">` +
    `<div class="tmdb-seasons-carousel">` +
    `<button type="button" class="tmdb-season-nav tmdb-season-nav--prev" data-tmdb-season-scroll="left" aria-label="${_esc(t("previousSeasons", ctx))}">` +
    `<span class="tmdb-season-nav-icon" aria-hidden="true">\u2039</span>` +
    `</button>` +
    `<button type="button" class="tmdb-season-nav tmdb-season-nav--next" data-tmdb-season-scroll="right" aria-label="${_esc(t("nextSeasons", ctx))}">` +
    `<span class="tmdb-season-nav-icon" aria-hidden="true">\u203A</span>` +
    `</button>` +
    `<div class="tmdb-seasons-scroll">` +
    `<div class="tmdb-seasons-strip" data-tmdb-seasons-strip role="tablist" aria-label="${_esc(t("seasonsEpisodes", ctx))}, ${count} ${count !== 1 ? t("seasons", ctx) : t("season", ctx)}">` +
    tabs +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div class="tmdb-season-detail">` +
    `<p class="tmdb-season-facts" data-tmdb-season-facts aria-label="${_esc(initialFactsLine || "\u2014")}">${initialFactsHtml}</p>` +
    `<p class="tmdb-season-overview${initialOverview ? "" : " tmdb-season-overview--empty"}" data-tmdb-season-overview>${initialOverview}</p>` +
    `<div class="tmdb-episodes" data-tmdb-episodes data-tmdb-season-tv="${details.id}" data-tmdb-season-active="${firstSeason.season_number}" aria-live="polite"></div>` +
    `</div>` +
    `</div>`
  );
};

const _buildFilmStrip = (items, ctx) => {
  if (!items || items.length === 0) return "";
  return items
    .slice(0, 24)
    .map((m) => {
      const title = _esc(m.title || m.name || "");
      const year = (m.release_date || m.first_air_date || "").slice(0, 4);
      const role = _esc(m.character || m.job || "");
      const rating =
        Number.isFinite(Number(m.vote_average)) && Number(m.vote_average) > 0
          ? Number(m.vote_average).toFixed(1)
          : "";
      const posterUrl = _imgUrl(m.poster_path, "w185", ctx);
      const posterHtml = posterUrl
        ? `<img src="${_esc(posterUrl)}" alt="" loading="lazy" class="tmdb-film-img">`
        : `<span class="tmdb-film-placeholder">${_esc((title || "?").charAt(0))}</span>`;
      const valid = Number.isSafeInteger(m.id) && m.id > 0 && ["movie", "tv"].includes(m.media_type);
      const nav = valid ? ` data-tmdb-nav="${m.media_type}" data-tmdb-id="${m.id}" data-tmdb-name="${title}"` : " disabled";
      return (
        `<button type="button"${nav} class="tmdb-film-card">` +
        `<div class="tmdb-film-poster">${posterHtml}</div>` +
        `<span class="tmdb-film-copy">` +
        `<span class="tmdb-film-title">${title}</span>` +
        (role ? `<span class="tmdb-film-role">${role}</span>` : "") +
        `<span class="tmdb-film-meta">` +
        (year ? `<span class="tmdb-film-year">${_esc(year)}</span>` : "") +
        (rating
          ? `<span class="tmdb-film-rating" aria-label="${_esc(text("outOfTen", ctx, { rating }))}"><span aria-hidden="true">&#9733;</span>${rating}</span>`
          : "") +
        `</span>` +
        `</span>` +
        `</button>`
      );
    })
    .join("");
};

const _buildFilmographySection = (label, items, ctx) => {
  if (!items || items.length === 0) return "";
  return (
    `<h4 class="tmdb-section-heading">${_esc(label)}</h4>` +
    `<div class="tmdb-filmography-scroll">` +
    `<div class="tmdb-filmography-strip">${_buildFilmStrip(items, ctx)}</div>` +
    `</div>`
  );
};

const _wrapTabs = (tabs) => {
  if (tabs.length === 1) return tabs[0].panel;
  const tabButtons = tabs
    .map(
      (t, i) =>
        `<button type="button" role="tab" ` +
        `class="tmdb-tab-btn${i === 0 ? " tmdb-tab-btn--active" : ""}" ` +
        `data-tmdb-tab-index="${i}" aria-selected="${i === 0 ? "true" : "false"}">` +
        `${_esc(t.label)}</button>`,
    )
    .join("");
  const tabPanels = tabs
    .map(
      (t, i) =>
        `<div class="tmdb-tab-panel" role="tabpanel"${i !== 0 ? " hidden" : ""}>${t.panel}</div>`,
    )
    .join("");
  return `<div class="tmdb-tabs"><div class="tmdb-tab-bar" role="tablist">${tabButtons}</div>${tabPanels}</div>`;
};

export const testWrapTabs = _wrapTabs;

const _buildServiceChoices = (services, ctx) =>
  services
    .filter((service) => service?.href)
    .map((service) => ({
      id: service.id,
      name: service.name,
      href: service.href,
      icon: _proxiedAssetUrl(service.icon, ctx),
    }));

const _buildTitleButton = (titleHtml, titleText, services, ctx) => {
  const choices = _buildServiceChoices(services, ctx);
  const serializedChoices = _esc(JSON.stringify(choices));
  return (
    `<button type="button" class="tmdb-title-link" data-tmdb-service-picker ` +
    `data-tmdb-services="${serializedChoices}" ` +
    `data-tmdb-picker-title="${_esc(titleText)}" ` +
    `data-tmdb-picker-heading="${_esc(t("openWith", ctx))}" ` +
    `aria-haspopup="dialog" aria-label="${_esc(`${t("openTitle", ctx)} ${titleText}`)}">` +
    titleHtml +
    `<svg class="tmdb-title-picker-icon" viewBox="0 0 20 20" aria-hidden="true">` +
    `<path d="m7 5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>` +
    `</svg>` +
    `</button>`
  );
};

export const testBuildServiceChoices = _buildServiceChoices;

const PERSON_FACT_ICONS = {
  department:
    '<path d="M7 3.75h10A2.25 2.25 0 0 1 19.25 6v10A2.25 2.25 0 0 1 17 18.25H7A2.25 2.25 0 0 1 4.75 16V6A2.25 2.25 0 0 1 7 3.75Zm2 0v14.5m6-14.5v14.5M4.75 9h14.5m-14.5 6h14.5"/>',
  birthday:
    '<path d="M7 3v3m10-3v3M4.75 8.25h14.5M6.5 5h11A1.75 1.75 0 0 1 19.25 6.75v11A1.75 1.75 0 0 1 17.5 19.5h-11a1.75 1.75 0 0 1-1.75-1.75v-11A1.75 1.75 0 0 1 6.5 5Z"/>',
  birthplace:
    '<path d="M12 20s6-5.25 6-11a6 6 0 1 0-12 0c0 5.75 6 11 6 11Zm0-8.25A2.75 2.75 0 1 0 12 6.25a2.75 2.75 0 0 0 0 5.5Z"/>',
  credits:
    '<path d="M7 4.75h10A2.25 2.25 0 0 1 19.25 7v10A2.25 2.25 0 0 1 17 19.25H7A2.25 2.25 0 0 1 4.75 17V7A2.25 2.25 0 0 1 7 4.75Zm2-2v4m6-4v4M8.25 11h7.5m-7.5 4h5"/>',
};

const _personFact = (icon, label, value) => {
  if (!value) return "";
  return (
    `<div class="tmdb-person-fact">` +
    `<svg class="tmdb-person-fact-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PERSON_FACT_ICONS[icon] || ""}</svg>` +
    `<span class="tmdb-person-fact-copy">` +
    `<span class="tmdb-person-fact-label">${_esc(label)}</span>` +
    `<strong class="tmdb-person-fact-value">${_esc(value)}</strong>` +
    `</span>` +
    `</div>`
  );
};

const _ageOnDate = (birthday, endDate = new Date()) => {
  const match = String(birthday || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match || Number.isNaN(endDate?.getTime?.())) return null;

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);
  const endYear = endDate.getUTCFullYear();
  const endMonth = endDate.getUTCMonth() + 1;
  const endDay = endDate.getUTCDate();
  let age = endYear - birthYear;
  if (endMonth < birthMonth || (endMonth === birthMonth && endDay < birthDay)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
};

const _dedupePersonCredits = (items, mediaType) => {
  const bestById = new Map();
  for (const item of items || []) {
    if (
      item?.media_type !== mediaType ||
      !item.id ||
      !(item.title || item.name)
    ) {
      continue;
    }
    const key = `${mediaType}:${item.id}`;
    const current = bestById.get(key);
    if (!current || Number(item.popularity || 0) > Number(current.popularity || 0)) {
      bestById.set(key, item);
    }
  }
  return [...bestById.values()].sort((a, b) => {
    const aDate = a.release_date || a.first_air_date || "";
    const bDate = b.release_date || b.first_air_date || "";
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return Number(b.popularity || 0) - Number(a.popularity || 0);
  });
};

const _renderPerson = (details, images, credits, imdbId, ctx) => {
  const name = _esc(details.name || "");
  const knownFor = departmentLabel(String(details.known_for_department || ""), ctx);
  const formattedBirthday = _formatMediumDate(details.birthday, ctx);
  const age = details.deathday ? null : _ageOnDate(details.birthday);
  const birthday = formattedBirthday && age != null
    ? `${formattedBirthday} (${text("age", ctx, { age })})`
    : formattedBirthday;
  const deathday = _formatMediumDate(details.deathday, ctx);
  const birthplace = String(details.place_of_birth || "");
  const profiles = (images?.profiles || [])
    .filter((img) => img?.file_path)
    .slice(0, 6);
  const primaryProfile = profiles[0] || null;
  const viewImageLabel = t("viewImage", ctx);
  const portraitSrc = primaryProfile
    ? _esc(_imgUrl(primaryProfile.file_path, "w500", ctx))
    : "";
  const portraitFullSrc = primaryProfile
    ? _esc(_imgUrl(primaryProfile.file_path, "original", ctx))
    : "";
  const portraitHtml = portraitSrc
    ? `<button type="button" class="tmdb-person-portrait-button" data-tmdb-modal-src="${portraitFullSrc}" aria-label="${_esc(`${viewImageLabel}: ${details.name || ""}`)}">` +
      `<img src="${portraitSrc}" alt="${name}" loading="lazy" class="tmdb-person-portrait-img" data-tmdb-image-fallback="person">` +
      `<span class="tmdb-person-photo-action" aria-hidden="true">` +
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4.75 7.5A2.75 2.75 0 0 1 7.5 4.75h9A2.75 2.75 0 0 1 19.25 7.5v9a2.75 2.75 0 0 1-2.75 2.75h-9a2.75 2.75 0 0 1-2.75-2.75v-9Z"/><path d="m6.5 16 3.25-3.25 2.25 2 2.25-2.25L17.5 16M15.75 9h.01"/></svg>` +
      `</span>` +
      `</button>`
    : `<div class="tmdb-person-portrait-placeholder" aria-hidden="true">${_esc((details.name || "?").trim().charAt(0).toUpperCase())}</div>`;

  const galleryHtml = profiles.length > 1
    ? (
        `<section class="tmdb-person-gallery" aria-label="${_esc(t("photos", ctx))}">` +
        `<h4 class="tmdb-person-section-heading">${_esc(t("photos", ctx))}</h4>` +
        `<div class="tmdb-person-gallery-strip">` +
        profiles
          .slice(1)
          .map((img, index) => {
            const src = _esc(_imgUrl(img.file_path, "w185", ctx));
            const fullSrc = _esc(_imgUrl(img.file_path, "original", ctx));
            return (
              `<button type="button" class="tmdb-person-gallery-item" data-tmdb-modal-src="${fullSrc}" aria-label="${_esc(`${viewImageLabel} ${index + 2}`)}">` +
              `<img src="${src}" alt="" loading="lazy" class="tmdb-person-gallery-img" data-tmdb-image-fallback="person">` +
              `</button>`
            );
          })
          .join("") +
        `</div>` +
        `</section>`
      )
    : "";

  const bio = typeof details.biography === "string" ? details.biography : "";
  const bioExcerpt =
    bio.length > 1200
      ? bio.slice(0, 1200).replace(/\s\S+$/, "") + "\u2026"
      : bio;
  const bioHtml = bioExcerpt
    ? (
        `<section class="tmdb-person-biography">` +
        `<h4 class="tmdb-person-section-heading">${_esc(t("biography", ctx))}</h4>` +
        `<p class="tmdb-person-biography-text">${_esc(bioExcerpt)}</p>` +
        `</section>`
      )
    : "";
  const tmdbHref = `https://www.themoviedb.org/person/${details.id}`;

  // Filmography tab: separate movies and TV by media_type
  const allCast = credits?.cast || [];
  const movieCast = _dedupePersonCredits(allCast, "movie");
  const tvCast = _dedupePersonCredits(allCast, "tv");
  const creditCount = movieCast.length + tvCast.length;

  const filmographyPanel =
    _buildFilmographySection(t("movies", ctx), movieCast, ctx) +
    _buildFilmographySection(t("tvShows", ctx), tvCast, ctx);

  const overviewPanel =
    `<div class="tmdb-person-overview-panel">` +
    bioHtml +
    galleryHtml +
    `</div>`;
  const tabs = [{ label: t("overview", ctx), panel: overviewPanel }];
  if (filmographyPanel)
    tabs.push({ label: t("filmsTv", ctx), panel: filmographyPanel });

  const factsHtml =
    `<div class="tmdb-person-facts">` +
    _personFact("department", t("knownFor", ctx), knownFor) +
    _personFact("birthday", t("birthday", ctx), birthday) +
    _personFact("birthday", t("deathday", ctx), deathday) +
    _personFact("birthplace", t("birthplace", ctx), birthplace) +
    _personFact(
      "credits",
      t("credits", ctx),
      creditCount ? creditCount.toLocaleString(_localeTag(ctx)) : "",
    ) +
    `</div>`;

  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${name}</span>`,
    details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: imdbId ? `https://www.imdb.com/name/${imdbId}/` : null,
        icon: IMDB_LOGO,
      },
    ],
    ctx,
  );

  const nameHeader =
    `<div class="tmdb-person-heading">` +
    `<span class="tmdb-person-eyebrow">${_esc(knownFor || t("personProfile", ctx))}</span>` +
    `<h3 class="tmdb-title">${titleButton}</h3>` +
    `</div>`;

  return (
    `<div class="tmdb-panel tmdb-panel--person" data-tmdb-label="${name}" data-compact-label="${_esc(t("compactPerson", ctx))}"${clientLabels(ctx)}>` +
    _buildShort(
      {
        picture: primaryProfile?.file_path,
        titleHtml: titleButton,
        line: _joinLine([knownFor, birthday]),
        plot: bio,
      },
      ctx,
    ) +
    `<div class="tmdb-person-hero" data-compact-more>` +
    `<div class="tmdb-person-portrait">${portraitHtml}</div>` +
    `<div class="tmdb-person-content">` +
    nameHeader +
    factsHtml +
    _wrapTabs(tabs) +
    `</div>` +
    `</div>` +
    `</div>`
  );
};

export const testRenderPerson = _renderPerson;

const _buildRatingsHtml = (opts, ctx) => {
  const {
    voteAverage,
    voteCount,
    tmdbHref,
    imdb,
    imdbHref,
    rottenTomatoes,
    rottenTomatoesHref,
    rottenTomatoesAudience,
    rottenTomatoesAudienceHref,
    jellyfinHref,
    seerrHref,
    seerrStatus,
  } = opts;

  const parts = [];
  const validScore = (value) => {
    if (value == null) return "";
    const score = String(value).trim();
    return score && score.toUpperCase() !== "N/A" ? score : "";
  };
  const logo = (source, modifier, fallback) => {
    const src = _proxiedAssetUrl(source, ctx);
    if (src) {
      return (
        `<img class="tmdb-rating-logo tmdb-rating-logo--${modifier}" ` +
        `src="${_esc(src)}" alt="" width="18" height="18" loading="lazy">`
      );
    }
    return `<span class="tmdb-rating-logo-fallback tmdb-rating-logo-fallback--${modifier}" aria-hidden="true">${_esc(fallback)}</span>`;
  };

  const wrapLink = (inner, href, extraClass, extraAttrs) => {
    if (!href) return `<div class="tmdb-rating-item${extraClass || ""}"${extraAttrs || ""}>${inner}</div>`;
    return (
      `<a href="${_esc(href)}" target="_blank" rel="noopener" ` +
      `class="tmdb-rating-item tmdb-rating-item--link${extraClass || ""}"${extraAttrs || ""}>` +
      inner +
      `</a>`
    );
  };

  if (voteAverage != null && Number(voteAverage) >= 0.1) {
    const score = parseFloat(voteAverage).toFixed(1);
    const voteTitle =
      typeof voteCount === "number" && voteCount > 0
        ? ` title="${_esc(`${voteCount.toLocaleString(_localeTag(ctx))} ${t("tmdbVotes", ctx)}`)}"`
        : "";
    const tmdbInner =
      logo(TMDB_LOGO, "tmdb", "TMDB") +
      `<span class="tmdb-rating-score">${score}</span>` +
      `<span class="tmdb-rating-unit">\u202f/10</span>`;
    parts.push(
      wrapLink(
        tmdbInner,
        tmdbHref,
        " tmdb-rating-item--tmdb",
        ` aria-label="${_esc(`TMDB ${score} / 10`)}"${voteTitle}`,
      ),
    );
  }

  const imdbScore = validScore(imdb);
  if (imdbScore) {
    const match = imdbScore.match(/^([\d.]+)\s*\/\s*10$/i);
    const displayedScore = match ? match[1] : imdbScore;
    const scoreInner =
      `<span class="tmdb-rating-score">${_esc(displayedScore)}</span>` +
      (match ? `<span class="tmdb-rating-unit">\u202f/10</span>` : "");
    parts.push(
      wrapLink(
        logo(IMDB_LOGO, "imdb", "IMDb") + scoreInner,
        imdbHref,
        " tmdb-rating-item--imdb",
        ` aria-label="${_esc(`IMDb ${imdbScore}`)}"`,
      ),
    );
  }

  const criticScore = validScore(rottenTomatoes);
  const audienceScore = validScore(rottenTomatoesAudience);
  if (criticScore || audienceScore) {
    const rtSegments = [];
    const rtLabels = [];
    if (criticScore) {
      rtSegments.push(
        `<span class="tmdb-rating-segment tmdb-rating-segment--critic">` +
          `<span class="tmdb-sr-only">${t("rtCritics", ctx)}</span>` +
          `<span class="tmdb-rating-score tmdb-rating-score--rt">${_esc(criticScore)}</span>` +
          `</span>`,
      );
      rtLabels.push(`${t("rtCritics", ctx)} ${criticScore}`);
    }
    if (criticScore && audienceScore) {
      rtSegments.push(`<span class="tmdb-rating-divider" aria-hidden="true"></span>`);
    }
    if (audienceScore) {
      rtSegments.push(
        `<span class="tmdb-rating-segment tmdb-rating-segment--audience">` +
          `<span class="tmdb-rating-audience-icon" aria-hidden="true">` +
            `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">` +
              `<path d="M5.5 8.5h9l-1 8h-7z"></path>` +
              `<path d="M7 8.5a2.25 2.25 0 1 1 3-2.12A2.25 2.25 0 1 1 13 8.5"></path>` +
            `</svg>` +
          `</span>` +
          `<span class="tmdb-sr-only">${t("rtAudience", ctx)}</span>` +
          `<span class="tmdb-rating-score tmdb-rating-score--rt-audience">${_esc(audienceScore)}</span>` +
          `</span>`,
      );
      rtLabels.push(`${t("rtAudience", ctx)} ${audienceScore}`);
    }
    parts.push(
      wrapLink(
        logo(ROTTEN_TOMATOES_LOGO, "rt", "RT") + rtSegments.join(""),
        rottenTomatoesHref || rottenTomatoesAudienceHref,
        " tmdb-rating-item--rt",
        ` aria-label="${_esc(rtLabels.join(", "))}" title="${_esc(rtLabels.join(" \u00B7 "))}"`,
      ),
    );
  }

  // Rating chips need a score. Letterboxd has no public rating API, so it is
  // offered only in the title's "Open with" chooser, not as a scoreless chip.

  if (jellyfinHref) {
    const jellyfinLogo = _proxiedAssetUrl(JELLYFIN_LOGO, ctx);
    const jellyfinIcon = jellyfinLogo
      ? `<img class="tmdb-rating-jf-icon" src="${_esc(jellyfinLogo)}" alt="" width="18" height="18" loading="lazy">`
      : "";
    parts.push(
      wrapLink(
        jellyfinIcon,
        jellyfinHref,
        " tmdb-rating-item--jellyfin",
        ` aria-label="${_esc(t("openJellyfin", ctx))}" title="Jellyfin"`,
      ),
    );
  }

  if (seerrHref) {
    const seerrLogo = _proxiedAssetUrl(SEERR_LOGO, ctx);
    const seerrIcon = seerrLogo
      ? `<img class="tmdb-rating-logo tmdb-rating-logo--seerr" src="${_esc(seerrLogo)}" alt="" width="18" height="18" loading="lazy">`
      : "";
    const statusLabel = t(seerrStatus || "seerrRequest", ctx);
    parts.push(
      wrapLink(
        seerrIcon +
          `<span class="tmdb-rating-seerr-status">${_esc(statusLabel)}</span>`,
        seerrHref,
        " tmdb-rating-item--seerr",
        ` aria-label="${_esc(`${t("seerr", ctx)} ${statusLabel}`)}" title="${_esc(t("seerr", ctx))}"`,
      ),
    );
  }

  if (parts.length === 0) return "";
  return `<div class="tmdb-ratings">${parts.join("")}</div>`;
};

export const testBuildRatingsHtml = _buildRatingsHtml;

const _imdbHref = (imdbId) =>
  imdbId ? `https://www.imdb.com/title/${imdbId}/` : null;

const _displayLanguage = (code, ctx) => {
  if (!code) return "";
  try {
    return new Intl.DisplayNames([_localeTag(ctx)], { type: "language" }).of(code) || code;
  } catch {
    return String(code).toUpperCase();
  }
};

const _displayCountry = (code, ctx) => {
  if (!code) return "";
  try {
    return new Intl.DisplayNames([_localeTag(ctx)], { type: "region" }).of(code) || code;
  } catch {
    return String(code).toUpperCase();
  }
};

const _buildEntityFacts = (facts) => {
  const visible = facts.filter((fact) => fact?.value);
  if (!visible.length) return "";
  return (
    `<dl class="tmdb-entity-facts">` +
    visible
      .map(
        ({ label, value }) =>
          `<div class="tmdb-entity-fact"><dt>${_esc(label)}</dt><dd>${_esc(value)}</dd></div>`,
      )
      .join("") +
    `</dl>`
  );
};

// The short version for themes with a compact phone layout: hidden here, shown
// by the theme with the rest of the panel folded behind one row.
const _buildShort = ({ picture, titleHtml, line, ratingsHtml = "", plot }, ctx) => {
  const src = _imgUrl(picture, "w185", ctx);
  const pictureHtml = src
    ? `<img class="tmdb-short-picture" src="${_esc(src)}" alt="" width="88" height="132" loading="lazy" data-tmdb-image-fallback="cast">`
    : "";
  return (
    `<div class="tmdb-short" data-compact-only hidden>` +
    pictureHtml +
    `<div class="tmdb-short-copy">` +
    `<h3 class="tmdb-title">${titleHtml}</h3>` +
    (line ? `<p class="tmdb-short-line">${_esc(line)}</p>` : "") +
    ratingsHtml +
    (plot ? `<p class="tmdb-short-plot">${_esc(plot)}</p>` : "") +
    `</div>` +
    `</div>`
  );
};

const _joinLine = (parts) => parts.filter(Boolean).join(" \u00b7 ");

const _renderMovie = ({ details, credits, images, jellyfinItem, omdbRatings, trailerVideo, imdbId }, ctx) => {
  const title = _esc(details.title || details.name || "");
  const year = _esc((details.release_date || "").slice(0, 4));
  const overview = details.overview || "";
  const tmdbHref = _esc(`https://www.themoviedb.org/movie/${details.id}`);

  const poster = _imgUrl(
    details.poster_path || (images?.posters || [])[0]?.file_path || "",
    "w500",
    ctx,
  );
  const imageCombo = _buildImageCombo(poster, "", "", ctx);

  const directors = (credits?.crew || [])
    .filter((c) => c.job === "Director")
    .map((c) => c.name)
    .join(", ");
  const genres = (details.genres || []).map((g) => g.name).join(", ");
  const runtime = _formatRuntime(details.runtime, ctx);
  const subtitleParts = [
    (details.release_date || "").slice(0, 4),
    genres,
    runtime,
    directors ? `${t("directedBy", ctx)} ${directors}` : "",
  ].filter(Boolean);
  const subtitleHtml = subtitleParts.length
    ? `<div class="tmdb-subtitle">${_esc(subtitleParts.join(" \u00b7 "))}</div>`
    : "";

  const createdByNames = (details.created_by || [])
    .map((c) => c.name)
    .join(", ");
  const createdByHtml = createdByNames
    ? `<div class="tmdb-created-by">${_esc(`${t("createdBy", ctx)} ${createdByNames}`)}</div>`
    : "";
  const movieFactsHtml = _buildEntityFacts([
    { label: t("releaseDate", ctx), value: _formatMediumDate(details.release_date, ctx) },
    { label: t("status", ctx), value: details.status || "" },
    {
      label: t("country", ctx),
      value: _displayCountry(details.production_countries?.[0]?.iso_3166_1, ctx),
    },
    {
      label: t("originalLanguage", ctx),
      value: _displayLanguage(details.original_language, ctx),
    },
  ]);

  const ratingsHtml = _buildRatingsHtml(
    {
      voteAverage: details.vote_average,
      voteCount: details.vote_count,
      tmdbHref: `https://www.themoviedb.org/movie/${details.id}`,
      imdb: omdbRatings?.imdb,
      imdbHref: _imdbHref(imdbId),
      rottenTomatoes: omdbRatings?.rottenTomatoes,
      rottenTomatoesHref: omdbRatings?.rottenTomatoesHref,
      rottenTomatoesAudience: omdbRatings?.rottenTomatoesAudience,
      rottenTomatoesAudienceHref: omdbRatings?.rottenTomatoesAudienceHref,
      jellyfinHref: _jellyfinHrefForItem(jellyfinItem),
      seerrHref: omdbRatings?.seerrHref,
      seerrStatus: omdbRatings?.seerrStatus,
    },
    ctx,
  );

  const plotHtml = overview ? `<p class="tmdb-plot">${_esc(overview)}</p>` : "";
  const trailerEmbed = _buildTrailerLink(
    trailerVideo,
    details.title || details.name || "",
    ctx,
  );
  const heroInfoInner = createdByHtml + ratingsHtml + movieFactsHtml + plotHtml;
  // Without a trailer, a backdrop takes its place beside the poster.
  const backdrops = images?.backdrops || [];
  const backdrop = (backdrops.find((b) => !b.iso_639_1) || backdrops[0])?.file_path;
  const sideMedia =
    trailerEmbed || _buildHeroBackdrop(backdrop ? _imgUrl(backdrop, "w780", ctx) : "", ctx);

  const heroMain = sideMedia
    ? `<div class="tmdb-hero tmdb-hero--movie tmdb-hero--movie-split" data-compact-more>` +
      `<div class="tmdb-hero-media">${imageCombo}</div>` +
      `<div class="tmdb-hero-side">` +
      `<div class="tmdb-hero-trailer">${sideMedia}</div>` +
      `<div class="tmdb-hero-info">${heroInfoInner}</div>` +
      `</div>` +
      `</div>`
    : `<div class="tmdb-hero tmdb-hero--movie" data-compact-more>` +
      `<div class="tmdb-hero-media">${imageCombo}</div>` +
      `<div class="tmdb-hero-info">${heroInfoInner}</div>` +
      `</div>`;

  const castSection = _buildCastSection(credits?.cast || [], ctx, { type: "movie", id: details.id });

  const labelText = `${title}${year ? ` (${year})` : ""}`;
  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${title}</span>`,
    details.title || details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: _imdbHref(imdbId),
        icon: IMDB_LOGO,
      },
      {
        id: "letterboxd",
        name: "Letterboxd",
        href: `https://letterboxd.com/tmdb/${details.id}/`,
        icon: LETTERBOXD_LOGO,
      },
      {
        id: "jellyfin",
        name: "Jellyfin",
        href: _jellyfinHrefForItem(jellyfinItem),
        icon: JELLYFIN_LOGO,
      },
      {
        id: "seerr",
        name: t("seerr", ctx),
        href: omdbRatings?.seerrHref,
        icon: SEERR_LOGO,
      },
    ],
    ctx,
  );

  return (
    `<div class="tmdb-panel" data-tmdb-label="${labelText}" data-compact-label="${_esc(t("compactMovie", ctx))}"${clientLabels(ctx)}>` +
    _buildShort(
      {
        picture: details.poster_path || (images?.posters || [])[0]?.file_path,
        titleHtml: titleButton,
        line: _joinLine([(details.release_date || "").slice(0, 4), details.genres?.[0]?.name, runtime]),
        ratingsHtml,
        plot: overview,
      },
      ctx,
    ) +
    `<div class="tmdb-header" data-compact-more>` +
    `<div class="tmdb-header-primary">` +
    `<div class="tmdb-header-title-row">` +
    `<h3 class="tmdb-title">` +
    titleButton +
    `</h3>` +
    `</div>` +
    subtitleHtml +
    `</div>` +
    `</div>` +
    heroMain +
    (castSection ? `<div data-compact-more>${castSection}</div>` : "") +
    `</div>`
  );
};

// "2008–2013" once a show has ended, "2022–" while it is still running,
// otherwise just the year it started.
const _airYears = (details) => {
  const first = (details?.first_air_date || "").slice(0, 4);
  if (!first) return "";
  const last = (details?.last_air_date || "").slice(0, 4);
  if (/^(Ended|Canceled)$/.test(details?.status || "")) {
    return last && last !== first ? `${first}\u2013${last}` : first;
  }
  return details?.status === "Returning Series" ? `${first}\u2013` : first;
};

const _renderTv = ({ details, credits, images, jellyfinItem, omdbRatings, imdbId }, ctx) => {
  const name = _esc(details.name || "");
  const year = _esc((details.first_air_date || "").slice(0, 4));
  const overview = details.overview || "";
  const tmdbHref = _esc(`https://www.themoviedb.org/tv/${details.id}`);

  const poster = _imgUrl(
    details.poster_path || (images?.posters || [])[0]?.file_path || "",
    "w500",
    ctx,
  );
  // Textless backdrops first: the collage crops them, and a cropped title logo reads badly.
  const allBackdrops = images?.backdrops || [];
  const backdrops = [
    ...allBackdrops.filter((b) => !b.iso_639_1),
    ...allBackdrops.filter((b) => b.iso_639_1),
  ]
    .slice(0, 2)
    .map((b) => _imgUrl(b.file_path, "w780", ctx));
  const imageCombo = _buildImageCombo(
    poster,
    backdrops[0] || "",
    backdrops[1] || "",
    ctx,
  );

  const createdByNames = (details.created_by || [])
    .map((c) => c.name)
    .join(", ");
  const createdByHtml = createdByNames
    ? `<div class="tmdb-created-by">${_esc(`${t("createdBy", ctx)} ${createdByNames}`)}</div>`
    : "";
  const genres = (details.genres || []).map((g) => g.name).join(", ");
  let seasons = "";
  if (details.number_of_seasons) {
    const label = details.number_of_seasons === 1 ? t("season", ctx) : t("seasons", ctx);
    seasons = `${details.number_of_seasons} ${_small(label, ctx)}`;
  }
  const status = details.status || "";
  const subtitleParts = [_airYears(details), genres, seasons, status].filter(Boolean);
  const subtitleHtml = subtitleParts.length
    ? `<div class="tmdb-subtitle">${_esc(subtitleParts.join(" \u00b7 "))}</div>`
    : "";

  const ratingsHtml = _buildRatingsHtml(
    {
      voteAverage: details.vote_average,
      voteCount: details.vote_count,
      tmdbHref: `https://www.themoviedb.org/tv/${details.id}`,
      imdb: omdbRatings?.imdb,
      imdbHref: _imdbHref(imdbId),
      rottenTomatoes: omdbRatings?.rottenTomatoes,
      rottenTomatoesHref: omdbRatings?.rottenTomatoesHref,
      rottenTomatoesAudience: omdbRatings?.rottenTomatoesAudience,
      rottenTomatoesAudienceHref: omdbRatings?.rottenTomatoesAudienceHref,
      jellyfinHref: _jellyfinHrefForItem(jellyfinItem),
      seerrHref: omdbRatings?.seerrHref,
      seerrStatus: omdbRatings?.seerrStatus,
    },
    ctx,
  );

  const plotHtml = overview ? `<p class="tmdb-plot">${_esc(overview)}</p>` : "";
  const networkNames = (details.networks || [])
    .map((network) => network?.name)
    .filter(Boolean)
    .join(", ");
  const tvFactsHtml = _buildEntityFacts([
    { label: t("firstAired", ctx), value: _formatMediumDate(details.first_air_date, ctx) },
    { label: t("network", ctx), value: networkNames },
    {
      label: t("episodes", ctx),
      value: details.number_of_episodes
        ? Number(details.number_of_episodes).toLocaleString(_localeTag(ctx))
        : "",
    },
    {
      label: t("originalLanguage", ctx),
      value: _displayLanguage(details.original_language, ctx),
    },
  ]);

  const castSection = _buildCastSection(credits?.cast || [], ctx, { type: "tv", id: details.id });

  const seasonsAccordion = _buildSeasonsRail(details, ctx);
  const seasonCount =
    details?.seasons?.filter((s) => s.season_number > 0).length || 0;
  const labelText = `${name}${year ? ` (${year})` : ""}`;

  const seasonsRail =
    seasonsAccordion && seasonCount > 0
      ? `<aside class="tmdb-tv-rail">` + seasonsAccordion + `</aside>`
      : "";

  const tvHeroBlock =
    `<div class="tmdb-hero">` +
    `<div class="tmdb-hero-media">${imageCombo}</div>` +
    `<div class="tmdb-hero-info">` +
    createdByHtml +
    ratingsHtml +
    tvFactsHtml +
    plotHtml +
    `</div>` +
    `</div>`;

  const tvMainStacked =
    `<div class="tmdb-tv-main" data-compact-more>` + tvHeroBlock + castSection + `</div>`;

  const tvMainHeroOnly = `<div class="tmdb-tv-main">` + tvHeroBlock + `</div>`;
  const titleButton = _buildTitleButton(
    `<span class="tmdb-title-text">${name}</span>`,
    details.name || "",
    [
      {
        id: "tmdb",
        name: "TMDB",
        href: tmdbHref,
        icon: TMDB_LOGO,
      },
      {
        id: "imdb",
        name: "IMDb",
        href: _imdbHref(imdbId),
        icon: IMDB_LOGO,
      },
      {
        id: "jellyfin",
        name: "Jellyfin",
        href: _jellyfinHrefForItem(jellyfinItem),
        icon: JELLYFIN_LOGO,
      },
      {
        id: "seerr",
        name: t("seerr", ctx),
        href: omdbRatings?.seerrHref,
        icon: SEERR_LOGO,
      },
    ],
    ctx,
  );

  const tvHeaderBlock =
    `<div class="tmdb-header" data-compact-more>` +
    `<div class="tmdb-header-primary">` +
    `<div class="tmdb-header-title-row">` +
    `<h3 class="tmdb-title">` +
    titleButton +
    `</h3>` +
    `</div>` +
    subtitleHtml +
    `</div>` +
    `</div>`;

  const tvBodyWithRail =
    `<div class="tmdb-tv-body" data-compact-more>` +
    `<div class="tmdb-tv-band tmdb-tv-band--with-head">` +
    `<div class="tmdb-tv-band-head">` +
    tvHeaderBlock +
    `</div>` +
    tvMainHeroOnly +
    seasonsRail +
    `</div>` +
    castSection +
    `</div>`;

  const short = _buildShort(
    {
      picture: details.poster_path || (images?.posters || [])[0]?.file_path,
      titleHtml: titleButton,
      line: _joinLine([_airYears(details), details.genres?.[0]?.name, seasons]),
      ratingsHtml,
      plot: overview,
    },
    ctx,
  );
  return (
    `<div class="tmdb-panel tmdb-panel--tv" data-tmdb-label="${labelText}" data-compact-label="${_esc(t("compactTv", ctx))}"${clientLabels(ctx)}>` +
    short +
    (seasonsRail ? tvBodyWithRail : tvHeaderBlock + tvMainStacked) +
    `</div>`
  );
};

const _buildMoviePanel = async (id, ctx) => {
  const film = await loadFilm(id, ctx);
  return film && { title: film.details.title || "Movie", html: _renderMovie(film, ctx) };
};

const _buildTvPanel = async (id, ctx) => {
  const show = await loadShow(id, ctx);
  return show && { title: show.details.name || "TV Show", html: _renderTv(show, ctx) };
};

const _buildPersonPanel = async (id, ctx) => {
  const person = await loadPerson(id, ctx);
  return person && {
    title: person.details.name || "Actor",
    html: _renderPerson(person.details, person.images, person.credits, person.imdbId, ctx),
  };
};

// Fetches a single TV season's episode list and renders it. Powers the
// lazy-load inside the season accordion on the TV panel.
const _buildSeasonPanel = async (tvId, seasonNumber, ctx) => {
  const data = await _tmdb(`tv/${tvId}/season/${seasonNumber}`, ctx);
  if (!data) return null;
  const seasonFacts = _seasonFactsFromSeasonApi(data, ctx);
  return {
    title: data.name || `Season ${seasonNumber}`,
    html: _renderEpisodes(data, tvId, ctx),
    seasonFacts,
  };
};

// ── Plugin Routes ─────────────────────────────────────────────────────────────
// Client-side navigation (cast card → person, etc.) fetches these routes to
// swap the slot contents without a full page reload. See card.client.js.
const _routeContext = (request) => {
  const base = _ctx(null) || {};
  let lang = "";
  try {
    const url = new URL(request.url);
    lang = url.searchParams.get("lang") || "";
  } catch {
    // Use the request headers or configured TMDB language below.
  }
  if (!lang) {
    lang = request.headers.get("accept-language") || (tmdbLanguage !== "auto" ? tmdbLanguage : "en-US");
  }
  return {
    ...base,
    locale: lang,
    lang,
    resolveTranslations: true,
  };
};

// The next people of a long cast strip, for card.js.
const _castHandler = async (request) => {
  try {
    const ctx = _routeContext(request);
    const params = new URL(request.url).searchParams;
    const type = params.get("type");
    const id = parseInt(params.get("id") || "", 10);
    const from = parseInt(params.get("from") || "", 10);
    if (!["movie", "tv"].includes(type) || !(id > 0) || !(from >= 0)) {
      return _jsonResponse({ error: "Missing or invalid type/id/from" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const credits = type === "tv" ? await _tvCredits(id, ctx) : await _tmdb(`movie/${id}/credits`, ctx);
    const cast = Array.isArray(credits?.cast) ? credits.cast : [];
    const next = from + CAST_BATCH;
    return _jsonResponse({
      html: _buildCastStrip(cast.slice(from, next), ctx),
      next: next < cast.length ? next : null,
    });
  } catch {
    return _jsonResponse({ error: "Internal error" }, 500);
  }
};

const _entityHandler = (builder) => async (request) => {
  try {
    const ctx = _routeContext(request);
    const url = new URL(request.url);
    const idRaw = url.searchParams.get("id") || "";
    const id = parseInt(idRaw, 10);
    if (!id || Number.isNaN(id)) {
      return _jsonResponse({ error: "Missing or invalid id" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const panel = await builder(id, ctx);
    if (!panel) {
      return _jsonResponse({ error: "Not found" }, 404);
    }
    return _jsonResponse(panel, 200);
  } catch {
    return _jsonResponse(
      { error: "Internal error" },
      500,
    );
  }
};

function _jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      // A film someone comes back to within minutes needn't be asked for again.
      "Cache-Control": status === 200 ? "private, max-age=600" : "no-store",
    },
  });
}

// Dedicated handler for the season route — it takes two query params (tv, season)
// rather than a single id, so it doesn't fit the generic _entityHandler shape.
const _seasonHandler = async (request) => {
  try {
    const ctx = _routeContext(request);
    const url = new URL(request.url);
    const tvRaw = url.searchParams.get("tv") || "";
    const seasonRaw = url.searchParams.get("season") || "";
    const tvId = parseInt(tvRaw, 10);
    const seasonNumber = parseInt(seasonRaw, 10);
    if (!tvId || Number.isNaN(tvId) || Number.isNaN(seasonNumber)) {
      return _jsonResponse({ error: "Missing or invalid tv/season" }, 400);
    }
    if (!tmdbApiKey) {
      return _jsonResponse({ error: "TMDB API key not configured" }, 503);
    }
    const panel = await _buildSeasonPanel(tvId, seasonNumber, ctx);
    if (!panel) {
      return _jsonResponse({ error: "Not found" }, 404);
    }
    return _jsonResponse(panel, 200);
  } catch {
    return _jsonResponse(
      { error: "Internal error" },
      500,
    );
  }
};

const _assetHandler = async (request, routeCtx) => {
  try {
    const ctx = _ctx(routeCtx);
    const url = new URL(request.url);
    const remoteUrl = _normalizeAssetUrl(
      _decodeAssetUrl(url.searchParams.get("u")),
    );
    if (!remoteUrl) {
      return new Response("Invalid asset", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const fetchFn = _isConfiguredJellyfinAsset(remoteUrl) ? _ownFetchFor(ctx) : _fetchFor(ctx);
    const res = await fetchFn(remoteUrl);
    if (!res.ok) {
      return new Response("Asset fetch failed", {
        status: res.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const contentType = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!ASSET_PROXY_TYPES.has(contentType)) {
      return new Response("Unsupported asset type", {
        status: 415,
        headers: { "Cache-Control": "no-store" },
      });
    }

    return new Response(res.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Asset proxy error", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
};

const _brandIconHandler = (request) => {
  const name = new URL(request.url).searchParams.get("name") || "";
  const svg = localBrandIcons.get(name);
  if (!svg) {
    return new Response("Icon not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
};

export const routes = [
  {
    path: "brand-icon",
    method: "get",
    rateLimit: false,
    handler: _brandIconHandler,
  },
  {
    path: "asset",
    method: "get",
    rateLimit: false,
    handler: _assetHandler,
  },
  {
    path: "movie",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildMoviePanel(id, ctx)),
  },
  {
    path: "tv",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildTvPanel(id, ctx)),
  },
  {
    path: "person",
    method: "get",
    rateLimit: true,
    handler: _entityHandler((id, ctx) => _buildPersonPanel(id, ctx)),
  },
  {
    path: "season",
    method: "get",
    rateLimit: true,
    handler: _seasonHandler,
  },
  {
    path: "cast",
    method: "get",
    rateLimit: true,
    handler: _castHandler,
  },
];

const LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];

export async function load(ctx) {
  _setPluginRouteBase(ctx);
  // A file that can't be read only leaves its icon or language out.
  const read = async (file) => {
    try {
      return await ctx.readFile(file);
    } catch {
      return "";
    }
  };
  const icons = Object.entries(LOCAL_BRAND_ICON_FILES).map(async ([name, file]) => [name, await read(file)]);
  localBrandIcons = new Map((await Promise.all(icons)).filter(([, svg]) => svg));
  const banks = LANGUAGES.map(async (lang) => [lang, JSON.parse(await read(`locales/${lang}.json`) || "{}")["plugin-tmdb"] || {}]);
  localeBanks = Object.fromEntries(await Promise.all(banks));
  await loadTitles(ctx);
}

const PANELS = { movie: _buildMoviePanel, tv: _buildTvPanel, person: _buildPersonPanel };
/** The panel for a search, { title, html }, or null. */
export async function findPanel(query, ctx) {
  const found = await findTitle(query, ctx);
  try {
    return found && await PANELS[found.type]?.(found.id, ctx);
  } catch {
    return null;
  }
}
