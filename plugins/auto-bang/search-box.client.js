import { findBangs, typedBang } from "./bangs.client.js";

/**
 * Lists the bangs that fit under one search box. The arrow keys are degoog's own: it marks the row and writes the
 * row's `data-text` into the box.
 */
export function suggestBangs(input, dropdown, source, showList) {
  const bar = input.closest(".search-bar, .results-search-bar");
  let list = null;

  // degoog empties the dropdown itself on every key, after a search and when the box loses focus.
  const isOpen = () => list?.el.isConnected === true;

  const open = (isShown) => {
    dropdown.style.display = isShown ? "block" : "none";
    dropdown.parentElement.classList.toggle("ac-open", isShown);
  };

  const close = () => {
    if (!isOpen()) return;
    list.remove();
    open(false);
  };

  const complete = (bang) => {
    close();
    input.value = `${bang} `;
    input.focus();
  };

  const run = (bang) => {
    complete(bang);
    const form = input.closest("form");
    if (form) form.requestSubmit();
    else document.getElementById("results-search-btn")?.click();
  };

  const update = () => {
    const typed = typedBang(input.value);
    if (typed !== null && !source.commands) {
      source.load().then(update, () => {});
      return;
    }
    const bangs = typed === null ? [] : findBangs(typed, source.commands, source.most);
    close();
    if (!bangs.length) return;
    list = showList(bangs, run);
    open(true);
  };

  // On the box itself this could run before degoog's own listener, which empties the list again.
  bar.addEventListener("input", update);
  bar.addEventListener("focusin", update);
  bar.addEventListener("focusout", () => {
    requestAnimationFrame(() => {
      if (!bar.contains(document.activeElement)) close();
    });
  });
  document.addEventListener("mousedown", ({ target }) => {
    if (!bar.contains(target)) close();
  }, true);

  // Before degoog's own listener, which only closes the list on Enter and doesn't know Tab.
  input.addEventListener("keydown", (event) => {
    if (!isOpen() || !["Enter", "Tab", "Escape"].includes(event.key)) return;
    if (event.key === "Tab" && (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") return close();
    const { text } = (dropdown.querySelector(".ac-active") ?? dropdown.querySelector(".ac-item")).dataset;
    if (event.key === "Tab") complete(text);
    else run(text);
  }, true);
}
