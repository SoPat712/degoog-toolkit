import { pickSearch, readSearchPhrases } from "../search-phrases.ts";

let template = "";
let enabled = true;
let inOtherLanguages = () => [];

const ELEMENT_NAMES = new Set([
  "hydrogen", "helium", "lithium", "beryllium", "boron", "carbon", "nitrogen", "oxygen", "fluorine", "neon",
  "sodium", "magnesium", "aluminium", "aluminum", "silicon", "phosphorus", "sulfur", "chlorine", "argon",
  "potassium", "calcium", "scandium", "titanium", "vanadium", "chromium", "manganese", "iron", "cobalt",
  "nickel", "copper", "zinc", "gallium", "germanium", "arsenic", "selenium", "bromine", "krypton",
  "rubidium", "strontium", "yttrium", "zirconium", "niobium", "molybdenum", "technetium", "ruthenium",
  "rhodium", "palladium", "silver", "cadmium", "indium", "tin", "antimony", "tellurium", "iodine", "xenon",
  "cesium", "barium", "lanthanum", "cerium", "praseodymium", "neodymium", "promethium", "samarium",
  "europium", "gadolinium", "terbium", "dysprosium", "holmium", "erbium", "thulium", "ytterbium", "lutetium",
  "hafnium", "tantalum", "tungsten", "rhenium", "osmium", "iridium", "platinum", "gold", "mercury",
  "thallium", "lead", "bismuth", "polonium", "astatine", "radon", "francium", "radium", "actinium",
  "thorium", "protactinium", "uranium", "neptunium", "plutonium", "americium", "curium", "berkelium",
  "californium", "einsteinium", "fermium", "mendelevium", "nobelium", "lawrencium", "rutherfordium",
  "dubnium", "seaborgium", "bohrium", "hassium", "meitnerium", "darmstadtium", "roentgenium", "copernicium",
  "nihonium", "flerovium", "moscovium", "livermorium", "tennessine", "oganesson"
]);

// The card has each element under one spelling and opens on hydrogen for a name it doesn't know.
const CARD_SPELLINGS = { aluminum: "aluminium" };

const SYMBOLS =
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og"
    .split(" ");
const ELEMENT_SYMBOLS = new Set(SYMBOLS.map((sym) => sym.toLowerCase()));
const AMBIGUOUS_BARE_ELEMENTS = new Set([
  "gold", "iron", "lead", "mercury", "silver", "tin",
]);
// In at least one other language these are everyday words, foods, first names or brands as well: "calcio" is
// football, "indio" an Indian, "Titan" a moon, "уран" a planet, "cloro" bleach. They need a word like "element".
const EVERYDAY_ELSEWHERE = new Set([
  "helium", "boron", "carbon", "fluorine", "neon", "sodium", "magnesium", "aluminium", "phosphorus", "sulfur",
  "chlorine", "argon", "potassium", "calcium", "titanium", "chromium", "cobalt", "nickel", "copper", "zinc",
  "gallium", "arsenic", "selenium", "bromine", "krypton", "zirconium", "palladium", "indium", "antimony", "iodine",
  "xenon", "cerium", "thulium", "tantalum", "tungsten", "platinum", "polonium", "radium", "uranium", "curium",
  "californium", "lawrencium", "hassium", "tennessine",
]);
// "Element 3D" is a video program, and the "d" is no French "d'".
const GLUED_LETTER_RX = /\d[dgk]\b/i;
const ONE_WORD_RX = /^(?:\p{Script=Han}|[^\s\p{Script=Han}]+)\s*[?!.。？！]*$/u;
const AMBIGUOUS_BARE_SYMBOLS = new Set(["am", "as", "at", "be", "es", "he", "in", "no"]);
// "li element", "b element": HTML tags, unless typed as a two-letter symbol ("Li element").
const HTML_TAG_NAMES = new Set([
  "a", "b", "br", "dd", "dl", "dt", "em", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i",
  "li", "ol", "p", "s", "td", "th", "tr", "u", "ul",
]);

const CARD_PROPERTY =
  "(?:atomic\\s+(?:mass|weight|number)|(?:melting|boiling)\\s+point|electron\\s+configuration)";

function resolveElementToken(token) {
  const t = String(token || "").trim().toLowerCase();
  if (!t) return null;
  if (ELEMENT_NAMES.has(t)) return t;
  if (ELEMENT_SYMBOLS.has(t)) return t;
  if (/^\d{1,3}$/.test(t)) {
    const num = Number(t);
    if (num >= 1 && num <= 118) return t;
  }
  return null;
}

// "periodic table song" and "periodic table shower curtain" are a song and a curtain, and a
// "periodic table of <anything else>" is a joke on the real one.
const NOT_THE_TABLE_RX =
  /\btable\s+of\s+(?!(?:the\s+)?(?:chemical\s+)?elements?\b)|\b(?:songs?|lyrics|jokes?|puns?|memes?|tattoos?|cakes?|cupcakes?|cookies|blankets?|curtains?|mugs?|t-?shirts?|shirts?|socks|pillows?|rugs?|puzzles?|toys?|coasters?|costumes?|stickers?|amazon)\b/i;

function isPeriodicTableQuery(query) {
  const q = String(query || "").trim();
  if (!q) return false;
  if (/^(?:!periodic(?:\s+table)?|!elements|!chemistry|!ptable|ptable)$/i.test(q)) {
    return true;
  }
  return /\b(?:periodic\s+table|elements\s+table)\b/i.test(q) && !NOT_THE_TABLE_RX.test(q);
}

