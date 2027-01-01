/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
// "Search instead for": the server has to know before the search runs again, or it
// would fix the same words once more.
(() => {
  const WAIT_MS = 1500;

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("[data-spell-link][data-skip]");
    // Themes that move the notice handle the press themselves.
    if (!link || event.defaultPrevented) return;
    const { href } = link;
    const told = fetch(link.dataset.skip, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: link.dataset.original }),
      keepalive: true,
    }).catch(() => {});
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const waited = new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    Promise.race([told, waited]).then(() => window.location.assign(href));
  });
})();
