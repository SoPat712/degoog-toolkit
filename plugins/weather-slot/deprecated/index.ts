import { isInformationalQuestion } from "../query-guards.ts";
import { isCountry, isKnownPlace } from "../known-places.ts";
import { cityNames, clearName, findPlace, placeLabel, withPlaceNames } from "../place-names.ts";
import { readSearchPhrases } from "../search-phrases.ts";

let template = "";
let localeBanks = {};
function weatherLocale(context) {
  try { return Intl.getCanonicalLocales(context?.locale || context?.lang || "en-US")[0] || "en-US"; }
  catch { return "en-US"; }
}
let externalFetch = (...args) => fetch(...args);
let weatherCache = null;
let inOtherLanguages = () => [];
let hasPhrases = false;
const FETCH_TIMEOUT_MS = 5000;
const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000;

function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") {
    return ctx.useCache(namespace, ttlMs);
  }
  return typeof ctx?.createCache === "function"
    ? ctx.createCache(ttlMs)
    : null;
}

async function cacheGet(cache, key) {
  return cache ? await cache.get(key) : null;
}

async function cacheSet(cache, key, value, ttlMs) {
  if (cache) await cache.set(key, value, ttlMs);
}

const settings = {
  units: "fahrenheit",
  windUnit: "mph",
  pressureUnit: "mmHg",
  precipUnit: "inch",
  timeFormat: "auto",
  defaultCity: "",
};



const WMO_ICON = {
  0: "sun",
  1: "sun",
  2: "partly",
  3: "cloud",
  45: "fog",
  48: "fog",
  51: "rain",
  53: "rain",
  55: "rain",
  56: "rain",
  57: "rain",
  61: "rain",
  63: "rain",
  65: "rain",
  66: "rain",
  67: "rain",
  71: "snow",
  73: "snow",
  75: "snow",
  77: "snow",
  80: "rain",
  81: "rain",
  82: "rain",
  85: "snow",
  86: "snow",
  95: "storm",
  96: "storm",
  99: "storm",
};

const PRESSURE_LABEL = {
  hPa: "hPa",
  kPa: "kPa",
  mmHg: "mmHg",
  inHg: "inHg",
};

const WIND_LABEL = {
  kmh: "km/h",
  mph: "mph",
  ms: "m/s",
  kn: "kn",
};

const PRECIP_LABEL = {
  mm: "mm",
  inch: "in",
};

const NATURAL_LANGUAGE_PHRASES = [
  "weather in",
  "weather for",
  "weather at",
  "what's the weather in",
  "what is the weather in",
  "how's the weather in",
  "how is the weather in",
  "whats the weather in",
  "forecast for",
  "forecast in",
  "temperature in",
  "temperature at",
  "is it raining in",
  "is it snowing in",
  "météo à",
  "météo pour",
  "meteo à",
  "meteo a",
  "meteo pour",
  "meteo en",
  "météo a",
  "temps à",
  "temps a",
  "prévisions pour",
  "previsions pour",
  "prévisions à",
  "previsions à",
  "température à",
  "temperature à",
  "temps à",
  "tiempo en",
  "tiempo para",
  "clima en",
  "clima para",
  "pronóstico para",
  "pronóstico en",
  "pronostico para",
  "pronostico en",
  "temperatura en",
  "погода в",
  "погода у",
  "прогноз для",
  "прогноз погоди в",
  "яка погода в",
  "яка погода у",
  "weather today in",
  "weather today at",
  "weather tomorrow in",
  "sunrise in",
  "sunrise at",
  "sunrise for",
  "sunset in",
  "sunset at",
  "sunset for",
  "what's the weather like in",
  "what is the weather like in",
  "whats the weather like in",
  "will it rain in",
  "will it snow in",
];

const BANG_PREFIX_RX = /^!(weather|forecast|sunrise|sunset|météo|meteo|prévision|prevision|prévisions|previsions|previsioni|tiempo|clima|pronóstico|pronostico|погода|прогноз|метео|wetter|vorhersage|tempo|previsão|alba|tramonto)\b\s*/i;

// "Weather" words only mean weather. The weak ones also mean other things
// ("sales forecast", "tequila sunrise", "jessica alba", "body temperature"),
// so they need a preposition or a known-location signal.
const STRONG_WEATHER_WORDS = "weather|météo|meteo|wetter|погода|метео";
const WEAK_WEATHER_WORDS =
  "forecast|temperature|température|temperatura|temperatur|sunrise|sunset|sonnenaufgang|sonnenuntergang|alba|tramonto|tempo|tiempo|clima|pronóstico|pronostico|prévisions|previsions|prévision|prevision|previsioni|previsão|vorhersage|прогноз";
const WEATHER_TIME_WORDS =
  String.raw`right\s+now|now|today|tonight|tomorrow|current|this\s+weekend|this\s+week|next\s+week`;
const OTHER_LANGUAGE_WORD_RX = /^(?!!)(?:.*[^\p{L}])?(?:météo|meteo|wetter|погода|метео|температур\p{L}*|température|temperatura?|sonnenaufgang|sonnenuntergang|alba|tramonto|tempo|temps|tiempo|clima|pronóstico|pronostico|pr[ée]visions?|previsioni|previsão|vorhersage|прогноз)(?!\p{L})/iu;
const STRONG_WEATHER_RX = new RegExp(`^(?:${STRONG_WEATHER_WORDS})$`, "iu");
const TRAILING_WEATHER_RX = new RegExp(
  `^(.+?)\\s+(${STRONG_WEATHER_WORDS}|${WEAK_WEATHER_WORDS})(?:\\s+(?:${WEATHER_TIME_WORDS}))?\\s*[?!.,;:]*$`,
  "iu",
);
const LEADING_WEATHER_RX = new RegExp(
  `^(${STRONG_WEATHER_WORDS}|${WEAK_WEATHER_WORDS})(?![\\p{L}\\p{N}_])\\s+(.+)$`,
  "iu",
);
const TRAILING_TIME_RX = new RegExp(`\\s+(?:${WEATHER_TIME_WORDS})\\s*[?!.,;:]*$`, "i");
// "What's the weather like in Paris", "will it rain tomorrow in London".
const WEATHER_QUESTION_RX = new RegExp(
  String.raw`^(?:(?:what|how)(?:'s|s|\s+is|\s+will)\s+the\s+(?:weather|forecast|temperature)(?:\s+(?:be\s+)?like)?|(?:will|is)\s+it\s+(?:going\s+to\s+)?(?:rain|snow)(?:ing)?|is\s+it\s+(?:sunny|cold|hot|warm))(?:\s+(?:${WEATHER_TIME_WORDS}))?\s+(?:in|at|for)\s+(.+)$`,
  "i",
);
const NEAR_ME_RX = /^(?:near\s+me|nearby|here|around\s+(?:me|here)|my\s+location|local)$/i;
const POSTAL_CODE_RX = /^\d{5}(?:-\d{4})?$/;
// Whole targets that describe the weather rather than name a place.
const NON_PLACE_TARGETS = new Set([
  "nice", "good", "bad", "great", "cold", "hot", "warm", "cool", "wet", "dry", "stormy",
  "rainy", "sunny", "cloudy", "windy", "snowy", "foggy", "fair", "foul", "extreme", "severe",
  "inclement", "perfect", "beautiful", "lovely", "crazy", "weird", "nasty", "mild", "humid",
  "freezing", "tropical", "global", "space", "fire", "marine", "aviation", "ski", "surf",
  "beach", "winter", "summer", "spring", "autumn", "fall", "body", "core", "room", "oven",
  "sales", "economic", "python", "gas", "girl", "girls", "man", "woman", "lady", "balloon",
  "balloons", "report", "reports", "reporter", "forecaster", "front", "fronts", "symbol",
  "symbols", "war", "wars", "underground", "vane", "proof", "proofing", "stripping", "strip",
  "storm", "storms", "system", "systems", "pattern", "patterns", "condition", "conditions",
  "event", "events", "words", "vocabulary", "chart", "charts", "instrument", "instruments",
  "tools", "icon", "icons", "emoji", "god", "gods", "witch", "modification", "control",
  "warfare", "seal", "sealing", "resistant", "resistance", "wise", "permitting", "service",
  "bureau", "office", "network", "company", "center", "centre",
]);
// Words that cannot start (or, for "<target> weather", end) a place name.
const NON_PLACE_EDGE_WORDS = new Set([
  "a", "an", "and", "or", "vs", "versus", "of", "the", "with", "without", "like", "about",
  "under", "over", "before", "after", "during", "no", "any", "some", "my", "your", "our",
  "their", "this", "that", "these", "those", "is", "are", "was", "were", "will", "be", "to",
  "than", "if", "when", "how", "what", "why", "january", "february", "march", "april",
  "may", "june", "july", "august", "september", "october", "november", "december",
]);

const LOCATION_STRIP_RX =
  /\b(weather|forecast|temperature|sunrise|sunset|météo|meteo|prévision|prevision|prévisions|previsions|previsioni|tiempo|clima|pronóstico|pronostico|today|tomorrow|in|for|at|the|pour|en|dans|para|a|погода|прогноз|метео|в|у|для|wetter|vorhersage|temperatur|sonnenaufgang|sonnenuntergang|tempo|previsão|temperatura|alba|tramonto|für|bei|per|em)\b/gi;
