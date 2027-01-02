import { latest, remove } from "./store.client.js";

const MOST = 10;

/** Shows the last searches under an empty search box. `showRows` draws them into the dropdown. */
export function offerHistory(input, dropdown, showRows) {
  const bar = input.closest(".search-bar, .results-search-bar");
  // degoog puts the focus in the box by itself on the home page. The list waits for a click or a key.
  let isInUse = false;

  // degoog and other plugins fill and empty the same dropdown.
  const isOpen = () => dropdown.style.display !== "none" && dropdown.querySelector(".ac-item--history") !== null;

  const open = (isShown) => {
    dropdown.style.display = isShown ? "block" : "none";
    dropdown.parentElement.classList.toggle("ac-open", isShown);
  };

  const run = (entry) => {
    input.value = entry;
    open(false);
    const form = input.closest("form");
    if (form) form.requestSubmit();
    else document.getElementById("results-search-btn")?.click();
  };

  const show = () => {
    const entries = latest(MOST);
    dropdown.replaceChildren();
    if (entries.length) showRows({ entries, onPick: run, onDelete: (id) => { remove(id); show(); } });
    open(entries.length > 0);
  };

  const showIfEmpty = () => {
    if (!input.value.trim() && bar.contains(document.activeElement)) show();
  };

  const leave = () => {
    isInUse = false;
    open(false);
  };

  // On the document these run after degoog and other plugins have emptied the dropdown.
  document.addEventListener("input", ({ target }) => target === input && showIfEmpty());
  document.addEventListener("focusin", ({ target }) => target === input && isInUse && showIfEmpty());
  input.addEventListener("click", () => isOpen() || showIfEmpty());
  document.addEventListener("focusout", ({ target }) => {
    if (!bar.contains(target)) return;
    requestAnimationFrame(() => {
      if (!bar.contains(document.activeElement)) leave();
    });
  });
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && leave());
  for (const kind of ["mousedown", "touchstart"]) {
    bar.addEventListener(kind, () => { isInUse = true; }, { passive: true });
  }
  document.addEventListener("mousedown", ({ target }) => {
    if (dropdown.style.display !== "none" && !bar.contains(target)) open(false);
  }, true);

  // Before degoog's own listener, which would search for what is typed.
  input.addEventListener("keydown", (event) => {
    if (!isOpen()) return;
    const chosen = dropdown.querySelector(".ac-item--history.ac-active");
    if (event.key !== "Escape" && !(event.key === "Enter" && chosen)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Enter") return run(chosen.dataset.text);
    input.value = "";
    open(false);
  }, true);

  return { isOpen, refresh: () => isOpen() && show() };
}
