import { isHolidayName } from "../holiday-names.ts";
import { cityNames, findPlace, placeLabel, withPlaceNames } from "../place-names.ts";
import { readSearchPhrases } from "../search-phrases.ts";

let template = "";
let translations = {};
function translate(key, context, values = {}) {
  const locale = String(context?.locale || context?.lang || "en").toLowerCase().split("-")[0];
  return String(translations[locale]?.[key] || translations.en?.[key] || ({ timeIn: "Time in {place}", unknownPlace: 'Could not find a timezone for "{place}".' })[key] || key)
    .replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}
const FETCH_TIMEOUT_MS = 5000;
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const settings = {
  timeFormat: "auto",
  defaultPlace: "",
};

let geoCache = null;
let inOtherLanguages = () => [];

const BANG_PREFIX_RX = /^!(?:time|tz|clock)\b\s*/i;

const NATURAL_LANGUAGE_PHRASES = [
  "what time is it in",
  "what is the time in",
  "what's the time in",
  "whats the time in",
  "what's time in",
  "whats time in",
  "what time in",
  "current time in",
  "local time in",
  "time zone in",
  "timezone in",
  "time in",
  // Without "in" these read like topics as often as places ("time zone map"),
  // so the remainder still has to pass hasLikelyPlaceToken below.
  "current time",
  "local time",
  "time zone",
  "timezone",
];

// Longest first, so "time zone in tokyo" strips "time zone in", not "time zone".
const SORTED_PHRASES = [...NATURAL_LANGUAGE_PHRASES].sort((left, right) => right.length - left.length);

// Known places the geocoder has no zone for (some countries), lists under another name or mistakes for a namesake.
const KNOWN_ZONES = {
  "asuncion": "America/Asuncion", "cádiz": "Europe/Madrid", "cape verde": "Atlantic/Cape_Verde",
  "crimea": "Europe/Simferopol", "cyprus": "Asia/Nicosia", "democratic republic of the congo": "Africa/Kinshasa",
  "ecuador": "America/Guayaquil", "gambia": "Africa/Banjul", "greenland": "America/Nuuk",
  "kazakhstan": "Asia/Almaty", "las palmas": "Atlantic/Canary", "macau": "Asia/Macau", "mallorca": "Europe/Madrid",
  "marrakech": "Africa/Casablanca", "mongolia": "Asia/Ulaanbaatar", "palestine": "Asia/Hebron",
  "papua new guinea": "Pacific/Port_Moresby", "puebla": "America/Mexico_City", "saint petersburg": "Europe/Moscow",
  "salamanca": "Europe/Madrid", "san jose costa rica": "America/Costa_Rica", "san sebastián": "Europe/Madrid",
  "sardinia": "Europe/Rome", "sicily": "Europe/Rome", "the hague": "Europe/Amsterdam", "toledo": "Europe/Madrid",
  "ukraine": "Europe/Kyiv", "uzbekistan": "Asia/Tashkent", "valencia": "Europe/Madrid",
  "zaporizhzhia": "Europe/Kyiv",
};
// In English these are first of all the towns in the United States.
const AMERICAN_NAMESAKES = new Set(["toledo"]);

const TRAILING_TIME_RX = /^(.+?)\s+(?:time|clock|timezone|time\s*zone)\s*[?!.,]*$/i;

