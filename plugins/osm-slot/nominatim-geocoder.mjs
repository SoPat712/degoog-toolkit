const DEFAULT_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const DEFAULT_USER_AGENT =
  "degoog-toolkit-places/4.13.0 (https://github.com/SoPat712/degoog-toolkit)";
const POSITIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 60 * 60 * 1000;

function normalizeEndpoint(value) {
  const raw = String(value || "").trim();
  if (!raw) return DEFAULT_ENDPOINT;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_ENDPOINT;
    return url.toString();
  } catch {
    return DEFAULT_ENDPOINT;
  }
}

const AREA_CATEGORIES = new Set(["boundary", "place", "natural"]);
// OpenStreetMap calls London "Greater London".
const OFFICIAL_PREFIX_RE = /^(?:greater|(?:city|town|village) of) /;
// How much better known a place elsewhere must be to win over one nearby.
const FAME_MARGIN = 0.1;

// How well known a place must be before "wo ist X" is about it, and before the namesakes nearby are left out.
const MINOR_IMPORTANCE = 0.1;
const KNOWN_IMPORTANCE = 0.4;
const FAMOUS_IMPORTANCE = 0.5;
const REGION_TYPES = new Set(["country", "county", "province", "region", "state"]);
const TOWN_TYPES = new Set(["city", "municipality", "town"]);
const FEATURE_TYPES = new Set(["bay", "ocean", "peninsula", "river", "sea", "water"]);

const nameKey = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s-]+/g, " ").trim();

// `asked` is a place named in another language than the one these answers are in: { names, lang, isKnown, isWhere }.
function readNamed(items, { names, lang }) {
  const wanted = names.map(nameKey).filter(Boolean);
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const lat = Number.parseFloat(item?.lat);
    const lon = Number.parseFloat(item?.lon);
    const label = String(item?.display_name || item?.name || "").trim();
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !label) return [];
    const own = [item.name, ...Object.values(item.namedetails || {})].map(nameKey);
    const isArea = AREA_CATEGORIES.has(item.category);
    // Chinese lists "无锡" as "无锡市", and the Sagrada Familia is the "Basílica de la Sagrada Familia". A town is not
    // meant by a part of its name.
    const isCalled = (name, key) => key === name ||
      (lang === "zh" ? key.startsWith(name) && key.length === name.length + 1 : !isArea && ` ${key} `.includes(` ${name} `));
    const type = item.addresstype || item.type || null;
    return [{
      lat, lon, label, type,
      name: item.name || "",
      englishName: item.namedetails?.["name:en"] || item.namedetails?.name || item.name || "",
      importance: Number(item.importance) || 0,
      isArea,
      isFeature: ["natural", "water", "waterway"].includes(item.category) || FEATURE_TYPES.has(type),
      isNamed: wanted.some((name) => own.some((key) => isCalled(name, key))),
    }];
  });
}

async function findNamed(request, asked, near) {
  const anywhere = await request(null);
  if (!anywhere) return null;
  // The lake before the village called Bodensee. A cinema or a bar of that name is no answer.
  const weight = (place) => place.importance + (place.isArea ? 0.001 : 0);
  const named = (places) => places.filter((place) => place.isNamed && (place.isArea || (!asked.isKnown && place.importance >= MINOR_IMPORTANCE)))
    .sort((a, b) => weight(b) - weight(a))[0];
  // Hotels in Québec are in the city, not in the middle of the province.
  const town = (place) => (asked.isWhere || !REGION_TYPES.has(place?.type) ? place
    : anywhere.find((other) => other.isNamed && TOWN_TYPES.has(other.type)) || place);
  if (asked.isKnown) return town(named(anywhere) || anywhere.find((place) => place.isArea));
  const famous = town(named(anywhere));
  if (asked.isWhere) return famous?.importance >= KNOWN_IMPORTANCE ? famous : undefined;
  if (!near || famous?.importance >= FAMOUS_IMPORTANCE) return famous;
  const local = named((await request(near)) || []);
  return local && !(famous && famous.importance > local.importance + FAME_MARGIN) ? local : famous;
}

function readPlaces(items, query) {
  const wanted = query.toLowerCase();
  const tokens = wanted.split(/\W+/).filter((token) => token.length > 2);
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const lat = Number.parseFloat(item?.lat);
    const lon = Number.parseFloat(item?.lon);
    const label = String(item?.display_name || item?.name || "").trim();
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !label) return [];
    const lower = label.toLowerCase();
    const matched = tokens.filter((token) => lower.includes(token)).length;
    return [{
      lat, lon, label,
      type: item.addresstype || item.type || null,
      score: tokens.length ? matched / tokens.length : 0,
      importance: Number(item.importance) || 0,
      isNamedArea: AREA_CATEGORIES.has(item.category) && String(item.name || "").toLowerCase().replace(OFFICIAL_PREFIX_RE, "") === wanted,
    }];
  });
}