const NON_LOCATION_WEATHER_TARGET_RX =
  /^(?:celsius|fahrenheit|kelvin|centigrade|metric|imperial|degrees?|deg|f|c|k|today|tomorrow|now|current|(?:best\s+)?(?:alerts?|api|app|channel|code|data|dataset|history|map|maps|model|models|radar|satellite|software|station|stations|warning|warnings|website|widget)(?:\s+.*)?)$/i;

function placeWords(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[?!.,;:]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

// edge: "start" checks the first word ("weather in a box"), "lead" also
// rejects a descriptive first word after a bare keyword ("weather report
// band"), and "end" checks the last word ("under the weather").
function isWeatherPlaceCandidate(value, edge = "start") {
  if (POSTAL_CODE_RX.test(String(value || "").trim())) return true;
  if (!hasLikelyLocationToken(value)) return false;
  const words = placeWords(value);
  if (words[0] === "the" && edge !== "end") words.shift();
  const target = words.join(" ");
  if (NON_PLACE_TARGETS.has(target)) return false;
  if (edge === "end") return !NON_PLACE_EDGE_WORDS.has(words[words.length - 1]);
  if (NON_PLACE_EDGE_WORDS.has(words[0])) return false;
  return !(edge === "lead" && NON_PLACE_TARGETS.has(words[0]));
}

function hasKnownLocationSignal(value) {
  const text = String(value || "").trim();
  if (POSTAL_CODE_RX.test(text) || isKnownPlace(text)) return true;
  // "Albany, NY" style qualifiers.
  if (/\p{L}{2,},\s*\p{L}{2,}/u.test(text)) return true;
  const defaultPlace = settings.defaultCity.split(",")[0].trim().toLowerCase();
  return Boolean(defaultPlace) && text.toLowerCase() === defaultPlace;
}

function hasLikelyLocationToken(value) {
  const remainder = String(value || "")
    .replace(LOCATION_STRIP_RX, " ")
    .replace(/[?!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    remainder.length >= 2 &&
    /\p{L}/u.test(remainder) &&
    !/^\d+(?:[.,]\d+)?(?:\s|$)/.test(remainder) &&
    !/^(?:[a-z][a-z0-9+.-]*:|www\.)|[%#{}[\]<>/=\\]|\+\+/i.test(remainder) &&
    !NON_LOCATION_WEATHER_TARGET_RX.test(remainder.toLowerCase())
  );
}

function geocodeUrl(place, extra = "") {
  return `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&limit=5&addressdetails=1${extra}`;
}

// "10 day forecast chicago", "hour by hour weather" and "chicago hourly
// forecast" all mean the plain weather card for that place.
const FORECAST_SPAN_RX =
  /(^|\s)(?:(?:\d{1,2}|three|five|seven|ten|fourteen)[\s-]?(?:day|hour)s?|hourly|hour[\s-]by[\s-]hour|extended|long[\s-]range)\s+(?:weather\s+forecast|weather|forecast)(?=\s|[?!.,;:]|$)/i;
// Everyday ways to ask for the weather without naming it: "will it rain
// tomorrow", "do i need an umbrella", "how hot is it in phoenix". The whole
// search has to be the question, so "is it hot topeka lyrics" stays silent.
const WEATHER_WHEN = String.raw`(?:outside|today|tonight|tomorrow|(?:right\s+)?now|later|(?:on\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:for\s+)?(?:this\s+(?:morning|afternoon|evening|week|weekend)|next\s+week))`;
const CASUAL_WEATHER_RX = new RegExp(
  String.raw`^(?:(?:what(?:'s|s|\s+is)|how(?:'s|s|\s+is)|(?:what|how)\s+will)\s+the\s+(?:weather|forecast|temperature)(?:\s+(?:(?:looking|be)\s+)?like|\s+looking|\s+be)?|(?:will|is)\s+it\s+(?:going\s+to\s+|gonna\s+)?(?:rain|snow)(?:ing)?|(?:is|will)\s+it\s+(?:be\s+)?(?:sunny|cold|hot|warm|windy|humid)|how\s+(?:hot|cold|warm|windy|humid)\s+(?:is|will)\s+it(?:\s+be)?|(?:do\s+i\s+need|should\s+i\s+(?:bring|take|wear))\s+an?\s+(?:umbrella|jacket|coat)|(?:rain|snow|weekend)\s+forecast|(?:rain|snow)(?=\s+(?:today|tonight|tomorrow|this\s+(?:week|weekend)))|weather|forecast)(?:\s+${WEATHER_WHEN})*(?:\s+in\s+(?<place>.+?)(?:\s+${WEATHER_WHEN})*)?\s*[?!.]*$`,
  "i",
);
const CONDITION_NOW_RX = new RegExp(String.raw`^(?:the\s+)?(?:temperature|temp|humidity|wind(?:\s+speed)?|uv\s+index|sunset(?:\s+time)?|sunrise(?:\s+time)?|chance\s+of\s+(?:rain|snow))(?:\s+${WEATHER_WHEN})+\s*[?!.]*$`, "i");
const CONDITION_FORECAST_RX = /^(?:(?:rain|snow)\s+in\s+(?=.+\s(?:today|tonight|tomorrow)$)|(?:rain|snow)\s+forecast\s+(?:for\s+|in\s+)?|humidity\s+in\s+)(?=\p{L})/iu;
function simplifyForecastSpan(query) {
  // "weather forecast paris" is about Paris, not a place called "forecast paris".
  const text = String(query || "")
    .replace(FORECAST_SPAN_RX, "$1weather")
    .replace(/\bweather\s+forecast(?:\s+(?:for|in))?(?=\s+\p{L}|\s*[?!.]*$)/iu, "weather");
  const plain = text.trim().replace(/’/g, "'");
  const casual = plain.match(CASUAL_WEATHER_RX);
  if (casual) return casual.groups.place ? `weather in ${casual.groups.place}` : "weather";
  if (CONDITION_NOW_RX.test(plain)) return "weather";
  return text.replace(CONDITION_FORECAST_RX, "weather ");
}

function locationFromQuery(args) {
  const raw = simplifyForecastSpan(args)
    .trim()
    .replace(/’/g, "'")
    .replace(BANG_PREFIX_RX, "");
  const question = raw.match(WEATHER_QUESTION_RX);
  const city = (question ? question[1] : raw)
    .replace(
      /^(?:(?:what|how)(?:'s|s|\s+is)\s+the\s+|is\s+it\s+(raining|snowing)\s+in\s+|weather\s+(today|tomorrow)\s+)/i,
      "",
    )
    .replace(
      /^(weather|forecast|temperature|sunrise|sunset|météo|meteo|prévision|prevision|prévisions|previsions|previsioni|tiempo|clima|pronóstico|pronostico|прогноз\s+погоди|яка\s+погода|погода|прогноз|wetter|vorhersage|temperatur|sonnenaufgang|sonnenuntergang|tempo|previsão|temperatura|température|temps|alba|tramonto)(?![\p{L}\p{N}_])(\s+like)?(\s+(in|for|at|в|у|для|à|dans|pour|en|para|für|bei|a|per|em)(?![\p{L}\p{N}_]))?\s*/iu,
      "",
    )
    .replace(/^(?:today|tomorrow|now|current)\s+(?:in|for|at)\s+/i, "")
    .replace(/^(in|for|at|в|у|для|à|dans|pour|en|para|für|bei|a|per|em)(?![\p{L}\p{N}_])\s+/iu, "")
    .replace(TRAILING_TIME_RX, "")
    .replace(
      /\s+(weather|forecast|temperature|sunrise|sunset|погода|прогноз|метео|wetter|vorhersage|tempo|previsão|previsioni|alba|tramonto|meteo|météo|tiempo|clima|pronóstico|pronostico|temperatura|température)(?![\p{L}\p{N}_])(\s+(today|tomorrow|now|current)(?![\p{L}\p{N}_]))?\s*$/iu,
      "",
    )
    .replace(TRAILING_TIME_RX, "")
    .trim();

  // Only a standalone temporal term is locationless; keep names such as Current River.
  if (/^(?:(?:today|tomorrow|now|current)\s*)?[?!.;:]*$/i.test(city)) return "";
  // "Near me" and "here" mean the configured default location.
  return NEAR_ME_RX.test(city) ? "" : city;
}

// "tampa weather radar", "rain radar london", "radar tampa".
const RADAR_WEATHER_WORDS = `${STRONG_WEATHER_WORDS}|rain|snow|storm|doppler|precipitation|regen|niederschlags|pluie|lluvia|pioggia|chuva`;
const RADAR_RX = new RegExp(
  `^(?:(?<before>.+?)\\s+)??(?:(?<kind>${RADAR_WEATHER_WORDS})[\\s-]*)?radar(?:\\s+maps?)?(?:\\s+(?<kindAfter>${RADAR_WEATHER_WORDS}))?(?:\\s+(?:(?<near>in|near|à|en|a|em)\\s+|for\\s+|für\\s+)?(?<after>.+))?$`,
  "iu",
);
const RADAR_LEADING_RX = /^(?:(?:show\s+me|the|live|local|current|interactive|future|noaa|nws|national)\s+)+/i;
const RADAR_TRAILING_RX = /(?:\s+(?:maps?|loop|live|online|near\s+me|nearby|right\s+now|now|today|tonight|tomorrow))+$/i;
// Radar sets and broadcasters are not places: "aircraft weather radar", "fox 13 weather radar".
const NON_RADAR_PLACE_RX =
  /\b(?:aircraft|airborne|airplane|plane|aviation|cockpit|boats?|ships?|marine|drones?|cars?|band|array|polari\w+|portable|best|free|app|api|abc|cbs|nbc|fox|msn|google|channel|news|accuweather|wunderground)\b/i;

// The place a radar search names ("" for none), or null when it isn't about the
// weather. "Radar" also measures speed and finds aircraft, so without a weather
// word it needs a well-known place, and not a country: "iran radar" is news.
function radarQuery(query) {
  if (!/radar/i.test(query)) return null;
  const bang = BANG_PREFIX_RX.test(query);
  const text = String(query)
    .trim()
    .replace(BANG_PREFIX_RX, "")
    .replace(/\s*[?!.]+$/, "")
    .replace(RADAR_LEADING_RX, "")
    .replace(RADAR_TRAILING_RX, "");
  const match = !isInformationalQuestion(text) && text.match(RADAR_RX);
  if (!match) return null;
  const { before, kind = match.groups.kindAfter, near, after } = match.groups;
  if (before && after) return null;
  const place = before || after || "";
  if (!place) return bang || kind ? { place } : null;
  if (NON_RADAR_PLACE_RX.test(place)) return null;

  // "Tampa fl" is as well known as "tampa".
  const city = place.replace(/\s+[a-z]{2}$/i, "");
  const known = [place, city].some(hasKnownLocationSignal);
  const strong = bang || (before ? STRONG_WEATHER_RX.test(kind) : kind && near);
  if (known ? !kind && !bang && isCountry(place) : !strong) return null;
  return known || isWeatherPlaceCandidate(place, before ? "end" : "start") ? { place } : null;
}

// What a town, region or country is called in Nominatim's answers. Streets, shops and offices also carry names.
const AREA_TYPES = new Set([
  "country", "state", "region", "province", "state_district", "county", "district", "city", "town", "village", "hamlet",
  "municipality", "city_district", "borough", "suburb", "quarter", "neighbourhood", "island", "islet", "archipelago",
  "peninsula", "locality", "postcode",
]);
const SETTLEMENT_TYPES = ["city", "town", "village", "municipality"];

const nameKey = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s-]+/g, " ").trim();

// Names in the language of the page come first in the answer, however small: "crete" on a German page is a village in
// Illinois before it is the island. Things with a similar name are in it too: "bali" also finds Paris.
function pickKnownLocation(places, name, context) {
  const names = [name, clearName(name), placeLabel(name, "en"), placeLabel(name, weatherLocale(context))].map(nameKey).filter(Boolean);
  // "Greater London", "Guatemala City", "北京市"
  const named = places.filter((place) => names.some((one) => ` ${nameKey(place.name)} `.includes(/\p{Script=Han}/u.test(one) ? one : ` ${one} `)));
  if (!named.length) return places.find((place) => SETTLEMENT_TYPES.includes(place.addresstype)) || places[0];
  const importance = (place) => Number(place.importance) || 0;
  const best = named.reduce((left, right) => (importance(right) > importance(left) ? right : left));
  const town = named.find((place) => SETTLEMENT_TYPES.includes(place.addresstype));
  return town && importance(town) >= importance(best) - 0.15 ? town : best;
}

// Any other name in another language is also a guess at the wording, so the answer has to be an area, and one that has
// this name when the search gives a case form or Chinese.
function pickNamedLocation(places, name, asked) {
  const areas = places.filter((place) => AREA_TYPES.has(place.addresstype));
  if (!["ru", "uk", "zh"].includes(asked.lang)) return areas.find((place) => SETTLEMENT_TYPES.includes(place.addresstype)) || areas[0] || null;
  const wanted = nameKey(name);
  // "无锡" is listed as "无锡市", and "Петропавловск" as "Петропавловск-Камчатский".
  const isNamed = (value) => {
    const key = nameKey(value);
    return key === wanted || (key.startsWith(wanted) && (asked.lang === "zh" || key[wanted.length] === " "));
  };
  return areas.find((place) => [place.name, ...Object.values(place.namedetails || {})].some(isNamed)) || null;
}

function isWeatherQuery(query) {
  const q = simplifyForecastSpan(query).trim();
  if (q.length < 2 || q.length > 200) return false;

  const radar = radarQuery(query);
  if (radar) return Boolean(radar.place || settings.defaultCity);

  const lower = q.toLowerCase().replace(/’/g, "'");
  const isBareTrigger =
    /^(?:!?(?:weather|forecast|sunrise|sunset)(?:\s+(?:today|tomorrow|now|current))?|(?:today|tomorrow|now|current)\s+(?:weather|forecast))\s*[?!.;:]*$/i.test(lower) ||
    lower === "weather" ||
    lower === "forecast" ||
    lower === "погода" ||
    lower === "метео" ||
    lower === "прогноз" ||
    lower === "weather today" ||
    lower === "weather tomorrow" ||
    lower === "sunrise" ||
    lower === "sunset" ||
    lower === "!weather" ||
    lower === "!forecast" ||
    lower === "!погода" ||
    lower === "!метео" ||
    lower === "!прогноз" ||
    lower === "!sunrise" ||
    lower === "!sunset";

  if (isBareTrigger) {
    return Boolean(settings.defaultCity);
  }

  if (BANG_PREFIX_RX.test(q)) return true;

  // A place is resolved later; "near me" and "here" need the default city.
  const placeTarget = (value, edge, strong) => {
    const target = String(value || "").replace(TRAILING_TIME_RX, "").trim();
    if (NEAR_ME_RX.test(target)) return Boolean(settings.defaultCity);
    if (!isWeatherPlaceCandidate(target, edge)) return false;
    return strong || hasKnownLocationSignal(target);
  };

  const question = lower.match(WEATHER_QUESTION_RX);
  if (question) return placeTarget(question[1], "start", true);

  for (const phrase of NATURAL_LANGUAGE_PHRASES) {
    const p = phrase.toLowerCase();
    if (lower === p) return false;
    if (lower.startsWith(p + " ")) {
      return placeTarget(q.slice(phrase.length).trim(), "start", true);
    }
  }

  if (isInformationalQuestion(q)) return false;

  const leading = q.match(LEADING_WEATHER_RX);
  if (leading) {
    return placeTarget(leading[2], "lead", STRONG_WEATHER_RX.test(leading[1]));
  }

  const trailing = q.match(TRAILING_WEATHER_RX);
  if (trailing) {
    let target = trailing[1];
    let strong = STRONG_WEATHER_RX.test(trailing[2]);
    // "New York weather forecast" carries the strong word before the weak one.
    const strongBefore = target.match(new RegExp(`\\s+(?:${STRONG_WEATHER_WORDS})$`, "iu"));
    if (strongBefore) {
      target = target.slice(0, strongBefore.index);
      strong = true;
    }
    return placeTarget(target, "end", strong);
  }

  return false;
}

// The English search for one in another language: "wetter morgen in mailand" is "weather in milan". Searches with an
// English weather word are read as before, but the other words above would take "morgen in mailand" for the place.
function readQuery(query, language) {
  if (!OTHER_LANGUAGE_WORD_RX.test(query) && isWeatherQuery(query)) return null;
  return inOtherLanguages(query, language).find(({ search, place }) => place?.isKnown || isWeatherQuery(search)) || null;
}

// Nobody asks for the weather in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

const slotDef = {
  id: "weather",
  name: "Weather",
  description:
    "Shows weather forecast.",
  isClientExposed: false,
  position: "full-width-above-results",

  settingsSchema: [
    {
      key: "units",
      label: "Temperature units",
      fieldset: "Units",
      type: "select",
      options: ["fahrenheit", "celsius"],
      description: "Unit for temperature display.",
    },
    {
      key: "windUnit",
      label: "Wind speed units",
      fieldset: "Units",
      type: "select",
      options: ["mph", "kmh", "ms", "kn"],
      description:
        "Unit for wind speed. mph = miles/hour, kmh = km/h, ms = m/s, kn = knots.",
    },
    {
      key: "pressureUnit",
      label: "Pressure units",
      fieldset: "Units",
      type: "select",
      options: ["mmHg", "inHg", "hPa", "kPa"],
      description: "Unit for atmospheric pressure.",
    },
    {
      key: "precipUnit",
      label: "Precipitation units",
      fieldset: "Units",
      type: "select",
      options: ["inch", "mm"],
      description: "Unit for precipitation amounts.",
    },
    {
      key: "timeFormat",
      label: "Time format",
      fieldset: "Display",
      type: "select",
      options: ["auto", "24h", "12h"],
      description: "How to display times. 'auto' follows the browser locale.",
    },
    {
      key: "defaultCity",
      label: "Default city",
      fieldset: "Defaults",
      type: "text",
      default: "",
      description: "Used when no location is specified, including 'weather today'. Enter city, state/region, and optionally country—for example, Albany, NY, USA.",
    },
  ],

  async init(ctx) {
    inOtherLanguages = withPlaceNames(await readSearchPhrases(ctx, { words: cityNames }));
    hasPhrases = Boolean(ctx.readFile);
    template = ctx.template;
    if (typeof ctx?.fetch === "function") {
      externalFetch = (...args) => ctx.fetch(...args);
    }
    weatherCache = createExtensionCache(
      ctx,
      "ext:weather-slot:responses",
      FORECAST_CACHE_TTL_MS,
    );
    if (ctx.readFile) {
      localeBanks = Object.fromEntries(await Promise.all(
        ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async lang => {
          try { return [lang, JSON.parse(await ctx.readFile(`locales/${lang}.json`))["plugin-weather-slot"]]; }
          catch { return [lang, {}]; }
        })
      ));
    }
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    if (readQuery(query)) return true;
    // With the phrase files at hand these words are only about the weather in a phrase from them.
    return !(hasPhrases && OTHER_LANGUAGE_WORD_RX.test(query)) && isWeatherQuery(query);
  },

  configure(s) {
    settings.units = _pick(s?.units, ["celsius", "fahrenheit"], "fahrenheit");
    settings.windUnit = _pick(s?.windUnit, ["kmh", "mph", "ms", "kn"], "mph");
    settings.pressureUnit = _pick(
      s?.pressureUnit,
      ["hPa", "kPa", "mmHg", "inHg"],
      "mmHg",
    );
    settings.precipUnit = _pick(s?.precipUnit, ["mm", "inch"], "inch");
    settings.timeFormat = _pick(s?.timeFormat, ["auto", "24h", "12h"], "auto");
    settings.defaultCity = String(s?.defaultCity || "").trim();
  },

  async execute(args, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const asked = readQuery(args, weatherLocale(context));
    const search = asked?.search || args;
    const radar = radarQuery(search);
    const city = asked?.place?.names[0] || (radar ? radar.place : locationFromQuery(search));

    const targetCity = city || settings.defaultCity;

    if (!targetCity) {
      return {
        title: "{{ t:plugin-weather-slot.weather }}",
        html: "<p class=\"command-result\">{{ t:plugin-weather-slot.usage }} <code>!weather</code> &lt;{{ t:plugin-weather-slot.cityPlaceholder }}&gt;</p>",
      };
    }

    try {
      const doFetch =
        typeof context?.fetch === "function"
          ? context.fetch
          : externalFetch;
      let loc = null;
      for (const name of asked?.place ? asked.place.names : [targetCity]) {
        loc = await _findLocation(name, context, doFetch, asked?.place ? asked : null);
        if (loc) break;
      }
      if (!loc) {
        // Only an explicit !weather asks for feedback; a search that merely
        // looked like a place ("under the weather") stays quiet.
        return BANG_PREFIX_RX.test(String(args || "").trim())
          ? { html: "<p class=\"command-result\">{{ t:plugin-weather-slot.cityNotFound }}</p>" }
          : { html: "" };
      }

      const lat = parseFloat(loc.lat);
      const lon = parseFloat(loc.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { html: "" };
      const addr = loc.address || {};
      const cityName =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.county ||
        loc.name ||
        targetCity;
      const regionName = addr.state || addr.region || "";
      const countryName = addr.country || "";
      const _seenLocParts = new Set();
      const displayName = [cityName, regionName, countryName]
        .map((s) => (s == null ? "" : String(s)).trim())
        .filter((s) => {
          if (!s) return false;
          const key = s.toLowerCase();
          if (_seenLocParts.has(key)) return false;
          _seenLocParts.add(key);
          return true;
        })
        .join(", ");

      const tempParam =
        settings.units === "fahrenheit" ? "fahrenheit" : "celsius";
      const tempSign = settings.units === "fahrenheit" ? "°F" : "°C";

      const currentVars = [
        "temperature_2m",
        "apparent_temperature",
        "weather_code",
        "wind_speed_10m",
        "wind_gusts_10m",
        "wind_direction_10m",
        "relative_humidity_2m",
        "surface_pressure",
        "pressure_msl",
        "uv_index",
        "cloud_cover",
        "precipitation",
        "is_day",
        "dew_point_2m",
      ].join(",");

      const hourlyVars = [
        "temperature_2m",
        "apparent_temperature",
        "precipitation_probability",
        "wind_speed_10m",
        "wind_gusts_10m",
        "cloud_cover",
        "visibility",
        "relative_humidity_2m",
        "weather_code",
        "is_day",
      ].join(",");

      const dailyVars = [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "apparent_temperature_max",
        "apparent_temperature_min",
        "sunrise",
        "sunset",
        "uv_index_max",
        "precipitation_sum",
        "precipitation_probability_max",
        "wind_speed_10m_max",
        "wind_gusts_10m_max",
        "wind_direction_10m_dominant",
        "daylight_duration",
        "dew_point_2m_mean",
        "pressure_msl_mean",
        "visibility_mean",
      ].join(",");

      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=${currentVars}` +
        `&hourly=${hourlyVars}` +
        `&daily=${dailyVars}` +
        `&temperature_unit=${tempParam}` +
        `&wind_speed_unit=${settings.windUnit}` +
        `&precipitation_unit=${settings.precipUnit}` +
        `&timezone=auto&forecast_days=7`;

      const radarStation = radar ? _radarStation(doFetch, loc, lat, lon) : null;

      const forecastCacheKey = [
        "forecast",
        lat.toFixed(4),
        lon.toFixed(4),
        settings.units,
        settings.windUnit,
        settings.precipUnit,
      ].join(":");
      let wx = await cacheGet(weatherCache, forecastCacheKey);
      if (!wx) {
        const wxRes = await _fetchWithTimeout(doFetch, url);
        if (!wxRes.ok) return { html: "" };
        wx = await wxRes.json();
        await cacheSet(weatherCache, forecastCacheKey, wx);
      }
      const utcOffsetSeconds = Number.isFinite(wx.utc_offset_seconds)
        ? wx.utc_offset_seconds
        : 0;

      const cur = wx.current || {};
      const daily = wx.daily || {};
      const hourly = wx.hourly || {};

      const pressureHpa = Number.isFinite(cur.pressure_msl)
        ? cur.pressure_msl
        : cur.surface_pressure;
      const pressure = _convertPressure(pressureHpa, settings.pressureUnit);

      const temp = Math.round(cur.temperature_2m);
      const feels = Math.round(cur.apparent_temperature);
      const code = cur.weather_code;
      const desc = `{{ t:plugin-weather-slot.wmo_${code} }}`;
      const iconType = WMO_ICON[code] ?? "cloud";
      const humidity = Math.round(cur.relative_humidity_2m);
      const wind = _fmtSmall(cur.wind_speed_10m);
      const gusts = _fmtSmall(cur.wind_gusts_10m);
      const windDir = _windDir(cur.wind_direction_10m, context);
      const uv = Number.isFinite(cur.uv_index)
        ? Number(cur.uv_index).toFixed(1)
        : "—";
      const uvLevel = _uvLevel(cur.uv_index, context);
      const clouds = Math.round(cur.cloud_cover);
      const dewPoint = Math.round(cur.dew_point_2m);
      const precipNow = _fmtSmall(cur.precipitation);
      const isDay = cur.is_day === 1 || cur.is_day === true;

      const todayIdx = 0;
      const hi0 = Math.round(daily.temperature_2m_max?.[todayIdx]);
      const lo0 = Math.round(daily.temperature_2m_min?.[todayIdx]);
      const precipProbToday = Math.round(
        daily.precipitation_probability_max?.[todayIdx] ?? 0,
      );

      const now = new Date();
      const sunrise = _safeApiDate(daily.sunrise?.[0], utcOffsetSeconds);
      const sunset = _safeApiDate(daily.sunset?.[0], utcOffsetSeconds);
      const sunriseStr = sunrise
        ? _timeFmtAt(sunrise, utcOffsetSeconds, false, context)
        : "—";
      const sunsetStr = sunset ? _timeFmtAt(sunset, utcOffsetSeconds, false, context) : "—";
      const sunriseRelative = _fmtRelativeEvent(sunrise, now, context);
      const sunsetRelative = _fmtRelativeEvent(sunset, now, context);

      let sunPct = 0;
      let sunIsUp = false;
      if (sunrise && sunset) {
        const nowT = now.getTime();
        const riseT = sunrise.getTime();
        const setT = sunset.getTime();
        if (nowT < riseT) {
          sunPct = 0;
        } else if (nowT > setT) {
          sunPct = 100;
        } else {
          sunPct = Math.round(((nowT - riseT) / (setT - riseT)) * 100);
          sunIsUp = true;
        }
      }

      let nowIdx = 0;
      if (Array.isArray(hourly.time)) {
        let smallest = Infinity;
        for (let i = 0; i < hourly.time.length; i++) {
          const ht = _safeApiDate(hourly.time[i], utcOffsetSeconds);
          const diff = ht ? Math.abs(ht - now) : Infinity;
          if (diff < smallest) {
            smallest = diff;
            nowIdx = i;
          }
        }
      }
      // Open-Meteo reports visibility in feet whenever precipitation is in inches.
      const visibility = _fmtVisibility(
        _visibilityMeters(
          hourly.visibility?.[nowIdx],
          wx.hourly_units?.visibility,
        ),
        settings.units,
      );

      const daysData = (daily.time || []).map((tCode, i) => {
        const d = _safeApiDate(`${tCode}T12:00:00`, utcOffsetSeconds) || new Date();
        const weekday = _weekdayAt(d, utcOffsetSeconds);
        const name = i === 0 ? "{{ t:plugin-weather-slot.today }}" : `{{ t:plugin-weather-slot.weekday_short_${weekday} }}`;
        const longName = i === 0 ? "{{ t:plugin-weather-slot.today }}" : `{{ t:plugin-weather-slot.weekday_long_${weekday} }}`;
        const dayDateLabel = _dateFmtAt(d, utcOffsetSeconds, context);
        const hi = Math.round(daily.temperature_2m_max[i]);
        const lo = Math.round(daily.temperature_2m_min[i]);
        const feelsHi = Math.round(daily.apparent_temperature_max?.[i] ?? hi);
        const feelsLo = Math.round(daily.apparent_temperature_min?.[i] ?? lo);
        const dCode = daily.weather_code[i];
        const icon = WMO_ICON[dCode] ?? "cloud";
        const desc2 = `{{ t:plugin-weather-slot.wmo_${dCode} }}`;
        const precipProb = Math.round(
          daily.precipitation_probability_max?.[i] ?? 0,
        );
        const precipSum = _fmtSmall(daily.precipitation_sum?.[i] ?? 0);
        const windMax = _fmtSmall(daily.wind_speed_10m_max?.[i] ?? 0);
        const gustsMax = _fmtSmall(daily.wind_gusts_10m_max?.[i] ?? 0);
        const windDirDom = _windDir(daily.wind_direction_10m_dominant?.[i], context);
        const uvMax = Number.isFinite(daily.uv_index_max?.[i])
          ? Number(daily.uv_index_max[i]).toFixed(1)
          : "—";
        const daylight = _fmtDuration(daily.daylight_duration?.[i], context);
        const dayDewPoint = Number.isFinite(daily.dew_point_2m_mean?.[i])
          ? Math.round(daily.dew_point_2m_mean[i])
          : null;
        const dayPressure = _convertPressure(
          daily.pressure_msl_mean?.[i],
          settings.pressureUnit,
        );
        const dayVisibility = _fmtVisibility(
          _visibilityMeters(
            daily.visibility_mean?.[i],
            wx.daily_units?.visibility_mean,
          ),
          settings.units,
        );

        const sr = _safeApiDate(daily.sunrise?.[i], utcOffsetSeconds);
        const ss = _safeApiDate(daily.sunset?.[i], utcOffsetSeconds);
        const nextSr = _safeApiDate(
          daily.sunrise?.[i + 1],
          utcOffsetSeconds,
        );
        const srStr = sr ? _timeFmtAt(sr, utcOffsetSeconds, false, context) : "—";
        const ssStr = ss ? _timeFmtAt(ss, utcOffsetSeconds, false, context) : "—";
        const srRelative = sr ? _fmtRelativeEvent(sr, now, context) : "—";
        const ssRelative = ss ? _fmtRelativeEvent(ss, now, context) : "—";

        let pct = 50;
        if (sr && ss) {
          const dl = ss - sr;
          const el = i === 0 ? Math.max(0, now - sr) : dl * 0.5;
          pct = Math.min(100, Math.max(0, Math.round((el / dl) * 100)));
        }

        const dayStart = _localDayStart(tCode, utcOffsetSeconds);
        const moon = _moonDayData({
          dayStart,
          lat,
          lon,
          utcOffsetSeconds,
          now,
          sunrise: sr,
          sunset: ss,
          nextSunrise: nextSr,
          dayIndex: i,
          context,
        });

        const start = i * 24;
        const end = start + 24;
        const hourly24 = {
          labels: [],
          temp: [],
          feels: [],
          precipProb: [],
          wind: [],
          gusts: [],
          humidity: [],
        };
        for (let h = start; h < end; h++) {
          const raw = hourly.time?.[h];
          if (!raw) continue;
          const ht = _safeApiDate(raw, utcOffsetSeconds);
          hourly24.labels.push(_timeFmtAt(ht, utcOffsetSeconds, true, context));
          hourly24.temp.push(_safeNum(hourly.temperature_2m?.[h]));
          hourly24.feels.push(_safeNum(hourly.apparent_temperature?.[h]));
          hourly24.precipProb.push(
            _safeNum(hourly.precipitation_probability?.[h]),
          );
          hourly24.wind.push(_safeNum(hourly.wind_speed_10m?.[h]));
          hourly24.gusts.push(_safeNum(hourly.wind_gusts_10m?.[h]));
          hourly24.humidity.push(_safeNum(hourly.relative_humidity_2m?.[h]));
        }

        return {
          name,
          longName,
          dateLabel: dayDateLabel,
          hi,
          lo,
          feelsHi,
          feelsLo,
          icon,
          desc: desc2,
          precipProb,
          precipSum,
          windMax,
          gustsMax,
          windDirDom,
          cloudsMid: _safeNum(hourly.cloud_cover?.[start + 12]),
          dewPoint: dayDewPoint,
          pressure: dayPressure,
          visibility: dayVisibility,
          uvMax,
          daylight,
          sunPct: pct,
          srStr,
          ssStr,
          srRelative,
          ssRelative,
          moon,
          hourly: hourly24,
        };
      });

      const nowLabel = _timeFmtAt(now, utcOffsetSeconds, false, context);
      const dateLabel = _dateFmtAt(now, utcOffsetSeconds, context);
      const moonToday = daysData[0]?.moon || _emptyMoonData(false);

      const payload = {
        tempUnit: tempSign,
        windUnit: WIND_LABEL[settings.windUnit] || "km/h",
        pressureUnit: PRESSURE_LABEL[settings.pressureUnit] || "hPa",
        precipUnit: PRECIP_LABEL[settings.precipUnit] || "mm",
        current: {
          temp,
          feels,
          desc,
          iconType,
          humidity,
          wind,
          gusts,
          windDir,
          pressure,
          uv,
          uvLevel,
          clouds,
          dewPoint,
          precipNow,
          visibility,
          isDay,
          nowLabel,
          dateLabel,
          hi: hi0,
          lo: lo0,
          precipProb: precipProbToday,
        },
        sun: {
          sunrise: sunriseStr,
          sunset: sunsetStr,
          sunriseRelative,
          sunsetRelative,
          pct: sunPct,
          isUp: sunIsUp,
        },
        moon: moonToday,
        location: displayName,
        days: daysData,
      };

      const payloadJson = _escAttr(JSON.stringify(payload));

      // The short version's next hours: now, then one every two hours.
      const shortHours = [];
      for (let h = nowIdx; shortHours.length < 6 && hourly.time?.[h]; h += 2) {
        const at = _safeApiDate(hourly.time[h], utcOffsetSeconds);
        const degrees = Number(hourly.temperature_2m?.[h]);
        if (!at || !Number.isFinite(degrees)) break;
        const icon = WMO_ICON[hourly.weather_code?.[h]] ?? iconType;
        const night = (hourly.is_day?.[h] ?? Number(isDay)) === 0;
        shortHours.push(
          `<div class="weather-short-hour"><span>${_esc(_timeFmtAt(at, utcOffsetSeconds, true, context))}</span>` +
            `<i data-weather-small-icon="${night && icon === "sun" ? "moon" : icon}"></i>` +
            `<strong>${Math.round(degrees)}°</strong></div>`,
        );
      }

      const radarHtml = radar
        ? _radarHtml(await radarStation, loc, lat, lon, context?.signProxyUrl)
        : "";

      const html = template
        .replaceAll("{{radar}}", radarHtml)
        .replaceAll("{{location}}", _esc(displayName))
        .replaceAll("{{short_location}}", _esc(displayName.split(", ").slice(0, 2).join(", ")))
        .replaceAll("{{short_icon}}", iconType === "sun" && !isDay ? "moon" : iconType)
        .replaceAll("{{short_hours}}", shortHours.join(""))
        .replaceAll("{{date_label}}", _esc(dateLabel))
        .replaceAll("{{now_label}}", _esc(nowLabel))
        .replaceAll("{{temp}}", String(temp))
        .replaceAll("{{temp_unit}}", tempSign)
        .replaceAll("{{desc}}", _esc(desc))
        .replaceAll("{{feels}}", `${feels}${tempSign}`)
        .replaceAll("{{hi}}", String(hi0))
        .replaceAll("{{lo}}", String(lo0))
        .replaceAll("{{precip_prob}}", String(precipProbToday))
        .replaceAll(
          "{{wind}}",
          `${wind} ${WIND_LABEL[settings.windUnit]} ${windDir}`.trim(),
        )
        .replaceAll("{{gusts}}", `${gusts} ${WIND_LABEL[settings.windUnit]}`)
        .replaceAll("{{humidity}}", String(humidity))
        .replaceAll(
          "{{pressure}}",
          `${pressure} ${PRESSURE_LABEL[settings.pressureUnit]}`,
        )
        .replaceAll("{{uv}}", String(uv))
        .replaceAll("{{uv_level}}", _esc(uvLevel))
        .replaceAll("{{clouds}}", String(clouds))
        .replaceAll("{{dew_point}}", `${dewPoint}${tempSign}`)
        .replaceAll("{{visibility}}", _esc(visibility))
        .replaceAll(
          "{{precip_now}}",
          `${precipNow} ${PRECIP_LABEL[settings.precipUnit]}`,
        )
        .replaceAll("{{daylight}}", _esc(daysData[0]?.daylight || "—"))
        .replaceAll("{{sunrise}}", _esc(sunriseStr))
        .replaceAll("{{sunset}}", _esc(sunsetStr))
        .replaceAll("{{sunrise_relative}}", _esc(sunriseRelative))
        .replaceAll("{{sunset_relative}}", _esc(sunsetRelative))
        .replaceAll("{{sun_pct}}", String(sunPct))
        .replaceAll("{{moon_phase}}", _esc(moonToday.phaseLabel))
        .replaceAll("{{moon_illum}}", _esc(moonToday.illuminationLabel))
        .replaceAll("{{moonrise}}", _esc(moonToday.riseStr))
        .replaceAll("{{moonset}}", _esc(moonToday.setStr))
        .replaceAll("{{moonrise_relative}}", _esc(moonToday.riseRelative))
        .replaceAll("{{moonset_relative}}", _esc(moonToday.setRelative))
        .replaceAll("{{moon_apex}}", _esc(moonToday.apexStr))
        .replaceAll("{{moon_pct}}", String(moonToday.nowPct))
        .replaceAll("{{icon_type}}", iconType)
        .replaceAll("{{is_day}}", isDay ? "1" : "0")
        .replaceAll("{{payload}}", payloadJson);

      return { html };
    } catch {
      return { html: "" };
    }
  },
};

// Bangs never reach slots, so `!weather <city>` needs a command; it renders the
// slot's card. The slot keeps the settings schema (and the values users already
// saved) and this command shares its module state. No naturalLanguagePhrases: they
// would add a Natural language toggle, and the slot already matches "weather in tokyo".
const command = {
  name: "Weather",
  description: "Shows weather forecast. Usage: `!weather <city>`",
  isClientExposed: false,
  trigger: "weather",
  aliases: ["forecast", "météo", "meteo", "wetter", "погода", "метео"],

  init: (ctx) => slotDef.init(ctx),

  async execute(args, context) {
    // The bang is put back so an unknown city answers "not found" instead
    // of staying silent like a search that only looked like a place.
    const result = await slotDef.execute(`!weather ${args || ""}`, context);
    return { ...result, title: "" };
  },
};

// The card and its command share one row in Settings, on degoog versions that can do that.
// The id is the one degoog gives the card anyway, so saved settings stay where they are.
const installedAs = decodeURIComponent(new URL("..", import.meta.url).pathname).split("/").filter(Boolean).pop().toLowerCase();

export const plugin = {
  id: installedAs.endsWith("-slot") ? installedAs : `${installedAs}-slot`,
  name: slotDef.name,
  description: slotDef.description,
};

export const slot = slotDef;
export const slotPlugin = slotDef;
export default command;

function _pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

// The limit runs until the answer has been read, not only until it starts.
async function _fetchWithTimeout(fetcher, url, init = {}) {
  const failed = (why) => console.warn(`[weather-slot] ${new URL(url).hostname} did not answer: ${why}`);
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response && !response.ok) failed(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${FETCH_TIMEOUT_MS / 1000} s` : error?.message || error);
    throw error;
  }
}

async function _findLocation(name, context, doFetch, asked) {
  const isGuess = asked && !asked.place.isKnown;
  const wanted = asked && !isGuess ? clearName(name) : name;
  const geoCacheKey = `geo:${weatherLocale(context).toLowerCase()}:${isGuess ? "named:" : ""}${wanted.toLowerCase()}`;
  const geoOptions = {
    headers: {
      "User-Agent": "degoog-weather-slot/1.1",
      "Accept-Language": weatherLocale(context),
    },
  };
  let geoData = await cacheGet(weatherCache, geoCacheKey);
  if (!geoData) {
    const geoRes = await _fetchWithTimeout(doFetch, geocodeUrl(wanted, isGuess ? "&namedetails=1" : ""), geoOptions);
    if (!geoRes.ok) throw new Error(`Geocoder answered ${geoRes.status}`);
    geoData = await geoRes.json();
    if (Array.isArray(geoData) && geoData.length) {
      await cacheSet(weatherCache, geoCacheKey, geoData, 24 * 60 * 60 * 1000);
    }
  }
  if (!geoData?.length) return null;
  const [known = ""] = asked ? [name] : findPlace(name, "en").names;
  if (asked?.place.isKnown || (!asked && placeLabel(known, "en"))) return pickKnownLocation(geoData, known, context);
  if (asked) return pickNamedLocation(geoData, name, asked);

  const loc = geoData.find((r) => SETTLEMENT_TYPES.includes(r.addresstype)) || geoData[0];
  if (!["amenity", "shop", "tourism", "leisure", "office", "craft", "club", "road"].includes(loc.addresstype)) return loc;

  // A venue named after a town ("Paris, Texas" is a bar in Budapest) can
  // outrank the town itself, so look for a settlement before accepting it.
  const townKey = `${geoCacheKey}:settlement`;
  let towns = await cacheGet(weatherCache, townKey);
  if (!towns) {
    const townRes = await _fetchWithTimeout(doFetch, geocodeUrl(wanted, "&featureType=settlement"), geoOptions);
    towns = townRes.ok ? await townRes.json() : [];
    if (townRes.ok) await cacheSet(weatherCache, townKey, towns, 24 * 60 * 60 * 1000);
  }
  return Array.isArray(towns) && towns.length ? towns[0] : loc;
}

// The US weather service draws a finished map for each of its radars: public
// domain, no key, and one address answers which radar covers a point. No other
// country's radar comes ready-made like that, so elsewhere the card only links.
async function _radarStation(fetcher, loc, lat, lon) {
  if (!["us", "pr", "gu", "vi"].includes(loc.address?.country_code)) return "";
  if (loc.addresstype === "country") return "CONUS";
  const key = `radar:${lat.toFixed(2)}:${lon.toFixed(2)}`;
  try {
    let station = await cacheGet(weatherCache, key);
    if (!station) {
      const res = await _fetchWithTimeout(
        fetcher,
        `https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`,
        { headers: { "User-Agent": "degoog-weather-slot/1.1" } },
      );
      station = res.ok ? (await res.json()).properties?.radarStation : "";
      if (!/^[A-Z]{4}$/.test(station)) return "";
      await cacheSet(weatherCache, key, station, 24 * 60 * 60 * 1000);
    }
    return station;
  } catch {
    return "";
  }
}

function _radarHtml(station, loc, lat, lon, signProxyUrl) {
  const href = station
    ? `https://radar.weather.gov/${station === "CONUS" ? "region/conus" : `station/${station}`}/standard`
    : `https://www.windy.com/-Weather-radar-radar?radar,${lat.toFixed(3)},${lon.toFixed(3)},${loc.addresstype === "country" ? 5 : 8}`;
  // The image proxy lets browsers keep a picture for a day, so its address
  // changes every five minutes.
  const picture = (frame) =>
    _escAttr(
      signProxyUrl(
        `https://radar.weather.gov/ridge/standard/${station}_${frame}.gif?t=${Math.floor(Date.now() / 300_000)}`,
      ),
    );
  const map = station && typeof signProxyUrl === "function"
    ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${picture("0")}">` +
      `<img src="${picture("loop")}" width="600" height="${station === "CONUS" ? 392 : 550}" alt="{{ t:plugin-weather-slot.radar }}"></picture>`
    : "";
  return (
    `<a class="weather-radar" href="${_escAttr(href)}" target="_blank" rel="noopener">` +
    `${map}<span>{{ t:plugin-weather-slot.openRadar }}</span></a><div data-compact-row></div>`
  );
}

function _convertPressure(hpa, unit) {
  if (!Number.isFinite(hpa)) return "—";
  switch (unit) {
    case "kPa":
      return (hpa / 10).toFixed(1);
    case "mmHg":
      return (hpa * 0.750062).toFixed(1);
    case "inHg":
      return (hpa * 0.02953).toFixed(2);
    default:
      return Math.round(hpa).toString();
  }
}

function _visibilityMeters(value, unit) {
  if (!Number.isFinite(value)) return NaN;
  const fallback = settings.precipUnit === "inch" ? "ft" : "m";
  switch (String(unit || fallback).toLowerCase()) {
    case "ft":
      return value * 0.3048;
    case "km":
      return value * 1000;
    case "mi":
      return value * 1609.344;
    default:
      return value;
  }
}

function _fmtVisibility(meters, units) {
  if (!Number.isFinite(meters)) return "—";
  if (units === "fahrenheit") {
    const mi = meters / 1609.344;
    if (mi >= 10) return `${Math.round(mi)} mi`;
    return `${mi.toFixed(1)} mi`;
  }
  const km = meters / 1000;
  if (km >= 10) return `${Math.round(km)} km`;
  return `${km.toFixed(1)} km`;
}

function _fmtDuration(seconds, context = null) {
  if (!Number.isFinite(seconds)) return "—";
  const totalMinutes = Math.round(seconds / 60);
  const locale = weatherLocale(context);
  const unit = (value, name) => new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "short" }).format(value);
  return `${unit(Math.floor(totalMinutes / 60), "hour")} ${unit(totalMinutes % 60, "minute")}`;
}

function _fmtRelativeEvent(date, now = new Date(), context = null) {
  if (!date || !(date instanceof Date) || !Number.isFinite(date.getTime())) {
    return "—";
  }
  const diffMs = date.getTime() - now.getTime();
  const absMinutes = Math.max(1, Math.ceil(Math.abs(diffMs) / 60000));
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  const locale = weatherLocale(context);
  const unit = (value, name) => new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "short" }).format(value);
  const label = [hours ? unit(hours, "hour") : "", unit(minutes, "minute")].filter(Boolean).join(" ");
  const bank = localeBanks[locale.split("-")[0]] || localeBanks.en;
  const pattern = bank?.[diffMs >= 0 ? "inTime" : "agoTime"];
  if (pattern) return pattern.replace("{time}", label);
  return new Intl.RelativeTimeFormat(locale).format((diffMs >= 0 ? 1 : -1) * absMinutes, "minute");
}