const PLACE_ALIAS_MAP = new Map(
  Object.entries({
    tokyo: "Asia/Tokyo", japan: "Asia/Tokyo", osaka: "Asia/Tokyo", kyoto: "Asia/Tokyo",
    london: "Europe/London", uk: "Europe/London", britain: "Europe/London", england: "Europe/London", scotland: "Europe/London", wales: "Europe/London",
    france: "Europe/Paris", paris: "Europe/Paris", germany: "Europe/Berlin", berlin: "Europe/Berlin",
    spain: "Europe/Madrid", madrid: "Europe/Madrid", barcelona: "Europe/Madrid", italy: "Europe/Rome", rome: "Europe/Rome", milan: "Europe/Rome",
    netherlands: "Europe/Amsterdam", amsterdam: "Europe/Amsterdam", belgium: "Europe/Brussels", brussels: "Europe/Brussels",
    switzerland: "Europe/Zurich", zurich: "Europe/Zurich", geneva: "Europe/Zurich", austria: "Europe/Vienna", vienna: "Europe/Vienna",
    portugal: "Europe/Lisbon", lisbon: "Europe/Lisbon", greece: "Europe/Athens", athens: "Europe/Athens",
    poland: "Europe/Warsaw", warsaw: "Europe/Warsaw", sweden: "Europe/Stockholm", stockholm: "Europe/Stockholm",
    norway: "Europe/Oslo", oslo: "Europe/Oslo", denmark: "Europe/Copenhagen", copenhagen: "Europe/Copenhagen",
    finland: "Europe/Helsinki", helsinki: "Europe/Helsinki", ireland: "Europe/Dublin", dublin: "Europe/Dublin",
    iceland: "Atlantic/Reykjavik", reykjavik: "Atlantic/Reykjavik", russia: "Europe/Moscow", moscow: "Europe/Moscow",
    turkey: "Europe/Istanbul", istanbul: "Europe/Istanbul", uae: "Asia/Dubai", dubai: "Asia/Dubai",
    israel: "Asia/Jerusalem", jerusalem: "Asia/Jerusalem", india: "Asia/Kolkata", mumbai: "Asia/Kolkata", delhi: "Asia/Kolkata", bangalore: "Asia/Kolkata",
    singapore: "Asia/Singapore", malaysia: "Asia/Kuala_Lumpur", "kuala lumpur": "Asia/Kuala_Lumpur",
    thailand: "Asia/Bangkok", bangkok: "Asia/Bangkok", vietnam: "Asia/Ho_Chi_Minh", "ho chi minh": "Asia/Ho_Chi_Minh",
    indonesia: "Asia/Jakarta", jakarta: "Asia/Jakarta", philippines: "Asia/Manila", manila: "Asia/Manila",
    china: "Asia/Shanghai", beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", "hong kong": "Asia/Hong_Kong",
    taiwan: "Asia/Taipei", taipei: "Asia/Taipei", "south korea": "Asia/Seoul", korea: "Asia/Seoul", seoul: "Asia/Seoul",
    australia: "Australia/Sydney", sydney: "Australia/Sydney", melbourne: "Australia/Melbourne", perth: "Australia/Perth",
    "new zealand": "Pacific/Auckland", auckland: "Pacific/Auckland", nz: "Pacific/Auckland",
    usa: "America/New_York", us: "America/New_York", america: "America/New_York", "united states": "America/New_York",
    "new york": "America/New_York", nyc: "America/New_York", boston: "America/New_York", philadelphia: "America/New_York",
    washington: "America/New_York", "washington dc": "America/New_York", miami: "America/New_York", atlanta: "America/New_York",
    chicago: "America/Chicago", dallas: "America/Chicago", houston: "America/Chicago", denver: "America/Denver", phoenix: "America/Phoenix",
    "los angeles": "America/Los_Angeles", la: "America/Los_Angeles", "san francisco": "America/Los_Angeles", sf: "America/Los_Angeles",
    seattle: "America/Los_Angeles", portland: "America/Los_Angeles", "las vegas": "America/Los_Angeles", vegas: "America/Los_Angeles",
    canada: "America/Toronto", toronto: "America/Toronto", montreal: "America/Toronto", vancouver: "America/Vancouver",
    mexico: "America/Mexico_City", "mexico city": "America/Mexico_City", brazil: "America/Sao_Paulo", "sao paulo": "America/Sao_Paulo", rio: "America/Sao_Paulo",
    argentina: "America/Argentina/Buenos_Aires", "buenos aires": "America/Argentina/Buenos_Aires", chile: "America/Santiago", santiago: "America/Santiago",
    colombia: "America/Bogota", bogota: "America/Bogota", peru: "America/Lima", lima: "America/Lima",
    egypt: "Africa/Cairo", cairo: "Africa/Cairo", "south africa": "Africa/Johannesburg", johannesburg: "Africa/Johannesburg",
    nigeria: "Africa/Lagos", lagos: "Africa/Lagos", kenya: "Africa/Nairobi", nairobi: "Africa/Nairobi",
    utc: "UTC", gmt: "UTC",
  })
);

