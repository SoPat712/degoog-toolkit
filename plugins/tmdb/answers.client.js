// Every view, season and batch of cast members is asked for once per page.
const answers = new Map();
const MOST_ANSWERS = 80;
const WARMABLE = "[data-tmdb-season-tab], [data-tmdb-nav]";

/** `ask(path, params)` gives the route's answer as { data, promise }; `data` is there once it has arrived. */
export const askerOf = (api) => (path, params) => {
  const query = { ...params, lang: document.documentElement.lang || navigator.language };
  const key = JSON.stringify([path, query]);
  const kept = answers.get(key);
  if (kept) return kept;
  const answer = { data: null };
  answer.promise = api(path, query).then((data) => {
    if (typeof data?.html !== "string") throw new Error(`TMDB ${path} response missing html`);
    answer.data = data;
    return data;
  });
  answers.set(key, answer);
  // A failure is forgotten, so the next tap tries again.
  answer.promise.catch(() => answers.delete(key));
  if (answers.size > MOST_ANSWERS) answers.delete(answers.keys().next().value);
  return answer;
};

const savesData = () => {
  const { saveData, effectiveType = "" } = navigator.connection || {};
  return Boolean(saveData) || /2g/.test(effectiveType);
};

const whenIdle = (run) => (globalThis.requestIdleCallback ? requestIdleCallback(run, { timeout: 2000 }) : setTimeout(run, 300));

// The first pictures of a view fetched ahead, so it doesn't open empty.
function loadPictures(html, count) {
  const pictures = new DOMParser().parseFromString(html, "text/html").querySelectorAll("img[src]");
  for (const { src } of [...pictures].slice(0, count)) Object.assign(new Image(), { fetchPriority: "low", src });
}

/** The route and parameters of the view a button opens, or null. */
export function questionOf({ dataset }) {
  const { tmdbSeasonTv: tv, tmdbSeasonNumber: season, tmdbNav: type, tmdbId: id } = dataset;
  if (tv && season) return ["season", { tv, season }];
  return ["movie", "tv", "person"].includes(type) && /^\d+$/.test(id || "") ? [type, { id }] : null;
}

/** Fetches what is likely next before the tap, so it opens at once. Gives `warmSoon(buttons)`. */
export function warmUp(card, ask, signal) {
  const warmed = new WeakSet();
  const waiting = [];
  let isWarming = false;
  let resting = 0;

  const warm = async (button) => {
    const question = questionOf(button);
    if (!question || warmed.has(button)) return;
    warmed.add(button);
    try {
      loadPictures((await ask(...question).promise).html, 4);
    } catch {
      // Only a real tap asks again.
    }
  };

  // One after another and only when the page has nothing better to do.
  const warmNext = () => {
    const button = waiting.shift();
    isWarming = Boolean(button);
    if (!button) return;
    whenIdle(async () => {
      if (button.isConnected) await warm(button);
      warmNext();
    });
  };

  // A finger or mouse button going down, or a mouse resting on something, comes before the click.
  card.addEventListener("pointerdown", ({ target }) => {
    clearTimeout(resting);
    const button = target.closest(WARMABLE);
    if (button) warm(button);
  }, { passive: true, signal });
  card.addEventListener("pointerover", ({ target, pointerType }) => {
    clearTimeout(resting);
    const button = pointerType === "mouse" && target.closest(WARMABLE);
    if (button && !savesData()) resting = setTimeout(() => warm(button), 80);
  }, { passive: true, signal });
  card.addEventListener("pointerleave", () => clearTimeout(resting), { signal });

  return (buttons) => {
    if (savesData()) return;
    waiting.push(...buttons.filter((button) => button && !warmed.has(button) && !waiting.includes(button)));
    if (!isWarming) warmNext();
  };
}