function _fmtSmall(n) {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) >= 100) return String(Math.round(n));
  if (Math.abs(n) >= 10) return n.toFixed(0);
  return n.toFixed(1);
}

function _safeNum(n) {
  return Number.isFinite(n) ? n : 0;
}

function _safeDate(s) {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function _safeApiDate(s, utcOffsetSeconds = 0) {
  if (!s || typeof s !== "string") return null;
  const m = s.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (!m) return _safeDate(s);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const h = Number(m[4] || 0);
  const min = Number(m[5] || 0);
  const sec = Number(m[6] || 0);
  const ms = Date.UTC(y, mo, d, h, min, sec) - utcOffsetSeconds * 1000;
  const out = new Date(ms);
  return isNaN(out.getTime()) ? null : out;
}

function _localDayStart(dateString, utcOffsetSeconds = 0) {
  return _safeApiDate(`${dateString}T00:00:00`, utcOffsetSeconds) || new Date();
}



function _timeFmtAt(d, utcOffsetSeconds = null, shortHour = false, context = null) {
  if (!d) return "—";
  const opts = shortHour
    ? { hour: "numeric" }
    : { hour: "numeric", minute: "2-digit" };
  if (Number.isFinite(utcOffsetSeconds)) opts.timeZone = "UTC";

  if (settings.timeFormat === "24h") {
    opts.hour12 = false;
    if (shortHour) {
      opts.hour = "2-digit";
      opts.minute = "2-digit";
    }
  } else if (settings.timeFormat === "12h") {
    opts.hour12 = true;
  }

  try {
    const displayDate = Number.isFinite(utcOffsetSeconds)
      ? new Date(d.getTime() + utcOffsetSeconds * 1000)
      : d;
    const locale = weatherLocale(context);
    // 12-hour clocks read "6:53 AM"; 24-hour clocks keep "06:53".
    if (!shortHour && !new Intl.DateTimeFormat(locale, opts).resolvedOptions().hour12) {
      opts.hour = "2-digit";
    }
    return displayDate.toLocaleTimeString(locale, opts);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function _dateFmtAt(d, utcOffsetSeconds = null, context = null) {
  const opts = { weekday: "long", month: "long", day: "numeric" };
  if (Number.isFinite(utcOffsetSeconds)) opts.timeZone = "UTC";
  const displayDate = Number.isFinite(utcOffsetSeconds)
    ? new Date(d.getTime() + utcOffsetSeconds * 1000)
    : d;
  try {
    return displayDate.toLocaleDateString(weatherLocale(context), opts);
  } catch {
    return displayDate.toISOString().slice(0, 10);
  }
}

function _weekdayAt(d, utcOffsetSeconds = 0) {
  const shifted = new Date(d.getTime() + utcOffsetSeconds * 1000);
  return shifted.getUTCDay();
}

function _windDir(deg) {
  if (!Number.isFinite(deg)) return "";
  const index = Math.round(deg / 45) % 8;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return `{{ t:plugin-weather-slot.dir_${dirs[index]} }}`;
}

function _uvLevel(uv) {
  if (!Number.isFinite(uv)) return "—";
  if (uv < 3) return "{{ t:plugin-weather-slot.uvLow }}";
  if (uv < 6) return "{{ t:plugin-weather-slot.uvModerate }}";
  if (uv < 8) return "{{ t:plugin-weather-slot.uvHigh }}";
  if (uv < 11) return "{{ t:plugin-weather-slot.uvVeryHigh }}";
  return "{{ t:plugin-weather-slot.uvExtreme }}";
}

const ASTRO_RAD = Math.PI / 180;
const ASTRO_DAY_MS = 86400000;
const ASTRO_J1970 = 2440588;
const ASTRO_J2000 = 2451545;
const ASTRO_E = ASTRO_RAD * 23.4397;
const ASTRO_HOUR_MS = 3600000;

function _toJulian(date) {
  return date.valueOf() / ASTRO_DAY_MS - 0.5 + ASTRO_J1970;
}

function _toDays(date) {
  return _toJulian(date) - ASTRO_J2000;
}

function _rightAscension(l, b) {
  return Math.atan2(
    Math.sin(l) * Math.cos(ASTRO_E) - Math.tan(b) * Math.sin(ASTRO_E),
    Math.cos(l),
  );
}

function _declination(l, b) {
  return Math.asin(
    Math.sin(b) * Math.cos(ASTRO_E) +
      Math.cos(b) * Math.sin(ASTRO_E) * Math.sin(l),
  );
}

function _azimuth(H, phi, dec) {
  return Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi),
  );
}

function _altitude(H, phi, dec) {
  return Math.asin(
    Math.sin(phi) * Math.sin(dec) +
      Math.cos(phi) * Math.cos(dec) * Math.cos(H),
  );
}

function _siderealTime(d, lw) {
  return ASTRO_RAD * (280.16 + 360.9856235 * d) - lw;
}

function _astroRefraction(h) {
  if (h < 0) h = 0;
  return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
}

function _solarMeanAnomaly(d) {
  return ASTRO_RAD * (357.5291 + 0.98560028 * d);
}

function _eclipticLongitude(M) {
  const C =
    ASTRO_RAD *
    (1.9148 * Math.sin(M) +
      0.02 * Math.sin(2 * M) +
      0.0003 * Math.sin(3 * M));
  const P = ASTRO_RAD * 102.9372;
  return M + C + P + Math.PI;
}

function _sunCoords(d) {
  const M = _solarMeanAnomaly(d);
  const L = _eclipticLongitude(M);
  return {
    dec: _declination(L, 0),
    ra: _rightAscension(L, 0),
  };
}

function _moonCoords(d) {
  const L = ASTRO_RAD * (218.316 + 13.176396 * d);
  const M = ASTRO_RAD * (134.963 + 13.064993 * d);
  const F = ASTRO_RAD * (93.272 + 13.22935 * d);
  const l = L + ASTRO_RAD * 6.289 * Math.sin(M);
  const b = ASTRO_RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  return {
    ra: _rightAscension(l, b),
    dec: _declination(l, b),
    dist,
  };
}

function _moonPosition(date, lat, lon) {
  const lw = ASTRO_RAD * -lon;
  const phi = ASTRO_RAD * lat;
  const d = _toDays(date);
  const c = _moonCoords(d);
  const H = _siderealTime(d, lw) - c.ra;
  let h = _altitude(H, phi, c.dec);
  h += _astroRefraction(h);
  return {
    altitude: h,
    azimuth: _azimuth(H, phi, c.dec),
    distance: c.dist,
  };
}

function _moonIllumination(date) {
  const d = _toDays(date);
  const s = _sunCoords(d);
  const m = _moonCoords(d);
  const sdist = 149598000;
  const phi = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) +
      Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra),
  );
  const inc = Math.atan2(
    sdist * Math.sin(phi),
    m.dist - sdist * Math.cos(phi),
  );
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) -
      Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
  );
  return {
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI,
  };
}