// US states by the zone most of the state keeps. Georgia is left to the
// geocoder because it is also a country.
const US_STATE_ZONES = [
  ["America/New_York", "connecticut|delaware|florida|maine|maryland|massachusetts|michigan|new hampshire|new jersey|north carolina|ohio|pennsylvania|rhode island|south carolina|vermont|virginia|west virginia|indiana|kentucky"],
  ["America/Chicago", "alabama|arkansas|illinois|iowa|kansas|louisiana|minnesota|mississippi|missouri|nebraska|north dakota|oklahoma|south dakota|tennessee|texas|wisconsin"],
  ["America/Denver", "colorado|idaho|montana|new mexico|utah|wyoming"],
  ["America/Phoenix", "arizona"],
  ["America/Los_Angeles", "california|nevada|oregon"],
  ["America/Anchorage", "alaska"],
  ["Pacific/Honolulu", "hawaii"],
];
const US_STATES = new Set(US_STATE_ZONES.flatMap(([, names]) => names.split("|")));
for (const [timeZone, names] of US_STATE_ZONES) {
  for (const name of names.split("|")) PLACE_ALIAS_MAP.set(name, timeZone);
}
const UPPERCASE_PLACES = /^(?:utc|gmt|uk|us|usa|uae|nz|nyc|la|sf)$/i;

// US zone names. "ct"/"mt" are left out because they are also Connecticut and
// Montana, which geocode to a different zone.
const US_ZONE_ALIASES = [
  ["America/New_York", ["eastern", "eastern standard", "eastern daylight", "et", "est", "edt"]],
  ["America/Chicago", ["central", "central standard", "central daylight", "cst", "cdt"]],
  ["America/Denver", ["mountain", "mountain standard", "mountain daylight", "mst", "mdt"]],
  ["America/Los_Angeles", ["pacific", "pacific standard", "pacific daylight", "pt", "pst", "pdt"]],
];
const ZONE_ALIAS_MAP = new Map(
  US_ZONE_ALIASES.flatMap(([timeZone, names]) => names.map((name) => [name, timeZone])),
);
for (const [name, timeZone] of ZONE_ALIAS_MAP) PLACE_ALIAS_MAP.set(name, timeZone);

// "<word> time" and "time in <word>" phrases that are not places.
const NON_PLACE_TERMS = new Set([
  "adventure", "alarm", "analog", "analogue", "atomic", "bath", "bed", "big", "body",
  "borrowed", "breakfast", "closing", "cooking", "crunch", "current", "daylight",
  "daylight saving", "daylight savings", "digital", "dinner", "down", "drive", "driving",
  "epoch", "exact", "extra", "face", "family", "first", "flight", "free", "full", "game",
  "good", "grandfather", "half", "hammer", "happy", "high", "injury", "internet", "island",
  "killing", "last", "lead", "local", "long", "lunch", "me", "military", "nap", "next",
  "opening", "over", "overtime", "part", "party", "peak", "play", "prayer", "prime",
  "quality", "quiet", "reaction", "reading", "real", "right", "run", "same", "short", "show",
  "sleep", "snack", "spare", "standard", "story", "summer", "tea", "unix", "wait", "wake up",
  "wall", "winter", "world",
  "arabic", "chinese", "czech", "danish", "dutch", "english", "finnish", "french", "german",
  "greek", "hebrew", "hindi", "italian", "japanese", "korean", "latin", "mandarin",
  "advance", "force", "norwegian", "polish", "portuguese", "russian", "spanish", "swedish", "thai", "turkish",
  "ukrainian", "vietnamese", "binary", "words", "roman numerals", "sign language",
]);

