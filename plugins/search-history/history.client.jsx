/** @jsxImportSource degoog */
import { Clock, Trash } from "./icons.client.jsx";
import { HISTORY, clear, keepAtMost, latest, remove } from "./store.client.js";

const PER_PAGE = 20;

const moment = (timestamp) => {
  const date = new Date(timestamp);
  if (!timestamp || Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(document.documentElement.lang || undefined, { dateStyle: "short", timeStyle: "short" });
};

export default (_props, { state, t: translate }) => {
  const t = (key, values) => translate(`plugin-search-history.${key}`, values);
  const { entries, page = 1 } = state;
  if (!entries) return <div class="search-history-result"><div class="no-results">{t("loading")}</div></div>;

  const pages = Math.max(1, Math.ceil(entries.length / PER_PAGE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PER_PAGE;
  const shown = entries.slice(start, start + PER_PAGE);

  const change = (edit) => {
    edit();
    state.page = current;
    state.entries = latest();
  };
  const turnTo = (next) => () => { state.page = next; };

  if (!shown.length) {
    return (
      <div class="search-history-result">
        <div class="search-history-result__shell">
          <h2 class="search-history-result__heading">{t("name")}</h2>
          <div class="no-results">{t("noHistory")}</div>
        </div>
      </div>
    );
  }

  return (
    <div class="search-history-result">
      <div class="search-history-result__shell">
        <div class="search-history-result__top">
          <h2 class="search-history-result__heading">{t("name")}</h2>
          <button
            type="button"
            class="search-history-result__clear"
            onClick={() => window.confirm(t("confirmClear")) && change(clear)}
          >
            {t("clearHistory")}
          </button>
        </div>
        <div class="search-history-result__list">
          {shown.map(({ id, entry, timestamp }) => (
            <article class="search-history-result__item" key={id}>
              <div class="search-history-result__meta">
                <span class="search-history-result__clock"><Clock /></span>
                <time class="search-history-result__timestamp">{moment(timestamp)}</time>
                <button type="button" class="history-delete-btn" aria-label={t("deleteEntry")} onClick={() => change(() => remove(id))}>
                  <Trash />
                </button>
              </div>
              <a class="search-history-result__title" href={`${window.__DEGOOG_BASE_URL__ || ""}/search?q=${encodeURIComponent(entry)}`}>
                {entry}
              </a>
            </article>
          ))}
        </div>
        {pages > 1 && (
          <nav class="search-history-result__pager" aria-label={t("pages")}>
            <button
              type="button"
              class="search-history-result__pager-btn"
              aria-label={t("previousPage")}
              disabled={current === 1}
              onClick={turnTo(current - 1)}
            >
              {t("previous")}
            </button>
            <span class="search-history-result__pager-status" aria-live="polite">
              {`${t("showing", { start: start + 1, end: start + shown.length, count: entries.length })} • ${t("pageStatus", { page: current, total: pages })}`}
            </span>
            <button
              type="button"
              class="search-history-result__pager-btn"
              aria-label={t("nextPage")}
              disabled={current === pages}
              onClick={turnTo(current + 1)}
            >
              {t("next")}
            </button>
          </nav>
        )}
      </div>
    </div>
  );
};

export function mount({ maxEntries }, { state, signal }) {
  keepAtMost(maxEntries);
  const read = () => { state.entries = latest(); };
  read();
  // Another tab added or deleted something.
  window.addEventListener("storage", ({ key }) => key === HISTORY && read(), { signal });
}
