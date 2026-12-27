import nlp from "./vendor/compromise-three.mjs";
import { readErrand } from "./errands.mjs";
import { isHolidayName } from "./holiday-names.mjs";
import {
  isChemicalElementQuery,
  isInformationalQuestion,
  isPlaceInLocation,
  isUtilityPluginQuery,
  PLACE_TOPIC_INFO_RE,
  NON_PLACE_TOPIC_RE,
  TICKER_SYMBOL_RE,
  COMPARISON_RE,
  GENERIC_WEB_SEARCH_RE,
  ABSTRACT_CONCEPT_RE,
  METAPHORICAL_PHRASE_RE,
  COMMON_NON_PLACE_WORDS,
} from "./query-guards.js";

const URL_OR_CODE_RE =
  /https?:\/\/|www\.|[{}[\]<>]|=>|==|!=|\/etc\/|\.js\b|\.ts\b|\.py\b|\.sh\b|@[a-z0-9_-]+/i;
const GAME_QUERY_RE =
  /\b(tic[\s-]?tac[\s-]?toe|tictactoe|minesweeper|play\s+snake|snake\s+game|solitaire|sudoku|wordle|chess|checkers|pong|pacman)\b/i;
const OWNED_QUERY_RE = /\b(?:scores?|standings|study\s+on|research\s+paper)\b/i;
const PRODUCT_QUERY_RE =
  /\b(ketchup|mustard|mayo|mayonnaise|sauce|soda|amazon|ebay|buy|order|shipping|coupon|deals?|cheap|prices?|iphone|android|laptop|tablet|gpu|cpu|ram|ssd|shirt|shoes|sneakers|hoodie|dress|pants|jeans)\b/i;
const CATEGORY_RE =
  /\b(restaurants?|taverns?|bars?|grills?|cafes?|caf\u00e9s?|coffee(?:\s+shops?)?|pizza|pizzerias?|burgers?|bagels?|do(?:ugh)?nuts?|ice\s+cream|diners?|baker(?:y|ies)|brewer(?:y|ies)|pubs?|tacos?|taquerias?|burritos?|mexican|sushi|ramen|chinese|thai|indian|bbq|barbecue|wings?|seafood|steakhouses?|delis?|pharmac(?:y|ies)|drug\s*stores?|grocer(?:y|ies)|supermarkets?|markets?|banks?|hotels?|motels?|gas\s+stations?|fuel|petrol|stores?|shops?|salons?|gyms?|fitness|doctors?|physicians?|clinics?|dentists?|dental|hospitals?|urgent\s+care|book\s*stores?|breakfast|brunch|things\s+to\s+do|(?:tourist\s+)?attractions?|vets?|veterinar(?:y|ian|ians)|libraries?|museums?|airports?|parks?|auto|car\s+washes?|(?:currency\s+exchanges?|exchange\s+offices?)(?!\s+rates?))\b/i;
// Match the entire dining category, not names such as "Chinese Kitchen".
const FOOD_CATEGORY_RE =
  /^(?:(?:best|top|cheap|local|vegan|vegetarian|halal|kosher|gluten[ -]free)\s+)*(?:(?:chinese|thai|(?:north |south )?indian|mexican|italian|japanese|korean|vietnamese|greek|turkish|lebanese|mediterranean|ethiopian|caribbean|french|spanish|american|sushi|ramen|seafood|bbq|barbecue|pizza)\s+)?(?:food|restaurants?|takeaways?|takeouts?)$/i;
const LANDMARK_RE =
  /\b(castle|palace|museum|monument|memorial|national\s+park|bridge|tower|stadium|arena|airport|beach|mountain|volcano|lake|river|falls|waterfall|cathedral|basilica|temple|mosque|synagogue|zoo|aquarium|university|college|capitol|parliament|pyramid|ruins|fort|fortress|lighthouse|observatory|planetarium|amusement\s+park|theme\s+park|boardwalk|pier|harbor|harbour|plaza|square)\b/i;
const EXPLICIT_LOCAL_RE =
  /\b(nearby|near\s+me|nearest|closest|directions?|open\s+now)\b/i;
