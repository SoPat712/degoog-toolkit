import { cacheGet, cacheSet, createExtensionCache, fetchWithTimeout } from "./requests.ts";

// Team colors and logos. The browser gets every picture from the "logo" route.

// Where degoog serves the routes, with the sub-path when it has one.
let routesAt = "";
const LOGO_CACHE_NAMESPACE = "ext:sports-slot:logos";
const LOGO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let logoCache = null;

function encodeLogoCacheEntry(bytes, contentType) {
  return {
    contentType,
    data: Buffer.from(bytes).toString("base64"),
  };
}

function decodeLogoCacheEntry(entry) {
  if (!entry?.data) return null;
  return {
    bytes: Uint8Array.from(Buffer.from(entry.data, "base64")),
    contentType: entry.contentType || "image/png",
  };
}

export function loadLogos(ctx, routes = ctx?.apiBase) {
  routesAt = routes;
  logoCache = createExtensionCache(ctx, LOGO_CACHE_NAMESPACE, LOGO_CACHE_TTL_MS);
}

const TEAM_PRIMARY_COLORS = {
  nba: {
    ATL: "#E03A3E",
    BOS: "#007A33",
    BKN: "#000000",
    CHA: "#1D1160",
    CHI: "#CE1141",
    CLE: "#860038",
    DAL: "#00538C",
    DEN: "#0E2240",
    DET: "#C8102E",
    GSW: "#1D428A",
    HOU: "#CE1141",
    IND: "#002D62",
    LAC: "#C8102E",
    LAL: "#552583",
    MEM: "#5D76A9",
    MIA: "#98002E",
    MIL: "#00471B",
    MIN: "#0C2340",
    NOP: "#0C2340",
    NYK: "#F58426",
    OKC: "#007AC1",
    ORL: "#0077C0",
    PHI: "#006BB6",
    PHX: "#1D1160",
    POR: "#E03A3E",
    SAC: "#5A2D81",
    SAS: "#C4CED4",
    TOR: "#CE1141",
    UTA: "#002B5C",
    WAS: "#002B5C",
  },
  nfl: {
    ARI: "#97233F",
    ATL: "#A71930",
    BAL: "#241773",
    BUF: "#00338D",
    CAR: "#0085CA",
    CHI: "#0B162A",
    CIN: "#FB4F14",
    CLE: "#311D00",
    DAL: "#003594",
    DEN: "#FB4F14",
    DET: "#0076B6",
    GB: "#203731",
    HOU: "#03202F",
    IND: "#002C5F",
    JAX: "#006778",
    KC: "#E31837",
    LV: "#000000",
    LAC: "#0080C6",
    LAR: "#003594",
    MIA: "#008E97",
    MIN: "#4F2683",
    NE: "#002244",
    NO: "#D3BC8D",
    NYG: "#0B2265",
    NYJ: "#125740",
    PHI: "#004C54",
    PIT: "#FFB612",
    SEA: "#002244",
    SF: "#AA0000",
    TB: "#D50A0A",
    TEN: "#0C2340",
    WAS: "#5A1414",
  },
  mlb: {
    ARI: "#A71930",
    ATL: "#CE1141",
    BAL: "#DF4601",
    BOS: "#BD3039",
    CHC: "#0E3386",
    CWS: "#27251F",
    CIN: "#C6011F",
    CLE: "#0C2340",
    COL: "#333366",
    DET: "#0C2340",
    HOU: "#EB6E1F",
    KC: "#004687",
    LAA: "#BA0021",
    LAD: "#005A9C",
    MIA: "#00A3E0",
    MIL: "#12284B",
    MIN: "#002B5C",
    NYM: "#002D72",
    NYY: "#0C2340",
    ATH: "#003831",
    PHI: "#E81828",
    PIT: "#FDB827",
    SD: "#2F241D",
    SF: "#FD5A1E",
    SEA: "#005C5C",
    STL: "#C41E3A",
    TB: "#092C5C",
    TEX: "#003278",
    WSH: "#AB0003",
  },
  hockey: {
    ANA: "#F47A38",
    BOS: "#FFB81C",
    BUF: "#002654",
    CAR: "#CC0000",
    CBJ: "#002654",
    CGY: "#C8102E",
    CHI: "#CF0A2C",
    COL: "#6F263D",
    DAL: "#006847",
    DET: "#C8102E",
    EDM: "#041E42",
    FLA: "#041E42",
    LAK: "#111111",
    MIN: "#154734",
    MTL: "#AF1E2D",
    NJ: "#CE1126",
    NJD: "#CE1126",
    NSH: "#FFB81C",
    NYI: "#00539C",
    NYR: "#0038A8",
    OTT: "#C8102E",
    PHI: "#F74902",
    PIT: "#FCB827",
    SJ: "#006D75",
    SJS: "#006D75",
    SEA: "#001628",
    STL: "#002F87",
    TB: "#002868",
    TBL: "#002868",
    TOR: "#00205B",
    UTA: "#000000",
    VAN: "#00205B",
    VGK: "#B4975A",
    WSH: "#C8102E",
    WPG: "#004C87",
  },
};

