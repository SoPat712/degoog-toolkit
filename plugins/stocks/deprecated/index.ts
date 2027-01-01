import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let templateHtml = "";
let pluginFetch = (...args) => fetch(...args);
let quoteCache = null;
let sparklineSequence = 0;
let liveUpdatesEnabled = true;
let liveUpdateIntervalMs = 10_000;
let inOtherLanguages = () => [];

function t(key) {
  return `{{ t:plugin-stocks.${key} }}`;
}

const PLUGIN_NAME = "Stocks";
const CACHE_TTL_MS = 60 * 1000;
const LIVE_CACHE_TTL_MS = 9 * 1000;
const DEFAULT_LIVE_INTERVAL_MS = 10 * 1000;
// Yahoo is asked twice in a row before Stooq gets its turn, and degoog drops a card after 10 s.
const REQUEST_TIMEOUT_MS = 3_000;
const YAHOO_SEARCH_URL = "https://query1.finance.yahoo.com/v1/finance/search";
const YAHOO_QUOTE_URL = "https://query1.finance.yahoo.com/v7/finance/quote";
const YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart";
const STOOQ_QUOTE_URL = "https://stooq.com/q/l/";
const STOCK_CHART_PERIODS = {
  "1d": { label: "1D", range: "1d", interval: "5m" },
  "5d": { label: "5D", range: "5d", interval: "15m" },
  "1mo": { label: "1M", range: "1mo", interval: "1d" },
  "6mo": { label: "6M", range: "6mo", interval: "1d" },
  ytd: { label: "YTD", range: "ytd", interval: "1d" },
  "1y": { label: "1Y", range: "1y", interval: "1d" },
  "5y": { label: "5Y", range: "5y", interval: "1wk" },
  max: { label: "Max", range: "max", interval: "1mo" },
};

const REQUEST_HEADERS = {
  Accept: "application/json,text/csv,text/plain;q=0.9,*/*;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (compatible; degoog-stocks/1.0; +https://github.com/SoPat712)",
};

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

const BANG_PREFIX_RX = /^!(stock|stocks|quote|ticker)\b\s*/i;
const CASH_TAG_RX = /(?:^|\s)\$([A-Za-z][A-Za-z0-9.-]{0,11})(?=$|\s|[?!.,;:])/;
const STOCK_WORD_RX = /\b(stock|stocks|share|shares|equity|equities|quote|ticker)\b/i;
// Exchanges in Asia number their listings: "0700.HK", "600519.SS".
const NUMBERED_SYMBOL_RX = /(?:^|\s)\$?(\d{4,6}\.(?:HK|SS|SZ|TWO?|T|KS|KQ))(?=$|\s)/i;
const PRICE_WORD_RX = /\b(price|prices)\b/i;
// Market share, goods on a shelf ("ps5 in stock", "ps5 en stock") and an insurer's offer are not a company's shares.
const OTHER_MEANING_RX = /\b(?:market\s+shares?|(?:in|en|rupture\s+de)\s+stock|insurance\s+quotes?)\b/i;

const ACCEPTED_QUOTE_TYPES = new Set([
  "EQUITY",
  "ETF",
  "MUTUALFUND",
  "ECNQUOTE",
]);
const REJECTED_QUOTE_TYPES = new Set([
  "CRYPTOCURRENCY",
  "CURRENCY",
  "FUTURE",
  "INDEX",
  "OPTION",
]);

const NON_STOCK_TARGETS = new Set([
  "bitcoin",
  "btc",
  "ethereum",
  "eth",
  "crypto",
  "cryptocurrency",
  "dogecoin",
  "litecoin",
  "solana",
  "cardano",
  "xrp",
  "forex",
]);

const BAD_COMPANY_TARGETS = new Set([
  "market",
  "market today",
  "news",
  "today",
  "book",
  "black",
  "blue",
  "clock",
  "color",
  "gold",
  "green",
  "hello",
  "iron",
  "lead",
  "mercury",
  "movie",
  "music",
  "orange",
  "paper",
  "pink",
  "purple",
  "red",
  "silver",
  "study",
  "tin",
  "time",
  "white",
  "world",
  "yellow",
  "forecast",
  "photo",
  "photos",
  "image",
  "images",
  "video",
  "videos",
  "footage",
  "recipe",
  "recipes",
  "soup",
  "broth",
  "chicken",
  "vegetable",
]);

const NON_FINANCE_CONTEXT_WORDS = new Set([
  "photo",
  "photos",
  "image",
  "images",
  "video",
  "videos",
  "footage",
  "recipe",
  "recipes",
  "soup",
  "broth",
  "chicken",
  "vegetable",
]);

// Ordinary words that turn into real tickers once the stock/share/quote words
// are stripped: "quote of the day" -> DAY, "out of stock" -> OUT, "share
// link" -> LINK, "car stock" -> CAR, "best stocks" -> BEST. A target made only
// of these words (plus numbers) is ignored unless it is typed in capitals, as a
// $cashtag, or after !stock. Words whose ticker reading dominates ("snap",
// "coin", "gap", "shop") are deliberately left out.
const COMMON_WORD_TARGETS = new Set([
  // Function words and pronouns
  "in", "out", "up", "down", "off", "back", "over", "more", "most", "some",
  "any", "my", "me", "we", "us", "you", "your", "our", "his", "her", "their",
  "this", "that", "these", "those", "who", "how", "why", "when", "where",
  "here", "there", "next", "last", "first", "to", "is", "are", "do", "does", "can",
  "should", "which", "and", "with", "under",
  // Rankings and categories ("top stocks", "penny stocks", "tech stocks")
  "top", "best", "worst", "hot", "good", "great", "bad", "new", "old", "big",
  "small", "large", "cheap", "free", "safe", "value", "penny", "high", "full",
  "tech", "bank", "oil", "gas", "ev", "chip", "chips", "meme", "solar", "ai",
  "uk", "eu", "china", "india", "japan", "asia",
  "growth", "dividend", "dividends", "blue", "energy", "defense", "defence", "nuclear",
  "uranium", "cannabis", "weed", "semiconductor", "semiconductors", "airline", "airlines",
  "biotech", "pharma", "healthcare", "retail", "utility", "utilities", "space", "quantum",
  "mining", "robotics", "battery", "water", "cap", "mid", "micro", "undervalued", "popular",
  "trending", "american", "canadian", "european", "international", "steel", "copper", "lithium",
  "coal", "hydrogen", "housing", "construction", "fintech", "gaming", "software", "cloud",
  "cybersecurity", "telecom", "aerospace", "railroad", "railroads", "shipping", "trucking",
  "cruise", "tobacco", "luxury", "food", "health", "real", "estate", "reit", "reits", "aristocrats",
  // Kinds of stock and equity, and the business around it ("common stock", "stock options")
  "common", "preferred", "capital", "private", "joint", "rolling", "exchange", "option",
  "options", "broker", "brokers", "trading", "trader", "traders", "symbol", "symbols",
  "futures", "chart", "charts", "screener", "simulator", "tracker", "calculator", "portfolio",
  "picks", "ideas", "prediction", "predictions", "analysis", "certificate", "index", "fund",
  "funds", "etf", "bond", "bonds", "invest", "investing", "insurance", "loan",
  // Verbs ("take stock", "stock up", "buy shares")
  "take", "make", "buy", "sell", "sold", "keep", "hold", "give", "need",
  "want", "like", "use", "add", "pay", "see", "find", "check", "track",
  "trade", "split", "swap", "grant", "award", "bonus", "plan", "plans", "list",
  "tips", "alert", "alerts",
  // Kitchen, inventory and vehicles ("beef stock", "stock pot", "stock car")
  "car", "cars", "auto", "home", "house", "room", "pot", "tank", "pile",
  "bone", "beef", "fish", "veg", "pork", "lamb", "duck", "ham", "wood", "wheels", "exhaust",
  "trailer", "rom", "firmware", "character", "sale",
  // Sharing and quotations ("share link", "quote of the day", "love quote")
  "day", "days", "week", "year", "life", "love", "fun", "funny", "cute", "sad",
  "deep", "wise", "short", "long", "link", "links", "file", "files", "code",
  "card", "cards", "chat", "post", "ride", "wifi", "note", "notes", "pic",
  "pics", "page", "site", "doc", "docs", "sheet", "story", "feed", "song",
  "screen", "plate", "tv", "app", "apps", "generator",
  "map", "pin", "menu", "icon", "logo", "font", "art", "text", "sign", "mark",
  "marks", "block", "tape", "form", "job", "work", "tax", "rate", "rates",
  "cost", "costs", "fair", "care", "joy", "boy", "boys", "girl", "man", "men",
  "kid", "kids", "dog", "god", "war", "mom", "dad", "game", "games",
]);

