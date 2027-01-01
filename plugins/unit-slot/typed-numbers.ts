// Numbers as people type them outside English ("1 500,50", "zwei", "10万"), written as plain digits before a search
// is compared with the phrases. Every plugin that calculates with a typed amount has its own identical copy.
import { plainNumber } from "./search-phrases.ts";

const foldWord = (word) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");
const byWord = (lists) => new Map(Object.entries(lists).flatMap(([value, words]) => words.split(" ").map((word) => [foldWord(word), Number(value)])));

const SCALES = byWord({
  1e3: "tausend tsd mil mila mille тысяча тысячи тысячу тысяч тыс тисяча тисячі тисячу тисяч тис",
  1e6: "million millionen mio millón millones millions milione milioni mln milhão milhões миллион миллиона миллионов млн мільйон мільйона мільйони мільйонів",
  1e9: "milliarde milliarden mrd milliard milliards miliardo miliardi mld bilhão bilhões миллиард миллиарда миллиардов млрд мільярд мільярда мільярдів",
});
const NUMBERS = byWord({
  0.5: "halbe halber halbes halben halb medio media demi demie mezzo mezza meio meia пол пів",
  1: "ein eine einen einem einer eines un una uno une um uma один одна одно одну одного одной одном одне одному однієї",
  1.5: "anderthalb eineinhalb полтора полторы півтора півтори",
  2: "zwei dos deux due dois duas два две двух дві двох",
  2.5: "zweieinhalb",
  3: "drei tres trois tre три трех трьох",
  4: "vier cuatro quatre quattro quatro четыре четырех чотири чотирьох",
  5: "fünf fuenf cinco cinq cinque пять пяти",
  6: "sechs seis six sei шесть шести шість",
  7: "sieben siete sept sette sete семь сім",
  8: "acht ocho huit otto oito восемь вісім",
  9: "neun nueve neuf nove девять",
  10: "zehn diez dix dieci dez десять десяти",
  11: "elf onze undici одиннадцать одинадцять",
  12: "zwölf zwoelf doce douze dodici doze двенадцать дванадцять",
  15: "fünfzehn fuenfzehn quince quinze quindici пятнадцать пятнадцять",
  20: "zwanzig veinte vingt venti vinte двадцать двадцять",
  30: "dreißig treinta trente trenta trinta тридцать тридцять",
  40: "vierzig cuarenta quarante quaranta quarenta сорок",
  50: "fünfzig fuenfzig cincuenta cinquante cinquanta cinquenta пятьдесят пятдесят",
  60: "sechzig sesenta soixante sessanta sessenta шестьдесят шістдесят",
  70: "siebzig setenta settanta семьдесят сімдесят",
  80: "achtzig ochenta ottanta oitenta восемьдесят вісімдесят",
  90: "neunzig noventa novanta девяносто девяносто",
  100: "hundert einhundert cien ciento cent cento cem сто ста",
  200: "zweihundert doscientos duecento duzentos двести двісті",
  500: "fünfhundert fuenfhundert quinientos cinquecento quinhentos пятьсот пятсот",
});

// "2,5 tausend dollar" is no English search. These are words there too.
const ALSO_ENGLISH = new Set("million millions milliard mil mille six cent once media demi due dos quince elf sept un otto".split(" "));
export const isNumberWord = (word) => !ALSO_ENGLISH.has(word) && (SCALES.has(foldWord(word)) || NUMBERS.has(foldWord(word)));

// No digits lost to binary noise, and never an exponent.
const digits = (value) => String(Number(value.toPrecision(12)));