const BUSINESS_DETAIL_RE = /\s+(?:locations?|address|opening\s+hours|hours|phone(?:\s+number)?|menu|reservations?|reviews?|website)\s*$/i;
const PHYSICAL_CHAIN_NAMES = new Set([
  "walmart", "target", "starbucks", "subway", "costco", "aldi", "lidl", "ikea",
  "mcdonalds", "kfc", "wendys", "chipotle", "walgreens", "cvs", "tesco", "carrefour",
  "sainsburys", "waitrose", "publix", "kroger", "safeway", "sephora", "dunkin",
]);
const TOPIC_TAIL_RE = /\b(?:benefits|disadvantages|effects|symptoms|statistics|facts|explained|explanation|examples|essay|tutorial|documentation|download|downloads|login|log\s+in|sign\s+in|source\s+code|stock\s+price|market\s+cap)\b/i;
// "Hotel Transylvania 3" and "hotel rwanda film" are films. "Motel 6" is a chain.
const SCREEN_TITLE_RE =
  /^(?:(?:the|das|der|el|la|le|il|o)\s+)?(?:gran(?:de?)?\s+)?(?:hotels?|h[oô]tels?|motels?|hostels?|bars?|caf[eé]s?|restaurants?|banks?|museums?)\s+(?:\S+\s+)+?(?:[2-9]|(?:films?|filmes?|movies?|pel[ií]cula|trailer|stream(?:ing)?|soundtrack|dubbed|dublado|doblaje|doppiatori|(?:season|episode|staffel|saison|temporada|stagione)\s+\d{1,2})(?:\s.*)?)$/i;
