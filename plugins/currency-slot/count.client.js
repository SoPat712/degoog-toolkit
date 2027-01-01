// Counts a number up or down to its new value.
const COUNTS_MS = 600;
const running = new WeakMap();

/** `format` writes every step in between; the stylesheet sizes the text from the length of the last one. */
export function countTo(element, value, format, isInstant) {
  cancelAnimationFrame(running.get(element));
  element.style.setProperty("--cxs-len", format(value).length);
  const from = parseFloat(element.textContent.replace(/,/g, "")) || 0;
  if (isInstant || from === value) {
    element.textContent = format(value);
    return;
  }
  const startedAt = performance.now();
  const step = (now) => {
    const progress = Math.min((now - startedAt) / COUNTS_MS, 1);
    element.textContent = format(progress < 1 ? from + (value - from) * (1 - (1 - progress) ** 3) : value);
    if (progress < 1) running.set(element, requestAnimationFrame(step));
  };
  running.set(element, requestAnimationFrame(step));
}
