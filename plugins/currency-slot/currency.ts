// Reads the amount and the two currencies in a search, and asks for their rates.
import {
  buildCurrencyAliasIndex,
  parseCurrencyQuery,
} from "./currency-aliases.ts";
import { CODES, currencyName, englishName, isCoin } from "./currencies.client.js";
import {
  hasNumericConversionPattern,
  isEnglishPrepositionIn,
  isInformationalQuestion,
} from "./query-guards.ts";
import { readSearchPhrases } from "./search-phrases.ts";
import { amountOf, pickWhole, readForeignWords } from "./search-wording.ts";
import { groupsWithPoint, withoutPointGroups, withPlainNumbers, withPointDecimals } from "./typed-numbers.ts";

let externalFetch = (...args) => fetch(...args);
let currencyCache = null;
let defaultTarget = "USD";

const FRANKFURTER_BASE = "https://api.frankfurter.dev/v2";
const COINGECKO_SIMPLE_PRICE =
  "https://api.coingecko.com/api/v3/simple/price";
const FETCH_TIMEOUT_MS = 4_000;
const RATE_CACHE_TTL_MS = 5 * 60_000;
const HISTORY_CACHE_TTL_MS = 15 * 60_000;
const AMBIGUOUS_WORD_CODES = new Set(["ALL", "TRY", "MAD", "TOP"]);
const COIN_IDS = {
  BTC: "bitcoin",
  ETH: "ethereum",
};
const HISTORY_PERIODS = new Set(["1", "5", "30", "365", "1825", "max"]);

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

const CURRENCY_ALIAS_INDEX = buildCurrencyAliasIndex(Object.fromEntries(CODES.map((code) => [code, englishName(code)])));

const POPULAR_PAIRS = [
  ["EUR", "USD"],
  ["GBP", "USD"],
  ["USD", "JPY"],
  ["USD", "UAH"],
  ["USD", "CNY"],
  ["EUR", "GBP"],
];

const COMMAND_PREFIX_RE =
  /^!(currency|convert|cur|\u043a\u0443\u0440\u0441|\u0432\u0430\u043b\u044e\u0442\u0430)\b/i;

const COMMAND_RE = /^!(currency|convert|cur|\u043a\u0443\u0440\u0441|\u0432\u0430\u043b\u044e\u0442\u0430)\s*/i;

const COUNTRY_CURRENCY = {
  india: "INR", japan: "JPY", mexico: "MXN", canada: "CAD", uk: "GBP", "the uk": "GBP", england: "GBP",
  europe: "EUR", germany: "EUR", france: "EUR", italy: "EUR", spain: "EUR", china: "CNY", korea: "KRW",
  "south korea": "KRW", thailand: "THB", brazil: "BRL", australia: "AUD", switzerland: "CHF",
  turkey: "TRY", philippines: "PHP", "the philippines": "PHP", indonesia: "IDR", singapore: "SGD",
};
const COUNTRY_TARGET_RE = new RegExp(`\\s+in\\s+(${Object.keys(COUNTRY_CURRENCY).join("|")})\\s*\\??$`, "i");
const CRYPTO_PRICE_RE =
  /^(?:(?:current|live)\s+)?(?:(?:price|value)\s+of\s+)?(?:an?\s+|one\s+)?(bitcoin|btc|ethereum|eth)(?:\s+(?:price|value|rate))?(?:\s+(?:today|now|live))?(?:\s+(?:in\s+)?(?:usd|dollars?))?\s*\??$/i;

// Spoken forms of the plain "1 euro in dollars" the parser reads.
// "try", "mad", "all" and "top" are English words, but not opposite another code: "200 eur to try".
const TWO_CODES_RE = /^((?:[\d.,\s]*\d)?)\s*([a-z]{3})\s+(?:to|in|into|en|em|à|в|у|=)\s+([a-z]{3})\s*\??$/iu;
function codesInCapitals(text) {
  const [, amount, from, to] = text.match(TWO_CODES_RE) || [];
  const codes = [from, to].map((code) => String(code).toUpperCase());
  const isPair = codes.every((code) => CODES.includes(code)) && [from, to].some((code) => BARE_LOWERCASE_CODES.has(code.toLowerCase()));
  return isPair && codes.some((code) => AMBIGUOUS_WORD_CODES.has(code)) ? `${amount} ${codes.join(" to ")}`.trim() : text;
}

