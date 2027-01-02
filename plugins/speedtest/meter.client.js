import { tenths } from "./figures.client.js";

// What the connection carries besides the files themselves.
const OVERHEAD = 1.06;
const FIRST_READING_MS = 200;
const WARMUP_WINDOW_MS = 700;
const SHOWN_WINDOW_MS = 1600;
const LAST_WINDOW_MS = 5000;
const SUSTAINED_WINDOW_MS = 4000;
const LEAST_SUSTAINED_MS = 2500;
const LEAST_SUSTAINED_SAMPLES = 6;
// How much better a stretch has to be to count as an improvement, and how long to wait for one.
const BETTER_BY_MBPS = 2.5;
const BETTER_BY_SHARE = 0.02;
const STEADY_MS = 2400;
const LEAST_TIME_MS = 5000;
export const LONGEST_MS = 15000;

const NOTHING = { mbps: 0, ms: 0, samples: 0 };

const mbpsFrom = (bytes, ms) => (bytes > 0 ? ((bytes * 8) / (Math.max(1, ms) / 1000)) * OVERHEAD / 1_000_000 : 0);

/** The speed between two of the samples, the newest by default. */
function speedOf(samples, from, to = samples.length - 1) {
  const ms = samples[to].time - samples[from].time;
  return { mbps: ms > 0 ? mbpsFrom(samples[to].bytes - samples[from].bytes, ms) : 0, ms, samples: to - from + 1 };
}

function keepRecent(samples, sample, windowMs) {
  samples.push(sample);
  while (samples.length > 2 && sample.time - samples[0].time > windowMs) samples.shift();
}

function bestStretch(samples) {
  let best = NOTHING, from = 0;
  samples.forEach(({ time }, to) => {
    while (time - samples[from].time > SUSTAINED_WINDOW_MS) from += 1;
    const stretch = speedOf(samples, from, to);
    if (stretch.samples >= LEAST_SUSTAINED_SAMPLES && stretch.ms >= LEAST_SUSTAINED_MS && stretch.mbps > best.mbps) best = stretch;
  });
  return best;
}

/**
 * Turns the bytes that came in or went out into a speed. What moves while the connection still warms up only decides
 * the first number that is shown.
 */
export function createMeter(start, warmupMs) {
  const warmup = [], recent = [{ time: start, bytes: 0 }], all = [];
  let warmupBytes = 0, bytes = 0, isWarm = false;
  let shown = 0, average = 0, peak = 0, last = NOTHING, best = NOTHING, improvedAt = 0;

  const show = (mbps) => {
    shown = mbps;
    peak = Math.max(peak, mbps);
    return mbps;
  };

  return {
    add(count) {
      if (isWarm) bytes += count;
      else warmupBytes += count;
    },

    /** The speed to show, with the time it took unless that was the warm-up; nothing when there is none yet. */
    read(time) {
      const ms = time - start;
      if (ms < FIRST_READING_MS) return null;
      if (!isWarm) {
        keepRecent(warmup, { time, bytes: warmupBytes }, WARMUP_WINDOW_MS);
        if (ms < warmupMs) return null;
        isWarm = true;
        const { mbps } = speedOf(warmup, 0);
        return mbps > 0 ? { mbps: show(mbps) } : null;
      }
      const sample = { time, bytes };
      keepRecent(recent, sample, SHOWN_WINDOW_MS);
      all.push(sample);
      average = mbpsFrom(bytes, ms);
      last = speedOf(all, all.findIndex((each) => time - each.time <= LAST_WINDOW_MS));
      const found = bestStretch(all);
      if (found.mbps > 0 && (!best.mbps || found.mbps >= best.mbps + Math.max(BETTER_BY_MBPS, best.mbps * BETTER_BY_SHARE))) {
        best = found;
        improvedAt = time;
      }
      return { mbps: show(speedOf(recent, 0).mbps || average), ms };
    },

    /** Long enough, or steady for a while. */
    isDone(time) {
      const ms = time - start;
      return ms >= LONGEST_MS || (ms >= LEAST_TIME_MS && improvedAt > 0 && time - improvedAt >= STEADY_MS);
    },

    result(time) {
      const mbps = tenths(best.mbps || last.mbps || average || shown);
      return {
        mbps,
        report: {
          source: "Best sustained window after grace",
          finalMbps: mbps,
          bestSustainedMbps: tenths(best.mbps),
          tailAverageMbps: tenths(last.mbps),
          finalCumulativeMbps: tenths(average),
          finalRollingMbps: tenths(shown),
          peakRollingMbps: tenths(peak),
          transferredBytes: bytes,
          measuredSeconds: isWarm ? (time - start) / 1000 : 0,
          bestWindowSeconds: best.ms / 1000,
          tailWindowSeconds: last.ms / 1000,
          tailSampleCount: last.samples,
        },
      };
    },
  };
}