// Everyday words that are also tickers ("coin" is COIN, "snap" is SNAP). With
// a finance cue ("coin stock", "$coin", "!stock coin") or typed in capitals
// they still quote; on their own they are just words, so the card stays away
// even when a Yahoo Finance page shows up in the results.
const BARE_WORD_TICKERS = new Set([
  "coin", "snap", "gap", "shop", "net", "key", "play", "hood", "zoom", "fast",
  "run", "edit", "well", "blue", "peak", "rent", "wing", "ally", "pump",
  "glow", "beer", "nice", "fly", "cake", "pins", "bite", "real", "cash",
  "gold", "plug", "bill", "dash", "fix", "team", "path", "box", "bolt", "wolf",
  "tree", "fold", "nuts", "sky", "sun", "star", "moon", "salt", "rock", "sand",
  "corn", "rice", "tap", "cut", "boot", "data", "gear", "hair", "hope", "kind",
  "loop", "mind", "mint", "nail", "pool", "pure", "rare", "seat", "snow",
  "tell", "trip", "true", "turn", "wave", "wire", "lazy", "ever", "bark",
  "wish", "ride", "door", "eat", "go", "hear", "be", "cool", "beam",
]);

const AMBIGUOUS_SYMBOLS = new Set([
  "A",
  "I",
  "AI",
  "ALL",
  "ARE",
  "AS",
  "AT",
  "BE",
  "BY",
  "CAN",
  "FOR",
  "HAS",
  "IN",
  "IT",
  "LOW",
  "NOW",
  "ON",
  "OPEN",
  "OR",
  "SAVE",
  "SO",
  "TO",
  "TRY",
  "USA",
  "USD",
]);

const COMPANY_ALIASES = new Map([
  ["adobe", "ADBE"],
  ["alphabet", "GOOGL"],
  ["amazon", "AMZN"],
  ["amd", "AMD"],
  ["american airlines", "AAL"],
  ["american water", "AWK"],
  ["apple", "AAPL"],
  ["bank america", "BAC"],
  ["bank of america", "BAC"],
  ["best buy", "BBY"],
  ["bmw", "BMW.DE"],
  ["byd", "1211.HK"],
  ["canadian solar", "CSIQ"],
  ["exxon", "XOM"],
  ["exxon mobil", "XOM"],
  ["general electric", "GE"],
  ["at and t", "T"],
  ["at t", "T"],
  ["att", "T"],
  ["coca cola", "KO"],
  ["coke", "KO"],
  ["berkshire", "BRK-B"],
  ["berkshire hathaway", "BRK-B"],
  ["boeing", "BA"],
  ["costco", "COST"],
  ["disney", "DIS"],
  ["facebook", "META"],
  ["first solar", "FSLR"],
  ["ford", "F"],
  ["google", "GOOGL"],
  ["home depot", "HD"],
  ["inditex", "ITX.MC"],
  ["intel", "INTC"],
  ["johnson and johnson", "JNJ"],
  ["jpmorgan", "JPM"],
  ["leonardo", "LDO.MI"],
  ["mastercard", "MA"],
  ["meta", "META"],
  ["microsoft", "MSFT"],
  ["munich re", "MUV2.DE"],
  ["netflix", "NFLX"],
  ["nvidia", "NVDA"],
  ["oracle", "ORCL"],
  ["paypal", "PYPL"],
  ["pepsi", "PEP"],
  ["puma", "PUM.DE"],
  ["salesforce", "CRM"],
  ["siemens", "SIE.DE"],
  ["telefonica", "TEF.MC"],
  ["tesla", "TSLA"],
  ["us bank", "USB"],
  ["visa", "V"],
  ["walmart", "WMT"],
]);

// Written in capitals this is still the company's name; the ticker is another company's and is asked for as "$BYD".
const NAMES_LIKE_TICKERS = new Set(["BYD"]);

// Names that mean the company in every language, so "tesla kurs" or "acciones nike" need no further wording.
const COMPANY_NAMES = [
  ...COMPANY_ALIASES.keys(), "aapl", "amzn", "googl", "msft", "nvda", "tsla", "3m", "airbnb", "airbus", "alibaba", "asml", "baidu", "biontech", "broadcom", "coinbase",
  "gamestop", "general motors", "goldman sachs", "ibm", "micron", "moderna", "nestle", "nike", "nintendo", "nokia",
  "novo nordisk", "palantir", "pfizer", "qualcomm", "rivian", "robinhood", "samsung", "shopify", "sony",
  "spotify", "starbucks", "super micro", "toyota", "uber", "xiaomi",
];

// Companies whose first search hit is a foreign listing.
const HOME_LISTINGS = {
  "BBVA.MC": ["bbva"],
  "ENI.MI": ["eni"],
  "ORA.PA": ["orange"],
  "RACE.MI": ["ferrari"],
  "SAN.MC": ["santander", "banco santander"],
  "SAN.PA": ["sanofi"],
  "SAP.DE": ["sap"],
  "STLAM.MI": ["stellantis"],
  "TTE.PA": ["totalenergies"],
};

const companyWords = () => ({
  known: { ...Object.fromEntries(COMPANY_NAMES.map((name) => [name, [name]])), ...HOME_LISTINGS },
});

// Phrases with a gap for any name would take the words around a known one along ("denn eine Apple" in "was kostet
// denn eine Apple Aktie"), so they only count when no phrase for a listed company fits.
async function readCompanyPhrases(ctx) {
  if (typeof ctx?.readFile !== "function") return () => [];
  const phrases = (hasGap, options) => readSearchPhrases({
    pluginId: ctx.pluginId,
    async readFile(name) {
      const rules = JSON.parse(await ctx.readFile(name));
      const asks = Object.entries(rules.asks).filter(([search]) => search.includes("{company}") === hasGap);
      return JSON.stringify({ ...rules, words: hasGap ? {} : rules.words, asks: Object.fromEntries(asks) });
    },
  }, options);
  const [listed, unlisted] = await Promise.all([phrases(false, { words: companyWords }), phrases(true)]);
  return (query) => {
    const found = listed(query);
    return [...found, ...unlisted(query).filter(({ lang }) => !found.some((one) => one.lang === lang))];
  };
}

const STOOQ_SUFFIX_META = {
  US: { currency: "USD", exchange: "US" },
  UK: { currency: "GBP", exchange: "LSE" },
  JP: { currency: "JPY", exchange: "TSE" },
  HK: { currency: "HKD", exchange: "HKEX" },
  PL: { currency: "PLN", exchange: "WSE" },
  DE: { currency: "EUR", exchange: "Germany" },
  FR: { currency: "EUR", exchange: "France" },
  CA: { currency: "CAD", exchange: "Canada" },
  AU: { currency: "AUD", exchange: "Australia" },
};

const EXCHANGE_LABELS = {
  NMS: "NasdaqGS",
  NGM: "NasdaqGM",
  NCM: "NasdaqCM",
  NAS: "Nasdaq",
  NYQ: "NYSE",
  ASE: "NYSE American",
  PCX: "NYSE Arca",
  PNK: "OTC",
};

