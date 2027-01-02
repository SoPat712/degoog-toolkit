/** @jsxImportSource degoog */
import { bangSource } from "./bangs.client.js";
import BangList from "./list.client.jsx";
import { suggestBangs } from "./search-box.client.js";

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

export default ({ api, show }) => {
  const source = bangSource(api);
  source.load().catch(() => {});
  onSearchBox((input, dropdown) => {
    suggestBangs(input, dropdown, source, (bangs, onPick) => show(<BangList bangs={bangs} onPick={onPick} />, dropdown));
  });
};
