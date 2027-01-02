// What moves when a live card gets new data: events slide in, shots pop up, stats count.

const COUNT_MS = 650;
const SLIDE = { duration: 460, easing: "cubic-bezier(0.2, 0.82, 0.2, 1)" };
// This close to the top someone is following the newest events.
const NEAR_TOP = 16;

/** Plays an animation once. Its class goes again, because moving the element would start it over. */
function play(nodes, name) {
  for (const node of nodes) {
    node.classList.add(name);
    node.addEventListener("animationend", () => node.classList.remove(name), { once: true });
  }
}

const shotsOf = ({ game }) => [...(game?.penalties?.home.shots ?? []), ...(game?.penalties?.away.shots ?? [])];

/** The nodes of what wasn't there before. A card that had nothing yet just shows what it has. */
function newOnes(nodes, before = [], now = []) {
  const known = new Set(before.map(({ key }) => key));
  return known.size ? [...nodes].filter((_, at) => now[at] && !known.has(now[at].key)) : [];
}

function count(node, from, to) {
  const unit = to.endsWith("%") ? "%" : "";
  const [start, end] = [parseFloat(from), parseFloat(to)];
  const startedAt = performance.now();
  const step = (time) => {
    const part = Math.min(1, (time - startedAt) / COUNT_MS);
    const value = start + (end - start) * (1 - (1 - part) ** 3);
    node.nodeValue = part < 1 ? `${Math.round(value * 10) / 10}${unit}` : to;
    if (part < 1) requestAnimationFrame(step);
  };
  step(startedAt);
}

// "12-20" and "31:45" can't be counted up.
const isNumber = (text) => /^\d+(\.\d+)?%?$/.test(text);

function countStats(el, before = [], now = []) {
  const known = new Map(before.map((stat) => [stat.key, stat]));
  const rows = el.querySelectorAll(".sports-slot__stats-list--dense > .sports-slot__stat-row");
  now.forEach((stat, at) => {
    for (const side of ["home", "away"]) {
      const from = known.get(stat.key)?.[side];
      if (from !== stat[side] && isNumber(from) && isNumber(stat[side])) count(rows[at].querySelector(`.sports-slot__stat-val--${side}`).firstChild, from, stat[side]);
    }
  });
}

/** Keeps the reader's place in the timeline: new events come in above it. */
function makeRoom(list, body, scrolled, events) {
  const [first, last] = [events[0], events.at(-1)];
  const height = last.offsetTop + last.offsetHeight - first.offsetTop;
  if (scrolled > NEAR_TOP) body.scrollTop = scrolled + height;
  else list.animate([{ transform: `translateY(-${height}px)` }, { transform: "none" }], SLIDE);
}

/** Call it before the new data is drawn, and what it returns after. */
export function watchArrivals(el, before, now) {
  const scrolled = el.querySelector(".sports-slot__timeline-body")?.scrollTop ?? 0;
  return () => {
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const body = el.querySelector(".sports-slot__timeline-body");
    const events = newOnes(el.querySelectorAll(".sports-slot__timeline-event"), before.timeline ?? [], now.timeline ?? []);
    if (events.length && body.offsetHeight && (scrolled > NEAR_TOP || !isCalm)) makeRoom(body.firstElementChild, body, scrolled, events);
    play(events, "sports-slot__timeline-event--enter");
    play(newOnes(el.querySelectorAll(".sports-slot__penalty-shot"), shotsOf(before), shotsOf(now)), "sports-slot__penalty-shot--enter");
    if (!isCalm) countStats(el, before.stats ?? [], now.stats ?? []);
  };
}
