import { isCountry, isKnownPlace } from "./known-places.ts";
import { cityNames, withPlaceNames } from "./place-names.ts";
import { isInformationalQuestion } from "./query-guards.ts";
import { readSearchPhrases } from "./search-phrases.ts";
import { settings } from "./settings.ts";

let inOtherLanguages = () => [];
let hasPhrases = false;

export async function loadPhrases(ctx) {
  inOtherLanguages = withPlaceNames(await readSearchPhrases(ctx, { words: cityNames }));
  hasPhrases = Boolean(ctx.readFile);
}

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

export function asksForWeather(query) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return false;
  if (readQuery(query)) return true;
  // With the phrase files at hand these words are only about the weather in a phrase from them.
  return !(hasPhrases && OTHER_LANGUAGE_WORD_RX.test(query)) && isWeatherQuery(query);
}

export const isBang = (query) => BANG_PREFIX_RX.test(String(query || "").trim());

/** The names a search may mean its place by, the best one first. None without a place and a default city. */
export function readSearch(query, language) {
  const asked = readQuery(query, language);
  const search = asked?.search || query;
  const radar = radarQuery(search);
  const wantsRadar = Boolean(radar);
  if (asked?.place) return { names: asked.place.names, asked, wantsRadar };
  const city = (radar ? radar.place : locationFromQuery(search)) || settings.defaultCity;
  return { names: city ? [city] : [], asked: null, wantsRadar };
}
