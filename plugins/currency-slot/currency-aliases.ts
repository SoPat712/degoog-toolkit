/** @typedef {{ aliasToCode: Map<string, string>, sortedAliases: string[], longestAlias: number, searchTextByCode: Record<string, string> }} CurrencyAliasIndex */

const AMBIGUOUS_UNIT_WORDS = new Set([
  "afghani",
  "ariary",
  "balboa",
  "boliviano",
  "cedi",
  "colón",
  "colon",
  "cordoba",
  "córdoba",
  "dalasi",
  "denar",
  "dinar",
  "dirham",
  "dollar",
  "dollars",
  "dong",
  "dram",
  "escudo",
  "florin",
  "forint",
  "franc",
  "francs",
  // Zimbabwe Gold, Silver (Troy Ounce) and Special Drawing Rights: "10k gold" is jewellery.
  "gold",
  "gourde",
  "gulden",
  "guaraní",
  "guarani",
  "hryvnia",
  "kina",
  "kip",
  "koruna",
  "krone",
  "krona",
  "kwacha",
  "kyat",
  "lari",
  "lats",
  "lempira",
  "leone",
  "lev",
  "lek",
  "leu",
  "lilangeni",
  "lira",
  "loti",
  "manat",
  "mark",
  "metical",
  "nakfa",
  "naira",
  "ngultrum",
  "ouguiya",
  "paʻanga",
  "paanga",
  "pataca",
  "peso",
  "pesos",
  "pound",
  "pounds",
  "pula",
  "quetzal",
  "real",
  "reais",
  "rial",
  "riel",
  "rights",
  "ringgit",
  "riyal",
  "rub",
  "ruble",
  "rouble",
  "rubles",
  "roubles",
  "rufiyaa",
  "rupiah",
  "rupee",
  "rupees",
  "shekel",
  "shilling",
  "silver",
  "sol",
  "som",
  "somoni",
  "taka",
  "tala",
  "tenge",
  "tögrög",
  "togrog",
  "vatu",
  "won",
  "yen",
  "yuan",
  "zloty",
  "złoty",
]);

/** Hand-tuned phrases people type in search/conversion queries. */
export const MANUAL_CURRENCY_ALIASES = {
  USD: [
    "us dollar",
    "us dollars",
    "u s dollar",
    "u s dollars",
    "u.s. dollar",
    "u.s. dollars",
    "american dollar",
    "american dollars",
    "united states dollar",
    "united states dollars",
    // Bare "dollar(s)" means USD the way bare "$" does.
    "dollar",
    "dollars",
  ],
  EUR: ["euro", "euros", "eu euro", "eu euros"],
  GBP: [
    "british pound",
    "british pounds",
    "pound sterling",
    "uk pound",
    "uk pounds",
    "sterling",
  ],
  JPY: ["japanese yen", "jp yen"],
  CNY: [
    "chinese yuan",
    "chinese yen",
    "chinese renminbi",
    "renminbi",
    "rmb",
    "yuan",
  ],
  CNH: ["offshore yuan", "chinese offshore yuan", "offshore renminbi"],
  RUB: [
    "russian ruble",
    "russian rouble",
    "russian rubles",
    "russian roubles",
    "ruble",
    "rouble",
    "rubles",
    "roubles",
  ],
  CAD: ["canadian dollar", "canadian dollars"],
  AUD: ["australian dollar", "australian dollars", "aussie dollar"],
  NZD: ["new zealand dollar", "new zealand dollars", "kiwi dollar"],
  CHF: ["swiss franc", "swiss francs"],
  INR: ["indian rupee", "indian rupees"],
  KRW: ["south korean won", "korean won"],
  MXN: ["mexican peso", "mexican pesos"],
  BRL: ["brazilian real", "brazilian reais"],
  ZAR: ["south african rand", "south african rands"],
  SEK: ["swedish krona", "swedish kronor", "swedish krone", "swedish kroner", "swedish crown", "swedish crowns"],
  NOK: ["norwegian krone", "norwegian kroner", "norwegian krona", "norwegian kronor", "norwegian crown", "norwegian crowns"],
  DKK: ["danish krone", "danish kroner", "danish krona", "danish kronor", "danish crown", "danish crowns"],
  ISK: ["icelandic krona", "icelandic kronur", "icelandic krone", "icelandic kroner", "icelandic crown", "icelandic crowns"],
  CZK: ["czech koruna", "czech korunas", "czech koruny", "czech crown", "czech crowns"],
  PLN: ["polish zloty", "polish złoty", "zloty", "złoty"],
  TRY: ["turkish lira"],
  HKD: ["hong kong dollar", "hong kong dollars"],
  SGD: ["singapore dollar", "singapore dollars"],
  THB: ["thai baht"],
  IDR: ["indonesian rupiah"],
  MYR: ["malaysian ringgit"],
  PHP: ["philippine peso", "philippine pesos"],
  ILS: ["israeli shekel", "israeli new shekel"],
  AED: ["uae dirham", "emirati dirham"],
  SAR: ["saudi riyal"],
  UAH: ["ukrainian hryvnia"],
  ARS: ["argentine peso", "argentine pesos"],
  CLP: ["chilean peso", "chilean pesos"],
  COP: ["colombian peso", "colombian pesos"],
  PEN: ["peruvian sol"],
  VND: ["vietnamese dong"],
  TWD: ["taiwan dollar", "new taiwan dollar"],
  BTC: ["bitcoin"],
  ETH: ["ethereum", "ether"],
};