const NBA_LOGO_KEYS = {
  GSW: "gs",
  NOP: "no",
  NYK: "ny",
  SAS: "sa",
  UTA: "utah",
  WAS: "wsh",
};

const NFL_LOGO_KEYS = {
  WAS: "wsh",
};

const HOCKEY_LOGO_KEYS = {
  NJ: "nj",
  NJD: "nj",
  SJ: "sj",
  SJS: "sj",
  TB: "tb",
  TBL: "tb",
  UTA: "utah",
};

const MLB_LOGO_KEYS = {
  ARI: "ari",
  ATH: "oak",
  BAL: "bal",
  BOS: "bos",
  CHC: "chc",
  CWS: "chw",
  CIN: "cin",
  CLE: "cle",
  COL: "col",
  DET: "det",
  HOU: "hou",
  KC: "kc",
  LAA: "laa",
  LAD: "la",
  MIA: "mia",
  MIL: "mil",
  MIN: "min",
  NYM: "nym",
  NYY: "nyy",
  PHI: "phi",
  PIT: "pit",
  SD: "sd",
  SEA: "sea",
  SF: "sf",
  STL: "stl",
  TB: "tb",
  TEX: "tex",
  TOR: "tor",
  WSH: "wsh",
};

function getEspnLogoKey(sport, abbreviation) {
  const upper = String(abbreviation ?? "").toUpperCase();
  if (!upper) return "";
  if (sport === "nba") return (NBA_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "nfl") return (NFL_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "mlb") return (MLB_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "hockey") return (HOCKEY_LOGO_KEYS[upper] ?? upper).toLowerCase();
  return "";
}

// ESPN country crest slugs (abbreviation -> countries/500/{slug}.png).
const SOCCER_COUNTRY_LOGO_SLUGS = {
  ALG: "alg",
  ARG: "arg",
  AUS: "aus",
  AUT: "aut",
  BEL: "bel",
  BIH: "bih",
  BRA: "bra",
  CAN: "can",
  COL: "col",
  CPV: "cpv",
  CRO: "cro",
  CZE: "cze",
  COD: "rdc",
  ECU: "ecu",
  EGY: "egy",
  ENG: "eng",
  ESP: "esp",
  FRA: "fra",
  GER: "ger",
  GHA: "gha",
  HAI: "hai",
  IRQ: "irq",
  IRN: "irn",
  JOR: "jor",
  JPN: "jpn",
  KOR: "kors",
  KSA: "ksa",
  MAR: "mar",
  MEX: "mex",
  NED: "ned",
  NOR: "nor",
  NZL: "nzl",
  PAN: "pan",
  PAR: "par",
  POR: "por",
  QAT: "qat",
  RSA: "rsa",
  SCO: "sco",
  SEN: "sen",
  SUI: "sui",
  SWE: "swe",
  TUN: "tun",
  TUR: "tur",
  URU: "uru",
  USA: "usa",
  UZB: "uzb",
  CIV: "civ",
};

