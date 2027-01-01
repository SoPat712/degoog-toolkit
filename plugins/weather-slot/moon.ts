// Where the moon is and how full it is, worked out from its orbit, because the forecast doesn't say. The formulas are
// the short ones of Astronomical Algorithms: a few minutes off at most.
const RAD = Math.PI / 180;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const UNIX_EPOCH_IN_JULIAN_DAYS = 2_440_588;
const YEAR_2000_IN_JULIAN_DAYS = 2_451_545;
const TILT_OF_EARTH = RAD * 23.4397;
const SUN_DISTANCE_KM = 149_598_000;

const after = (date, ms) => new Date(date.getTime() + ms);
const daysSince2000 = (date) => date.valueOf() / DAY_MS - 0.5 + UNIX_EPOCH_IN_JULIAN_DAYS - YEAR_2000_IN_JULIAN_DAYS;

const rightAscension = (longitude, latitude) => Math.atan2(
  Math.sin(longitude) * Math.cos(TILT_OF_EARTH) - Math.tan(latitude) * Math.sin(TILT_OF_EARTH),
  Math.cos(longitude),
);
const declination = (longitude, latitude) => Math.asin(
  Math.sin(latitude) * Math.cos(TILT_OF_EARTH) + Math.cos(latitude) * Math.sin(TILT_OF_EARTH) * Math.sin(longitude),
);

function sunAt(days) {
  const anomaly = RAD * (357.5291 + 0.98560028 * days);
  const center = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const perihelion = RAD * 102.9372;
  const longitude = anomaly + center + perihelion + Math.PI;
  return { declination: declination(longitude, 0), rightAscension: rightAscension(longitude, 0) };
}

function moonAt(days) {
  const meanLongitude = RAD * (218.316 + 13.176396 * days);
  const anomaly = RAD * (134.963 + 13.064993 * days);
  const fromNode = RAD * (93.272 + 13.22935 * days);
  const longitude = meanLongitude + RAD * 6.289 * Math.sin(anomaly);
  const latitude = RAD * 5.128 * Math.sin(fromNode);
  return {
    declination: declination(longitude, latitude),
    rightAscension: rightAscension(longitude, latitude),
    distanceKm: 385_001 - 20_905 * Math.cos(anomaly),
  };
}

/** The moon's height above the horizon in radians, with the air bending its light. */
function heightAt(date, { lat, lon }) {
  const days = daysSince2000(date);
  const moon = moonAt(days);
  const siderealTime = RAD * (280.16 + 360.9856235 * days) + RAD * lon;
  const hourAngle = siderealTime - moon.rightAscension;
  const latitude = RAD * lat;
  const height = Math.asin(
    Math.sin(latitude) * Math.sin(moon.declination) + Math.cos(latitude) * Math.cos(moon.declination) * Math.cos(hourAngle),
  );
  const above = Math.max(0, height);
  return height + 0.0002967 / Math.tan(above + 0.00312536 / (above + 0.08901179));
}

/** `phase` runs from 0 (new) over 0.5 (full) back to 1. */
function lightAt(date) {
  const days = daysSince2000(date);
  const sun = sunAt(days);
  const moon = moonAt(days);
  const apart = sun.rightAscension - moon.rightAscension;
  const elongation = Math.acos(
    Math.sin(sun.declination) * Math.sin(moon.declination) + Math.cos(sun.declination) * Math.cos(moon.declination) * Math.cos(apart),
  );
  const incidence = Math.atan2(SUN_DISTANCE_KM * Math.sin(elongation), moon.distanceKm - SUN_DISTANCE_KM * Math.cos(elongation));
  const brightSide = Math.atan2(
    Math.cos(sun.declination) * Math.sin(apart),
    Math.sin(sun.declination) * Math.cos(moon.declination) - Math.cos(sun.declination) * Math.sin(moon.declination) * Math.cos(apart),
  );
  return {
    fraction: (1 + Math.cos(incidence)) / 2,
    phase: 0.5 + (0.5 * incidence * (brightSide < 0 ? -1 : 1)) / Math.PI,
  };
}