// The limit runs until the answer has been read, not only until it starts.
async function fetchWithTimeout(doFetch, url, init = {}) {
  const failed = (why) => console.warn(`[stocks] ${new URL(url).hostname} did not answer: ${why}`);
  try {
    const response = await doFetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (response && !response.ok) failed(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${REQUEST_TIMEOUT_MS / 1000} s` : error?.message || error);
    throw error;
  }
}

export const slot = {
  id: "stocks",
  name: PLUGIN_NAME,
  description:
    "Shows no-key stock quotes for explicit ticker and company-share queries using server-side Yahoo Finance data with Stooq fallback.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  waitForResults: true,
  settingsSchema: [
    {
      key: "liveUpdates",
      label: "Live price updates",
      type: "toggle",
      default: "true",
      description:
        "Refresh the quote while the card is visible (uses extra Yahoo Finance requests).",
    },
    {
      key: "liveUpdateIntervalSeconds",
      label: "Update interval (seconds)",
      type: "select",
      options: ["5", "10", "15", "30", "60"],
      default: "10",
      description: "How often to poll for a fresh price when live updates are on.",
    },
  ],

  configure(settings) {
    liveUpdatesEnabled =
      settings?.liveUpdates !== false && settings?.liveUpdates !== "false";
    const seconds = parseInt(settings?.liveUpdateIntervalSeconds, 10);
    liveUpdateIntervalMs = [5, 10, 15, 30, 60].includes(seconds)
      ? seconds * 1000
      : DEFAULT_LIVE_INTERVAL_MS;
  },

  async init(ctx) {
    templateHtml = ctx?.template || "";
    if (!templateHtml && typeof ctx?.readFile === "function") {
      templateHtml = await ctx.readFile("template.html");
    }
    if (typeof ctx?.fetch === "function") {
      pluginFetch = (...args) => ctx.fetch(...args);
    }
    quoteCache = createExtensionCache(
      ctx,
      "ext:stocks:quotes",
      CACHE_TTL_MS,
    );
    inOtherLanguages = await readCompanyPhrases(ctx);
  },

  trigger(query) {
    return readQuery(query) !== null || shouldConsiderResultHints(query);
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };

    const search = readQuery(query)?.search ?? query;
    const parsedRequest = parseStockQuery(search);
    if (!parsedRequest && !shouldConsiderResultHints(query)) return { html: "" };
    const resultRequest = parseYahooResultRequest(
      context?.results,
      search,
      parsedRequest,
    );
    const request = resultRequest || parsedRequest;
    if (!request) return { html: "" };

    const doFetch =
      typeof context?.fetch === "function"
        ? (...args) => context.fetch(...args)
        : pluginFetch;
    if (!doFetch) return { html: "" };

    try {
      const quote = await getCachedQuote(request, doFetch);
      if (!quote) return { html: "" };

      return {
        title: "",
        html: renderQuote(quote),
      };
    } catch {
      return { html: "" };
    }
  },
};

export default slot;

export const routes = [
  {
    path: "chart",
    method: "get",
    rateLimit: true,
    handler: handleChartRoute,
  },
  {
    // No rate limit: an open card asks every few seconds, which would use it up within the hour.
    path: "quote",
    method: "get",
    handler: handleQuoteRoute,
  },
];

async function getCachedQuote(request, doFetch) {
  const key = `stocks:${request.name ? "name" : request.kind}:${request.symbol || request.target}`;
  const cached = await cacheGet(quoteCache, key);
  if (cached) return cached;

  const quote = await resolveQuote(request, doFetch);
  if (quote) await cacheSet(quoteCache, key, quote, CACHE_TTL_MS);
  return quote;
}

async function getLiveQuote(symbol, doFetch) {
  const key = `stocks:live:${symbol}`;
  const cached = await cacheGet(quoteCache, key);
  if (cached) return cached;

  const quote = await resolveQuote({ kind: "symbol", symbol }, doFetch);
  if (quote) await cacheSet(quoteCache, key, quote, LIVE_CACHE_TTL_MS);
  return quote;
}

function serializeLiveQuote(quote) {
  const change = Number(quote.change);
  const trend = change > 0 ? "up" : change < 0 ? "down" : "flat";
  return {
    ok: true,
    symbol: quote.symbol,
    price: quote.price,
    priceHint: quote.priceHint,
    currency: quote.currency,
    change: quote.change,
    changePercent: quote.changePercent,
    previousClose: quote.previousClose,
    asOf: quote.asOf,
    marketState: quote.marketState,
    marketOpen: isMarketOpen(quote.marketStateCode),
    trend,
    // The point is stamped with the quote's own time: after the close that is
    // the closing print, not the moment the browser happened to poll.
    chartPoint: Number.isFinite(quote.price)
      ? { price: quote.price, time: Number(quote.asOfTime) || 0 }
      : null,
  };
}

async function getCachedChartSeries(symbol, period, doFetch) {
  const key = `stocks:chart:${symbol}:${period}`;
  const cached = await cacheGet(quoteCache, key);
  if (cached) return cached;

  const chart = await fetchYahooChartSeries(symbol, period, doFetch);
  if (chart) await cacheSet(quoteCache, key, chart, CACHE_TTL_MS);
  return chart;
}

async function resolveQuote(request, doFetch) {
  let symbol = request.symbol || "";
  let searchQuote = null;
  let resolvedByAlias = false;

  if (request.kind === "company") {
    // A household name has one listing people mean; search only fills it in.
    symbol = COMPANY_ALIASES.get(normalizeWords(request.target)) || "";
    resolvedByAlias = Boolean(symbol);
    searchQuote = resolvedByAlias
      ? await findExactYahooQuote(symbol, doFetch)
      : await findYahooQuote(request.target, doFetch);
    if (searchQuote?.symbol) symbol = searchQuote.symbol;
  } else if (request.name) {
    searchQuote = await findNamedYahooQuote(symbol, request.name, doFetch);
    if (searchQuote) symbol = searchQuote.symbol;
  } else {
    searchQuote = await findExactYahooQuote(symbol, doFetch);
  }

  if (!symbol) return null;

  const yahooQuote = await fetchYahooChart(symbol, searchQuote, doFetch);
  if (yahooQuote) return yahooQuote;

  if (request.kind === "symbol" || resolvedByAlias || searchQuote?.symbol) {
    return fetchStooqQuote(symbol, searchQuote, doFetch);
  }

  return null;
}

function parseStockQuery(value) {
  const raw = String(value || "").trim();
  if (raw.length < 2 || raw.length > 160) return null;
  if (/^https?:\/\//i.test(raw) || OTHER_MEANING_RX.test(raw)) return null;

  const cashtag = raw.match(CASH_TAG_RX);
  if (cashtag) {
    const symbol = normalizeSymbol(cashtag[1], { allowAmbiguous: true });
    return symbol ? { kind: "symbol", symbol, explicit: true } : null;
  }

  const bangMatch = raw.match(BANG_PREFIX_RX);
  if (bangMatch) {
    const target = cleanupTarget(raw.replace(BANG_PREFIX_RX, ""));
    if (!target) return null;
    const symbol = symbolFromSingleToken(target, { allowLowercase: true });
    if (symbol) return { kind: "symbol", symbol, explicit: true };
    if (isRejectedCompanyTarget(target)) return null;
    return { kind: "company", target, explicit: false };
  }

  const hasStockWord = STOCK_WORD_RX.test(raw);
  const hasPriceWord = PRICE_WORD_RX.test(raw);
  if (!hasStockWord && !hasPriceWord) return null;

  const explicitSymbol = normalizeSymbol(raw.match(NUMBERED_SYMBOL_RX)?.[1]) || extractExplicitSymbol(raw, hasPriceWord);
  if (NAMES_LIKE_TICKERS.has(explicitSymbol)) {
    return { kind: "company", target: explicitSymbol, explicit: false };
  }
  if (explicitSymbol) {
    return { kind: "symbol", symbol: explicitSymbol, explicit: true };
  }

  if (!hasStockWord) return null;

  const target = cleanupTarget(raw);
  if (!target || isRejectedCompanyTarget(target)) return null;
  if (isCommonWordTarget(target)) return null;

  const contextualSymbol = symbolFromStockTarget(target);
  if (contextualSymbol) {
    // Typed in lower case it may be a company's name instead: "nike stock".
    const maybeName = target !== target.toUpperCase() && /^[a-z]+$/i.test(target);
    return { kind: "symbol", symbol: contextualSymbol, explicit: true, ...(maybeName && { name: target }) };
  }

  const upperTarget = symbolFromSingleToken(target, { allowLowercase: false });
  if (upperTarget && !NAMES_LIKE_TICKERS.has(upperTarget)) {
    return { kind: "symbol", symbol: upperTarget, explicit: true };
  }

  return { kind: "company", target, explicit: false };
}

// "aktienkurs tesla" is answered as "tesla stock".
const readQuery = (query) => pickSearch(query, inOtherLanguages, (search) => parseStockQuery(search) !== null);

function shouldConsiderResultHints(value) {
  const raw = String(value || "").trim();
  if (raw.length < 2 || raw.length > 160) return false;
  if (/^https?:\/\//i.test(raw) || OTHER_MEANING_RX.test(raw)) return false;
  // Only Latin letters are compared below, so "apple 手机" would count as the company alone.
  if (/[\p{Script=Cyrillic}\p{Script=Han}]/u.test(raw)) return false;
  const target = cleanupTarget(raw) || raw;
  if (/^[A-Z][a-z]$/.test(target)) return false;
  const normalized = normalizeWords(target);
  if (!normalized || isRejectedCompanyTarget(normalized)) return false;
  if (isCommonWordTarget(target)) return false;
  if (
    target !== target.toUpperCase() &&
    BARE_WORD_TICKERS.has(normalized) &&
    !STOCK_WORD_RX.test(raw) &&
    !PRICE_WORD_RX.test(raw)
  ) {
    return false;
  }
  if (COMPANY_ALIASES.has(normalized)) return true;
  if (!/^[A-Za-z][A-Za-z0-9.-]{1,4}$/.test(target)) return false;
  return Boolean(symbolFromSingleToken(target, { allowLowercase: true }));
}

function parseYahooResultRequest(results, query, parsedRequest) {
  if (!Array.isArray(results)) return null;

  const rawQuery = String(query || "").trim();
  const cleanedQuery = cleanupTarget(rawQuery) || rawQuery;
  const normalizedTarget = normalizeCompanyName(
    parsedRequest?.target || cleanedQuery,
  );
  const querySymbol =
    parsedRequest?.kind === "symbol"
      ? parsedRequest.symbol
      : symbolFromSingleToken(cleanedQuery, {
          allowLowercase: true,
          allowAmbiguous: true,
        });
  const candidates = [];

  results.slice(0, 10).forEach((result, index) => {
    const symbol = extractYahooFinanceSymbol(result?.url);
    if (!symbol) return;

    const score = scoreYahooResultHint({
      result,
      index,
      symbol,
      querySymbol,
      normalizedTarget,
      parsedRequest,
    });
    if (score > 0) candidates.push({ symbol, score });
  });

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  return best && best.score >= 100
    ? {
        kind: "symbol",
        symbol: best.symbol,
        explicit: false,
        source: "result",
      }
    : null;
}

function scoreYahooResultHint({
  result,
  index,
  symbol,
  querySymbol,
  normalizedTarget,
  parsedRequest,
}) {
  const normalizedSymbol = String(symbol || "").toUpperCase();
  const normalizedQuerySymbol = String(querySymbol || "").toUpperCase();

  if (
    parsedRequest?.kind === "symbol" &&
    normalizedSymbol !== String(parsedRequest.symbol || "").toUpperCase()
  ) {
    return 0;
  }

  const resultText = normalizeCompanyName(
    [
      result?.title,
      result?.snippet,
      result?.description,
      result?.content,
    ]
      .filter(Boolean)
      .join(" "),
  );
  let score = Math.max(0, 40 - index * 4);

  if (normalizedQuerySymbol && normalizedSymbol === normalizedQuerySymbol) {
    score += 300;
  }
  if (
    normalizedTarget &&
    (
      resultText === normalizedTarget ||
      containsNormalizedPhrase(resultText, normalizedTarget)
    )
  ) {
    score += 180;
  } else if (
    normalizedTarget &&
    containsAllWords(resultText, normalizedTarget)
  ) {
    score += 100;
  }

  if (
    resultText &&
    new RegExp(
      `(?:^|[^A-Z0-9])${escapeRegExp(normalizedSymbol)}(?:[^A-Z0-9]|$)`,
      "i",
    ).test(resultText)
  ) {
    score += 30;
  }

  return score;
}

async function handleChartRoute(request) {
  try {
    const url = new URL(request.url);
    const symbol = normalizeSymbol(url.searchParams.get("symbol"), {
      allowAmbiguous: true,
    });
    const period = normalizeChartPeriod(url.searchParams.get("period"));

    if (!symbol || !period) {
      return jsonResponse(
        {
          ok: false,
          error: "Missing or unsupported chart parameters",
        },
        400,
      );
    }

    const chart = await getCachedChartSeries(symbol, period, pluginFetch);
    if (!chart) {
      return jsonResponse(
        {
          ok: false,
          error: "Chart data unavailable",
        },
        502,
      );
    }

    return jsonResponse({
      ok: true,
      ...chart,
    });
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "Internal error while fetching chart data",
      },
      500,
    );
  }
}

async function handleQuoteRoute(request) {
  try {
    const url = new URL(request.url);
    const symbol = normalizeSymbol(url.searchParams.get("symbol"), {
      allowAmbiguous: true,
    });
    if (!symbol) {
      return jsonResponse(
        {
          ok: false,
          error: "Missing or invalid symbol",
        },
        400,
      );
    }

    const quote = await getLiveQuote(symbol, pluginFetch);
    if (!quote) {
      return jsonResponse(
        {
          ok: false,
          error: "Quote unavailable",
        },
        502,
      );
    }

    return jsonResponse(serializeLiveQuote(quote));
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "Internal error while fetching quote data",
      },
      500,
    );
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function extractYahooFinanceSymbol(url) {
  try {
    const parsed = new URL(String(url || ""));
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (hostname !== "finance.yahoo.com") return "";

    const parts = parsed.pathname.split("/").filter(Boolean);
    const quoteIndex = parts.findIndex((part) => part.toLowerCase() === "quote");
    if (quoteIndex === -1 || !parts[quoteIndex + 1]) return "";

    const decoded = decodeURIComponent(parts[quoteIndex + 1]);
    if (
      decoded.startsWith("^") ||
      decoded.includes("=") ||
      /-(USD|USDT|EUR|GBP|JPY|BTC|ETH)$/i.test(decoded)
    ) {
      return "";
    }

    return normalizeSymbol(decoded, { allowAmbiguous: true });
  } catch {
    return "";
  }
}

function extractExplicitSymbol(raw, allowPriceOnly) {
  const prefixPattern = allowPriceOnly
    ? /\b(?:stock|stocks|quote|ticker|share|shares|price|prices)\b\s+(?:for\s+)?([A-Z][A-Z0-9.-]{0,11})\b/
    : /\b(?:stock|stocks|quote|ticker|share|shares)\b\s+(?:for\s+)?([A-Z][A-Z0-9.-]{0,11})\b/;
  const suffixPattern = allowPriceOnly
    ? /\b([A-Z][A-Z0-9.-]{0,11})\b\s+(?:stock|stocks|quote|ticker|share|shares|price|prices)\b/
    : /\b([A-Z][A-Z0-9.-]{0,11})\b\s+(?:stock|stocks|quote|ticker|share|shares)\b/;

  const prefix = raw.match(prefixPattern);
  if (prefix) {
    const symbol = normalizeSymbol(prefix[1], { allowAmbiguous: false });
    if (symbol) return symbol;
  }

  const suffix = raw.match(suffixPattern);
  if (suffix) {
    const symbol = normalizeSymbol(suffix[1], { allowAmbiguous: false });
    if (symbol) return symbol;
  }

  return "";
}

function normalizeChartPeriod(value) {
  const period = String(value || "1d")
    .trim()
    .toLowerCase();
  if (period === "1m") return "1mo";
  if (period === "6m") return "6mo";
  if (period === "12m") return "1y";
  if (period === "60m") return "5y";
  return STOCK_CHART_PERIODS[period] ? period : "";
}

function symbolFromSingleToken(value, options = {}) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^\$/, "")
    .replace(/[?!.,;:]+$/g, "");
  if (!/^[A-Za-z][A-Za-z0-9.-]{0,11}$/.test(cleaned)) return "";
  if (!options.allowLowercase && cleaned !== cleaned.toUpperCase()) return "";
  return normalizeSymbol(cleaned, options);
}

function symbolFromStockTarget(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^\$/, "")
    .replace(/[?!.,;:]+$/g, "");
  if (!cleaned || COMPANY_ALIASES.has(normalizeWords(cleaned))) return "";

  const isUppercase = cleaned === cleaned.toUpperCase();
  const hasExchangeSeparator = /[.-]/.test(cleaned);
  if (!isUppercase && cleaned.length > 5 && !hasExchangeSeparator) return "";

  return symbolFromSingleToken(cleaned, { allowLowercase: true });
}

function normalizeSymbol(value, options = {}) {
  const symbol = String(value || "")
    .trim()
    .replace(/^\$/, "")
    .replace(/\s+/g, "")
    .toUpperCase();

  if (!/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(symbol) || !/[A-Z]/.test(symbol)) {
    return "";
  }
  if (!options.allowAmbiguous && AMBIGUOUS_SYMBOLS.has(symbol)) return "";
  // Yahoo writes share classes with a dash: BRK.B is BRK-B.
  return symbol.replace(/^([A-Z]{1,4})\.([AB])$/, "$1-$2");
}

function cleanupTarget(raw) {
  return String(raw || "")
    .replace(BANG_PREFIX_RX, "")
    .replace(CASH_TAG_RX, " ")
    .replace(
      /\b(what(?:'s|s| is)?|show|show me|get|latest|current|today|now|the|a|an|of|for|on|about|please)\b/gi,
      " ",
    )
    .replace(
      /\b(stock|stocks|share|shares|equity|equities|quote|ticker|price|prices|company)\b/gi,
      " ",
    )
    .replace(/[?!,;:(){}\[\]"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRejectedCompanyTarget(target) {
  const normalized = normalizeWords(target);
  if (!normalized || normalized.length < 2) return true;
  if (NON_STOCK_TARGETS.has(normalized) || BAD_COMPANY_TARGETS.has(normalized)) {
    return true;
  }
  const words = normalized.split(" ");
  if (words.some((word) => NON_FINANCE_CONTEXT_WORDS.has(word))) return true;
  if (words.every((word) => BAD_COMPANY_TARGETS.has(word))) return true;
  if (words.some((word) => NON_STOCK_TARGETS.has(word))) return true;
  return false;
}

function isCommonWordTarget(target) {
  const cleaned = String(target || "").trim();
  if (!cleaned || cleaned === cleaned.toUpperCase()) return false;
  const normalized = normalizeWords(cleaned);
  // "Best Buy" and "First Solar" are made of nothing but common words.
  if (COMPANY_ALIASES.has(normalized)) return false;
  const words = normalized.split(" ").filter(Boolean);
  return (
    words.some((word) => COMMON_WORD_TARGETS.has(word)) &&
    words.every((word) => COMMON_WORD_TARGETS.has(word) || /^\d+$/.test(word))
  );
}

async function findExactYahooQuote(symbol, doFetch) {
  const quotes = await fetchYahooSearch(symbol, doFetch);
  if (!quotes?.length) return null;

  const normalized = symbol.toUpperCase();
  return (
    quotes.find(
      (quote) =>
        String(quote.symbol || "").toUpperCase() === normalized &&
        isAcceptedYahooQuote(quote),
    ) || null
  );
}

// A lower-case word is a ticker ("nke") or a company ("nike"). The ticker wins
// unless its company goes by another name while a different one has exactly this.
async function findNamedYahooQuote(symbol, name, doFetch) {
  const quotes = await fetchYahooSearch(symbol, doFetch);
  if (!quotes?.length) return null;
  const exact = quotes.find((quote) =>
    String(quote.symbol || "").toUpperCase() === symbol && isAcceptedYahooQuote(quote)) || null;
  const word = normalizeWords(name);
  const best = bestYahooQuote(quotes, word);
  const names = (quote) => [quote?.shortname, quote?.longname].map((value) => normalizeCompanyName(value || ""));
  if (!exact) return best && names(best).some((value) => value.split(" ").includes(word)) ? best : null;
  const exactIsNamed = names(exact).some((value) => containsAllWords(value, word));
  return !exactIsNamed && best && names(best).includes(word) ? best : exact;
}

async function findYahooQuote(target, doFetch) {
  const quotes = await fetchYahooSearch(target, doFetch);
  return quotes?.length ? bestYahooQuote(quotes, normalizeWords(target)) : null;
}

// Yahoo lists the main listing first, ahead of preferred shares, foreign
// listings and certificates. Keep its order and only check that the name fits,
// so "coca cola" is not answered with one of its bottlers.
function bestYahooQuote(quotes, normalizedTarget) {
  return quotes.filter(isAcceptedYahooQuote).find((quote) =>
    normalizeWords(quote.symbol || "") === normalizedTarget ||
    [quote.shortname, quote.longname].some((name) =>
      containsAllWords(normalizeCompanyName(name || ""), normalizedTarget) ||
      containsAllWords(normalizeWords(name || ""), normalizedTarget))) || null;
}

async function fetchYahooQuoteSnapshot(symbol, doFetch) {
  try {
    const params = new URLSearchParams({
      symbols: symbol,
      formatted: "false",
    });
    const response = await fetchWithTimeout(
      doFetch,
      `${YAHOO_QUOTE_URL}?${params}`,
      { headers: REQUEST_HEADERS },
    );
    if (!response?.ok) return null;
    const data = await response.json();
    const quote = data?.quoteResponse?.result?.[0];
    return quote && isAcceptedYahooQuote(quote) ? quote : null;
  } catch {
    return null;
  }
}

async function fetchYahooSearch(query, doFetch) {
  try {
    const params = new URLSearchParams({
      q: query,
      quotes_count: "8",
      news_count: "0",
      lists_count: "0",
      enableFuzzyQuery: "false",
    });
    const response = await fetchWithTimeout(
      doFetch,
      `${YAHOO_SEARCH_URL}?${params}`,
      { headers: REQUEST_HEADERS },
    );
    if (!response?.ok) return null;
    const data = await response.json();
    return Array.isArray(data?.quotes) ? data.quotes : null;
  } catch {
    return null;
  }
}

function isAcceptedYahooQuote(quote) {
  const type = String(quote?.quoteType || quote?.typeDisp || "").toUpperCase();
  const symbol = String(quote?.symbol || "");
  if (!symbol || symbol.includes("=") || symbol.startsWith("^")) return false;
  if (/-(USD|USDT|EUR|GBP|JPY|BTC|ETH)$/i.test(symbol)) return false;
  if (REJECTED_QUOTE_TYPES.has(type)) return false;
  if (type && !ACCEPTED_QUOTE_TYPES.has(type)) return false;
  return true;
}

async function fetchYahooChart(symbol, searchQuote, doFetch) {
  try {
    const params = new URLSearchParams({
      interval: "5m",
      range: "1d",
      includePrePost: "false",
    });
    const [snapshot, response] = await Promise.all([
      fetchYahooQuoteSnapshot(symbol, doFetch),
      fetchWithTimeout(
        doFetch,
        `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?${params}`,
        { headers: REQUEST_HEADERS },
      ),
    ]);
    if (!response?.ok) return null;
    const data = await response.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta || {};
    if (!result || !isAcceptedYahooInstrument(meta, searchQuote, snapshot)) {
      return null;
    }

    const intraday = extractYahooIntradayStats(result);
    const price = firstFinite(
      snapshot?.regularMarketPrice,
      meta.regularMarketPrice,
      meta.previousClose,
      lastFinite(result.indicators?.quote?.[0]?.close),
    );
    if (!Number.isFinite(price)) return null;

    const previousClose = firstFinite(
      snapshot?.regularMarketPreviousClose,
      meta.chartPreviousClose,
      meta.previousClose,
      searchQuote?.regularMarketPreviousClose,
    );
    const change = Number.isFinite(previousClose) ? price - previousClose : null;
    const changePercent =
      Number.isFinite(change) && previousClose
        ? (change / previousClose) * 100
        : null;
    const chartPoints = extractYahooChartPoints(result);
    const exchange =
      meta.fullExchangeName ||
      searchQuote?.exchDisp ||
      EXCHANGE_LABELS[meta.exchangeName] ||
      meta.exchangeName ||
      searchQuote?.exchange ||
      "";
    const annualDividendRate = firstFinite(
      snapshot?.dividendRate,
      snapshot?.trailingAnnualDividendRate,
    );
    const marketStateCode = resolveMarketStateCode(
      snapshot?.marketState || searchQuote?.marketState || meta.marketState,
      meta.currentTradingPeriod,
    );
    const asOfTime = firstFinite(
      snapshot?.regularMarketTime,
      meta.regularMarketTime,
    );

    return {
      symbol: String(
        snapshot?.symbol || meta.symbol || searchQuote?.symbol || symbol,
      ).toUpperCase(),
      name:
        snapshot?.longName ||
        snapshot?.shortName ||
        searchQuote?.longname ||
        searchQuote?.shortname ||
        meta.longName ||
        meta.shortName ||
        symbol,
      price,
      priceHint: firstFinite(snapshot?.priceHint, meta.priceHint),
      currency: snapshot?.currency || meta.currency || searchQuote?.currency || "",
      change,
      changePercent,
      previousClose,
      open: firstFinite(
        snapshot?.regularMarketOpen,
        meta.regularMarketOpen,
        intraday.open,
      ),
      high: firstFinite(
        snapshot?.regularMarketDayHigh,
        meta.regularMarketDayHigh,
        intraday.high,
      ),
      low: firstFinite(
        snapshot?.regularMarketDayLow,
        meta.regularMarketDayLow,
        intraday.low,
      ),
      volume: firstFinite(
        snapshot?.regularMarketVolume,
        meta.regularMarketVolume,
        intraday.volume,
      ),
      averageVolume: firstFinite(
        snapshot?.averageDailyVolume3Month,
        snapshot?.averageVolume,
      ),
      averageVolume10Day: firstFinite(snapshot?.averageDailyVolume10Day),
      marketCap: firstFinite(snapshot?.marketCap),
      peRatio: firstFinite(snapshot?.trailingPE, snapshot?.forwardPE),
      fiftyTwoWeekHigh: firstFinite(snapshot?.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: firstFinite(snapshot?.fiftyTwoWeekLow),
      dividendYield: normalizeDividendYield(
        snapshot?.dividendYield,
        snapshot?.trailingAnnualDividendYield,
      ),
      annualDividendRate,
      quarterlyDividendAmount: Number.isFinite(annualDividendRate)
        ? annualDividendRate / 4
        : null,
      bid: firstFinite(snapshot?.bid),
      ask: firstFinite(snapshot?.ask),
      epsTrailingTwelveMonths: firstFinite(snapshot?.epsTrailingTwelveMonths),
      beta: firstFinite(snapshot?.beta),
      sharesOutstanding: firstFinite(snapshot?.sharesOutstanding),
      fiftyDayAverage: firstFinite(snapshot?.fiftyDayAverage),
      twoHundredDayAverage: firstFinite(snapshot?.twoHundredDayAverage),
      exDividendDate: formatYahooTime(snapshot?.exDividendDate, {
        dateOnly: true,
      }),
      sector: snapshot?.sector || searchQuote?.sector || "",
      industry: snapshot?.industry || searchQuote?.industry || "",
      quoteType: formatQuoteType(
        snapshot?.typeDisp ||
          searchQuote?.typeDisp ||
          snapshot?.quoteType ||
          searchQuote?.quoteType ||
          meta.instrumentType,
      ),
      exchange:
        snapshot?.fullExchangeName ||
        snapshot?.exchange ||
        snapshot?.exchangeName ||
        exchange,
      marketState: formatMarketState(marketStateCode),
      marketStateCode,
      asOf: formatYahooTime(asOfTime),
      asOfTime,
      sourceLabel: t("sourceLabel"),
      sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`,
      chartPoints,
      chartLabel: chartPoints.length > 2 ? "1D" : "",
    };
  } catch {
    return null;
  }
}