function parseElementQuery(query) {
  const raw = String(query || "").trim().replace(/^what(?:'s|s|\s+is)\s+(?:the\s+)?/i, "").replace(/\s*\?+$/, "");
  const q = raw.toLowerCase();
  // "what is gold" is a question about the metal, not a request for its cell.
  if (!q || (raw !== String(query || "").trim().replace(/\s*\?+$/, "") && ELEMENT_NAMES.has(q))) return null;

  const byNumber = q.match(/^(?:(?:(?:which|what)\s+)?element\s+(?:is|has)\s+)?(?:atomic\s+)?number\s+(\d{1,3})\s*(?:on\s+the\s+periodic\s+table)?$/);
  if (byNumber && /element|atomic|periodic/.test(q)) return resolveElementToken(byNumber[1]);

  const symbolMatch = q.match(/^(?:the\s+)?(?:(?:chemical|atomic|element|periodic\s+table)\s+)?symbol\s+(?:for|of)\s+([a-z]+)$/) ||
    q.match(/^([a-z]+)\s+(?:chemical|atomic|element)\s+symbol$/);
  if (symbolMatch && ELEMENT_NAMES.has(symbolMatch[1])) return symbolMatch[1];

  if (ELEMENT_NAMES.has(q) && !AMBIGUOUS_BARE_ELEMENTS.has(q)) return q;
  if (/^[A-Z][a-z]$/.test(raw) && ELEMENT_SYMBOLS.has(q) && !AMBIGUOUS_BARE_SYMBOLS.has(q)) {
    return q;
  }

  const ptableElement = q.match(/^(?:!)?ptable\s+(.+)$/i);
  if (ptableElement) {
    return resolveElementToken(ptableElement[1].trim());
  }

  const elementMatch = raw.match(/^(?:element\s+([a-z0-9]+)|([a-z0-9]+)\s+element)$/i);
  if (elementMatch) {
    const tag = elementMatch[2];
    if (tag && HTML_TAG_NAMES.has(tag.toLowerCase()) && !/^[A-Z][a-z]$/.test(tag)) return null;
    return resolveElementToken(elementMatch[1] || elementMatch[2]);
  }

  const atomicNumMatch = q.match(/^atomic\s+number\s+(\d{1,3})$/i);
  if (atomicNumMatch) {
    return resolveElementToken(atomicNumMatch[1]);
  }

  const statsMatch = q.match(/^atomic\s+(?:mass|weight)\s+([a-z0-9]+)$/i);
  if (statsMatch) {
    return resolveElementToken(statsMatch[1]);
  }

  // "atomic mass of carbon", "carbon melting point": only properties the card
  // shows, and only a named element or a symbol typed in its proper case.
  const propertyMatch =
    raw.match(new RegExp(`^(?:the\\s+)?${CARD_PROPERTY}\\s+(?:of|for)\\s+([a-z]+)\\??$`, "i")) ||
    raw.match(new RegExp(`^([a-z]+)(?:'s)?\\s+${CARD_PROPERTY}\\??$`, "i"));
  if (propertyMatch) {
    const token = propertyMatch[1];
    if (ELEMENT_NAMES.has(token.toLowerCase())) return token.toLowerCase();
    if (/^[A-Z][a-z]?$/.test(token) && ELEMENT_SYMBOLS.has(token.toLowerCase())) return token.toLowerCase();
  }

  return null;
}

const isElementSearch = (query) => isPeriodicTableQuery(query) || Boolean(parseElementQuery(query));

// "ordnungszahl eisen" is answered as "atomic number of iron", and "sauerstoff" as "oxygen".
function readQuery(query) {
  // A bare name only counts when nothing else was typed: "wo gibt es sauerstoff" isn't about its cell.
  const readings = (typed) => inOtherLanguages(typed).filter(({ search }) =>
    !GLUED_LETTER_RX.test(typed) && (!ELEMENT_NAMES.has(search) || (ONE_WORD_RX.test(typed.trim()) && !EVERYDAY_ELSEWHERE.has(search))));
  return pickSearch(query, readings, isElementSearch)?.search;
}

const settingsSchema = [
  {
    key: "enabled",
    label: "Enabled",
    type: "toggle",
    default: true,
    description: "Show the interactive Periodic Table of Elements for matching queries.",
  },
];

// Nobody asks about an element in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "periodic-table",
  name: "Periodic Table",
  description: "Interactive periodic table of elements with search, group highlighting, temperature state simulation, and rich element details.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  settingsSchema,

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") {
      template = await ctx.readFile("template.html");
    }
    // Symbols are the same everywhere, but only count where a property is asked for: "masse atomique de Fe".
    const symbol = Object.fromEntries(SYMBOLS.map((sym) => [sym, [sym]]));
    inOtherLanguages = await readSearchPhrases(ctx, { words: () => ({ symbol }) });
  },

  configure(settings) {
    enabled = settings?.enabled !== false && settings?.enabled !== "false";
  },

  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    if (!enabled) return false;
    return Boolean(readQuery(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };

    const typedElement = parseElementQuery(readQuery(query)) || "";
    const parsedElement = CARD_SPELLINGS[typedElement] || typedElement;
    const html = (template || "")
      .replaceAll("{{default_element}}", parsedElement)
      .replace("{{compact_label}}", parsedElement ? "compactElement" : "compactMore");

    return {
      title: "",
      html,
    };
  },
};

export const slotPlugin = slot;
export default slot;
