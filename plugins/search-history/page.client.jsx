/** @jsxImportSource degoog */
import Rows from "./rows.client.jsx";
import { offerHistory } from "./search-box.client.js";
import { HISTORY, add, keepAtMost } from "./store.client.js";

/** degoog may still have to draw the search box when this runs. */
function onSearchBox(setUp) {
  const find = () => {
    const input = document.querySelector("#search-input, #results-search-input");
    if (input) setUp(input, document.querySelector("#ac-dropdown-home, #ac-dropdown-results"));
    return input !== null;
  };
  if (find()) return;
  const drawn = new MutationObserver(() => find() && drawn.disconnect());
  drawn.observe(document.body, { childList: true, subtree: true });
}

/** What was searched here. Opened links and bookmarks don't count, so this isn't onSearch. */
function keepSearches(input) {
  const keep = () => add(input.value);
  input.closest("form")?.addEventListener("submit", keep, true);
  document.getElementById("results-search-btn")?.addEventListener("click", keep, true);
  if (input.id !== "results-search-input") return;
  // Last in line, because an Enter that picks a suggestion doesn't search for what was typed.
  document.addEventListener("keydown", ({ key, target, isComposing }) => key === "Enter" && !isComposing && target === input && keep());
}

export default ({ api, show }) => {
  onSearchBox((input, dropdown) => {
    keepSearches(input);
    const { refresh } = offerHistory(input, dropdown, (rows) => show(<Rows {...rows} />, dropdown));
    // Another tab added or deleted something.
    window.addEventListener("storage", ({ key }) => key === HISTORY && refresh());
    api("config").then(({ maxEntries }) => {
      keepAtMost(maxEntries);
      refresh();
    }, () => {});
  });
};
