const WAIT_MS = 1500;

// "Search instead for": the server has to know before the search runs again, or it would fix the same words once more.
export default ({ routeUrl }) => {
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("[data-spell-link][data-skip]");
    // Themes that move the notice handle the press themselves.
    if (!link || event.defaultPrevented) return;
    const { href, dataset } = link;
    const told = fetch(routeUrl("skip"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: dataset.original }),
      keepalive: true,
    }).catch(() => {});
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const waited = new Promise((done) => setTimeout(done, WAIT_MS));
    Promise.race([told, waited]).then(() => window.location.assign(href));
  });
};