const bestMatch = (places) => places.reduce((best, place) => (place.score >= 0.5 && place.score > (best?.score ?? 0) ? place : best), null);

// Looking near the reader first finds their own Springfield, but it also finds a
// building named after a far-away city, or a village that shares its name. A town
// of that name nearby is kept unless the name mostly means a better-known place.
function pickPlace(nearby, anywhere) {
  const local = nearby.find((place) => place.isNamedArea) || null;
  const famous = anywhere.find((place) => place.isNamedArea) || null;
  if (famous && (!local || famous.importance > local.importance + FAME_MARGIN)) return famous;
  return local || bestMatch(nearby) || bestMatch(anywhere);
}

export function createNominatimGeocoder(options = {}) {
  const doFetch = options.fetch;
  const cache = options.cache || null;
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now || (() => Date.now());
  const endpoint = normalizeEndpoint(options.endpoint);
  const userAgent = options.userAgent || DEFAULT_USER_AGENT;
  let queue = Promise.resolve();
  let lastRequestAt = 0;

  async function geocodeUnqueued(query, requestOptions = {}) {
    const normalized = String(query || "").trim().replace(/\s+/g, " ");
    if (!normalized || typeof doFetch !== "function") return null;
    const { asked } = requestOptions;
    const variant = asked ? `${asked.lang}:${requestOptions.language || "en"}:${asked.isKnown ? "known" : asked.isWhere ? "where" : "named"}:` : "";
    const key = `geo:nominatim:v3:${endpoint}:${variant}${normalized.toLowerCase()}`;
    const cached = cache ? await cache.get(key) : null;
    if (cached != null) {
      return cached.empty ? null : { ...cached, cached: true };
    }

    const request = async (near) => {
      const waitMs = Math.max(0, 1000 - (now() - lastRequestAt));
      if (waitMs) await sleep(waitMs);
      lastRequestAt = now();

      const url = new URL(endpoint);
      url.searchParams.set("q", normalized);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "5");
      if (asked) url.searchParams.set("namedetails", "1");
      if (near) {
        const span = Number.isFinite(requestOptions.viewboxSpan) ? requestOptions.viewboxSpan : 2;
        url.searchParams.set(
          "viewbox",
          [near.lon - span, near.lat + span, near.lon + span, near.lat - span].join(","),
        );
      }
      const response = await doFetch(
        url.toString(),
        {
          headers: {
            "User-Agent": userAgent,
            "Accept-Language": requestOptions.language || "en",
          },
        },
        8000,
      );
      if (!response.ok) return null;
      const items = await response.json();
      return asked ? readNamed(items, asked) : readPlaces(items, normalized);
    };

    try {
      const { lat, lon } = requestOptions;
      if (asked) {
        const place = await findNamed(request, asked, Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null);
        if (place === null) return null;
        const answer = place && { ...place, source: "nominatim" };
        if (cache) await cache.set(key, answer || { empty: true }, answer ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS);
        return answer || null;
      }
      const anywhere = await request(null);
      if (!anywhere) return null;
      const nearby = Number.isFinite(lat) && Number.isFinite(lon) ? await request({ lat, lon }) : [];
      const found = pickPlace(nearby || [], anywhere);
      const picked = found && { lat: found.lat, lon: found.lon, label: found.label, type: found.type };
      if (!picked) {
        if (cache) await cache.set(key, { empty: true }, NEGATIVE_TTL_MS);
        return null;
      }
      const result = { ...picked, source: "nominatim" };
      if (cache) await cache.set(key, result, POSITIVE_TTL_MS);
      return result;
    } catch {
      return null;
    }
  }

  return {
    endpoint,
    geocode(query, requestOptions = {}) {
      const task = queue.then(() => geocodeUnqueued(query, requestOptions));
      queue = task.catch(() => null);
      return task;
    },
  };
}

export const NOMINATIM_DEFAULT_ENDPOINT = DEFAULT_ENDPOINT;
export const NOMINATIM_POSITIVE_TTL_MS = POSITIVE_TTL_MS;
export const NOMINATIM_NEGATIVE_TTL_MS = NEGATIVE_TTL_MS;