function _moonTimes(dayStart, lat, lon) {
  const hc = 0.133 * ASTRO_RAD;
  let h0 = _moonPosition(dayStart, lat, lon).altitude - hc;
  let rise = null;
  let set = null;
  let ye = 0;

  for (let i = 1; i <= 24; i += 2) {
    const h1 =
      _moonPosition(new Date(dayStart.getTime() + i * ASTRO_HOUR_MS), lat, lon)
        .altitude - hc;
    const h2 =
      _moonPosition(
        new Date(dayStart.getTime() + (i + 1) * ASTRO_HOUR_MS),
        lat,
        lon,
      ).altitude - hc;
    const a = (h0 + h2) / 2 - h1;
    const b = (h2 - h0) / 2;
    if (!Number.isFinite(a) || Math.abs(a) < 1e-12) {
      h0 = h2;
      continue;
    }
    const xe = -b / (2 * a);
    ye = (a * xe + b) * xe + h1;
    const d = b * b - 4 * a * h1;
    let roots = 0;
    let x1 = 0;
    let x2 = 0;

    if (d >= 0) {
      const dx = Math.sqrt(d) / (Math.abs(a) * 2);
      x1 = xe - dx;
      x2 = xe + dx;
      if (Math.abs(x1) <= 1) roots++;
      if (Math.abs(x2) <= 1) roots++;
      if (x1 < -1) x1 = x2;
    }

    if (roots === 1) {
      if (h0 < 0) {
        rise = new Date(dayStart.getTime() + (i + x1) * ASTRO_HOUR_MS);
      } else {
        set = new Date(dayStart.getTime() + (i + x1) * ASTRO_HOUR_MS);
      }
    } else if (roots === 2) {
      rise = new Date(
        dayStart.getTime() + (i + (ye < 0 ? x2 : x1)) * ASTRO_HOUR_MS,
      );
      set = new Date(
        dayStart.getTime() + (i + (ye < 0 ? x1 : x2)) * ASTRO_HOUR_MS,
      );
    }

    if (rise && set) break;
    h0 = h2;
  }

  const out = { rise, set };
  if (!rise && !set) {
    if (ye > 0) out.alwaysUp = true;
    else out.alwaysDown = true;
  }
  return out;
}

