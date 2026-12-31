// Compares the engines of a search: did another engine find the same result, and
// does the result have anything to do with the search? Only counts leave this
// file, never a search or an address.
const COMMON = new Set("about after also best from have into just like more most near should than that their them then there these they this what when where which while with without would your".split(" "));
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const MAX_RESULTS = 300;
// degoog's own index hands back what other engines found earlier, so it would
// make every one of them look like a copy.
const OWN_INDEX = "Degoog";
/** Searches or requests an engine needs before anything is said about it. */
export const ENOUGH = 20;

const fold = (text) => String(text || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The parts of a search a fitting result would contain, cut short so that "pans" fits "pan". */
export function searchParts(query) {
  const words = fold(String(query || "").slice(0, 400).replace(/(?:^|\s)(?:-\S+|\w+:\S+|!\S+)/g, " ")).match(/[\p{L}\p{N}]+/gu) || [];
  const parts = new Set();
  for (const word of words) {
    if (JOINED.test(word)) {
      const letters = [...word];
      if (letters.length === 1) parts.add(word);
      for (let at = 0; at < letters.length - 1; at++) parts.add(letters[at] + letters[at + 1]);
    } else if (word.length > 3 && !COMMON.has(word)) parts.add(word.slice(0, Math.max(4, word.length - 2)));
  }
  // "cat toys" has no longer word than "toys"; "ps5 vs xbox" none but short ones.
  if (!parts.size) for (const word of words) if (word.length > 1) parts.add(word);
  return [...parts];
}

/** Per engine: results seen, how many nobody else found, how many share no word with the search, and how many each other engine found too. */
export function compareEngines(query, results) {
  const parts = searchParts(query);
  const engines = new Map();
  for (const result of (Array.isArray(results) ? results : []).slice(0, MAX_RESULTS)) {
    const sources = [...new Set((Array.isArray(result?.sources) ? result.sources : []).filter((name) => typeof name === "string" && name && name !== OWN_INDEX))];
    let url = String(result?.url || "");
    try { url = decodeURIComponent(url); } catch { /* Kept as it is. */ }
    const text = fold(`${result?.title || ""} ${result?.snippet || ""} ${url}`);
    const isOff = parts.length > 0 && !parts.some((part) => text.includes(part));
    for (const name of sources) {
      const engine = engines.get(name) || { name, seen: 0, alone: 0, off: 0, shared: {} };
      engine.seen++;
      if (sources.length === 1) engine.alone++;
      if (isOff) engine.off++;
      for (const other of sources) if (other !== name) engine.shared[other] = (engine.shared[other] || 0) + 1;
      engines.set(name, engine);
    }
  }
  return [...engines.values()];
}

const median = (values) => {
  const sorted = values.filter((value) => value != null).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null;
};
const share = (part, whole) => whole ? part / whole * 100 : 0;

/**
 * What to do about the engines of one search type, at most one thing each.
 * `rows` are the dashboard's figures per engine, `engines` the added-up counts of compareEngines().
 * A result only names its engines. Where two engines share a name, their counts are `mixed` and
 * can't say anything about one of them.
 */
export function advise(rows, engines) {
  const found = new Map();
  const row = (name) => rows.find((entry) => entry.name === name);
  const say = ({ id, name }, kind, details) => {
    const key = id || name;
    if (!found.has(key)) found.set(key, { engine: name, ...(id && { id }), kind, ...details });
  };
  const sayOf = (name, kind, details) => say({ id: row(name)?.id, name }, kind, details);
  const isFound = (name) => [...found.values()].some((item) => item.engine === name);

  for (const entry of rows) {
    if (entry.live >= ENOUGH && entry.failRate >= 50) {
      const [reason] = Object.entries(entry.statuses).filter(([status]) => status !== "ok").sort((a, b) => b[1] - a[1])[0] || ["unknown"];
      say(entry, "failing", { rate: entry.failRate, reason });
    } else if (entry.ok >= ENOUGH && entry.emptyRate >= 80) say(entry, "empty", { rate: entry.emptyRate });
  }

  const known = engines.filter((engine) => !engine.mixed && engine.searches >= ENOUGH && engine.seen >= ENOUGH);
  const all = engines.reduce((sum, engine) => ({ seen: sum.seen + engine.seen, off: sum.off + engine.off }), { seen: 0, off: 0 });
  for (const engine of known) {
    // Some searches share no word with any good answer, so the others have to do clearly better.
    const rate = share(engine.off, engine.seen), others = share(all.off - engine.off, all.seen - engine.seen);
    if (rate >= 40 && all.seen > engine.seen && others <= rate / 2) sayOf(engine.name, "unrelated", { rate, others });
  }

  // Of two engines that find the same, the one to drop fails more, brings less, or is slower.
  const weakest = [...known].sort((a, b) => (row(b.name)?.failRate || 0) - (row(a.name)?.failRate || 0)
    || a.seen - b.seen || (row(b.name)?.avgMs || 0) - (row(a.name)?.avgMs || 0) || a.name.localeCompare(b.name));
  for (const engine of weakest) {
    const twin = Object.entries(engine.shared).filter(([name]) => !isFound(name)).sort((a, b) => b[1] - a[1])[0];
    if (twin && share(twin[1], engine.seen) >= 90) sayOf(engine.name, "copy", { rate: share(twin[1], engine.seen), other: twin[0] });
  }
  // Only one at a time: engines that cover each other must not all be turned off.
  const covered = found.size ? null : weakest.find((engine) => share(engine.alone, engine.seen) <= 5);
  if (covered) sayOf(covered.name, "covered", { rate: 100 - share(covered.alone, covered.seen) });

  const timed = rows.filter((entry) => entry.live >= ENOUGH);
  for (const entry of timed) {
    const rest = timed.filter((other) => other !== entry).map((other) => other.avgMs);
    const others = median(rest);
    if (rest.length >= 2 && entry.avgMs >= 2500 && entry.avgMs >= others * 3) say(entry, "slow", { ms: entry.avgMs, others });
  }
  return [...found.values()];
}
