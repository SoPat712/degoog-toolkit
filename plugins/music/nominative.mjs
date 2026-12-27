// "книги достоевского", "пісні жадана": Russian and Ukrainian put the name into the genitive, and catalogs list it in
// the nominative. The endings alone can't always tell which one it was, so these are candidates to look up.

const IRREGULAR = {
  ru: { льва: "лев", павла: "павел", петра: "петр" },
  uk: { лева: "лев", павла: "павло", петра: "петро", михайла: "михайло", данила: "данило", дмитра: "дмитро", ігоря: "ігор", океану: "океан", ельзи: "ельзи" },
};
// The first ending that fits decides.
const ENDINGS = {
  ru: [
    [/кого$/, "кий"], [/его$/, "ий"], [/ого$/, "ой"], [/([сц])кой$/, "$1кая"], [/([ое]в|[иы]н)ой$/, "$1а"],
    [/ии$/, "ия"], [/([аеиоуэ])я$/, "$1й"], [/([лрн])я$/, "$1ь"], [/ы$/, "а"], [/([кгхжшчщ])и$/, "$1а"],
    [/([бвгджзйклмнпрстфхцчшщ])а$/, "$1"],
  ],
  uk: [
    [/ого$/, "ий"], [/його$/, "ій"], [/ої$/, "а"], [/ії$/, "ія"], [/([аеоу])я$/, "$1й"], [/ія$/, "ій"],
    [/([лрн])я$/, "$1ь"], [/([бвгґджзйклмнпрстфхцчшщ])ка$/, "$1ко"], [/и$/, "а"],
    [/([бвгґджзйклмнпрстфхцчшщ])а$/, "$1"],
  ],
};

/** What the name may be the genitive of, then the name as typed: universities are named after people in the genitive. */
export function nameCandidates(name, lang) {
  const typed = String(name).trim();
  if (!ENDINGS[lang] || !/\p{Script=Cyrillic}/u.test(typed)) return [typed];
  const words = typed.toLowerCase().replace(/ё/g, "е").split(/\s+/);
  const candidate = words.map((word, index) => {
    if (IRREGULAR[lang][word]) return IRREGULAR[lang][word];
    // "лесі українки", but "агати крісті".
    if (lang === "uk" && index < words.length - 1 && /[бвгґджзклмнпрстфхцчшщ]і$/.test(word)) return word.replace(/і$/, "я");
    const [from, to] = ENDINGS[lang].find(([ending]) => ending.test(word)) || [];
    return from && word.length > 2 ? word.replace(from, to) : word;
  }).join(" ");
  const other = lang === "ru" && /[^к]ого$/.test(typed) ? candidate.replace(/ой$/, "ый") : "";
  return [...new Set([candidate, ...(other ? [other] : []), typed])];
}
