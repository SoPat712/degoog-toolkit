// Counts the answer up or down to its new value.
import { formatNumber } from "./units.client.js";

const COUNTS_MS = 600;
const STAYS_TINTED_MS = 700;
const running = new WeakMap();

// The stylesheet sizes the answer from the length of the text it has to hold.
const makeRoomFor = (element, text) => element.style.setProperty("--uxs-result-chars", text.length);

const write = (element, text) => {
  element.textContent = text;
  makeRoomFor(element, text);
};

const isCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `null` leaves a dash. */
export function countTo(element, value) {
  cancelAnimationFrame(running.get(element));
  if (value === null) {
    element.classList.remove("updating");
    return write(element, "—");
  }
  const from = parseFloat(element.textContent.replace(/,/g, "")) || 0;
  const text = formatNumber(value);
  if (from === value || isCalm()) return write(element, text);

  const startedAt = performance.now();
  // The longer end counts, so no step in between overflows.
  makeRoomFor(element, [formatNumber(from), text].sort((a, b) => a.length - b.length)[1]);
  element.classList.add("updating");

  const step = (now) => {
    const progress = Math.min((now - startedAt) / COUNTS_MS, 1);
    element.textContent = formatNumber(from + (value - from) * (1 - (1 - progress) ** 3));
    if (progress < 1) {
      running.set(element, requestAnimationFrame(step));
      return;
    }
    write(element, text);
    setTimeout(() => element.classList.remove("updating"), STAYS_TINTED_MS);
  };
  running.set(element, requestAnimationFrame(step));
}