const NONPHYSICAL_DETAIL_RE = /\b(?:ip|email|e-mail|mac|memory|bitcoin|wallet|web)\s+address\b|\b(?:phone|laptop|software|app|movie|book)\s+reviews?\b/i;
const NONPHYSICAL_QUESTION_RE = /^where\s+(?:does|did|do|should|would)\b|^where\s+(?:is|are)\b.*\s+(?:from|made|invented|stored|defined)\s*[?.!]*$/i;
const WHERE_PREFIX_RE =
  /^(?:where(?:'s|s|\s+is|\s+are|\s+can\s+i\s+(?:find|get)|\s+to\s+find)?|find|locate|show\s+me)\s+/i;
const DIRECTIONS_PREFIX_RE =
  /^(?:directions?\s+to|navigate\s+to|how\s+do\s+i\s+get\s+to)\s+/i;
const LEADING_ARTICLE_RE = /^(?:the|a|an)\s+/i;
const LOCATION_RELATION_RE =
  /\b(?:near|around|in|at|by|close\s+to|closest\s+to)\s+(?!me\b|here\b|my\s+location\b)([a-z0-9][a-z0-9 .,'’-]{1,80})\s*$/i;
const TRAILING_QUALIFIER_RE =
  /\b(?:open\s+now|open|near\s+me|nearby|nearest|closest)\b/gi;
const GENERIC_ONLY_RE =
  /^(?:best|top|cheap|free|help|info|home|work|school|software|hardware|app|website|music|movie|book|game|weather|forecast|time|map|maps|news|images?|videos?|recipe|history|price|review|open|near|local|nearby)$/i;
const GENERIC_RELATION_TARGET_RE =
  /^(?:pool|fence|wall|floor|ceiling|roof|door|window|yard|garden|house|home|room|kitchen|bathroom|garage|car|truck|tree|plant|pipe|drain|concrete|crack|hole|stain|leak|water|fire|object|thing)$/i;
const GENERIC_RELATION_SUBJECT_RE =
  /\b(?:concrete|cracks?|damage|repair|fix|leaks?|stains?|holes?|dogs?|cats?|trees?|walls?|floors?|roofs?|pipes?|drains?|water|mold|rust|paint)\b/i;
const GEOGRAPHIC_TARGET_RE =
  /\b(?:downtown|uptown|midtown|city|town|village|county|state|country|street|road|avenue|boulevard|highway|airport|station|terminal|mall|center|centre|plaza|square|park|harbor|harbour|pier|boardwalk|campus|stadium|arena|museum|hospital|university|college)\b/i;
const NAMED_LANDMARK_SUFFIX_RE =
  /\b(?:center|centre|plaza|square|tower|building|campus|terminal|station|airport|field|garden|market|mall|arena|stadium|museum|library|hospital|university|college|palace|bridge|park|zoo|aquarium|memorial|monument)$/i;
const LANDMARK_HEAD_RE = new RegExp(`${LANDMARK_RE.source}$`, "i");
// "<landmark> of <name>": "Tower of London", "Palace of Versailles". "Square of"
// is arithmetic ("square of the hypotenuse").
const LANDMARK_OF_NAME_RE = new RegExp(`^(?!square\\b)${LANDMARK_RE.source}\\s+of\\s+(?:the\\s+)?[a-z][a-z'’-]{2,}`, "i");
// Landmark nouns that open a proper name: "Lake Tahoe", "Fort Knox".
const LANDMARK_PREFIX_RE = /^(?:lake|fort)\s+([a-z][a-z'’-]{2,})$/i;
// Natural features named by a word in front: "Mount Fuji", "Lake Como".
const NATURAL_FEATURE_RE = /^(?:mount|mt\.?|lake|cape|gulf\s+of|river|isle\s+of|strait\s+of)\s+(?!(?:house|view|park|shop|store|city)$)(?:st\.?\s+)?[\p{L}][\p{L}'’-]{2,}$/iu;
// Modifiers that make a landmark noun a common phrase ("perfect square",
// "control tower", "electoral college"), not a named place.
const GENERIC_LANDMARK_MODIFIERS = new Set([
  "a", "an", "the", "my", "your", "this", "that", "perfect", "magic", "chi", "least", "mean",
  "root", "control", "cell", "radio", "ivory", "jenga", "food", "contract", "dental",
  "network", "electoral", "community", "junior", "data", "call", "magnetic", "force",
  "power", "water", "town", "sand", "pillow", "learning", "training", "help", "service",
  "fitness", "test", "testing", "playing", "battle",
]);

const adapters = new Map();

function normalize(query) {
  return String(query || "").trim().replace(/\s+/g, " ");
}

function unique(values) {
  return [...new Set(values.map((value) => normalize(value)).filter(Boolean))];
}

// Reading a sentence takes milliseconds, and this runs for every search on the
// instance. Each part is read when a rule first asks for it, so a search the
// plain rules already turn away is never parsed.
function compromiseEnglish(query) {
  let doc;
  const parts = new Map();
  const part = (name, read) => ({
    enumerable: true,
    get() {
      if (!parts.has(name)) parts.set(name, read(doc ??= nlp(query)));
      return parts.get(name);
    },
  });
  return Object.defineProperties({ locale: "en" }, {
    places: part("places", (d) => unique(d.places().out("array"))),
    organizations: part("organizations", (d) => unique(d.organizations().out("array"))),
    topics: part("topics", (d) => unique(d.topics().out("array"))),
    nouns: part("nouns", (d) => unique(d.nouns().out("array"))),
    adjectives: part("adjectives", (d) => unique(d.adjectives().out("array"))),
    isQuestion: part("isQuestion", (d) => d.questions().found),
    isImperative: part("isImperative", (d) => d.match("#Imperative").found),
  });
}

// One search is judged several times: by trigger(), by execute() and as a bare
// name. The last few readings are kept.
const READINGS_KEPT = 50;
const readings = new Map();

function readingOf(locale, query) {
  const key = `${locale}\n${query}`;
  let reading = readings.get(key);
  if (!reading) {
    reading = adapterFor(locale)(query);
    readings.set(key, reading);
    if (readings.size > READINGS_KEPT) readings.delete(readings.keys().next().value);
  }
  return reading;
}

export function registerIntentAdapter(locale, adapter) {
  if (locale && typeof adapter === "function") {
    adapters.set(locale.toLowerCase(), adapter);
    readings.clear();
  }
}

registerIntentAdapter("en", compromiseEnglish);

function adapterFor(locale) {
  const normalized = String(locale || "en").toLowerCase();
  return adapters.get(normalized) || adapters.get(normalized.split("-")[0]) || adapters.get("en");
}

function cleanSearchText(text) {
  return normalize(text)
    .replace(TRAILING_QUALIFIER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitLocationRelation(query) {
  const match = LOCATION_RELATION_RE.exec(query);
  if (!match) return { searchText: query, locationText: null, relation: null };

  // Keep the whole hint: NLP tags only "penn" in "near penn station", and the
  // geocoder plus the POI-hint radius need the full name. Drop trailing
  // qualifiers ("seattle open now") instead.
  const locationText = cleanSearchText(match[1]).replace(/[,.]+$/, "").trim();
  if (!locationText) return { searchText: query, locationText: null, relation: null };

  const relation = normalize(match[0].slice(0, match[0].length - match[1].length));
  const searchText = normalize(query.slice(0, match.index));
  return { searchText, locationText, relation };
}

function looksLikeBusinessName(text, parsed, options = {}) {
  const { allowSingleTokenNounFallback = false, hasExplicitIntent = false } = options;
  const query = normalize(text);
  const tokens = query.split(/\s+/).filter(Boolean);
  if (!query || tokens.length > (hasExplicitIntent ? 7 : 4) || GENERIC_ONLY_RE.test(query)) return false;
  if (!tokens.every((token) => /^[\p{L}\d&][\p{L}\d'’&.-]*$/u.test(token))) return false;
  if (tokens.length === 1) {
    if (PHYSICAL_CHAIN_NAMES.has(query.toLowerCase().replace(/['’]/g, ""))) return true;
    if (!allowSingleTokenNounFallback) return false;
    return parsed.topics.length > 0 || parsed.nouns.length > 0;
  }
  if (hasBlockedCompoundToken(tokens, hasExplicitIntent)) return false;
  if (isCollapsedNonBusinessNounPhrase(query, tokens, parsed, hasExplicitIntent)) return false;
  // Organization tags and title case are not evidence of a walk-in location.
  if (hasBusinessNameSignal(tokens)) return true;
  // The parser reads many real names as ordinary words ("southern spice" is an
  // adjective and a verb). "where is" or "near me" already says it is a place,
  // and the card still needs a confident name match from HERE.
  if (hasExplicitIntent) return true;
  if (!allowSingleTokenNounFallback) return false;
  return parsed.topics.length > 0 || parsed.nouns.length > 0;
}

// Everyday city and country abbreviations. HERE titles use the full name, so
// "nyc" would never pass the name match.
const PLACE_ABBREVIATIONS = new Map(Object.entries({
  nyc: "New York City", "new york city": "New York City", la: "Los Angeles", sf: "San Francisco",
  dc: "Washington DC", "washington dc": "Washington DC", philly: "Philadelphia", vegas: "Las Vegas",
  nola: "New Orleans", uk: "United Kingdom", usa: "United States", "the us": "United States",
  uae: "United Arab Emirates", nz: "New Zealand",
}));

// "southern spice menu": two or more words before a restaurant detail read as a
// name. Interface menus are the common exception.
const VENUE_DETAIL_RE = /\s+(?:opening\s+hours|hours|menu|reservations?)\s*$/i;
const INTERFACE_MENU_RE = /\b(?:app|click|context|css|drop|dropdown|hamburger|hover|html|javascript|nav|navigation|react|settings|start|windows|wordpress)\b/i;
function looksLikeVenueDetail(query) {
  if (!VENUE_DETAIL_RE.test(query) || INTERFACE_MENU_RE.test(query)) return false;
  const subject = query.replace(VENUE_DETAIL_RE, "").toLowerCase().split(/\s+/);
  return subject.length >= 2 && subject.length <= 4
    && subject.every((token) => /^[a-z][a-z'’&-]*$/.test(token))
    && !subject.some((token) => COMMON_NON_PLACE_WORDS.has(token) || /^(?:a|an|the|how|what|many|in|of|to|for)$/.test(token));
}

const BUSINESS_INDICATOR_WORDS = new Set([
  "outlet", "outlets", "general", "goods", "kitchen", "supply", "supplies",
  "brew", "brews", "studio", "studios", "bank", "depot", "mart", "bazaar",
  "boutique", "emporium", "gallery", "market", "center", "centre", "club",
  "academy", "university", "college", "school", "shack", "foods", "garden", "tea", "noodles",
  "burger", "burgers", "pizza", "coffee", "taco", "tacos", "bagel", "bagels", "donut", "donuts"
]);

const NON_PLACE_COMPOUND_HEADWORDS = new Set([
  "agent", "agents", "assistant", "assistants", "app", "apps", "client", "clients",
  "server", "servers", "desktop", "plugin", "plugins", "extension", "extensions",
  "tool", "tools", "software", "package", "packages", "library", "libraries",
  "sdk", "api", "bot", "bots", "model", "models",
  "mode", "modes", "memory", "storage", "config", "configuration", "setting", "settings",
  "preference", "preferences", "feature", "features", "session", "sessions", "cache",
  "caches", "firmware", "driver", "drivers", "runtime", "sync", "backup", "toggle",
  "profile", "profiles", "option", "options", "version", "versions", "parameter",
  "parameters", "workflow", "sandbox", "workspace", "emulator", "daemon", "daemons",
  "kernel", "middleware", "parser", "handler", "callback", "schema", "protocol",
  "compiler", "interpreter", "deployment", "debugger", "telemetry", "logging",
]);

function hasBlockedCompoundToken(tokens, hasExplicitIntent = false) {
  if (tokens.length < 2 || hasExplicitIntent) return false;
  return tokens.some((token) => NON_PLACE_COMPOUND_HEADWORDS.has(token.toLowerCase()));
}

function hasBusinessNameSignal(tokens) {
  return tokens.some(
    (token) =>
      BUSINESS_INDICATOR_WORDS.has(token.toLowerCase()) || CATEGORY_RE.test(token),
  );
}

/**
 * Landmark nouns double as everyday words ("square root of 2", "tower defense",
 * "temple run"). Without explicit place intent, only a named landmark earns a
 * global lookup: the noun heads a name ("Eiffel Tower", "Times Square") or
 * opens one ("Tower of London", "Lake Tahoe").
 */
function hasNamedLandmarkSignal(text) {
  const query = normalize(text);
  if (LANDMARK_OF_NAME_RE.test(query)) return true;
  const prefixed = LANDMARK_PREFIX_RE.exec(query);
  if (prefixed) {
    const name = prefixed[1].toLowerCase();
    return !COMMON_NON_PLACE_WORDS.has(name) && !GENERIC_RELATION_TARGET_RE.test(name);
  }
  const head = LANDMARK_HEAD_RE.exec(query) || NAMED_LANDMARK_SUFFIX_RE.exec(query);
  if (!head) return false;
  return query
    .slice(0, head.index)
    .toLowerCase()
    .split(/\s+/)
    .some((token) => /[a-z]/.test(token) && !GENERIC_LANDMARK_MODIFIERS.has(token));
}

function looksLikeProperNamePhrase(tokens) {
  const significant = tokens.filter((token) => !/^(?:and|or|the|of|at|in|near)$/i.test(token));
  if (significant.length < 2) return false;
  const titled = significant.filter((token) => /^[A-Z][a-z]/.test(token));
  return titled.length >= 2;
}

/**
 * Compromise often collapses product/settings phrases ("hermes memory mode") into one
 * noun span. Without a business/category token, that is not a place lookup.
 */
function isCollapsedNonBusinessNounPhrase(query, tokens, parsed, hasExplicitIntent = false) {
  if (hasExplicitIntent || tokens.length < 3) return false;
  if (parsed.organizations.length > 0 || parsed.places.length > 0) return false;
  if (looksLikeProperNamePhrase(tokens)) return false;

  const normalizedQuery = normalize(query).toLowerCase();
  const collapsed = parsed.nouns.some(
    (noun) => normalize(noun).toLowerCase() === normalizedQuery,
  );
  if (!collapsed) return false;
  if (hasBusinessNameSignal(tokens)) return false;
  if (tokens.some((token) => NON_PLACE_COMPOUND_HEADWORDS.has(token.toLowerCase()))) {
    return true;
  }

  return true;
}

function isLikelyPersonName(query, parsed) {
  const raw = String(query || "").trim();
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tokens.length !== 2) return false;

  const isCapitalized = (str) => /^[A-Z][a-zA-Z]*$/.test(str);
  if (!isCapitalized(tokens[0]) || !isCapitalized(tokens[1])) return false;
  if (parsed.organizations && parsed.organizations.length > 0) return false;

  const t0 = tokens[0].toLowerCase();
  const t1 = tokens[1].toLowerCase();

  if (CATEGORY_RE.test(t0) || CATEGORY_RE.test(t1)) return false;
  if (LANDMARK_RE.test(t0) || LANDMARK_RE.test(t1)) return false;
  if (BUSINESS_INDICATOR_WORDS.has(t0) || BUSINESS_INDICATOR_WORDS.has(t1)) return false;

  return true;
}

function categoryLooksNamed(searchText, categoryText, parsed) {
  if (parsed.organizations.some((name) => normalize(searchText).toLowerCase().includes(name.toLowerCase()))) {
    return true;
  }
  const remainder = normalize(searchText)
    .replace(new RegExp(`\\b${categoryText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ")
    .replace(/\b(?:best|top|cheap|local|nearby|open|nearest|closest|vegan|vegetarian|halal|kosher|gluten[ -]free|the|a|an)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return remainder.length >= 3;
}

// "90 minutes in hours", "50 euros in dollars" and "thank you in japanese"
// share the shape of "pizza in boston" but name no place.
const NON_PLACE_TARGET_RE =
  /^(?:celsius|fahrenheit|kelvin|seconds?|minutes?|hours?|days?|weeks?|months?|years?|inch(?:es)?|foot|feet|yards?|miles?|met(?:er|re)s?|kilomet(?:er|re)s?|centimet(?:er|re)s?|ounces?|pounds?|kilos?|kilograms?|grams?|cups?|lit(?:er|re)s?|gallons?|dollars?|euros?|pesos?|rupees?|yen|yuan|won|arabic|chinese|mandarin|dutch|english|french|german|greek|hebrew|hindi|italian|japanese|korean|latin|polish|portuguese|russian|spanish|swedish|thai|turkish|ukrainian|vietnamese|(?:the\s+)?(?:spring|summer|autumn|fall|winter|morning|afternoon|evening|night|weekend|rain|snow|dark|car|january|february|march|april|may|june|july|august|september|october|november|december))$/i;
const NON_PLACE_SUBJECT_RE =
  /^(?:(?:is|are|was|were|will|does|did|how|why|who|what|thank|hello|good\s+(?:morning|night))\b|(?:speed\s+limit|minimum\s+wage|sales\s+tax|population|legal\s+age|cost\s+of\s+living)$)/i;

function hasPlausibleRelationTarget(locationText, parsed) {
  const target = normalize(locationText);
  if (NON_PLACE_TARGET_RE.test(target)) return false;
  if (!target || GENERIC_RELATION_TARGET_RE.test(target)) return false;
  if (parsed.places.some((place) => target.toLowerCase().includes(place.toLowerCase()))) {
    return true;
  }
  if (GEOGRAPHIC_TARGET_RE.test(target)) return true;
  if (/\b\d{5}(?:-\d{4})?\b/.test(target) || /\b[A-Z]{2}\b/.test(target)) return true;
  if (/[A-Z]/.test(target)) return true;
  return target.length >= 4;
}

function hasPlausibleRelationSubject(searchText, parsed, explicitWhere) {
  if (explicitWhere || parsed.organizations.length > 0) return true;
  const subject = normalize(searchText);
  if (!subject || GENERIC_RELATION_SUBJECT_RE.test(subject)) return false;
  if (/[A-Z]/.test(subject)) return true;
  const tokens = subject.split(/\s+/);
  return tokens.length <= 4 && tokens.join("").length >= 4;
}

function blockedQuery(query, hasExplicitIntent, hasCategory, parsed) {
  if (!query || query.length < 3 || query.length > 100) return true;
  if (URL_OR_CODE_RE.test(query) || GAME_QUERY_RE.test(query)) return true;
  if (!hasExplicitIntent && OWNED_QUERY_RE.test(query)) return true;
  if (!hasExplicitIntent && SCREEN_TITLE_RE.test(query)) return true;
  if (!EXPLICIT_LOCAL_RE.test(query) && isChemicalElementQuery(query)) return true;
  if (isUtilityPluginQuery(query) && !(hasExplicitIntent && hasCategory)) return true;
  if (PLACE_TOPIC_INFO_RE.test(query)) return true;
  if (PRODUCT_QUERY_RE.test(query) && !hasCategory) return true;
  if (!hasExplicitIntent && NON_PLACE_TOPIC_RE.test(query)) {
    return true;
  }
  if (!hasExplicitIntent && isInformationalQuestion(query)) return true;

  if (!hasExplicitIntent) {
    if (COMPARISON_RE.test(query)) return true;
    if (GENERIC_WEB_SEARCH_RE.test(query)) return true;
    if (ABSTRACT_CONCEPT_RE.test(query)) return true;
    if (METAPHORICAL_PHRASE_RE.test(query)) return true;
    if (isLikelyPersonName(query, parsed)) return true;
    if (hasBlockedCompoundToken(query.split(/\s+/).filter(Boolean))) return true;

    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.every(token => COMMON_NON_PLACE_WORDS.has(token.toLowerCase()))) return true;
    if (tokens.length === 1) {
      const token = tokens[0];
      if (TICKER_SYMBOL_RE.test(token) && token !== "ABCD") return true;
    }
  }

  return false;
}

/** "Where can I buy stamps near me": the kind of place that sells or does it. */
function errandIntent(query, locale) {
  const errand = query.length <= 100 && readErrand(query);
  if (!errand) return null;
  let locationText = errand.locationText;
  if (locationText) {
    // "At 8 pm" and "by Friday" are times; "at Example Airport" is a place.
    if (/^(?:at|by)$/.test(errand.relation) && !GEOGRAPHIC_TARGET_RE.test(locationText)) return null;
    const fullName = PLACE_ABBREVIATIONS.get(locationText.toLowerCase());
    if (!fullName && !hasPlausibleRelationTarget(locationText, readingOf(locale, query))) return null;
    locationText = fullName || locationText;
  }
  return {
    kind: "category",
    mode: "local",
    confidence: "high",
    searchText: errand.kind,
    locationText,
    qualifiers: { openNow: /\bopen\b/i.test(query), nearest: /\b(?:nearest|closest)\b/i.test(query) },
    evidence: ["errand", ...(locationText ? [`relation:${errand.relation}`] : [])],
    validationRequired: Boolean(locationText && errand.relation !== "near"),
    locale,
  };
}

/**
 * Return a locale-neutral place intent, or null when Places should not run.
 * Additional language adapters can emit the same parsed evidence shape.
 */
export function analyzePlaceIntent(rawQuery, options = {}) {
  const query = normalize(rawQuery)
    .replace(/[?!.\s]+$/, "")
    // "movie" alone marks a search about films, but not in the building's name.
    .replace(/\bmovie\s*theat(?:er|re)(s?)\b/gi, "cinema$1")
    .replace(/^(where\b.+?)\s+(?:located|located\s+at|at)$/i, "$1");
  // Lost belongings are not on a map.
  if (/^(?:where(?:['’]?s|\s+(?:is|are))|find)\s+(?:my|your|his|her|our|their)\b/i.test(query)) return null;
  const locale = options.locale || "en";
  const errand = errandIntent(query, locale);
  if (errand) return errand;
  // Any other "where can I watch the office" is a question, not a venue's name.
  if (/^where\s+(?:can|could)\s+(?:i|you|we|one)(?:$|\s+(?!(?:find|get)\s))/i.test(query)) return null;
  // Cheap guards run before NLP, geocoding, or HERE. A calendar question is not
  // a POI even when the festival is also tagged as a proper noun.
  if (!query || query.length < 3 || query.length > 100 || URL_OR_CODE_RE.test(query)
    || GAME_QUERY_RE.test(query) || TOPIC_TAIL_RE.test(query) || NONPHYSICAL_DETAIL_RE.test(query)
    || NONPHYSICAL_QUESTION_RE.test(query) || /\b(?:holidays|festivals|traditions)\s*[?.!]*$/i.test(query)
    || /^(?:track\s+and\s+field|(?:bulls?|bears?|stock|job|housing|labou?r|crypto)\s+market)$/i.test(query)
    || /\b(?:python|javascript|typescript|programming|software|code|java|rust)\b.*\b(?:library|libraries)\b/i.test(query)
    || isHolidayName(query.replace(/[?!.,]+$/, ""))
    || /^(?:when(?:['’]?s|\s+is)|how\s+(?:many|long)|(?:time|days?|weeks?|months?|years?)\s+(?:to|until|till|since|before))\b/i.test(query)) return null;
  // Technical compound nouns do not become locations merely by appending
  // "address", "where is", or "near me". Category-only "libraries" is physical.
  const tokens = query.toLowerCase().split(/\s+/);
  if (tokens.some(token => NON_PLACE_COMPOUND_HEADWORDS.has(token)
    && !/^(?:library|libraries)$/i.test(token))) return null;
  const parsed = readingOf(locale, query);
  const categoryMatch = query.match(CATEGORY_RE);
  const detailSubject = query.replace(BUSINESS_DETAIL_RE, "");
  const physicalDetail = detailSubject !== query && (CATEGORY_RE.test(detailSubject)
    || hasNamedLandmarkSignal(detailSubject) || hasBusinessNameSignal(detailSubject.split(/\s+/))
    || PHYSICAL_CHAIN_NAMES.has(detailSubject.toLowerCase().replace(/['’]/g, ""))
    || looksLikeVenueDetail(query));
  const explicitWhere = WHERE_PREFIX_RE.test(query) || DIRECTIONS_PREFIX_RE.test(query);
  const explicitLocal = EXPLICIT_LOCAL_RE.test(query) || physicalDetail;
  const hasExplicitIntent = explicitWhere || explicitLocal || isPlaceInLocation(query);

  const qualifiers = {
    openNow: /\bopen(?:\s+now)?\b/i.test(query),
    nearest: /\b(?:nearest|closest)\b/i.test(query),
  };
  // Why a search counts as a place, in order. Only a search that becomes one
  // needs the list, so what the parser adds is filled in at the end.
  const evidence = [];
  const reasons = () => [
    ...(explicitWhere ? ["explicit:where"] : []),
    ...(explicitLocal ? ["explicit:local"] : []),
    ...(categoryMatch ? ["nlp:category"] : []),
    ...(parsed.organizations.length ? ["nlp:organization"] : []),
    ...(parsed.places.length ? ["nlp:place"] : []),
    ...(parsed.isImperative ? ["nlp:imperative"] : []),
    ...evidence,
  ];

  let working = (physicalDetail ? detailSubject : query)
    .replace(WHERE_PREFIX_RE, "")
    .replace(DIRECTIONS_PREFIX_RE, "")
    .replace(LEADING_ARTICLE_RE, "")
    .trim();
  const relation = splitLocationRelation(working);
  let searchText = cleanSearchText(relation.locationText != null ? relation.searchText : working);
  const locationText = relation.locationText;
  if (locationText) evidence.push(`relation:${relation.relation || "location"}`);

  // HERE takes "places" as part of a name.
  searchText = searchText.replace(/\b(pizza|sushi|taco|burger|ramen|coffee|breakfast|brunch|bbq|food)\s+(?:places?|spots?|joints?)$/i, "$1");
  if (!searchText && categoryMatch) searchText = categoryMatch[0];
  // "Bank" is short for bank holiday, but "bank near me" is not.
  const isWholeCategory = hasExplicitIntent && categoryMatch?.[0].toLowerCase() === searchText?.toLowerCase();
  if (!searchText || (isHolidayName(searchText) && !isWholeCategory)) return null;

  // "Things to do when bored" and "breakfast ideas" are not about a place.
  if (/\b(?:things\s+to\s+do|attractions?|breakfast|brunch)\b/i.test(searchText)
    && !explicitLocal && !explicitWhere
    && (!locationText || relation.searchText !== searchText || /^at\b/i.test(relation.relation))) return null;

  const foodCategory = FOOD_CATEGORY_RE.test(searchText)
    && (hasExplicitIntent || Boolean(locationText) || Boolean(categoryMatch));
  if (blockedQuery(query, hasExplicitIntent, Boolean(categoryMatch) || foodCategory, parsed)) return null;
  if (foodCategory && !categoryMatch) evidence.push("nlp:category");

  const hasLandmark = hasExplicitIntent
    ? LANDMARK_RE.test(searchText) || (
      NAMED_LANDMARK_SUFFIX_RE.test(searchText) &&
      normalize(searchText).split(/\s+/).length >= 2
    )
    : hasNamedLandmarkSignal(searchText);
  if (hasLandmark) evidence.push("nlp:landmark");

  if (locationText && !hasExplicitIntent && NON_PLACE_SUBJECT_RE.test(searchText)) return null;
  if (locationText && !hasPlausibleRelationTarget(locationText, parsed)) {
    return null;
  }

  const namedCategory =
    categoryMatch && !foodCategory && categoryLooksNamed(searchText, categoryMatch[0], parsed);
  if (foodCategory || (categoryMatch && !namedCategory)) {
    return {
      kind: "category",
      mode: "local",
      confidence: hasExplicitIntent || locationText ? "high" : "verify",
      searchText,
      locationText,
      qualifiers,
      evidence: reasons(),
      validationRequired: Boolean(locationText && !/\bnear\b/i.test(relation.relation || "")),
      locale,
    };
  }
  if (namedCategory) evidence.push("nlp:named-category");

  if (
    locationText &&
    !categoryMatch &&
    (
      !hasPlausibleRelationSubject(searchText, parsed, explicitWhere || explicitLocal)
    )
  ) {
    return null;
  }

  if (explicitWhere && !locationText && NATURAL_FEATURE_RE.test(searchText)) {
    return {
      kind: "landmark", mode: "global", confidence: "high",
      searchText: searchText.replace(/^mt\.?\s/i, "mount "), locationText: null,
      qualifiers, evidence: [...reasons(), "nlp:natural-feature"], validationRequired: false, locale,
      isFeature: true,
    };
  }

  const abbreviated = explicitWhere && !locationText && PLACE_ABBREVIATIONS.get(searchText.toLowerCase());
  if (hasLandmark || abbreviated || (explicitWhere && parsed.places.length > 0)) {
    return {
      kind: "landmark",
      mode: "global",
      confidence: "high",
      searchText: abbreviated || searchText,
      locationText,
      qualifiers,
      evidence: reasons(),
      validationRequired: Boolean(locationText),
      locale,
    };
  }

  if (looksLikeBusinessName(searchText, parsed, {
    // Bare single-token nouns are too noisy. Keep them only when the user
    // expressed place intent ("where is acme", "acme near me", etc.).
    allowSingleTokenNounFallback: hasExplicitIntent || Boolean(locationText),
    hasExplicitIntent,
  })) {
    return {
      kind: "business",
      mode: "local",
      confidence: hasExplicitIntent ? "high" : "verify",
      searchText,
      locationText,
      qualifiers,
      evidence: reasons(),
      validationRequired: Boolean(locationText && !/\bnear\b/i.test(relation.relation || "")),
      locale,
    };
  }

  return null;
}

/**
 * A short search that could be a venue's bare name ("southern spice"). Nothing
 * in the words says so, which is why the caller must find the venue in the
 * search results before looking it up. Returns the intent of the same name with
 * "near me", or null.
 */
export function analyzeBareName(rawQuery) {
  const query = normalize(rawQuery).replace(/[?!.\s]+$/, "").toLowerCase();
  const tokens = query.split(/\s+/);
  if (query.length < 4 || query.length > 60 || tokens.length > 5) return null;
  if (/^(?:what|which|who|whose|why|when|where|how|please|is|are|was|were|do|does|did|can|should|will|i|my)\b/.test(query)) return null;
  if (!tokens.every((token) => /^[\p{L}\d&][\p{L}\d'’&.-]*$/u.test(token)) || !/\p{L}{3}/u.test(query)) return null;
  if (blockedQuery(query, false, CATEGORY_RE.test(query), readingOf("en", query))) return null;
  const intent = analyzePlaceIntent(`${query} near me`);
  return intent?.kind === "business" && !intent.locationText ? intent : null;
}
