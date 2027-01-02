/** @jsxImportSource degoog */
import { Clock, Trash } from "./icons.client.jsx";

// Keeps the focus in the search box, where a click would take it away.
const press = (act) => (event) => {
  event.preventDefault();
  event.stopPropagation();
  act();
};

// Rows stay out of the tab order, like degoog's own suggestions: the arrow keys pick them.
export default ({ entries, onPick, onDelete }, { t }) => entries.map(({ id, entry }) => (
  <div class="ac-item ac-item--history" key={id} data-text={entry} role="button" tabindex="-1" onMouseDown={press(() => onPick(entry))}>
    <span class="ac-item-icon" aria-hidden="true"><Clock /></span>
    <span class="ac-item-text degoog-ac-text">{entry}</span>
    <button
      type="button"
      class="ac-item-delete"
      aria-label={t("plugin-search-history.delete")}
      tabindex="-1"
      onMouseDown={press(() => onDelete(id))}
    >
      <Trash />
    </button>
  </div>
));
