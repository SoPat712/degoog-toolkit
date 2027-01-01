import { readSearchPhrases } from "./search-phrases.ts";

// Decides whether a search may want headlines. The browser fetches them, so the block never holds back results.

let searchTypes = null;
let readings = () => [];
let typesCache = { at: 0, types: null };
const settings = { freshHours: 48, triggerMode: "auto" };
export const FRESH_HOURS = ["12", "24", "48", "72"];
const TYPES_TTL_MS = 60_000;
const BANG_RX = /(?:^|\s)![^\s!]/;

const URLISH_RX =
  /:\/\/|^www\.|@|\b[\w-]+\.(?:ai|app|co|com|dev|edu|gov|info|io|me|net|org|tv|uk|xyz)\b/i;
const CODE_OR_MATH_RX = /[=<>{}[\]\\|^`~;]|\d\s*[-+*/×÷^%]\s*\d|#[0-9a-f]{3,8}\b/i;
const NUMBER_RX = /^[$€£¥]?\d[\d.,]*[$€£¥%]?$/;
const YEAR_RX = /^(?:19|20)\d\d$/;
// "usd to eur", "all to try": currency and unit pairs belong to converters.
const CODE_PAIR_RX = /^[a-z]{3} (?:to|in|into) [a-z]{3}$/i;

// Explicit news wording. These queries skip the fresh-share check.
const NEWS_INTENT_RX =
  /\b(?:news|headlines?|breaking|latest|live updates?|press releases?)\b|^(?:what happened (?:to|with|in|at)|who won)\b/i;

// The same words with another purpose: the text, meaning or translation of something called news, jobs in it, and
// getting rid of it on a phone or in a browser.
const NEWS = "(?:news|headlines?|breaking|latest|press releases?|live updates?)";
const FILM_OR_BOOK = "(?:movies?|films?|series|tv show|books?|novels?|songs?|albums?|soundtrack|trailer|cast|episodes?|sitcom|documentary)";

const OTHER_PURPOSE_RX = new RegExp([
  "^(?:how (?:to|do|can|does)\\b|how much (?:do|does)\\b|who (?:wrote|sings|sang|sung|directed|plays|played|starred)\\b|(?:lyrics|cast|plot|meaning|definition|synonyms?|translation|translate|define)\\b)",
  "\\b(?:lyrics?|chords|karaoke|sheet music|synopsis|ending explained|short stor(?:y|ies)|meaning|definition|synonyms?|antonyms?|translat(?:e|ion)|etymology|pronunciation|spelling|salary|salaries|internships?|careers?|vacanc(?:y|ies)|templates?|examples?|pdf|word for news|(?:movie|film|book|novel|story|series) (?:plot|summary|review))\\b",
  `\\b${NEWS}(?: \\S+){0,3} (?:jobs?|plot|summary|imdb|goodreads|netflix)$`,
  // "good news movie", but not "dune movie news" or "latest news on the dune movie".
  `\\b(?<!latest )(?:news|headlines)(?! (?:about|on|from|for|regarding|today)\\b)(?: \\S+){0,6}(?<! new) ${FILM_OR_BOOK}(?: (?:19|20)\\d\\d| online| netflix| review)*$`,
  `\\blatest (?!news|headlines)(?:\\S+ ){0,3}${FILM_OR_BOOK}$`,
  `^what happened (?:to|with|in|at) .*(?:${FILM_OR_BOOK}|season \\d+)\\b`,
  `^what (?:does|do) .*${NEWS}.* mean$`,
  `\\b${FILM_OR_BOOK} (?:called|named|titled)\\b`,
  "\\b(?:turn(?:ing)? (?:off|on)|switch(?:ing)? off|disabl(?:e|ing)|remov(?:e|ing)|hid(?:e|ing)|get(?:ting)? rid of|uninstall|unsubscribe(?: from)?|delete|deactivate|mute|stop|block)(?: (?:the|my|all|google|apple|microsoft|msn|bing|edge|yahoo|samsung|fox|cnn|bbc|facebook))* (?:news|breaking|headlines)\\b",
  "\\bnews\\b(?: \\S+)* (?:widget|feed|notifications?|alerts?|app|account|subscription|membership|bar|tab|icon)(?: \\S+){0,3}(?: (?:off|remove|disable|delete|hide|uninstall|cancel))\\b",
  "\\b(?:delete|cancel|close|deactivate|remove)\\b.*\\b(?:accounts?|subscription|membership|app|widget|feed|notifications?|taskbar|start menu|home ?screen|lock ?screen|browser|chrome|firefox|safari|iphone|android|windows 1[01])\\b",
  "\\bbreaking and entering\\b",
].join("|"), "i");

// The show, the band and the verb.
const BREAKING_RX = /\bbreaking (?:bad|dawn|benjamin|point|through|up|down|into|out|free|away|the|a|an|my|your|habits?|bread)\b/gi;

// Questions still look for news; card.js holds them to a stricter test.
const QUESTION_LEAD_RX =
  /^(?:how|what|whats|what's|why|when|where|which|who|whom|whose|is|are|was|were|can|could|should|would|will|do|does|did)\b/i;
const TOOL_LEAD_RX = /^(?:define|translate|convert|calculate)\b/i;

// Reference, shopping, tool and media intents (plus queries other toolkit
// cards own) rarely want headlines, and fresh articles about them are noise.
const OFF_TOPIC_RX = new RegExp(
  `\\b(?:${[
    "how to", "tutorials?", "recipes?", "lyrics", "chords", "definition", "meaning",
    "synonyms?", "antonyms?", "translation", "pronunciation", "examples?", "templates?",
    "pdf", "docs", "documentation", "wiki", "wikipedia", "reddit", "login", "log in",
    "sign in", "sign up", "signup", "download", "install", "apk", "near me", "open now",
    "hours", "menu", "coupons?", "promo codes?", "prices?", "cost", "cheap", "cheapest",
    "buy", "for sale", "deals?", "reviews?", "vs", "versus", "calculator", "converter",
    "weather", "forecast", "time in", "timezone", "maps?", "directions", "quotes?",
    "ideas", "tips", "memes?", "pictures?", "pics?", "photos?", "images?",
    "wallpapers?", "logos?", "drawings?", "diagrams?", "videos?", "trailers?",
    "youtube", "showtimes", "jobs?", "salary", "careers", "tickets?", "crossword",
    "wordle", "cheats", "manual", "specs", "size chart", "days until", "countdown",
    "timer", "stopwatch", "speed ?test", "coin flip", "flip a coin", "metronome",
    "periodic table", "play", "snake game", "tic tac toe", "minesweeper", "discography",
    "albums?", "songs?", "books?", "novels?", "isbn", "movies?", "films?", "split",
    "tip", "random", "dice", "coin toss", "elements?", "atomic", "scores?", "standings",
    "schedule", "fixtures", "stocks?$", "share price", "time", "clock", "temperature",
    "in english", "origin", "etymology", "pronounce", "questions", "algorithm",
    "probability", "generator", "recommend",
    // Other cards answer these: food, colors, parcels, games and small tools.
    "calories? (?:in|per|burned)", "calories$", "nutrition(?:al)? (?:facts?|values?|info(?:rmation)?)", "nutrition$", "protein in", "carbs? in", "vitamins? in", "sugars? in", "sodium in",
    "calcium in", "potassium (?:in|content)", "iron in", "colou?rs? (?:picker|code|wheel)", "(?:hex|rgb|cmyk|hsl) codes?",
    "(?:to|in) (?:hex|rgb|cmyk|hsl)", "tracking \\S*\\d{6}\\S*", "awb", "solitaire", "solitario",
    "google snake", "noughts and crosses", "heads or tails", "yes or no", "magic (?:8|eight) ball",
    "pick a number", "roll a", "flip coin", "tap tempo", "bpm", "(?:internet|wi-?fi) speed(?: (?:test|check))?$",
    "bandwidth test", "another word for", "opposite of", "boiling point", "melting point",
    "electron configuration", "symbol for", "sun(?:rise|set) in", "set an? alarm",
    "square root", "cube root", "sqrt", "cast$", "(?:delete|deactivate|cancel) (?:\\S+ ){0,3}accounts?",
  ].join("|")})\\b`,
  "i",
);

// "cm to inches", "100lb to kg", "how many cups in a gallon".
const UNIT = "(?:mm|cm|m|km|in|inch(?:es)?|ft|feet|foot|yards?|miles?|mph|kph|mg|g|grams?|kg|kilos?|kilograms?|lbs?|pounds?|oz|ounces?|stones?|ml|l|lit(?:er|re)s?|cups?|pints?|quarts?|gallons?|tbsp|tsp|tablespoons?|teaspoons?|kb|mb|gb|tb|[kmg]bps|celsius|fahrenheit|kelvin)";
const UNIT_PAIR_RX = new RegExp(`(?:\\b|\\d)${UNIT} (?:to|in|into) (?:an? )?${UNIT}$|^how many ${UNIT} `, "i");
// "english to spanish", "hello in korean", "in korean hello".
const LANGUAGE = "(?:arabic|chinese|dutch|english|french|german|greek|hebrew|hindi|italian|japanese|korean|latin|mandarin|polish|portuguese|russian|spanish|swedish|turkish|ukrainian|vietnamese)";
const TRANSLATION_RX = new RegExp(`^(?:from )?${LANGUAGE} to ${LANGUAGE}\\b|\\b(?:in|to) ${LANGUAGE}$|\\btranslator?\\b`, "i");
// A parcel number: one long code with digits in it.
const CODE_RX = /^(?=(?:\S*\d){6})[A-Z0-9-]{9,}$/i;

// Decides whether a query may look for headlines. Returns null to stay silent,
// or { query, explicit, question } where explicit news wording bypasses the
// share check and a question has to show that its own news is fresh.
export function parseNewsQuery(query, mode = settings.triggerMode) {
  const text = String(query || "").replace(/\s+/g, " ").trim();
  // "新闻" is a whole word.
  if (text.length < (/\p{Script=Han}/u.test(text) ? 2 : 3) || text.length > 100) return null;
  const words = text.split(" ");
  if (words.length > 8) return null;
  if (BANG_RX.test(text) || URLISH_RX.test(text) || CODE_OR_MATH_RX.test(text)) return null;
  if (!/\p{L}/u.test(text) || CODE_PAIR_RX.test(text)) return null;
  // Amounts and measurements ("120$ split 4", "5 km in miles") are tool
  // queries; a year ("2026 elections") is not.
  const numbers = words.filter((word) => NUMBER_RX.test(word) && !YEAR_RX.test(word));
  if (numbers.length >= 2 || (numbers.length && words[0] === numbers[0])) return null;

  // The search keeps its own words for the news engines; the readings only say what kind of search it is.
  const kinds = new Set(readings(text).map(({ search }) => search));
  // The English patterns can't match other scripts, and the first try on one compiles them all again.
  const isLatin = /[a-z]/i.test(text);
  const hasNewsWord = isLatin && NEWS_INTENT_RX.test(text.replace(BREAKING_RX, " "));
  if (kinds.has("not news") || kinds.has("a film called news") || (hasNewsWord && OTHER_PURPOSE_RX.test(text))) return null;
  if (hasNewsWord || kinds.has("news") || kinds.has("news about a film")) return { query: text, explicit: true, question: false };
  if (mode === "explicit" || kinds.has("another card")) return null;
  if (words.some((word) => CODE_RX.test(word))) return null;
  if (!isLatin) return { query: text, explicit: false, question: kinds.has("question") };
  if (TOOL_LEAD_RX.test(text) || OFF_TOPIC_RX.test(text)) return null;
  if (UNIT_PAIR_RX.test(text) || TRANSLATION_RX.test(text)) return null;
  return { query: text, explicit: false, question: QUESTION_LEAD_RX.test(text) || kinds.has("question") };
}

// Installed search types, so the block never asks a news tab with no engines.
async function installedTypes() {
  if (!searchTypes) return null;
  if (typesCache.types && Date.now() - typesCache.at < TYPES_TTL_MS) return typesCache.types;
  try {
    const types = await searchTypes();
    typesCache = { at: Date.now(), types: Array.isArray(types) ? types : null };
  } catch {
    typesCache = { at: Date.now(), types: null };
  }
  return typesCache.types;
}

// What the block needs to ask for its headlines in the browser.
export const describe = (parsed, locale = "") => ({
  query: parsed.query,
  hours: settings.freshHours,
  explicit: Boolean(parsed.explicit),
  question: Boolean(parsed.question),
  locale: String(locale || "").slice(0, 35),
  newsUrl: `search?${new URLSearchParams({ q: parsed.query, type: "news" })}`,
});

export async function findNews(query, locale) {
  const parsed = parseNewsQuery(query);
  if (!parsed) return null;
  const installed = await installedTypes();
  return !installed || installed.includes("news") ? describe(parsed, locale) : null;
}

export function configure(values = {}) {
  const hours = String(values.freshHours ?? "48");
  settings.freshHours = FRESH_HOURS.includes(hours) ? Number(hours) : 48;
  settings.triggerMode = values.triggerMode === "explicit" ? "explicit" : "auto";
}

export async function load(ctx) {
  searchTypes = typeof ctx?.searchTypes === "function" ? () => ctx.searchTypes() : null;
  typesCache = { at: 0, types: null };
  readings = () => [];
  readings = await readSearchPhrases(ctx);
}

export const asksForNews = (query) => Boolean(parseNewsQuery(query));