function extractEspnCountryLogoSlug(crestUrl = "") {
  const match = String(crestUrl).match(
    /teamlogos\/countries\/500\/([a-z0-9_-]+)\.png/i,
  );
  return match?.[1] || "";
}

// The logo route is a server-side fetch, so it only ever proxies the image
// hosts this plugin itself links crests from: ESPN team logos and
// football-data.org crests (logo route) and ESPN jersey renders (jersey).
const LOGO_REMOTE_HOST_PATTERN = /^(?:a[1-4]?\.espncdn\.com|crests\.football-data\.org)$/i;
const JERSEY_REMOTE_HOST_PATTERN = /^stitcher\.espn\.com$/i;
const LOGO_KEY_PATTERN = /^[a-z0-9_-]{1,12}$/;
const MAX_REMOTE_IMAGE_BYTES = 2 * 1024 * 1024;

function toAllowedImageUrl(value, hostPattern = LOGO_REMOTE_HOST_PATTERN) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password || url.port) return "";
  if (!hostPattern.test(url.hostname)) return "";
  url.protocol = "https:";
  url.hash = "";
  return url.href;
}

function resolveSoccerLogoRemoteUrl(abbreviation, crestUrl = "") {
  const crest = String(crestUrl ?? "").trim();
  if (crest && /^https?:\/\//i.test(crest)) {
    return toAllowedImageUrl(crest);
  }

  // Only national sides fall back to a country flag; a club abbreviation
  // such as "MAN" must never resolve to a country ("MAN" is the Isle of Man).
  const upper = String(abbreviation ?? "").toUpperCase();
  const slug = (
    extractEspnCountryLogoSlug(crest) ||
    SOCCER_COUNTRY_LOGO_SLUGS[upper] ||
    ""
  ).toLowerCase();
  if (!LOGO_KEY_PATTERN.test(slug)) return "";
  return `https://a.espncdn.com/i/teamlogos/countries/500/${slug}.png`;
}

function getRemoteLogoUrlForTeam(sport, abbreviation, crestUrl = "") {
  if (sport === "soccer") {
    return resolveSoccerLogoRemoteUrl(abbreviation, crestUrl);
  }
  if (crestUrl) return crestUrl;
  const key = getEspnLogoKey(sport, abbreviation);
  if (!LOGO_KEY_PATTERN.test(key)) return "";
  // ESPN files NHL logos under "nhl", not the plugin's "hockey" sport key.
  const logoSport = sport === "hockey" ? "nhl" : sport;
  return `https://a.espncdn.com/i/teamlogos/${logoSport}/500/${key}.png`;
}

export function getJerseyImageUrl(jerseyHref = "") {
  if (!jerseyHref || !routesAt) return "";
  const params = new URLSearchParams({
    sport: "jersey",
    src: jerseyHref,
  });
  return `${routesAt}/logo?${params.toString()}`;
}

function getEspnSoccerCrestUrl(espnTeamId = "") {
  const id = String(espnTeamId ?? "").trim();
  return /^\d{1,8}$/.test(id)
    ? `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`
    : "";
}

export function getLogoUrlForTeam(sport, abbreviation, crestUrl = "", espnTeamId = "") {
  const abbr = String(abbreviation ?? "").toUpperCase();
  if (sport === "nba" || sport === "nfl" || sport === "mlb" || sport === "hockey" || sport === "soccer") {
    if (!abbr && !crestUrl && !(sport === "soccer" && espnTeamId)) return "";
    const params = new URLSearchParams({
      sport,
      abbr: abbr || "TEAM",
    });
    const allowedCrest = sport === "soccer"
      ? toAllowedImageUrl(crestUrl) || getEspnSoccerCrestUrl(espnTeamId)
      : "";
    if (allowedCrest) {
      params.set("crest", allowedCrest);
    }
    return `${routesAt}/logo?${params.toString()}`;
  }

  return getRemoteLogoUrlForTeam(sport, abbreviation, crestUrl);
}