async function fetchYahooChartSeries(symbol, period, doFetch) {
  const config = STOCK_CHART_PERIODS[period];
  if (!config) return null;

  try {
    const params = new URLSearchParams({
      interval: config.interval,
      range: config.range,
      includePrePost: "false",
    });
    const response = await fetchWithTimeout(
      doFetch,
      `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?${params}`,
      { headers: REQUEST_HEADERS },
    );
    if (!response?.ok) return null;

    const data = await response.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta || {};
    if (!result || !isAcceptedYahooInstrument(meta, null, null)) return null;

    const points = extractYahooChartPoints(result);
    if (points.length < 2) return null;

    return {
      symbol: String(meta.symbol || symbol).toUpperCase(),
      period,
      label: config.label,
      currency: meta.currency || "",
      priceHint: firstFinite(meta.priceHint),
      previousClose: firstFinite(
        meta.chartPreviousClose,
        meta.previousClose,
        meta.regularMarketPreviousClose,
      ),
      asOf: formatYahooTime(meta.regularMarketTime),
      points,
    };
  } catch {
    return null;
  }
}

function isAcceptedYahooInstrument(meta, searchQuote, snapshot) {
  const metaType = String(meta?.instrumentType || "").toUpperCase();
  const quoteType = String(searchQuote?.quoteType || "").toUpperCase();
  const snapshotType = String(snapshot?.quoteType || "").toUpperCase();
  if (
    REJECTED_QUOTE_TYPES.has(metaType) ||
    REJECTED_QUOTE_TYPES.has(quoteType) ||
    REJECTED_QUOTE_TYPES.has(snapshotType)
  ) {
    return false;
  }
  if (quoteType && !ACCEPTED_QUOTE_TYPES.has(quoteType)) return false;
  if (snapshotType && !ACCEPTED_QUOTE_TYPES.has(snapshotType)) return false;
  return true;
}