function _moonApex(start, end, lat, lon) {
  if (!start || !end || end <= start) return null;
  const span = end - start;
  const steps = Math.max(12, Math.min(72, Math.ceil(span / (30 * 60000))));
  let best = start;
  let bestAlt = -Infinity;

  for (let i = 0; i <= steps; i++) {
    const d = new Date(start.getTime() + (span * i) / steps);
    const alt = _moonPosition(d, lat, lon).altitude;
    if (alt > bestAlt) {
      bestAlt = alt;
      best = d;
    }
  }

  let lo = new Date(Math.max(start.getTime(), best.getTime() - ASTRO_HOUR_MS));
  let hi = new Date(Math.min(end.getTime(), best.getTime() + ASTRO_HOUR_MS));
  for (let i = 0; i < 18; i++) {
    const m1 = new Date(lo.getTime() + (hi - lo) / 3);
    const m2 = new Date(hi.getTime() - (hi - lo) / 3);
    if (_moonPosition(m1, lat, lon).altitude < _moonPosition(m2, lat, lon).altitude) {
      lo = m1;
    } else {
      hi = m2;
    }
  }

  const time = new Date((lo.getTime() + hi.getTime()) / 2);
  return {
    time,
    altitude: _moonPosition(time, lat, lon).altitude,
  };
}