// The moon crosses the horizon where a parabola through the heights of three hours does.
function crossingsOf(dayStart, place) {
  const horizon = 0.133 * RAD;
  const heightAfter = (hours) => heightAt(after(dayStart, hours * HOUR_MS), place) - horizon;
  let rise = null;
  let set = null;
  let before = heightAfter(0);

  for (let hour = 1; hour <= 24 && !(rise && set); hour += 2) {
    const middle = heightAfter(hour);
    const next = heightAfter(hour + 1);
    const a = (before + next) / 2 - middle;
    const b = (next - before) / 2;
    const inside = b * b - 4 * a * middle;
    if (Number.isFinite(a) && Math.abs(a) >= 1e-12 && inside >= 0) {
      const top = -b / (2 * a);
      const spread = Math.sqrt(inside) / (Math.abs(a) * 2);
      const roots = [top - spread, top + spread];
      const crossings = roots.filter((x) => Math.abs(x) <= 1).map((x) => after(dayStart, (hour + x) * HOUR_MS));
      if (crossings.length === 1) {
        if (before < 0) [rise] = crossings;
        else [set] = crossings;
      } else if (crossings.length === 2) {
        const isDip = (a * top + b) * top + middle < 0;
        [rise, set] = isDip ? crossings.reverse() : crossings;
      }
    }
    before = next;
  }
  return { rise, set };
}

/** When the moon is highest between two times. */
function highestBetween(start, end, place) {
  const span = end - start;
  if (!(span > 0)) return null;
  const heightOf = (time) => heightAt(new Date(time), place);
  const steps = Math.max(12, Math.min(72, Math.ceil(span / (HOUR_MS / 2))));
  let best = start.getTime();
  let bestHeight = -Infinity;
  for (let step = 0; step <= steps; step++) {
    const time = new Date(start.getTime() + (span * step) / steps).getTime();
    const height = heightOf(time);
    if (height > bestHeight) [best, bestHeight] = [time, height];
  }
  let from = Math.max(start.getTime(), best - HOUR_MS);
  let to = Math.min(end.getTime(), best + HOUR_MS);
  for (let round = 0; round < 18; round++) {
    const third = (to - from) / 3;
    const [left, right] = [Math.trunc(from + third), Math.trunc(to - third)];
    if (heightOf(left) < heightOf(right)) from = left;
    else to = right;
  }
  return new Date((from + to) / 2);
}

// The crossing that holds `now`, or the next one.
function passageAround(now, rises, sets) {
  const passages = rises
    .map((rise) => ({ rise, set: sets.find((set) => set > rise) }))
    .filter(({ set }) => set);
  return passages.find(({ rise, set }) => now >= rise && now < set)
    || passages.find(({ rise }) => rise > now)
    || passages.at(-1)
    || { rise: null, set: null };
}

function passageOnDay(dayStart, rises, sets) {
  const dayEnd = after(dayStart, DAY_MS);
  const isToday = (time) => time >= dayStart && time <= dayEnd;
  const rise = rises.find(isToday) || null;
  const set = rise ? sets.find((time) => time > rise && time <= after(dayEnd, DAY_MS)) : sets.find(isToday);
  return { rise, set: set || null };
}

/**
 * The moon of one day at a place. `now` is given for today, whose moon is the one that is up, or the next one.
 */
export function moonOfDay({ dayStart, place, now, sunrise, sunset, nextSunrise }) {
  const days = [-1, 0, 1, 2].map((offset) => crossingsOf(after(dayStart, offset * DAY_MS), place));
  const inOrder = (times) => times.filter(Boolean).sort((a, b) => a - b);
  const rises = inOrder(days.map(({ rise }) => rise));
  const sets = inOrder(days.map(({ set }) => set));
  const { rise, set } = now ? passageAround(now, rises, sets) : passageOnDay(dayStart, rises, sets);

  const isBeforeSunrise = now && sunrise && now < sunrise;
  const nightStart = isBeforeSunrise ? dayStart : sunset || dayStart;
  const nightEnd = isBeforeSunrise ? sunrise : nextSunrise || after(dayStart, DAY_MS + 6 * HOUR_MS);

  return {
    ...lightAt(after(dayStart, 12 * HOUR_MS)),
    rise,
    set,
    highest: highestBetween(nightStart, nightEnd, place),
    isUp: Boolean(now && rise && set && now >= rise && now < set),
    percent: now && rise && set ? Math.max(0, Math.min(100, Math.round(((now - rise) / (set - rise)) * 100))) : 0,
  };
}

export function phaseKey(phase) {
  if (!Number.isFinite(phase)) return "moon";
  if (phase < 0.03 || phase >= 0.97) return "moonNew";
  if (phase < 0.22) return "moonWaxingCrescent";
  if (phase < 0.28) return "moonFirstQuarter";
  if (phase < 0.47) return "moonWaxingGibbous";
  if (phase < 0.53) return "moonFull";
  if (phase < 0.72) return "moonWaningGibbous";
  if (phase < 0.78) return "moonLastQuarter";
  return "moonWaningCrescent";
}