function extractYahooChartPoints(result) {
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const close = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(close)) return [];

  return close
    .map((price, index) => ({
      price: Number(price),
      time: Number(timestamps[index] || 0),
    }))
    .filter((point) => Number.isFinite(point.price) && point.price > 0);
}

function extractYahooIntradayStats(result) {
  const quote = result?.indicators?.quote?.[0] || {};
  return {
    open: firstFiniteFromArray(quote.open),
    high: maxFinite(quote.high),
    low: minFinite(quote.low),
    volume: sumFinite(quote.volume),
  };
}

async function fetchStooqQuote(symbol, searchQuote, doFetch) {
  const candidates = stooqSymbolCandidates(symbol);
  for (const candidate of candidates) {
    const quote = await fetchStooqCandidate(candidate, symbol, searchQuote, doFetch);
    if (quote) return quote;
  }
  return null;
}

async function fetchStooqCandidate(stooqSymbol, displaySymbol, searchQuote, doFetch) {
  try {
    const params = new URLSearchParams({
      s: stooqSymbol.toLowerCase(),
      f: "sd2t2ohlcvnp",
      h: "",
      e: "csv",
    });
    const response = await fetchWithTimeout(
      doFetch,
      `${STOOQ_QUOTE_URL}?${params}`,
      { headers: REQUEST_HEADERS },
    );
    if (!response?.ok) return null;
    const text = await response.text();
    const rows = parseCsv(text);
    const row = rows[0];
    if (!row || !row.Symbol || row.Close === "N/D") return null;

    const price = toNumber(row.Close);
    const previousClose = toNumber(row.Prev);
    if (!Number.isFinite(price)) return null;

    const change = Number.isFinite(previousClose) ? price - previousClose : null;
    const changePercent =
      Number.isFinite(change) && previousClose
        ? (change / previousClose) * 100
        : null;
    const suffix = String(row.Symbol || "").split(".").pop().toUpperCase();
    const suffixMeta = STOOQ_SUFFIX_META[suffix] || {};
    const chartPoints = [
      toNumber(row.Open),
      toNumber(row.Low),
      toNumber(row.High),
      price,
    ].filter(Number.isFinite);

    return {
      symbol: displaySymbolForStooq(row.Symbol, displaySymbol),
      name:
        searchQuote?.longname ||
        searchQuote?.shortname ||
        formatCompanyDisplayName(row.Name) ||
        displaySymbol,
      price,
      priceHint: null,
      currency: suffixMeta.currency || "",
      change,
      changePercent,
      previousClose,
      open: toNumber(row.Open),
      high: toNumber(row.High),
      low: toNumber(row.Low),
      volume: toNumber(row.Volume),
      exchange: suffixMeta.exchange || suffix || "",
      marketState: t("delayedQuote"),
      asOf: formatStooqTime(row.Date, row.Time),
      sourceLabel: "Stooq",
      sourceUrl: `https://stooq.com/q/?s=${encodeURIComponent(row.Symbol)}`,
      chartPoints: chartPoints.map((point) => ({ price: point })),
      chartLabel: chartPoints.length > 2 ? "Range" : "",
    };
  } catch {
    return null;
  }
}

