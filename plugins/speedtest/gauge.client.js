import { inFigures } from "./figures.client.js";

const TICKS = [0, 5, 10, 50, 100, 250, 500, 750, 1000];
const FOLLOW_MS = 220;
const EMPTY_MS = 600;

/** How far along the arc a speed is, from 0 to 1. Every two ticks are as far apart as the next two. */
export function share(mbps) {
  const at = TICKS.findIndex((tick) => mbps <= tick);
  if (at < 0) return 1;
  if (at === 0) return 0;
  return (at - 1 + (mbps - TICKS[at - 1]) / (TICKS[at] - TICKS[at - 1])) / (TICKS.length - 1);
}

/** Moves the arc, its tip and the number between them. They change with every frame, so they aren't drawn from state. */
export function createGauge(card) {
  const [arc, tip, number] = ["gauge-fill", "gauge-tip", "center .speedtest-card__value"].map((name) => card.querySelector(`.speedtest-card__${name}`));
  let shown = { number: 0, arc: 0 }, frame;

  const draw = (now) => {
    shown = now;
    number.textContent = inFigures(now.number);
    const filled = share(now.arc), opacity = filled > 0 ? "1" : "0";
    // The gap must outlast the path, or a round cap from the repeating dash pattern draws a stray dot at the far end.
    Object.assign(arc.style, { strokeDasharray: `${(filled * 100).toFixed(2)} 200`, opacity });
    Object.assign(tip.style, { transform: `rotate(${(filled * 180).toFixed(2)}deg)`, opacity });
  };

  return {
    /** While a test runs the number follows at once. Afterwards it glides, and a finished gauge empties but keeps its number. */
    show(mbps, { isRunning, isEmptied }) {
      cancelAnimationFrame(frame);
      if (isRunning) return draw({ number: mbps, arc: mbps });
      const from = shown, to = { number: mbps, arc: isEmptied ? 0 : mbps };
      const start = performance.now(), ms = isEmptied ? EMPTY_MS : FOLLOW_MS;
      const glide = (time) => {
        const passed = Math.min((time - start) / ms, 1), eased = 1 - (1 - passed) ** 3;
        draw({ number: from.number + (to.number - from.number) * eased, arc: from.arc + (to.arc - from.arc) * eased });
        if (passed < 1) frame = requestAnimationFrame(glide);
      };
      frame = requestAnimationFrame(glide);
    },
    stop: () => cancelAnimationFrame(frame),
  };
}