function plainCurrencyQuery(query) {
  const text = codesInCapitals(String(query || "").trim()).replace(/^(?:how\s+much|what)(?:'s|\s+is|\s+are)\s+(?=[$€£¥₹]?\s*\d|(?:one|an?)\s)/i, "");
  const turned = text.match(/^how\s+many\s+(\p{L}+(?:\s+\p{L}+)?)\s+(?:is|are|in|for)\s+([$€£¥₹]?\s*\d.*?|(?:one|an?)\s+\p{L}+)\s*\??$/iu);
  // "how many ounces in a pound" weighs something, though both words can be money.
  if (turned && !/^(?:troy\s+)?(?:ounces?|oz|grams?|pennyweights?)$/i.test(turned[1])) return `${turned[2].replace(/^(?:one|an?)\s+/i, "1 ")} to ${turned[1]}`;
  const crypto = text.match(CRYPTO_PRICE_RE);
  // A bare "bitcoin" is a topic; it takes a price word to ask for the rate.
  if (crypto && /\b(?:price|value|rate|usd|dollars?)\b/i.test(text)) {
    return `1 ${/^b/i.test(crypto[1]) ? "BTC" : "ETH"} to USD`;
  }
  return text
    .replace(/^(?:one|an?)\s+(?=\p{L}+\s+(?:in|to|into)\s)/iu, "1 ")
    .replace(COUNTRY_TARGET_RE, (match, country) =>
      /^\s*[$€£¥₹]?\s*\d/.test(text) || /^(?:one|an?)\s/i.test(text) ? ` to ${COUNTRY_CURRENCY[country.toLowerCase()]}` : match);
}

function parseQuery(query) {
  return parseCurrencyQuery(query, CURRENCY_ALIAS_INDEX, {
    validCodes: CODES,
    ambiguousWordCodes: AMBIGUOUS_WORD_CODES,
  });
}

function hasCurrencyTriggerIntent(query, parsed) {
  const q = String(query || "");
  if (isInformationalQuestion(q) && !/\d/.test(q)) return false;
  if (COMMAND_PREFIX_RE.test(q)) return true;
  if (/\d/.test(q)) return true;
  if (hasNumericConversionPattern(q)) return true;
  if (/\b(?:to|into|a|en)\b/i.test(q) && !isEnglishPrepositionIn(q)) return true;
  if (/\b(convert|currency|exchange|rate|rates|price|convertir|convertir|taux|valeur|cambio)\b/i.test(q)) return true;
  return isBareCurrencyPair(q, parsed);
}

// Lowercase codes that are also English words ("cup", "pen", "mop") need a
// target currency; these common ones are safe on their own after an amount.
const BARE_LOWERCASE_CODES = new Set([
  "usd", "eur", "gbp", "jpy", "cny", "cad", "aud", "nzd", "chf", "inr", "mxn",
  "brl", "krw", "sek", "nok", "dkk", "pln", "uah", "hkd", "sgd", "zar", "btc", "eth",
]);

// "euro 2028" is a tournament and "bitcoin 2025" a conference; amounts of money in that order use a
// code or a symbol ("EUR 2000").
const NAME_AND_YEAR_RE = /^\p{L}{4,}\s+(?:19|20)\d\d$/u;

function isBareAmountQuery(parsed) {
  const token = parsed?.bareToken;
  if (!parsed?.from || !token) return false;
  return (
    token.length > 3 ||
    token === token.toUpperCase() ||
    BARE_LOWERCASE_CODES.has(token.toLowerCase())
  );
}

function isBareCurrencyPair(query, parsed) {
  if (!parsed?.from || !parsed?.to) return false;
  const tokens = String(query || "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== 2) return false;
  return [parsed.from, parsed.to].every((code, index) => {
    const token = tokens[index] || "";
    if (token.toUpperCase() !== code) return false;
    return !AMBIGUOUS_WORD_CODES.has(code) || token === token.toUpperCase();
  });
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

function normaliseCurrencyCode(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  return CODES.includes(code) ? code : "";
}

function normaliseHistoryDays(value) {
  const days = String(value || "30").trim().toLowerCase();
  return HISTORY_PERIODS.has(days) ? days : "";
}

function groupForDays(days) {
  const numericDays = days === "max" ? 10000 : parseInt(days, 10) || 30;
  if (numericDays > 365) return "month";
  if (numericDays > 90) return "week";
  return "";
}

function buildHistoryUrl(from, to, days) {
  let startDate;
  if (days === "max") {
    startDate = "1999-01-04";
  } else {
    // Today's rate may not be out yet, so one day asks further back and keeps the last two.
    const numDays = days === "1" ? 7 : parseInt(days, 10) || 30;
    const dt = new Date(Date.now() - numDays * 86400000);
    startDate = dt.toISOString().slice(0, 10);
  }

  const url = new URL(`${FRANKFURTER_BASE}/rates`);
  url.searchParams.set("from", startDate);
  url.searchParams.set("quotes", to);
  url.searchParams.set("base", from);

  const group = groupForDays(days);
  if (group) url.searchParams.set("group", group);

  return url.toString();
}

async function fetchJson(url, init = {}) {
  const headers = {
    Accept: "application/json",
    ...(init.headers || {}),
  };
  const failed = (why) => console.warn(`[currency-slot] ${new URL(url).hostname} did not answer: ${why}`);

  let response;
  try {
    // The limit runs until the answer has been read, not only until it starts.
    response = await externalFetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) failed(`HTTP ${response.status}`);
  } catch (error) {
    failed(error?.name === "TimeoutError" ? `nothing in ${FETCH_TIMEOUT_MS / 1000} s` : error?.message || error);
    return {
      ok: false,
      status: 502,
      error: "Provider request failed",
      data: null,
    };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Provider returned invalid JSON or an empty error body.
  }

  return {
    ok: response.ok,
    status: response.status,
    error: response.ok ? "" : `Provider returned ${response.status}`,
    data,
  };
}

async function fetchFiatRates(base, quotes) {
  const quoteList = [...new Set(quotes)].filter(Boolean).sort();
  if (!base || quoteList.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Missing currency pair",
    };
  }

  const cacheKey = `fiat:${base}:${quoteList.join(",")}`;
  const cached = await cacheGet(currencyCache, cacheKey);
  if (cached) return cached;

  const url = new URL(`${FRANKFURTER_BASE}/rates`);
  url.searchParams.set("base", base);
  url.searchParams.set("quotes", quoteList.join(","));

  const response = await fetchJson(url.toString());
  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error:
        response.error || `Exchange rate provider returned ${response.status}`,
    };
  }

  if (!Array.isArray(response.data)) {
    return {
      ok: false,
      status: 502,
      error: "Exchange rate provider returned an unexpected response",
    };
  }

  const rates = {};
  for (const entry of response.data) {
    const quote = normaliseCurrencyCode(entry?.quote);
    const rate = Number(entry?.rate);
    if (quote && Number.isFinite(rate) && rate > 0) rates[quote] = rate;
  }

  const result = { ok: true, rates };
  await cacheSet(currencyCache, cacheKey, result, RATE_CACHE_TTL_MS);
  return result;
}

