// Every currency the card knows, and how it writes money. The search and the card both use it.
const LIST = {
  AED: ["United Arab Emirates Dirham", "د.إ"],
  AFN: ["Afghan Afghani", "؋"],
  ALL: ["Albanian Lek", "L"],
  AMD: ["Armenian Dram", "֏"],
  ANG: ["Netherlands Antillean Gulden", "ƒ"],
  AOA: ["Angolan Kwanza", "Kz"],
  ARS: ["Argentine Peso", "$"],
  AUD: ["Australian Dollar", "A$"],
  AWG: ["Aruban Florin", "ƒ"],
  AZN: ["Azerbaijani Manat", "₼"],
  BAM: ["Bosnia and Herzegovina Convertible Mark", "KM"],
  BBD: ["Barbadian Dollar", "Bds$"],
  BDT: ["Bangladeshi Taka", "৳"],
  BHD: ["Bahraini Dinar", "BD"],
  BIF: ["Burundian Franc", "FBu"],
  BMD: ["Bermudian Dollar", "$"],
  BND: ["Brunei Dollar", "B$"],
  BOB: ["Bolivian Boliviano", "Bs"],
  BRL: ["Brazilian Real", "R$"],
  BSD: ["Bahamian Dollar", "B$"],
  BTN: ["Bhutanese Ngultrum", "Nu"],
  BWP: ["Botswana Pula", "P"],
  BYN: ["Belarusian Ruble", "Br"],
  BZD: ["Belize Dollar", "BZ$"],
  CAD: ["Canadian Dollar", "C$"],
  CDF: ["Congolese Franc", "FC"],
  CHF: ["Swiss Franc", "Fr"],
  CLP: ["Chilean Peso", "$"],
  CNH: ["Chinese Renminbi Yuan Offshore", "¥"],
  CNY: ["Chinese Renminbi Yuan", "¥"],
  COP: ["Colombian Peso", "$"],
  CRC: ["Costa Rican Colón", "₡"],
  CUP: ["Cuban Peso", "$"],
  CVE: ["Cape Verdean Escudo", "$"],
  CZK: ["Czech Koruna", "Kč"],
  DJF: ["Djiboutian Franc", "Fdj"],
  DKK: ["Danish Krone", "kr"],
  DOP: ["Dominican Peso", "RD$"],
  DZD: ["Algerian Dinar", "د.ج"],
  EGP: ["Egyptian Pound", "E£"],
  ERN: ["Eritrean Nakfa", "Nfk"],
  ETB: ["Ethiopian Birr", "Br"],
  EUR: ["Euro", "€"],
  FJD: ["Fijian Dollar", "FJ$"],
  FKP: ["Falkland Pound", "£"],
  GBP: ["British Pound", "£"],
  GEL: ["Georgian Lari", "₾"],
  GGP: ["Guernsey Pound", "£"],
  GHS: ["Ghanaian Cedi", "₵"],
  GIP: ["Gibraltar Pound", "£"],
  GMD: ["Gambian Dalasi", "D"],
  GNF: ["Guinean Franc", "FG"],
  GTQ: ["Guatemalan Quetzal", "Q"],
  GYD: ["Guyanese Dollar", "G$"],
  HKD: ["Hong Kong Dollar", "HK$"],
  HNL: ["Honduran Lempira", "L"],
  HTG: ["Haitian Gourde", "G"],
  HUF: ["Hungarian Forint", "Ft"],
  IDR: ["Indonesian Rupiah", "Rp"],
  ILS: ["Israeli New Shekel", "₪"],
  IMP: ["Isle of Man Pound", "£"],
  INR: ["Indian Rupee", "₹"],
  IQD: ["Iraqi Dinar", "ع.د"],
  IRR: ["Iranian Rial", "﷼"],
  ISK: ["Icelandic Króna", "kr"],
  JEP: ["Jersey Pound", "£"],
  JMD: ["Jamaican Dollar", "J$"],
  JOD: ["Jordanian Dinar", "JD"],
  JPY: ["Japanese Yen", "¥"],
  KES: ["Kenyan Shilling", "KSh"],
  KGS: ["Kyrgyzstani Som", "сом"],
  KHR: ["Cambodian Riel", "៛"],
  KMF: ["Comorian Franc", "CF"],
  KRW: ["South Korean Won", "₩"],
  KWD: ["Kuwaiti Dinar", "د.ك"],
  KYD: ["Cayman Islands Dollar", "CI$"],
  KZT: ["Kazakhstani Tenge", "₸"],
  LAK: ["Lao Kip", "₭"],
  LBP: ["Lebanese Pound", "ل.ل"],
  LKR: ["Sri Lankan Rupee", "Rs"],
  LRD: ["Liberian Dollar", "L$"],
  LSL: ["Lesotho Loti", "L"],
  LYD: ["Libyan Dinar", "LD"],
  MAD: ["Moroccan Dirham", "MAD"],
  MDL: ["Moldovan Leu", "L"],
  MGA: ["Malagasy Ariary", "Ar"],
  MKD: ["Macedonian Denar", "ден"],
  MMK: ["Myanmar Kyat", "K"],
  MNT: ["Mongolian Tögrög", "₮"],
  MOP: ["Macanese Pataca", "MOP$"],
  MRU: ["Mauritanian Ouguiya", "UM"],
  MUR: ["Mauritian Rupee", "₨"],
  MVR: ["Maldivian Rufiyaa", "Rf"],
  MWK: ["Malawian Kwacha", "MK"],
  MXN: ["Mexican Peso", "MX$"],
  MYR: ["Malaysian Ringgit", "RM"],
  MZN: ["Mozambican Metical", "MT"],
  NAD: ["Namibian Dollar", "N$"],
  NGN: ["Nigerian Naira", "₦"],
  NIO: ["Nicaraguan Córdoba", "C$"],
  NOK: ["Norwegian Krone", "kr"],
  NPR: ["Nepalese Rupee", "₨"],
  NZD: ["New Zealand Dollar", "NZ$"],
  OMR: ["Omani Rial", "ر.ع."],
  PAB: ["Panamanian Balboa", "B/."],
  PEN: ["Peruvian Sol", "S/."],
  PGK: ["Papua New Guinean Kina", "K"],
  PHP: ["Philippine Peso", "₱"],
  PKR: ["Pakistani Rupee", "₨"],
  PLN: ["Polish Złoty", "zł"],
  PYG: ["Paraguayan Guaraní", "₲"],
  QAR: ["Qatari Riyal", "QR"],
  RON: ["Romanian Leu", "lei"],
  RSD: ["Serbian Dinar", "din"],
  RUB: ["Russian Ruble", "₽"],
  RWF: ["Rwandan Franc", "RF"],
  SAR: ["Saudi Riyal", "﷼"],
  SBD: ["Solomon Islands Dollar", "SI$"],
  SCR: ["Seychellois Rupee", "₨"],
  SDG: ["Sudanese Pound", "ج.س."],
  SEK: ["Swedish Krona", "kr"],
  SGD: ["Singapore Dollar", "S$"],
  SHP: ["Saint Helenian Pound", "£"],
  SLE: ["New Leone", "Le"],
  SOS: ["Somali Shilling", "Sh"],
  SRD: ["Surinamese Dollar", "$"],
  SSP: ["South Sudanese Pound", "£"],
  STN: ["São Tomé and Príncipe Dobra", "Db"],
  SVC: ["Salvadoran Colón", "₡"],
  SYP: ["Syrian Pound", "£S"],
  SZL: ["Swazi Lilangeni", "E"],
  THB: ["Thai Baht", "฿"],
  TJS: ["Tajikistani Somoni", "SM"],
  TMT: ["Turkmenistani Manat", "T"],
  TND: ["Tunisian Dinar", "د.ت"],
  TOP: ["Tongan Paʻanga", "T$"],
  TRY: ["Turkish Lira", "₺"],
  TTD: ["Trinidad and Tobago Dollar", "TT$"],
  TWD: ["New Taiwan Dollar", "NT$"],
  TZS: ["Tanzanian Shilling", "TSh"],
  UAH: ["Ukrainian Hryvnia", "₴"],
  UGX: ["Ugandan Shilling", "USh"],
  USD: ["United States Dollar", "$"],
  UYU: ["Uruguayan Peso", "$U"],
  UZS: ["Uzbekistan Som", "сўм"],
  VES: ["Venezuelan Bolívar Soberano", "Bs.S"],
  VND: ["Vietnamese Đồng", "₫"],
  VUV: ["Vanuatu Vatu", "VT"],
  WST: ["Samoan Tala", "WS$"],
  XAF: ["Central African CFA Franc", "FCFA"],
  XAG: ["Silver (Troy Ounce)", "XAG"],
  XAU: ["Gold (Troy Ounce)", "XAU"],
  XCD: ["East Caribbean Dollar", "EC$"],
  XCG: ["Caribbean Guilder", "CMg"],
  XDR: ["Special Drawing Rights", "SDR"],
  XOF: ["West African CFA Franc", "CFA"],
  XPD: ["Palladium", "XPD"],
  XPF: ["CFP Franc", "₣"],
  XPT: ["Platinum", "XPT"],
  YER: ["Yemeni Rial", "﷼"],
  ZAR: ["South African Rand", "R"],
  ZMW: ["Zambian Kwacha", "ZK"],
  ZWG: ["Zimbabwe Gold", "ZiG"],
  BTC: ["Bitcoin", "₿"],
  ETH: ["Ethereum", "Ξ"],
};
const COINS = new Set(["BTC", "ETH"]);
// Metals and coins trade in fractions, so they keep as many digits as a rate.
const FRACTIONAL_CODES = new Set([...COINS, "XAU", "XAG", "XPD", "XPT"]);

