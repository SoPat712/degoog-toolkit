import { compileSearchPhrases, readSearchPhrases } from "./search-phrases.ts";

// "calories" and "kcal" are written alike in several languages, so "calories pomme" looks English until its food does
// not. These foods are USDA names too, with another meaning ("prune") or another entry, and stay English searches.
export const ENGLISH_TOO = new Set([
  "bacon", "beignet", "biscuit", "brioche", "calamari", "carambola", "catsup", "chip", "chocolate", "christophine",
  "cooky", "gelato", "jelly", "lasagna", "litchis", "melon", "pate", "pimento", "pimiento", "pretzel", "prune", "raisin",
  "rib", "salmon", "steak", "tofu", "zucchini",
]);

// Some of a file's asks, with only the lists they use.
function part(file, isWanted) {
  const asks = Object.entries(file.asks).filter(([english]) => isWanted(english));
  const phrases = asks.flatMap(([, typed]) => typed).join(" ");
  const used = (lists = {}) => Object.fromEntries(Object.entries(lists).filter(([name]) => new RegExp(`\\{${name}\\d?[?:}]`).test(phrases)));
  return JSON.stringify({ ...file, groups: used(file.groups), words: used(file.words), asks: Object.fromEntries(asks) });
}

/**
 * Reads searches in other languages. A question phrase ends in {what}, and the same phrase file reads that part in a
 * second step: "kalorien 100 g reis" is "calories in {what}", and "100 g reis" is "100 g cooked rice". A food that
 * isn't in the file's list gives nothing, because USDA's food names are all English.
 */
export async function readLocalSearches(ctx) {
  if (!ctx?.readFile) return () => [];
  // Most servers are only asked in a language or two, so a language's foods stay text until a question in it comes in.
  const foodFiles = new Map();
  const questions = await readSearchPhrases({
    pluginId: ctx.pluginId,
    async readFile(name) {
      const file = JSON.parse(await ctx.readFile(name));
      foodFiles.set(name.slice(-7, -5), part(file, (english) => !english.includes("{what}")));
      return part(file, (english) => english.includes("{what}"));
    },
  });
  const foods = new Map();
  const readFood = (typed, lang) => {
    if (!foods.has(lang)) {
      const reportSkipped = (_, error) => console.warn(`[${ctx.pluginId || "plugin"}] the foods in phrases/${lang}.json were skipped: ${error.message}`);
      foods.set(lang, compileSearchPhrases({ [lang]: JSON.parse(foodFiles.get(lang)) }, { reportSkipped }));
      foodFiles.delete(lang);
    }
    return foods.get(lang)(typed)[0];
  };
  return (query) => {
    const found = questions(query).flatMap(({ search, lang, values: { what } }) => {
      const food = readFood(what, lang);
      return food ? [{ search: search.slice(0, -what.length) + food.search, lang }] : [];
    });
    // A "batata" is a potato in Portuguese and a sweet potato in Spanish, whose "calorías" has an accent.
    const isLast = ({ lang }) => lang === "es" && !/calorías/i.test(query);
    return [...found.filter((one) => !isLast(one)), ...found.filter(isLast)];
  };
}