export function getBrandColorForTeam(sport, abbreviation) {
  const map = TEAM_PRIMARY_COLORS[sport];
  return map?.[String(abbreviation ?? "").toUpperCase()] ?? "";
}

export function getFallbackAbbreviation(teamName) {
  const words = String(teamName ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

export function buildTeamBrand({ sport, abbreviation, teamName, crestUrl }) {
  const fallback = abbreviation || getFallbackAbbreviation(teamName);
  return {
    abbreviation: fallback,
    color: getBrandColorForTeam(sport, fallback),
    logoUrl: getLogoUrlForTeam(sport, fallback, crestUrl),
  };
}

function normalizeImageContentType(value) {
  const type = String(value ?? "").split(";")[0].trim().toLowerCase();
  return /^image\/[a-z0-9.+-]+$/.test(type) ? type : "";
}

function notFoundResponse() {
  return new Response("Not found", {
    status: 404,
    headers: { "X-Content-Type-Options": "nosniff" },
  });
}

function imageResponse(bytes, contentType) {
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  };
  if (contentType === "image/svg+xml") {
    // SVG can carry script; render it inert if it is ever opened directly.
    headers["Content-Security-Policy"] =
      "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }
  return new Response(bytes.slice(), { status: 200, headers });
}

async function proxyRemoteImage(remoteUrl, accept) {
  // The cache key is the exact allowlisted URL that is fetched, so a request
  // can never store bytes under a key another team or crest reads.
  const cacheKey = `image:${remoteUrl}`;
  const cached = decodeLogoCacheEntry(await cacheGet(logoCache, cacheKey));
  const cachedType = normalizeImageContentType(cached?.contentType);
  if (cached && cachedType) {
    return imageResponse(cached.bytes, cachedType);
  }

  try {
    const response = await fetchWithTimeout(remoteUrl, {
      headers: { Accept: accept },
      redirect: "manual",
    });
    if (!response.ok) return notFoundResponse();

    const contentType = normalizeImageContentType(
      response.headers.get("content-type"),
    );
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (!contentType || declaredLength > MAX_REMOTE_IMAGE_BYTES) {
      return notFoundResponse();
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_REMOTE_IMAGE_BYTES) {
      return notFoundResponse();
    }
    await cacheSet(
      logoCache,
      cacheKey,
      encodeLogoCacheEntry(bytes, contentType),
      LOGO_CACHE_TTL_MS,
    );

    return imageResponse(bytes, contentType);
  } catch {
    return notFoundResponse();
  }
}

export async function handleLogoRoute(request) {
  const url = new URL(request.url);
  const sport = String(url.searchParams.get("sport") ?? "")
    .trim()
    .toLowerCase();
  const abbreviation = String(url.searchParams.get("abbr") ?? "")
    .trim()
    .toUpperCase();
  const crest = String(url.searchParams.get("crest") ?? "").trim();
  const jerseySrc = String(url.searchParams.get("src") ?? "").trim();

  if (sport === "jersey") {
    const remoteUrl = toAllowedImageUrl(jerseySrc, JERSEY_REMOTE_HOST_PATTERN);
    if (!remoteUrl) return notFoundResponse();
    return proxyRemoteImage(
      remoteUrl,
      "image/avif,image/webp,image/apng,image/*;q=0.8",
    );
  }

  if (
    !["nba", "nfl", "mlb", "hockey", "soccer"].includes(sport) ||
    (!abbreviation && !crest)
  ) {
    return notFoundResponse();
  }

  const remoteUrl = toAllowedImageUrl(
    sport === "soccer"
      ? resolveSoccerLogoRemoteUrl(abbreviation, crest)
      : getRemoteLogoUrlForTeam(sport, abbreviation),
  );
  if (!remoteUrl) return notFoundResponse();

  return proxyRemoteImage(
    remoteUrl,
    "image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.8",
  );
}