function _moonPhaseLabel(phase) {
  if (!Number.isFinite(phase)) return "{{ t:plugin-weather-slot.moon }}";
  if (phase < 0.03 || phase >= 0.97) return "{{ t:plugin-weather-slot.moonNew }}";
  if (phase < 0.22) return "{{ t:plugin-weather-slot.moonWaxingCrescent }}";
  if (phase < 0.28) return "{{ t:plugin-weather-slot.moonFirstQuarter }}";
  if (phase < 0.47) return "{{ t:plugin-weather-slot.moonWaxingGibbous }}";
  if (phase < 0.53) return "{{ t:plugin-weather-slot.moonFull }}";
  if (phase < 0.72) return "{{ t:plugin-weather-slot.moonWaningGibbous }}";
  if (phase < 0.78) return "{{ t:plugin-weather-slot.moonLastQuarter }}";
  return "{{ t:plugin-weather-slot.moonWaningCrescent }}";
}

function _emptyMoonData(show) {
  return {
    show: Boolean(show),
    phaseLabel: "{{ t:plugin-weather-slot.moon }}",
    illuminationLabel: "—",
    riseStr: "—",
    riseRelative: "—",
    setStr: "—",
    setRelative: "—",
    apexStr: "—",
    apexPct: 50,
    nowPct: 0,
    isUp: false,
  };
}

