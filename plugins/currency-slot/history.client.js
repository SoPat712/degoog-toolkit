// Past rates for the chart. What was asked once stays for every card on the page.
const known = new Map();
const AHEAD_AFTER_MS = 600;

/** Every day with a rate, or null when there is no answer. */
export async function fetchHistory(api, pair) {
  const key = `${pair.from}|${pair.to}|${pair.days}`;
  if (!known.has(key)) known.set(key, api("history", pair).then(({ data }) => data ?? null).catch(() => null));
  const history = await known.get(key);
  if (!history) known.delete(key);
  return history;
}

/** Asks for the periods beside the chosen one once people can see the buttons. */
export function fetchNeighbours(button, neighbours, load, signal) {
  const { saveData, effectiveType } = navigator.connection ?? {};
  if (saveData || /2g/.test(effectiveType)) return;
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    setTimeout(() => signal.aborted || neighbours().forEach(load), AHEAD_AFTER_MS);
  });
  seen.observe(button);
  signal.addEventListener("abort", () => seen.disconnect());
}