export function normalizeCurrencyText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\w\s.]/g, " ")
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pluralizeLastWord(phrase) {
  const words = phrase.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const last = words[words.length - 1];
  if (last.endsWith("s")) return phrase;
  let pluralLast = last;
  if (last.endsWith("y") && !/[aeiou]y$/i.test(last)) {
    pluralLast = `${last.slice(0, -1)}ies`;
  } else {
    pluralLast = `${last}s`;
  }
  return `${words.slice(0, -1).join(" ")} ${pluralLast}`.trim();
}

function addAlias(aliasMap, alias, code) {
  const key = normalizeCurrencyText(alias);
  if (!key) return;
  if (!aliasMap.has(key)) aliasMap.set(key, code);
}

function addGeneratedNameAliases(aliasMap, code, name) {
  const normalized = normalizeCurrencyText(name);
  if (!normalized) return;

  addAlias(aliasMap, normalized, code);

  const plural = pluralizeLastWord(normalized);
  if (plural && plural !== normalized) addAlias(aliasMap, plural, code);

  // "Silver (Troy Ounce)": the part in brackets is a weight, not a name for the metal.
  const words = normalizeCurrencyText(name.replace(/\(.*\)/, " ")).split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const lastTwo = words.slice(-2).join(" ");
    addAlias(aliasMap, lastTwo, code);
    const lastTwoPlural = pluralizeLastWord(lastTwo);
    if (lastTwoPlural && lastTwoPlural !== lastTwo) {
      addAlias(aliasMap, lastTwoPlural, code);
    }
  }

  const lastWord = words[words.length - 1] || "";
  if (lastWord && !AMBIGUOUS_UNIT_WORDS.has(lastWord)) {
    addAlias(aliasMap, lastWord, code);
    const lastPlural = pluralizeLastWord(lastWord);
    if (lastPlural && lastPlural !== lastWord) addAlias(aliasMap, lastPlural, code);
  }
}

/**
 * @param {Record<string, string>} currencies
 * @param {Record<string, string[]>} [manualAliases]
 * @returns {CurrencyAliasIndex}
 */
export function buildCurrencyAliasIndex(
  currencies,
  manualAliases = MANUAL_CURRENCY_ALIASES,
) {
  const aliasMap = new Map();

  for (const [code, name] of Object.entries(currencies)) {
    addGeneratedNameAliases(aliasMap, code, name);
    addAlias(aliasMap, code.toLowerCase(), code);
  }

  for (const [code, aliases] of Object.entries(manualAliases)) {
    if (!currencies[code]) continue;
    for (const alias of aliases) addAlias(aliasMap, alias, code);
  }

  const sortedAliases = [...aliasMap.keys()].sort((a, b) => b.length - a.length);

  const searchTextByCode = {};
  for (const [code, name] of Object.entries(currencies)) {
    const aliases = sortedAliases.filter((alias) => aliasMap.get(alias) === code);
    searchTextByCode[code] = [code, name, ...aliases]
      .join(" ")
      .toLowerCase();
  }

  const longestAlias = Math.max(...sortedAliases.map((alias) => alias.split(" ").length));
  return { aliasToCode: aliasMap, sortedAliases, longestAlias, searchTextByCode };
}