function _pickMoonEvent(events, type, start, end, preferAfter = null) {
  const candidates = events
    .filter((e) => e.type === type && e.time >= start && e.time <= end)
    .sort((a, b) => a.time - b.time);
  if (!candidates.length) return null;
  if (preferAfter) {
    return candidates.find((e) => e.time >= preferAfter) || candidates[0];
  }
  return candidates[0];
}

/** Build rise→set transit windows from collected events. */
function _moonTransits(events) {
  const rises = events
    .filter((e) => e.type === "rise")
    .sort((a, b) => a.time - b.time);
  const sets = events
    .filter((e) => e.type === "set")
    .sort((a, b) => a.time - b.time);
  const transits = [];
  for (const rise of rises) {
    const set = sets.find((s) => s.time.getTime() > rise.time.getTime());
    if (set) transits.push({ rise, set });
  }
  return transits;
}

/** Pick the moonrise/moonset pair bracketing now, or the next upcoming transit. */
function _pickMoonTransit(now, events) {
  const transits = _moonTransits(events);
  if (!transits.length) return { rise: null, set: null };

  const nowT = now.getTime();
  const current = transits.find((t) => {
    const riseT = t.rise.time.getTime();
    const setT = t.set.time.getTime();
    return nowT >= riseT && nowT < setT;
  });
  if (current) return current;

  const upcoming = transits.find((t) => t.rise.time.getTime() > nowT);
  if (upcoming) return upcoming;

  return transits[transits.length - 1];
}

