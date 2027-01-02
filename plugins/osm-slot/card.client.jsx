/** @jsxImportSource degoog */
import startCard from "./places.client.js";

/** Draws nothing: it brings the card before it to life. */
export default () => null;

export function mount(_props, { el, signal, t, post }) {
  const say = (key) => t(`plugin-osm-slot.${key}`);
  let shown;
  function start(card, here) {
    shown?.abort();
    shown = new AbortController();
    startCard(card, {
      say, post, here, signal: shown.signal,
      replace(html, position) {
        card.outerHTML = html.trim();
        start(el.previousElementSibling, position);
      },
    });
  }
  signal.addEventListener("abort", () => shown.abort());
  start(el.previousElementSibling);
}
