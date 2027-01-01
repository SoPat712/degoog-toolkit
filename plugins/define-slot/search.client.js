/** Puts the words in the search box and sends them off, as if somebody had typed them. */
export function searchFor(query) {
  const box = document.getElementById("results-search-input") || document.getElementById("search-input");
  const form = box?.closest("form");
  const button = document.getElementById("results-search-btn");
  if (!box || !(form || button)) {
    const url = new URL(location.href);
    url.searchParams.set("q", query);
    location.href = url;
    return;
  }
  box.value = query;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  if (form) form.requestSubmit();
  else button.click();
}