// Everyday words that are also towns the geocoder knows (Nice, Split, Tool in Texas). "split time" is a
// lap and "time clock" a machine; "time in split" still means the town.
const TOWNS_THAT_ARE_WORDS = new Set([
  "bake", "battle", "beach", "beer", "bell", "best", "bone", "bridge", "buy", "cash", "christmas", "church",
  "cool", "court", "cube", "dad", "date", "deal", "dry", "early", "egg", "energy", "freedom", "golden",
  "grill", "hard", "healing", "hell", "holiday", "hot", "job", "man", "marathon", "miller", "nice", "normal",
  "police", "race", "rain", "sale", "sand", "sandwich", "ski", "song", "split", "spring", "star", "surprise",
  "time", "tool", "train", "trial", "trip", "wake", "wedding", "young",
]);

// Holidays too, but "san juan time" asks about the town.
const TOWNS_THAT_ARE_HOLIDAYS = new Set(["asuncion", "san jose", "san juan"]);

const GEO_MISS_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_STRICT_POPULATION = 1000;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function configureSettings(nextSettings) {
  const timeFormat = String(nextSettings?.timeFormat || "auto").toLowerCase();
  settings.timeFormat = ["auto", "12h", "24h"].includes(timeFormat) ? timeFormat : "auto";
  settings.defaultPlace = String(nextSettings?.defaultPlace || "").trim();
}

// The limit runs until the answer has been read, not only until it starts.
async function fetchWithTimeout(fetcher, url, init = {}) {
  const failed = (why) => console.warn(`[time] ${new URL(url).hostname} did not answer: ${why}`);
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response && !response.ok) failed(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${FETCH_TIMEOUT_MS / 1000} s` : error?.message || error);
    throw error;
  }
}

function normalizePlaceKey(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function foldPlaceKey(value) {
  return normalizePlaceKey(String(value || "").normalize("NFKD").replace(/\p{M}/gu, ""));
}

function zoneDisplayName(timeZone, context) {
  try {
    const parts = new Intl.DateTimeFormat(context?.locale || context?.lang || "en-US", {
      timeZone,
      timeZoneName: "longGeneric",
    }).formatToParts(new Date());
    return parts.find((part) => part.type === "timeZoneName")?.value || "";
  } catch {
    return "";
  }
}

// Ordinary searches only accept an exact, inhabited place; "!time" stays lenient.
function isConfidentGeocode(row, wanted) {
  if (!row) return false;
  const keys = wanted.map((name) => foldPlaceKey(String(name || "").split(",")[0]));
  if (![row.name, row.country].some((name) => keys.includes(foldPlaceKey(name)))) return false;
  const featureCode = String(row.feature_code || "");
  return (
    /^(?:PCL|ADM[1-2]|PPLC|PPLA)/.test(featureCode) ||
    Number(row.population) >= MIN_STRICT_POPULATION
  );
}

function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function resolveAliasTimeZone(place) {
  const trimmed = String(place || "").trim();
  const key = normalizePlaceKey(trimmed);
  if (!key) return null;
  if (PLACE_ALIAS_MAP.has(key)) return PLACE_ALIAS_MAP.get(key);

  const candidates = [trimmed, key.replace(/\s+/g, "_")];
  for (const candidate of candidates) {
    if (candidate && isValidTimeZone(candidate)) return candidate;
  }
  return null;
}

const looseKey = (value) => foldPlaceKey(value).replace(/['’ʼ`]/g, "");