async function fetchConversionRate(from, to) {
  if (!from || !to) {
    return {
      ok: false,
      status: 400,
      error: "Missing currency pair",
    };
  }

  if (from === to) {
    return {
      ok: true,
      rate: 1,
      provider: "local",
    };
  }

  const cacheKey = `rate:${from}:${to}`;
  const cached = await cacheGet(currencyCache, cacheKey);
  if (cached) return cached;

  const fromIsCrypto = isCoin(from);
  const toIsCrypto = isCoin(to);

  if (!fromIsCrypto && !toIsCrypto) {
    const response = await fetchJson(
      `${FRANKFURTER_BASE}/rate/${encodeURIComponent(from)}/${encodeURIComponent(to)}`,
    );

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error:
          response.error || `Exchange rate provider returned ${response.status}`,
      };
    }

    const rate = Number(response.data?.rate);
    if (!Number.isFinite(rate) || rate <= 0) {
      return {
        ok: false,
        status: 404,
        error: "Exchange rate is not available for this pair",
      };
    }

    const result = {
      ok: true,
      rate,
      provider: "frankfurter",
    };
    await cacheSet(currencyCache, cacheKey, result, RATE_CACHE_TTL_MS);
    return result;
  }

  const cryptoCode = fromIsCrypto ? from : to;
  const coinId = COIN_IDS[cryptoCode];
  const vsCurrency = (fromIsCrypto ? to : from).toLowerCase();
  if (!coinId || !vsCurrency) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported crypto currency pair",
    };
  }

  const url = new URL(COINGECKO_SIMPLE_PRICE);
  url.searchParams.set("ids", coinId);
  url.searchParams.set("vs_currencies", vsCurrency);

  const response = await fetchJson(url.toString());
  if (!response.ok) {
    return {
      ok: false,
      status: 502,
      error:
        response.error || `Crypto price provider returned ${response.status}`,
    };
  }

  const price = Number(response.data?.[coinId]?.[vsCurrency]);
  if (!Number.isFinite(price) || price <= 0) {
    return {
      ok: false,
      status: 404,
      error: "Crypto price is not available for this pair",
    };
  }

  const result = {
    ok: true,
    rate: fromIsCrypto ? price : 1 / price,
    provider: "coingecko",
  };
  await cacheSet(currencyCache, cacheKey, result, RATE_CACHE_TTL_MS);
  return result;
}