const SCALED_RE = /(\d(?:[\d.,]*\d)?)\s*(\p{L}+)(?=[^\p{L}]|$)\.?(\s+(?:de|di)\s+|\s+d['’])?/gu;
const MILLE_AS_MILES_RE = /^\s*(?:en|in|à|a|$)/i;
function multiplyOut(text) {
  return text.replace(SCALED_RE, (typed, number, word, of, at) => {
    const scale = SCALES.get(foldWord(word));
    // French "5 mille en km" is about miles.
    if (!scale || (/^mille$/i.test(word) && MILLE_AS_MILES_RE.test(text.slice(at + typed.length)))) return typed;
    return digits(Number(plainNumber(number)) * scale) + (of ? " " : "");
  });
}

// 千 and 百 also begin units: 千米 is a kilometer and 百帕 a hectopascal.
const HAN_NUMBER_RE = /(?<!之)(\d(?:[\d.]*\d)?)?\s*((?:零(?!下)|[〇二两兩三四五六七八九十萬万億亿]|一(?!半|共|下|起|样|樣|人)|千(?![米克瓦卡帕焦伏安赫字比升])|百(?!帕))+)(?:[点點]([零〇一二三四五六七八九]+))?(?!分之)/gu;
const HAN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const HAN_SCALES = { 十: 10, 百: 100, 千: 1e3, 万: 1e4, 萬: 1e4, 亿: 1e8, 億: 1e8 };
function readHan(written, start) {
  let whole = 0;
  let section = 0;
  let digit = start;
  for (const letter of written) {
    if (letter in HAN_DIGITS) { digit = HAN_DIGITS[letter]; continue; }
    const scale = HAN_SCALES[letter];
    if (scale >= 1e4) {
      whole = (whole + section + (digit ?? (section || whole ? 0 : 1))) * scale;
      section = 0;
    } else {
      section += (digit ?? 1) * scale;
    }
    digit = null;
  }
  return whole + section + (digit ?? 0);
}

function readHanNumbers(text) {
  return text
    .replace(/(?<=^|[是于於成])半(?=\p{Script=Han})/gu, "0.5")
    .replace(/百分之\s*(\d+(?:\.\d+)?|[零〇一二三四五六七八九十]+)/gu, (typed, number) => `${/\d/.test(number) ? number : readHan(number, null)}%`)
    .replace(HAN_NUMBER_RE, (typed, number, written, decimals) => {
      if (number && /[零〇一二两兩三四五六七八九]/u.test(written)) return typed;
      const value = readHan(written, number ? Number(number) : null);
      return digits(decimals ? Number(`${value}.${[...decimals].map((letter) => HAN_DIGITS[letter]).join("")}`) : value);
    });
}

const SPACED_GROUPS_RE = /(?<![\p{L}\d.,])\d{1,3}(?:[ \u00a0\u2009\u202f'’]\d{3})+(?!\d)/gu;
const POINT_GROUP_RE = /(?<![\d.,])([1-9]\d{0,2})\.(\d{3})(?![\d.,]*\d)/g;
const LONG_DECIMAL_RE = /(?<![\d.,])([1-9]\d{0,2},\d{3})(?![\d.,]*\d)/g;

function plainNumbers(query) {
  const text = query
    .replace(/[０-９．，％＋－＝（）]/gu, (letter) => letter.normalize("NFKC"))
    .replace(/\u2212(?=\s*\d)/g, "-")
    .replace(SPACED_GROUPS_RE, (typed) => typed.replace(/\D/g, ""));
  if (!/\p{Script=Han}/u.test(text)) return multiplyOut(text);
  // Chinese writes decimals with a point, so "1.234公里" has three of them.
  return readHanNumbers(text.replace(POINT_GROUP_RE, "$1.$20"));
}

function spelledNumbers(text) {
  const read = text
    .replace(/п['’ʼ](?=ят)/giu, "п").replace(/в['’ʼ](?=ят)/giu, "в")
    .replace(/(?<!\p{L})(пол|пів)(?=литра|літра|кило|кіло|часа|метра|мили|милі|тонны|тонни|фунта|галлона)/giu, "$1 ")
    .replace(/(?<![\p{L}\d]|\d\s)\p{L}+(?!\p{L})/gu, (word, at) => {
      const value = NUMBERS.get(foldWord(word));
      // "por ciento" stays a percentage.
      return value === undefined || (value === 100 && /(?:por|per|pour)\s$/i.test(text.slice(0, at))) ? word : String(value);
    });
  return multiplyOut(read)
    .replace(/(?<![\p{L}\d]|\d\s)(?:tausend|eintausend|mil|mille|тысяч[аиу]|тисяч[аіу])(?!\p{L})/giu, "1000")
    .replace(/(?<![\d.])1[ -](?=0\.5(?!\d))/g, "")
    // "un litro y medio", "2 kilos et demi", "2 с половиной метра"
    .replace(/(?:(?<![\d.,])(\d+) )?(\p{L}+) (?:y|e|et) 0\.5(?!\d)/gu, (typed, count, unit) => `${Number(count || 1) + 0.5} ${unit}`)
    .replace(/(?<![\d.,])(\d+) (?:с половиной|з половиною)(?!\p{L})/giu, "$1.5");
}

// Nobody types a longer question, and the phrases stop at this length too.
const MAX_LENGTH = 200;
// "24.12.2026" and "24.12." would otherwise be read as amounts.
const DATE_RE = /(?<![\d.,])\d{1,2}\.\d{1,2}\.(?!\d{3}(?!\d))/;

// The phrase reader, given a search with its numbers written plainly and then also with its number words as digits.
// `decimals`: "1,609 km" is one mile, not a thousand. Money is rarely typed to the tenth of a cent, so it means 1609.
export function withPlainNumbers(readings, { decimals = false } = {}) {
  const read = (text) => {
    const long = decimals ? text.replace(LONG_DECIMAL_RE, "$10") : text;
    if (long === text) return readings(text);
    // In Mexico and in Chinese a comma groups thousands.
    const isGrouped = ({ lang }) => lang === "es" || lang === "zh";
    return [...readings(long).filter((reading) => !isGrouped(reading)), ...readings(text).filter(isGrouped)];
  };
  return (query) => {
    const typed = String(query || "").trim();
    if (!typed || typed.length > MAX_LENGTH || typed.startsWith("!") || DATE_RE.test(typed)) return [];
    const plain = plainNumbers(typed);
    const spelled = spelledNumbers(plain);
    return spelled === plain ? read(plain) : [...read(plain), ...read(spelled)];
  };
}

const GROUPS_WITH_POINT_RE = /^(?:de|es|fr|it|pt|ru|uk)\b/i;

// "1.500 euro" is fifteen hundred on a German page, and one and a half on an English one.
export const groupsWithPoint = (lang) => GROUPS_WITH_POINT_RE.test(lang || "");
export const withoutPointGroups = (text) => String(text).replace(POINT_GROUP_RE, "$1$2");

// "2,5" and "1.234,56"
const EUROPEAN_DECIMAL_RE = /(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+,\d+|\d+,\d{1,2})(?![\d.,]*\d)/g;
// In Mexico the comma groups thousands, so Spanish pages keep the English reading of "1,609".
const DECIMAL_COMMA_RE = /^(?:de|fr|it|pt|ru|uk)\b/i;

// "1,609 km" is a mile on a German page. "0,125" is an eighth on every page.
export function withPointDecimals(text, lang) {
  const plain = text.replace(/(?<![\d.,])0,(?=\d)/g, "0.");
  if (!groupsWithPoint(lang)) return plain;
  const short = plain.replace(EUROPEAN_DECIMAL_RE, (number) => number.replace(/\./g, "").replace(",", "."));
  return DECIMAL_COMMA_RE.test(lang) ? short.replace(LONG_DECIMAL_RE, (number) => `${number.replace(",", ".")}0`) : short;
}
