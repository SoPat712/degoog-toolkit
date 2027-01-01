// The history never leaves the browser: it's a list in its storage, oldest first.
export const HISTORY = "search_history";
const MAX_ENTRIES = "search_history_max_entries";

const stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

const keep = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("search-history: this browser doesn't let the page store anything", error);
  }
};

const all = () => {
  const entries = stored(HISTORY);
  return Array.isArray(entries) ? entries : [];
};

export const latest = (most) => all().reverse().slice(0, most);

/** Takes over the limit from the plugin's settings. */
export function keepAtMost(most) {
  keep(MAX_ENTRIES, most);
  const entries = all();
  if (entries.length > most) keep(HISTORY, entries.slice(-most));
}

export function add(text) {
  const entry = text.trim();
  const searched = entry.toLowerCase();
  if (!entry || /^!history(?: |$)/.test(searched)) return;

  const entries = all();
  const at = entries.findIndex((item) => String(item.entry).toLowerCase() === searched);
  const [known] = at < 0 ? [] : entries.splice(at, 1);
  entries.push({
    // A page over plain http has no randomUUID.
    id: known?.id ?? crypto.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    entry: known?.entry ?? entry,
    timestamp: new Date().toISOString(),
  });
  keep(HISTORY, entries.slice(-(stored(MAX_ENTRIES) || 1000)));
}

export const remove = (id) => keep(HISTORY, all().filter((item) => String(item.id) !== String(id)));

export const clear = () => keep(HISTORY, []);