async function handleRateRoute(request) {
  try {
    const url = new URL(request.url);
    const from = normaliseCurrencyCode(url.searchParams.get("from"));
    const to = normaliseCurrencyCode(url.searchParams.get("to"));

    if (!from || !to) {
      return jsonResponse(
        {
          ok: false,
          status: 400,
          error: "Missing or unsupported currency code",
        },
        400,
      );
    }

    const result = await fetchConversionRate(from, to);
    if (!result.ok) {
      const status = result.status || 502;
      return jsonResponse(
        {
          ok: false,
          status,
          error: result.error || "Exchange rate unavailable",
        },
        status,
      );
    }

    return jsonResponse({
      ok: true,
      status: 200,
      from,
      to,
      rate: result.rate,
      provider: result.provider,
    });
  } catch {
    return jsonResponse(
      {
        ok: false,
        status: 500,
        error: "Internal error while fetching exchange rate",
      },
      500,
    );
  }
}

async function handleHistoryRoute(request) {
  try {
    const url = new URL(request.url);
    const from = normaliseCurrencyCode(url.searchParams.get("from"));
    const to = normaliseCurrencyCode(url.searchParams.get("to"));
    const days = normaliseHistoryDays(url.searchParams.get("days"));

    if (!from || !to || !days) {
      return jsonResponse(
        {
          ok: false,
          status: 400,
          error: "Missing or unsupported chart parameters",
        },
        400,
      );
    }

    const cacheKey = `history:${from}:${to}:${days}`;
    let data = await cacheGet(currencyCache, cacheKey);
    if (!data) {
      const response = await fetchJson(buildHistoryUrl(from, to, days));
      if (!response.ok) {
        return jsonResponse(
          {
            ok: false,
            status: 502,
            error:
              response.error ||
              `Exchange rate provider returned ${response.status}`,
          },
          502,
        );
      }

      if (!Array.isArray(response.data)) {
        return jsonResponse(
          {
            ok: false,
            status: 502,
            error: "Exchange rate provider returned an unexpected response",
          },
          502,
        );
      }

      data = response.data
        .map((entry) => ({
          date: String(entry?.date || ""),
          rate: Number(entry?.rate),
        }))
        .filter((entry) => entry.date && Number.isFinite(entry.rate));
      if (days === "1") data = data.slice(-2);
      await cacheSet(currencyCache, cacheKey, data, HISTORY_CACHE_TTL_MS);
    }

    return jsonResponse({
      ok: true,
      status: 200,
      from,
      to,
      days,
      data,
    });
  } catch {
    return jsonResponse(
      {
        ok: false,
        status: 500,
        error: "Internal error while fetching chart history",
      },
      500,
    );
  }
}