function pickGeocodeResult(results, query, isLoose) {
  if (!Array.isArray(results) || !results.length) return null;
  const key = normalizePlaceKey(query);
  // A well-known "malaga" is Málaga in Spain, not Malaga in the Philippines, and Kazan is listed as "Kazan’".
  const isNamed = isLoose ? (row) => looseKey(row.name) === looseKey(query) : (row) => normalizePlaceKey(row.name) === key;
  const exactMatches = results.filter(isNamed);
  const pool = exactMatches.length ? exactMatches : results;

  const ranked = [...pool].sort((left, right) => {
    const score = (row) => {
      let value = Number(row.population) || 0;
      if (row.feature_code === "PCLI") value += 1000000000;
      if (row.feature_code === "PPLC") value += 100000000;
      if (normalizePlaceKey(row.name) === key) value += isLoose ? 0 : 10000000;
      return value;
    };
    return score(right) - score(left);
  });

  return ranked[0] || results[0];
}

function titleCasePlace(value) {
  return String(value || "").trim().replace(/\b[\p{L}\p{N}']+\b/gu, (word) => {
    const [first, ...rest] = word;
    return `${first.toUpperCase()}${rest.join("")}`;
  });
}

function countryLabel(geo, context) {
  try {
    return new Intl.DisplayNames([context?.locale || context?.lang || "en"], { type: "region" }).of(geo.country_code);
  } catch {
    return geo.country || "";
  }
}

function buildDisplayPlace(query, geo) {
  const requested = String(query || "").trim();
  if (!geo) return titleCasePlace(requested);

  if (geo.feature_code === "PCLI") {
    return geo.country || geo.name || titleCasePlace(requested);
  }

  const name = geo.name || titleCasePlace(requested);
  const country = geo.country || "";
  if (country && normalizePlaceKey(country) !== normalizePlaceKey(name)) {
    return `${name}, ${country}`;
  }
  return name;
}

// The parser takes "the hague" for "hague".
function knownInEnglish(place) {
  const known = [place, `the ${place}`].map((name) => findPlace(name, "en").names[0]).find((name) => placeLabel(name, "en")) || "";
  return AMERICAN_NAMESAKES.has(known) ? "" : known;
}

// `asked` is the reading of the search. The geocoder finds a name only when it is asked in that name's language, so a
// well-known place is looked up in English and shown in the language of the page.
async function resolveTimeZone(place, context, { strict = false, asked = null } = {}) {
  const trimmed = String(place || "").trim();
  if (!trimmed) return null;
  const pageLanguage = context?.locale || context?.lang || "en";
  const known = asked?.lang ? normalizePlaceKey(trimmed) : knownInEnglish(trimmed);
  const label = placeLabel(known, pageLanguage);
  const name = label ? known : trimmed;

  const aliasTz = resolveAliasTimeZone(trimmed) || (label && (PLACE_ALIAS_MAP.get(known) || KNOWN_ZONES[known]));
  if (aliasTz) {
    const zoneName = ZONE_ALIAS_MAP.has(normalizePlaceKey(trimmed))
      ? zoneDisplayName(aliasTz, context)
      : "";
    return {
      timeZone: aliasTz,
      displayPlace: zoneName || ((asked?.lang || KNOWN_ZONES[known]) && label) || (UPPERCASE_PLACES.test(trimmed) ? trimmed.toUpperCase() : titleCasePlace(trimmed)),
    };
  }

  const doFetch = typeof context?.fetch === "function" ? context.fetch : fetch;
  const language = label ? "en" : (asked?.place && asked.lang) || pageLanguage;
  const cacheKey = `geo:${label ? "known:" : asked?.lang ? "named:" : ""}${language.toLowerCase()}:${normalizePlaceKey(name)}`;
  let geoRow = geoCache ? await geoCache.get(cacheKey) : null;
  if (geoRow?.miss) return null;

  if (!geoRow) {
    const url = "https://geocoding-api.open-meteo.com/v1/search?" + new URLSearchParams({
      name,
      count: "8",
      language: language.split("-")[0] || "en",
      format: "json",
    }).toString();

    try {
      const response = await fetchWithTimeout(doFetch, url);
      if (!response.ok) return null;
      const payload = await response.json();
      geoRow = pickGeocodeResult(payload?.results, name, Boolean(asked?.lang || label));
      if (geoCache) {
        if (geoRow?.timezone) await geoCache.set(cacheKey, geoRow, GEO_CACHE_TTL_MS);
        else await geoCache.set(cacheKey, { miss: true }, GEO_MISS_TTL_MS);
      }
    } catch {
      return null;
    }
  }

  if (!geoRow?.timezone || !isValidTimeZone(geoRow.timezone)) return null;
  if (strict && !(label || isConfidentGeocode(geoRow, asked?.place?.names || [trimmed]))) return null;

  return {
    timeZone: geoRow.timezone,
    displayPlace: buildDisplayPlace(trimmed, label && (asked?.lang || !/^en\b/i.test(pageLanguage)) ? { ...geoRow, name: label, country: countryLabel(geoRow, context) } : geoRow),
  };
}