export const CODES = Object.keys(LIST);
export const isCoin = (code) => COINS.has(code);

/** What a flag says: it has room for three letters. */
export const shortSign = (code) => LIST[code][1].slice(0, 3);

// Slow to make, and a card names all its currencies in one language.
let displayNames = { lang: "", names: null };

export const englishName = (code) => LIST[code][0];

export function currencyName(code, lang = "en") {
  if (isCoin(code)) return englishName(code);
  try {
    if (displayNames.lang !== lang) displayNames = { lang, names: new Intl.DisplayNames([lang], { type: "currency", fallback: "none" }) };
    return displayNames.names.of(code) || englishName(code);
  } catch {
    return englishName(code);
  }
}

const withDecimals = (value, decimals) =>
  value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function formatRate(rate, decimalsWhenBig = 2) {
  if (rate >= 1000) return withDecimals(rate, decimalsWhenBig);
  return withDecimals(rate, rate >= 1 ? 4 : 6);
}

/** Money has two decimals, and small amounts two digits that count: 1 JPY is 0.0067 USD. */
export function formatAmount(amount, code) {
  if (FRACTIONAL_CODES.has(code)) return formatRate(amount);
  if (amount !== 0 && Math.abs(amount) < 0.1) return amount.toLocaleString("en-US", { maximumSignificantDigits: 2 });
  return withDecimals(amount, 2);
}

/** What the field shows: the amount that was typed, with its thousands grouped. */
export const formatTyped = (amount) => amount.toLocaleString("en-US", { maximumFractionDigits: 6 });
export const readTyped = (text) => parseFloat(text.replace(/[,\s]/g, ""));