/**
 * @param {string} text
 * @param {CurrencyAliasIndex} index
 * @param {{ validCodes?: string[], ambiguousWordCodes?: Set<string> }} [options]
 * @returns {string[]}
 */
export function extractCurrencyCodes(text, index, options) {
  return findCurrencyMatches(text, index, options).map((match) => match.code);
}

function findCurrencyMatches(
  text,
  index,
  { validCodes = [], ambiguousWordCodes = new Set() } = {},
) {
  const haystack = String(text || "");
  const lower = haystack.toLowerCase();
  const matches = [];

  // Hundreds of names, and a search holds one or two of them: look its words up, one and several at a time.
  const words = [...lower.matchAll(/\w+/g)].map((word) => ({ start: word.index, end: word.index + word[0].length }));
  words.forEach(({ start }, first) => {
    for (const { end } of words.slice(first, first + index.longestAlias)) {
      const typed = haystack.slice(start, end);
      const isLowerCase = typed !== typed.toUpperCase();
      const alias = lower.slice(start, end);
      const named = index.aliasToCode.get(alias);
      if (named && !(alias.length === 3 && isLowerCase && ambiguousWordCodes.has(named))) {
        matches.push({ start, end, code: named, len: alias.length });
      }
      const code = alias.length === 3 ? alias.toUpperCase() : "";
      if (validCodes.includes(code) && !(isLowerCase && ambiguousWordCodes.has(code))) {
        matches.push({ start, end, code, len: code.length });
      }
    }
  });

  matches.sort((a, b) => a.start - b.start || b.len - a.len);

  const picked = [];
  for (const match of matches) {
    if (!match.code) continue;
    if (picked.some((p) => match.start < p.end && match.end > p.start)) continue;
    picked.push(match);
  }

  return picked;
}

// Prefixed dollars first so "C$" is not read as "C" + "$".
const CURRENCY_SYMBOLS = [
  [/\bU\.?S\$/gi, "USD"],
  [/\bCA?\$/g, "CAD"],
  [/\bAU?\$/g, "AUD"],
  [/\bNZ\$/g, "NZD"],
  [/\bHK\$/g, "HKD"],
  [/\bS\$/g, "SGD"],
  [/\bR\$/g, "BRL"],
  [/\bMX\$/g, "MXN"],
  [/\$/g, "USD"],
  [/\u20ac/g, "EUR"],
  [/\u00a3/g, "GBP"],
  [/\u00a5/g, "JPY"],
  [/\u20b9/g, "INR"],
  [/\u20bd/g, "RUB"],
  [/\u20a9/g, "KRW"],
  [/\u20b4/g, "UAH"],
  [/\u20ba/g, "TRY"],
  [/\u20aa/g, "ILS"],
];

function replaceCurrencySymbols(text) {
  return CURRENCY_SYMBOLS.reduce(
    (value, [pattern, code]) => value.replace(pattern, ` ${code} `),
    String(text || ""),
  );
}

// "100usd" / "EUR100": there is no \b between a digit and a letter, so the
// code would never be found. Scales still parse once spaced ("1.5 k").
function separateAmountsFromWords(text) {
  return text.replace(/(\d)(\p{L})/gu, "$1 $2").replace(/(\p{L})(\d)/gu, "$1 $2");
}

const AMOUNT_SCALES = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mm: 1e6,
  mn: 1e6,
  mil: 1e6,
  million: 1e6,
  millions: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  billions: 1e9,
  tn: 1e12,
  trillion: 1e12,
  trillions: 1e12,
};

// Grouped and decimal forms from most to least specific: "1.000,50" and "1.234.567" (European),
// "1,000.50", "1 000" / "1'000", "1,5" (decimal comma), then plain numbers,
// each with an optional "k" / "million" / "bn" scale.
const AMOUNT_RE = new RegExp(
  "(?<![\\d.,])(?:" +
    "(\\d{1,3}(?:\\.\\d{3})+,\\d+|\\d{1,3}(?:\\.\\d{3}){2,})" +
    "|(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?)" +
    "|(\\d{1,3}(?:[ '\u2019]\\d{3})+(?:[.,]\\d{1,2})?)" +
    "|(\\d+,\\d{1,2})" +
    "|(\\d*\\.\\d+|\\d+)" +
    ")(?![\\d.,'\u2019]*\\d)" +
    `(?:\\s*(${Object.keys(AMOUNT_SCALES).join("|")})\\b)?`,
  "i",
);