function stooqSymbolCandidates(symbol) {
  const base = String(symbol || "").trim().toUpperCase();
  if (!base) return [];

  const normalizedClass = base.replace("-", ".");
  const candidates = new Set();
  candidates.add(normalizedClass);

  if (!base.includes(".") && !base.includes("-")) {
    candidates.add(`${base}.US`);
  } else if (/^[A-Z]+-[A-Z]$/.test(base)) {
    candidates.add(`${normalizedClass}.US`);
  }

  return [...candidates];
}

function parseCsv(text) {
  const rows = String(text || "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseCsvLine);
  if (rows.length < 2) return [];

  const headers = rows[0];
  return rows.slice(1).map((values) => {
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] || "";
    });
    return row;
  });
}

function parseCsvLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && line[i + 1] === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  values.push(current);
  return values;
}

function renderQuote(quote) {
  const trend = quote.change > 0 ? "up" : quote.change < 0 ? "down" : "flat";
  const replacements = {
    trend,
    symbol: escapeHtml(quote.symbol),
    symbol_attr: escapeAttr(quote.symbol),
    company: escapeHtml(quote.name),
    price: escapeHtml(formatPrice(quote.price, quote.priceHint)),
    currency: escapeHtml(quote.currency || "Quote"),
    price_hint: Number.isFinite(quote.priceHint)
      ? escapeAttr(String(quote.priceHint))
      : "",
    change: escapeHtml(formatChange(quote.change, quote.changePercent)),
    exchange: escapeHtml(quote.exchange || "Exchange unavailable"),
    source_label: escapeHtml(quote.sourceLabel || t("source")),
    source_url: escapeHtml(quote.sourceUrl),
    sparkline: renderSparkline(quote.chartPoints, trend, quote.chartLabel),
    mini: renderMiniLine(quote.chartPoints),
    stats: renderStats(quote, trend),
    details: renderDetails(quote),
    live_updates: liveUpdatesEnabled ? "true" : "false",
    market_open: String(isMarketOpen(quote.marketStateCode) ?? ""),
    live_interval_ms: String(liveUpdateIntervalMs),
    initial_price: escapeAttr(String(quote.price)),
    initial_chart: escapeAttr(JSON.stringify({
      ok: true,
      symbol: quote.symbol,
      period: "1d",
      label: "1D",
      currency: quote.currency || "",
      priceHint: quote.priceHint,
      previousClose: quote.previousClose,
      asOf: quote.asOf,
      points: quote.chartPoints || [],
    })),
  };

  if (!templateHtml) {
    return `<div class="stocks-card"><strong>${replacements.symbol}</strong> ${replacements.price}</div>`;
  }

  let html = templateHtml;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.replaceAll(`{{${key}}}`, value);
  }
  return html;
}

