/**
 * Waits pass at once in a test: when nothing else is left to do, the clock jumps to the next
 * timer. Time limits and the pauses between requests still count, they only take no real time.
 */
export function jumpClock() {
  const realNow = Date.now.bind(Date);
  let ahead = 0;
  let timers = [];
  let isTurning = false;

  const turn = () => {
    if (isTurning || !timers.length) return;
    isTurning = true;
    // Two rounds, so an answer that is already there is read before the clock moves.
    setImmediate(() => setImmediate(() => {
      isTurning = false;
      const next = timers.reduce((first, timer) => (timer.at < first.at ? timer : first), timers[0]);
      if (!next) return;
      timers = timers.filter((timer) => timer !== next);
      ahead += Math.max(0, next.at - Date.now());
      next.run();
      turn();
    }));
  };

  Date.now = () => realNow() + ahead;
  globalThis.setTimeout = (run, wait = 0, ...args) => {
    const timer = { at: Date.now() + Math.max(0, wait), run: () => run(...args), ref: () => timer, unref: () => timer };
    timers.push(timer);
    turn();
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    timers = timers.filter((waiting) => waiting !== timer);
  };
}