const CONTEXTUAL_CURRENCY_WORDS = {
  pound: "GBP",
  pounds: "GBP",
  yen: "JPY",
  peso: "MXN",
  pesos: "MXN",
  rupee: "INR",
  rupees: "INR",
  lira: "TRY",
  won: "KRW",
  franc: "CHF",
  francs: "CHF",
  real: "BRL",
  reais: "BRL",
};

function contextualCurrency(text, validCodes) {
  const word = String(text || "")
    .replace(AMOUNT_RE, " ")
    .trim()
    .toLowerCase();
  const code = CONTEXTUAL_CURRENCY_WORDS[word];
  if (!code || (validCodes.length > 0 && !validCodes.includes(code))) return null;
  return code;
}

function blankSpans(text, spans) {
  return spans.reduce(
    (value, { start, end }) => value.slice(0, start) + " ".repeat(end - start) + value.slice(end),
    text,
  );
}

function parseAmount(text) {
  const match = AMOUNT_RE.exec(text);
  if (!match) return null;
  let value;
  if (match[1]) value = Number(match[1].replace(/\./g, "").replace(",", "."));
  else if (match[2]) value = Number(match[2].replace(/,/g, ""));
  else if (match[3]) value = Number(match[3].replace(/[ '\u2019]/g, "").replace(",", "."));
  else if (match[4]) value = Number(match[4].replace(",", "."));
  else value = Number(match[5]);
  if (match[6]) value *= AMOUNT_SCALES[match[6].toLowerCase()];
  return { value, start: match.index, end: match.index + match[0].length };
}

/**
 * @param {string} query
 * @param {CurrencyAliasIndex} index
 * @param {{ validCodes?: string[], ambiguousWordCodes?: Set<string> }} [options]
 */
export function parseCurrencyQuery(
  query,
  index,
  { validCodes = [], ambiguousWordCodes = new Set() } = {},
) {
  const q = separateAmountsFromWords(replaceCurrencySymbols(query)).trim();
  const clean = q
    .replace(
      /\b(convert|\u043a\u043e\u043d\u0432\u0435\u0440\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c|\u043a\u043e\u043d\u0432\u0435\u0440\u0442\u0443\u0432\u0430\u0442\u0438|\u0441\u043a\u0456\u043b\u044c\u043a\u0438|\u0441\u043a\u043e\u043b\u044c\u043a\u043e|\u043a\u0443\u0440\u0441|rate|price)\b/gi,
      "",
    )
    .replace(/\b(to|in|\u0443|\u0432|\u0434\u043e|into|a|en|=)\b/gi, " TO ")
    .trim();

  const amountMatch = parseAmount(clean);
  const amount = amountMatch ? amountMatch.value : 1;

  const options = { validCodes, ambiguousWordCodes };
  const parts = clean.split(/\s+TO\s+/i);
  if (parts.length >= 2) {
    const fromText = parts[0];
    const toText = parts[parts.length - 1];
    const fromCode = extractCurrencyCodes(fromText, index, options)[0] || null;
    const toCode = extractCurrencyCodes(toText, index, options)[0] || null;
    // "pounds" alone is a weight, but opposite a currency it means sterling:
    // "100 dollars to pounds". "100 kg to pounds" has no currency, so it is
    // left to the unit converter.
    return {
      amount: amount || 1,
      from: fromCode || (toCode ? contextualCurrency(fromText, validCodes) : null),
      to: toCode || (fromCode ? contextualCurrency(toText, validCodes) : null),
    };
  }

  const matches = findCurrencyMatches(clean, index, options);
  // "100 usd" / "$100": nothing but an amount and one currency. The token is
  // returned so callers can decide how confident a lone code is.
  const bare =
    Boolean(amountMatch) &&
    matches.length === 1 &&
    !/[\p{L}\p{N}]/u.test(blankSpans(clean, [amountMatch, matches[0]]));

  return {
    amount: amount || 1,
    from: matches[0]?.code || null,
    to: matches[1]?.code || null,
    ...(bare ? { bareToken: clean.slice(matches[0].start, matches[0].end) } : {}),
  };
}