// "tokyo time now" and "time in germany right now" ask what "tokyo time" does.
function withoutNow(query) {
  const text = String(query || "").trim();
  const rest = text.replace(/\s+(?:right\s+now|now|currently)\s*[?!.,]*$/i, "");
  return /\b(?:time|clock)\b/i.test(rest) ? rest : text;
}

// These ask for the time without a place, which only the default place answers.
const PLACELESS_TIME_RX = /^(?:(?:what(?:'s|s|\s+is)\s+)?(?:the\s+)?(?:current\s+|local\s+)?time|what\s+time\s+is\s+it)\s*[?!.,]*$/i;

function parsePlaceFromQuery(query) {
  let value = withoutNow(query);
  if (PLACELESS_TIME_RX.test(value)) return "";
  if (!value) return "";

  const lower = value.toLowerCase();
  if (["time", "!time", "tz", "!tz", "clock", "!clock"].includes(lower)) {
    return "";
  }

  value = value.replace(BANG_PREFIX_RX, "").trim();
  const lowerVal = value.toLowerCase();

  for (const phrase of SORTED_PHRASES) {
    if (lowerVal === phrase) {
      value = "";
      break;
    }
    if (lowerVal.startsWith(`${phrase} `)) {
      value = value.slice(phrase.length).trim();
      break;
    }
  }

  const trailingMatch = value.match(TRAILING_TIME_RX);
  if (trailingMatch) {
    value = trailingMatch[1].trim();
  }

  value = value.replace(/^the\s+/i, "").replace(/[?.,!]+$/, "").trim();
  // "toronto canada": the city already settles the zone, unless it is another one ("paris texas", "portland maine").
  const words = value.split(/[\s,]+/);
  for (let i = words.length - 1; i > 0; i -= 1) {
    const region = words.slice(i).join(" ").toLowerCase();
    const cityZone = PLACE_ALIAS_MAP.get(words.slice(0, i).join(" ").toLowerCase());
    const regionZone = PLACE_ALIAS_MAP.get(region);
    if (cityZone && regionZone && (cityZone === regionZone ||
      (!US_STATES.has(region) && cityZone.split("/")[0] === regionZone.split("/")[0]))) return words.slice(0, i).join(" ");
  }
  return value;
}

function hour12ModeForContext(context) {
  if (settings.timeFormat === "12h") return "true";
  if (settings.timeFormat === "24h") return "false";
  const lang = String(context?.locale || context?.lang || "").toLowerCase();
  if (lang.startsWith("en")) return "true";
  return "auto";
}

function formatClock(now, timeZone, context) {
  const opts = {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  };
  if (settings.timeFormat === "12h") opts.hour12 = true;
  else if (settings.timeFormat === "24h") opts.hour12 = false;
  else if (hour12ModeForContext(context) === "true") opts.hour12 = true;

  try {
    return now.toLocaleTimeString(context?.locale || context?.lang || undefined, opts);
  } catch {
    // An invalid locale ("*") must not turn the answer into UTC.
    return now.toLocaleTimeString("en-US", opts);
  }
}

function formatOffsetLabel(now, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(now);
    return parts.find((part) => part.type === "timeZoneName")?.value || "";
  } catch {
    return "";
  }
}

function formatDateLine(now, timeZone, context) {
  const opts = {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  };
  let dateStr;
  try {
    dateStr = now.toLocaleDateString(context?.locale || context?.lang || undefined, opts);
  } catch {
    dateStr = now.toLocaleDateString("en-US", opts);
  }
  const offset = formatOffsetLabel(now, timeZone);
  return offset ? `${dateStr} (${offset})` : dateStr;
}

function renderUsageCard() {
  return {
    title: "",
    html: `<div class="time-result"><p class="time-card__usage">{{ t:plugin-time.usageLine1 }}</p><p class="time-card__usage">{{ t:plugin-time.usageLine2 }}</p></div>`,
  };
}

function renderTimeCard(resolved, context) {
  const now = new Date();
  const time = formatClock(now, resolved.timeZone, context);
  const dateLine = formatDateLine(now, resolved.timeZone, context);
  const placeLabel = escapeHtml(translate("timeIn", context, { place: resolved.displayPlace }));

  const html = template
    .replaceAll("{{timezone}}", escapeHtml(resolved.timeZone))
    .replaceAll("{{hour12}}", escapeHtml(hour12ModeForContext(context)))
    .replaceAll("{{time}}", escapeHtml(time))
    .replaceAll("{{dateLine}}", escapeHtml(dateLine))
    .replaceAll("{{placeLabel}}", placeLabel);

  return { title: "", html };
}

async function renderTimeQuery(asked, context) {
  const rawInput = asked.search;
  // The parser below would take "the hague" for "hague".
  const [known = ""] = asked.place?.names || [];
  const named = placeLabel(known, "en") ? known : parsePlaceFromQuery(rawInput);
  const place = named || settings.defaultPlace;
  if (!place) return renderUsageCard();

  const isBang = BANG_PREFIX_RX.test(String(rawInput || "").trim());
  let resolved = null;
  for (const name of new Set([place, ...(asked.place?.names.slice(1) || [])])) {
    resolved ||= await resolveTimeZone(name, context, { strict: !isBang && Boolean(named || !asked.lang), asked });
  }
  if (!resolved) {
    // Only an explicit !time asks for feedback; ordinary searches stay quiet.
    if (!isBang) return { title: "", html: "" };
    return {
      title: "",
      html: `<div class="time-result"><p class="time-card__usage">${escapeHtml(translate("unknownPlace", context, { place }))}</p></div>`,
    };
  }

  return renderTimeCard(
    {
      timeZone: resolved.timeZone,
      displayPlace: resolved.displayPlace,
    },
    context,
  );
}

function hasLikelyPlaceToken(value) {
  const remainder = String(value || "").replace(/^the\s+/i, "").replace(/[?.,!]+$/, "").trim();
  if (!remainder || remainder.length < 2) return false;

  const normalized = normalizePlaceKey(remainder);
  if (PLACE_ALIAS_MAP.has(normalized) || resolveAliasTimeZone(remainder)) return true;
  if (isHolidayName(remainder) && !TOWNS_THAT_ARE_HOLIDAYS.has(foldPlaceKey(remainder))) return false;
  if (/^(?:[a-z][a-z0-9+.-]*:|www\.)|[%#{}[\]<>/=\\]|\+\+/i.test(remainder)) {
    return false;
  }

  const stopwords = new Set([
    "morning", "afternoon", "evening", "night", "noon", "midnight",
    "now", "today", "tomorrow", "yesterday", "week", "month", "year",
  ]);
  if (stopwords.has(normalized) || NON_PLACE_TERMS.has(normalized)) return false;
  if (/^(?:a|an)\s/i.test(remainder)) return false;
  if (/\b(?:app|application|browser|build|compile|complexity|cpu|execution|history|load|management|processing|response|runtime|screen|server|system|travel|website|working)\b/i.test(remainder)) {
    return false;
  }
  // "in time", "wheel of time" and "around the clock" leave no name where a place would be.
  if (/(?:^|\s)(?:in|of|on|at|for|to|the|about|after)$/i.test(remainder.trim())) return false;
  // Reference topics that follow "time zone" or "current time" as often as a place does.
  if (/\b(?:abbreviations?|api|calculator|chart|codes?|conversion|converter|database|date|difference|format|list|map|offset|planner|settings?|zones?)\b/i.test(remainder)) {
    return false;
  }

  return (
    /^[\p{L}\p{M}][\p{L}\p{M}\d .,'’-]{1,79}$/u.test(remainder) &&
    remainder.split(/\s+/).length <= 5
  );
}

function isTimeQuery(query) {
  const raw = withoutNow(query);
  if (!raw) return false;
  if (PLACELESS_TIME_RX.test(raw)) return Boolean(settings.defaultPlace);

  const lower = raw.toLowerCase();
  if (["time", "!time", "tz", "!tz", "clock", "!clock"].includes(lower)) {
    return Boolean(settings.defaultPlace);
  }

  if (BANG_PREFIX_RX.test(raw)) return true;

  for (const phrase of SORTED_PHRASES) {
    const normalizedPhrase = phrase.toLowerCase();
    if (lower === normalizedPhrase) return false;
    if (lower.startsWith(`${normalizedPhrase} `)) {
      return hasLikelyPlaceToken(raw.slice(phrase.length));
    }
  }

  const place = parsePlaceFromQuery(raw);
  if (!place || TOWNS_THAT_ARE_WORDS.has(normalizePlaceKey(place)) || !hasLikelyPlaceToken(place)) return false;
  return TRAILING_TIME_RX.test(raw);
}

// "wie spät ist es in rom" is answered as "time in rome".
function readQuery(query, language) {
  if (isTimeQuery(query)) return { search: query, lang: "", values: {} };
  // A known place is one even where its English name reads as something else ("asunción" is a holiday too).
  return inOtherLanguages(query, language).find(({ search, place }) => place?.isKnown || isTimeQuery(search)) || null;
}

const settingsSchema = [
  {
    key: "timeFormat",
    label: "Clock format",
    type: "select",
    options: ["auto", "12h", "24h"],
    default: "auto",
    description: "12-hour, 24-hour, or follow locale when set to auto.",
  },
  {
    key: "defaultPlace",
    label: "Default place",
    type: "text",
    default: "",
    placeholder: "France",
    description: "Optional place for searches that name none, such as “what time is it”.",
  },
];

// Nobody asks the time in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

const slot = {
  id: "time",
  name: "Time",
  description: "Google-style world clock for cities and countries. Supports natural phrases like \"time in France\" and trailing queries like \"Tokyo time\".",
  isClientExposed: false,
  position: "above-results",
  slotPositions: ["above-results", "knowledge-panel", "at-a-glance"],
  settingsSchema,

  async init(ctx) {
    inOtherLanguages = withPlaceNames(await readSearchPhrases(ctx, { words: cityNames }));
    if (ctx.readFile) {
      translations = Object.fromEntries(await Promise.all(
        ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async lang => {
          try { return [lang, JSON.parse(await ctx.readFile(`locales/${lang}.json`))["plugin-time"]]; }
          catch { return [lang, {}]; }
        })
      ));
    }
    template = ctx?.template || "";
    geoCache = typeof ctx?.useCache === "function" ? ctx.useCache("time-geocode", GEO_CACHE_TTL_MS) : (typeof ctx?.createCache === "function" ? ctx.createCache(GEO_CACHE_TTL_MS) : null);
  },

  configure: configureSettings,

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    return Boolean(readQuery(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    const asked = readQuery(query, context?.locale || context?.lang);
    if (!asked) return { title: "", html: "" };
    return renderTimeQuery(asked, context);
  },
};

export default slot;
export const slotPlugin = slot;