export const routes = [
  {
    path: "rate",
    method: "get",
    rateLimit: true,
    handler: handleRateRoute,
  },
  {
    path: "history",
    method: "get",
    rateLimit: true,
    handler: handleHistoryRoute,
  },
  {
    path: "search-index",
    method: "get",
    rateLimit: false,
    handler: async () =>
      jsonResponse(CURRENCY_ALIAS_INDEX.searchTextByCode),
  },
];

function isTranslationQuery(q) {
  return /\b(translate|translation|say|говорить|mean|meaning)\b/i.test(q) || /how (do|would|can) you say\b/i.test(q);
}

// Nobody asks for an exchange rate in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

function isCurrencySearch(query) {
  const q = plainCurrencyQuery(query);
  if (q.length < 3) return false;
  if (isInformationalQuestion(q) && !/\d/.test(q)) return false;
  if (COMMAND_PREFIX_RE.test(q)) return true;
  if (isTranslationQuery(q) || NAME_AND_YEAR_RE.test(q)) return false;
  const parsed = parseQuery(q);
  if (isBareAmountQuery(parsed)) return true;
  return Boolean(parsed?.from && parsed?.to && hasCurrencyTriggerIntent(q, parsed));
}

let inOtherLanguages = () => [];
let isForeign = () => false;

// Codes people also type in lower case. Others ("cup", "gel", "sos") are words in some language.
const TYPED_CODES = [
  "usd", "eur", "gbp", "jpy", "cny", "cad", "aud", "nzd", "chf", "inr", "mxn", "brl", "krw", "sek", "nok", "dkk", "pln",
  "uah", "hkd", "sgd", "zar", "btc", "eth", "rub", "thb", "czk", "huf", "ron", "aed", "kzt", "byn", "twd", "vnd", "clp",
  "ars", "uyu", "ils", "egp", "idr", "myr", "php", "sar", "rsd", "xof", "dzd", "tnd",
  "try", "mad",
];
const TYPED_SIGNS = { usd: ["$", "us$"], eur: ["€"], gbp: ["£"], jpy: ["¥"], rub: ["₽"], uah: ["₴"] };
// The phrase files hold the names.
const typedWords = (signs) => ({ currency: Object.fromEntries(TYPED_CODES.map((code) => [code, [code, ...(signs[code] || [])]])) });
const TYPED_WORDS = typedWords(TYPED_SIGNS);
// In Chinese, "¥5000" is an amount in yuan.
const currencyWords = (lang) => (lang === "zh" ? typedWords({ ...TYPED_SIGNS, cny: ["¥"], jpy: [] }) : TYPED_WORDS);

// "10k euros", and "$100 wie viel euro" as "100 $ wie viel euro": a sign belongs to the number behind it.
const plainAmounts = (query) => query.replace(/(?<!\p{L}|\d\s?)(?:US)?([$€£¥￥₽₴])\s*(\d+(?:[.,\s]\d+)*(?:\s?[kк](?!\p{L}))?)(?![.,]?\d|\s*[$€£¥￥₽₴kк])/giu, "$2 $1 ").trim()
  .replace(/(\d)\s?[kк](?=\s+\p{L}|\s*[€$£₽₴])/giu, "$1 tsd");

// The reader knows every code, but in English "10 php" and "100 try" are not about money.
const AMOUNT_AND_CODE_RE = /^[\d.,\s]+[a-z]{3}$/i;
const isEnglishWord = (query) => AMOUNT_AND_CODE_RE.test(query.trim()) || (/\b(?:try|mad)\b/.test(query) && !/\d/.test(query));

const ENGLISH_WORDS = new Set([
  ...CURRENCY_ALIAS_INDEX.sortedAliases.flatMap((alias) => alias.split(" ")),
  ...("to into in the an of for is are what whats how much many convert converter conversion currency exchange price value " +
    "rate rates current live today now one k m mm mn mil b bn tn thousand million millions billion billions trillion trillions").split(" "),
]);

// "1.500 euro" and "1.500 € in dollar" look English, but nobody there writes one and a half like that.
const EURO_AMOUNT_RE = /\d\s*(?:€|euros?\b)|\bin\s+dollar\b/i;
const ENGLISH_ONLY_RE = /\b(?:to|into|dollars|pounds|convert|how|what|price|rate)\b/i;