function _moonTrackNow(now, rise, set) {
  if (!rise?.time || !set?.time) {
    return { nowPct: 0, isUp: false };
  }

  const riseT = rise.time.getTime();
  const setT = set.time.getTime();
  const nowT = now.getTime();
  const inTransit = nowT >= riseT && nowT < setT;
  let nowPct = 0;

  if (setT > riseT) {
    if (nowT <= riseT) nowPct = 0;
    else if (nowT >= setT) nowPct = 100;
    else nowPct = Math.round(((nowT - riseT) / (setT - riseT)) * 100);
  } else if (nowT > setT && nowT < riseT) {
    nowPct = 0;
  } else if (nowT >= riseT) {
    const end = setT + ASTRO_DAY_MS;
    nowPct = Math.round(((nowT - riseT) / (end - riseT)) * 100);
  } else {
    const start = riseT - ASTRO_DAY_MS;
    nowPct = Math.round(((nowT - start) / (setT - start)) * 100);
  }

  return {
    nowPct: Math.max(0, Math.min(100, nowPct)),
    isUp: inTransit,
  };
}

function _moonDayData({
  dayStart,
  lat,
  lon,
  utcOffsetSeconds,
  now,
  sunrise,
  sunset,
  nextSunrise,
  dayIndex,
  context,
}) {
  if (!dayStart || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return _emptyMoonData(false);
  }

  const prevStart = new Date(dayStart.getTime() - ASTRO_DAY_MS);
  const nextStart = new Date(dayStart.getTime() + ASTRO_DAY_MS);
  const nextNextStart = new Date(dayStart.getTime() + 2 * ASTRO_DAY_MS);
  const ranges = [prevStart, dayStart, nextStart, nextNextStart].map((start) =>
    _moonTimes(start, lat, lon),
  );
  const events = [];
  ranges.forEach((times) => {
    if (times.rise) events.push({ type: "rise", time: times.rise });
    if (times.set) events.push({ type: "set", time: times.set });
  });

  const localDayEnd = new Date(dayStart.getTime() + ASTRO_DAY_MS);
  const nightStart =
    dayIndex === 0 && sunrise && now < sunrise
      ? dayStart
      : sunset || dayStart;
  const nightEnd =
    dayIndex === 0 && sunrise && now < sunrise
      ? sunrise
      : nextSunrise || new Date(localDayEnd.getTime() + 6 * ASTRO_HOUR_MS);
  const refNow =
    dayIndex === 0 ? now : new Date(dayStart.getTime() + 12 * ASTRO_HOUR_MS);

  let rise;
  let set;
  if (dayIndex === 0) {
    ({ rise, set } = _pickMoonTransit(refNow, events));
  } else {
    const dayEnd = new Date(dayStart.getTime() + ASTRO_DAY_MS);
    rise = _pickMoonEvent(events, "rise", dayStart, dayEnd, dayStart);
    set = rise
      ? events
          .filter(
            (e) =>
              e.type === "set" &&
              e.time > rise.time &&
              e.time <= new Date(dayEnd.getTime() + ASTRO_DAY_MS),
          )
          .sort((a, b) => a.time - b.time)[0] || null
      : _pickMoonEvent(events, "set", dayStart, dayEnd, dayStart);
  }

  const illum = _moonIllumination(
    new Date(dayStart.getTime() + 12 * ASTRO_HOUR_MS),
  );
  const apex = _moonApex(nightStart, nightEnd, lat, lon);
  const track = _moonTrackNow(refNow, rise, set);

  let apexPct = 50;
  if (rise?.time && set?.time && apex?.time && set.time > rise.time) {
    apexPct = Math.round(((apex.time - rise.time) / (set.time - rise.time)) * 100);
  } else if (apex?.time && nightEnd > nightStart) {
    apexPct = Math.round(((apex.time - nightStart) / (nightEnd - nightStart)) * 100);
  }
  apexPct = Math.max(0, Math.min(100, apexPct));

  return {
    show: true,
    phaseLabel: _moonPhaseLabel(illum.phase),
    illuminationLabel: `${Math.round(illum.fraction * 100)}% {{ t:plugin-weather-slot.illuminated }}`,
    riseStr: rise?.time ? _timeFmtAt(rise.time, utcOffsetSeconds, false, context) : "—",
    riseRelative: rise?.time ? _fmtRelativeEvent(rise.time, now, context) : "—",
    setStr: set?.time ? _timeFmtAt(set.time, utcOffsetSeconds, false, context) : "—",
    setRelative: set?.time ? _fmtRelativeEvent(set.time, now, context) : "—",
    apexStr: apex?.time ? _timeFmtAt(apex.time, utcOffsetSeconds, false, context) : "—",
    apexPct,
    nowPct: track.nowPct,
    isUp: track.isUp,
  };
}

function _esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _escAttr(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