function renderStats(quote, _trend) {
  if (!quote.price || !quote.chartPoints || quote.chartPoints.length < 2) return "";
  const priceHint = quote.priceHint;
  const change = quote.change;
  const changePercent = quote.changePercent;
  const sign = change >= 0 ? "+" : "";
  const trendClass = change >= 0 ? "stocks-chart-stat-value--up" : "stocks-chart-stat-value--down";
  
  const prices = quote.chartPoints.map((p) => Number(p.price)).filter(Number.isFinite);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const last = prices[prices.length - 1];
  // No previous close (an IPO's first day, Stooq "N/D") means no change figure;
  // render the rest of the stats rather than throwing and dropping the card.
  const changeHtml = Number.isFinite(changePercent)
    ? `
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("change"))}</span>
      <span class="stocks-chart-stat-value ${trendClass}">${sign}${formatSignedPercent(changePercent)}</span>
    </div>`
    : "";

  return `
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("low"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(low, priceHint))}</span>
    </div>
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("high"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(high, priceHint))}</span>
    </div>
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("last"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(last, priceHint))}</span>
    </div>${changeHtml}
  `;
}

function renderDetails(quote) {
  const priceHint = quote.priceHint;
  const rows = [
    [t("open"), formatMaybePrice(quote.open, priceHint)],
    [t("high"), formatMaybePrice(quote.high, priceHint)],
    [t("low"), formatMaybePrice(quote.low, priceHint)],
    [t("prevClose"), formatMaybePrice(quote.previousClose, priceHint)],
    [t("dayRange"), formatDayRange(quote.low, quote.high, priceHint)],
    [t("high52w"), formatMaybePrice(quote.fiftyTwoWeekHigh, priceHint)],
    [t("low52w"), formatMaybePrice(quote.fiftyTwoWeekLow, priceHint)],
    [t("mktCap"), formatLargeNumber(quote.marketCap)],
    [t("peRatio"), formatRatio(quote.peRatio)],
    [t("divYield"), formatPercentValue(quote.dividendYield)],
    [t("qtrlyDivAmt"), formatMaybePrice(quote.quarterlyDividendAmount, priceHint)],
    [t("annualDivRate"), formatMaybePrice(quote.annualDividendRate, priceHint)],
    [t("volume"), formatVolume(quote.volume)],
    [t("avgVolume"), formatVolume(quote.averageVolume)],
    [t("avgVolume10Day"), formatVolume(quote.averageVolume10Day)],
    [t("bid"), formatMaybePrice(quote.bid, priceHint)],
    [t("ask"), formatMaybePrice(quote.ask, priceHint)],
    [t("epsTtm"), formatRatio(quote.epsTrailingTwelveMonths)],
    [t("beta"), formatRatio(quote.beta)],
    [t("sharesOutstanding"), formatLargeNumber(quote.sharesOutstanding)],
    [t("fiftyDayAverage"), formatMaybePrice(quote.fiftyDayAverage, priceHint)],
    [t("twoHundredDayAverage"), formatMaybePrice(quote.twoHundredDayAverage, priceHint)],
    [t("exDivDate"), quote.exDividendDate],
    [t("sector"), quote.sector],
    [t("industry"), quote.industry],
    [t("type"), quote.quoteType],
    [t("exchange"), quote.exchange],
    [t("marketState"), quote.marketState],
    [t("asOf"), quote.asOf],
  ];

  // The data source is credited once, in the source line under the card, and
  // a tile without a value is left out rather than shown as N/A.
  return rows
    .filter(([, value]) => hasDisplayValue(value))
    .map(([label, value]) => renderDetail(label, value))
    .join("");
}

function renderDetail(label, value) {
  const safeValue = escapeHtml(value);
  return `
    <div class="stocks-detail">
      <span class="stocks-detail-label">${escapeHtml(label)}</span>
      <span class="stocks-detail-value">${safeValue}</span>
    </div>
  `;
}

function hasDisplayValue(value) {
  const text = String(value ?? "").trim();
  return text !== "" && text.toUpperCase() !== "N/A";
}