// "Ich möchte 100 euro" is no question, although only the amount counts in it.
const BARE_AMOUNT_RE = /^[-+\d.,]+ (?!.* to )/;
const STARTS_WITH_AMOUNT_RE = /^\P{L}*\d[\d.,]*(?:\s*[^\s\d]+){1,3}$/u;

const isQuestion = (query, { search, values }) => !values.number || !BARE_AMOUNT_RE.test(search) || STARTS_WITH_AMOUNT_RE.test(query);

function europeanAmounts(query, lang) {
  if (/^\s*!/.test(query)) return query;
  const decimal = withPointDecimals(query);
  const text = /^(?:es|pt)\b/i.test(lang || "") ? decimal.replace(/(\d)\s*mil\b/i, "$1 thousand") : decimal;
  return groupsWithPoint(lang) || (EURO_AMOUNT_RE.test(text) && !ENGLISH_ONLY_RE.test(text)) ? withoutPointGroups(text) : text;
}

// "100 dollar in euro umrechnen" is answered as "100 USD to EUR".
function readQuery(typed, lang) {
  const query = String(typed || "");
  return pickWhole(query, europeanAmounts(query, lang), inOtherLanguages, isForeign, isCurrencySearch);
}

export const TARGETS = CODES.filter((code) => !isCoin(code));

export async function load(ctx) {
  if (typeof ctx?.fetch === "function") externalFetch = (...args) => ctx.fetch(...args);
  currencyCache = createExtensionCache(ctx, "ext:currency-slot:rates", RATE_CACHE_TTL_MS);
  const phrases = await readSearchPhrases(ctx, { words: currencyWords });
  const readings = withPlainNumbers((query) => phrases(query).map(amountOf(query, phrases)).filter((reading) => reading && isQuestion(query, reading)));
  isForeign = await readForeignWords(ctx, { words: currencyWords, isKnown: (word) => ENGLISH_WORDS.has(word) });
  inOtherLanguages = (query) =>
    isEnglishWord(query)
      ? []
      : readings(plainAmounts(query)).map((reading) => ({ ...reading, search: reading.search.toUpperCase() }));
}

export function configure(settings) {
  const to = typeof settings?.defaultTo === "string" ? settings.defaultTo.trim() : "";
  // A saved currency may have gone since, like the Bulgarian lev.
  defaultTarget = CODES.includes(to) ? to : "USD";
}

export function asksToConvert(query) {
  return String(query || "").length <= MAX_QUERY_LENGTH && Boolean(readQuery(query));
}

/** One rate for a coin, otherwise every rate the card shows in one go. */
async function ratesFrom(from, to) {
  if (isCoin(from) || isCoin(to)) {
    const { ok, rate } = await fetchConversionRate(from, to);
    return ok ? { [to]: rate } : {};
  }
  const quotes = [to, ...POPULAR_PAIRS.flat()].filter((code) => code !== from);
  return (await fetchFiatRates(from, quotes)).rates ?? {};
}

function pairRate([a, b], from, rates) {
  if (a === from) return rates[b];
  if (b === from) return rates[a] && 1 / rates[a];
  return rates[a] && rates[b] && rates[b] / rates[a];
}

/** What the card shows, or null when there is no rate. */
export async function findConversion(query, context) {
  if (context?.tab && context.tab !== "all") return null;
  try {
    const lang = context?.locale || context?.lang;
    const asked = readQuery(query, lang)?.search ?? query;
    const parsed = parseQuery(plainCurrencyQuery(asked).replace(COMMAND_RE, ""));
    const from = parsed.from || "USD";
    let to = parsed.to || defaultTarget;
    // "100 usd" with a USD default would be an identity conversion.
    if (!parsed.to && to === from) to = from === "USD" ? "EUR" : "USD";

    const rates = await ratesFrom(from, to);
    if (rates[to] == null) return null;
    return {
      amount: parsed.amount || 1,
      from,
      to,
      names: { from: currencyName(from, lang), to: currencyName(to, lang) },
      rate: rates[to],
      pairs: POPULAR_PAIRS.map((pair) => ({ from: pair[0], to: pair[1], rate: pairRate(pair, from, rates) })).filter(({ rate }) => rate),
    };
  } catch {
    return null;
  }
}