function renderSparkline(points, trend, _label) {
  const prices = (Array.isArray(points) ? points : [])
    .map((point) => Number(point.price))
    .filter(Number.isFinite);
  if (prices.length < 2) {
    return `<div class="stocks-sparkline-empty">${escapeHtml(t("noChartData"))}</div>`;
  }

  const width = 320;
  const height = 190;
  const padL = 52, padR = 10, padT = 15, padB = 20;
  const chartH = height - padT - padB;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || Math.max(Math.abs(max), 1) * 0.01;
  const step = prices.length > 1 ? (width - padL - padR) / (prices.length - 1) : 0;
  const coords = prices.map((price, index) => {
    const x = padL + index * step;
    const y = padT + chartH - ((price - min) / span) * chartH;
    return [round(x), round(y)];
  });
  const path = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x} ${y}`)
    .join(" ");
  const area = `${path} L ${coords[coords.length - 1][0]} ${padT + chartH} L ${coords[0][0]} ${padT + chartH} Z`;
  const last = coords[coords.length - 1];
  const gradientId = `stocks-grad-${++sparklineSequence}`;

  const gridLinesHtml = [0, 1, 2, 3].map((gi) => {
    const frac = gi / 3;
    const yVal = min + frac * span;
    const yPx = padT + chartH - frac * chartH;
    const labelText = escapeHtml(formatPrice(yVal));
    return `<line x1="${padL}" y1="${yPx.toFixed(2)}" x2="${width - padR}" y2="${yPx.toFixed(2)}" class="stocks-chart-grid-line"></line>` +
           `<text x="${(padL - 8).toFixed(2)}" y="${(yPx + 4).toFixed(2)}" class="stocks-chart-y-label" text-anchor="end">${labelText}</text>`;
  }).join("");

  return `
    <svg class="stocks-sparkline stocks-sparkline-${trend}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" aria-label="${t("sparkline")}">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--stocks-line)" stop-opacity="0.3"></stop>
          <stop offset="100%" stop-color="var(--stocks-line)" stop-opacity="0"></stop>
        </linearGradient>
      </defs>
      ${gridLinesHtml}
      <path class="stocks-sparkline-area" d="${area}" fill="url(#${gradientId})"></path>
      <path class="stocks-sparkline-line" d="${path}"></path>
      <circle class="stocks-sparkline-dot" cx="${last[0]}" cy="${last[1]}" r="3"></circle>
    </svg>
  `;
}

// The day's line on its own, for the short version.
function renderMiniLine(points) {
  const prices = (Array.isArray(points) ? points : [])
    .map((point) => Number(point.price))
    .filter(Number.isFinite);
  if (prices.length < 2) return "";
  const min = Math.min(...prices);
  const span = Math.max(...prices) - min || 1;
  const path = prices
    .map((price, index) => `${index ? "L" : "M"}${round((index / (prices.length - 1)) * 100)} ${round(38 - ((price - min) / span) * 36)}`)
    .join("");
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"></path></svg>`;
}

function formatPrice(value, priceHint) {
  if (!Number.isFinite(value)) return "N/A";
  const decimals = Number.isFinite(priceHint)
    ? Math.max(0, Math.min(6, priceHint))
    : value < 1
      ? 4
      : value < 10
        ? 3
        : 2;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatMaybePrice(value, priceHint) {
  return Number.isFinite(value) ? formatPrice(value, priceHint) : "N/A";
}

function formatChange(change, percent) {
  if (!Number.isFinite(change)) return "";
  const sign = change > 0 ? "+" : "";
  const percentPart = Number.isFinite(percent)
    ? ` (${sign}${formatSignedPercent(percent)})`
    : "";
  return `${sign}${formatPrice(change, Math.abs(change) < 1 ? 4 : 2)}${percentPart}`;
}

// Grouped so a multi-year move reads "+317,292.37%", not "+317292.37%".
function formatSignedPercent(value) {
  return `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}%`;
}

function formatDayRange(low, high, priceHint) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return "N/A";
  return `${formatPrice(low, priceHint)} - ${formatPrice(high, priceHint)}`;
}

function formatVolume(value) {
  if (!Number.isFinite(value)) return "N/A";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
    value,
  );
}

function formatLargeNumber(value) {
  if (!Number.isFinite(value)) return "N/A";
  const abs = Math.abs(value);
  const units = [
    ["T", 1_000_000_000_000],
    ["B", 1_000_000_000],
    ["M", 1_000_000],
    ["K", 1_000],
  ];
  const unit = units.find(([, threshold]) => abs >= threshold);
  if (!unit) return formatVolume(value);

  const [suffix, divisor] = unit;
  const scaled = value / divisor;
  const decimals = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
  return `${scaled.toFixed(decimals)}${suffix}`;
}

function formatPercentValue(value) {
  if (!Number.isFinite(value)) return "N/A";
  const decimals = Math.abs(value) >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)}%`;
}

function formatRatio(value) {
  if (!Number.isFinite(value)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

function normalizeDividendYield(displayYield, trailingYield) {
  const display = toNumber(displayYield);
  if (Number.isFinite(display)) return display;

  const trailing = toNumber(trailingYield);
  if (Number.isFinite(trailing)) return trailing * 100;

  return null;
}

// Yahoo's v7 snapshot names the session outright; when it is missing (the
// endpoint often wants a crumb) the chart's trading periods still say which
// session the clock is in.
function resolveMarketStateCode(value, tradingPeriod, nowSeconds = Date.now() / 1000) {
  const state = String(value || "").trim().toUpperCase();
  if (state) return state;
  const within = (period) =>
    Number.isFinite(Number(period?.start)) &&
    Number.isFinite(Number(period?.end)) &&
    nowSeconds >= Number(period.start) &&
    nowSeconds < Number(period.end);
  if (!tradingPeriod || typeof tradingPeriod !== "object") return "";
  if (within(tradingPeriod.regular)) return "REGULAR";
  if (within(tradingPeriod.pre)) return "PRE";
  if (within(tradingPeriod.post)) return "POST";
  return tradingPeriod.regular ? "CLOSED" : "";
}

function isMarketOpen(code) {
  if (!code) return null;
  return code === "REGULAR";
}

function formatMarketState(value) {
  const state = String(value || "").toUpperCase();
  if (state === "REGULAR") return t("marketOpen");
  if (state === "PRE") return t("preMarket");
  if (state === "POST") return t("afterHours");
  // Overnight sessions on either side of pre/post trading are still closed.
  if (state === "CLOSED" || state === "PREPRE" || state === "POSTPOST") {
    return t("marketClosed");
  }
  if (!state) return "";
  return state
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatQuoteType(value) {
  return String(value || "")
    .trim()
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatYahooTime(seconds, options = {}) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "";
  const formatOptions = options.dateOnly
    ? {
        month: "short",
        day: "numeric",
        year: "numeric",
      }
    : {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      };
  return new Intl.DateTimeFormat("en-US", formatOptions).format(
    new Date(value * 1000),
  );
}

function formatStooqTime(date, time) {
  const parts = [date, time].filter(Boolean);
  return parts.length ? parts.join(" ") : "";
}

function displaySymbolForStooq(stooqSymbol, fallback) {
  const symbol = String(stooqSymbol || fallback || "").toUpperCase();
  return symbol.endsWith(".US") ? symbol.slice(0, -3) : symbol;
}

function formatCompanyDisplayName(value) {
  const name = String(value || "").trim();
  if (!name) return "";
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (word === "inc") return "Inc.";
      if (word === "corp") return "Corp.";
      if (word === "co") return "Co.";
      if (word === "ltd") return "Ltd.";
      if (word === "plc") return "PLC";
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function normalizeCompanyName(value) {
  return normalizeWords(value).replace(
    /\b(incorporated|inc|corporation|corp|company|co|class|ordinary|shares|common|stock|plc|ltd|limited|sa|nv|adr|ads)\b/g,
    "",
  ).replace(/\s+/g, " ").trim();
}

function normalizeWords(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsAllWords(haystack, needle) {
  if (!haystack || !needle) return false;
  const haystackWords = new Set(haystack.split(" "));
  return needle.split(" ").every((word) => haystackWords.has(word));
}

function containsNormalizedPhrase(haystack, needle) {
  if (!haystack || !needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toNumber(value) {
  if (value === null || value === undefined || value === "" || value === "N/D") {
    return null;
  }
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number : null;
}

function firstFinite(...values) {
  for (const value of values) {
    const number = toNumber(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function firstFiniteFromArray(values) {
  if (!Array.isArray(values)) return null;
  for (const value of values) {
    const number = toNumber(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function lastFinite(values) {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i--) {
    const number = toNumber(values[i]);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function maxFinite(values) {
  if (!Array.isArray(values)) return null;
  const numbers = values.map(toNumber).filter(Number.isFinite);
  return numbers.length ? Math.max(...numbers) : null;
}

function minFinite(values) {
  if (!Array.isArray(values)) return null;
  const numbers = values.map(toNumber).filter(Number.isFinite);
  return numbers.length ? Math.min(...numbers) : null;
}

function sumFinite(values) {
  if (!Array.isArray(values)) return null;
  let total = 0;
  let found = false;
  for (const value of values) {
    const number = toNumber(value);
    if (Number.isFinite(number)) {
      total += number;
      found = true;
    }
  }
  return found ? total : null;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#039;").replace(/`/g, "&#096;");
}
