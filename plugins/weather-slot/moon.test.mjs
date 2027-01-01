import assert from "node:assert/strict";
import test from "node:test";

import { moonOfDay, phaseKey } from "./moon.ts";

const HOUR_MS = 3_600_000;
const at = (text) => new Date(`${text}Z`);
const greenwich = { lat: 51.48, lon: 0 };
const moonOn = (day, more) => moonOfDay({ dayStart: at(`${day}T00:00`), place: greenwich, ...more });

test("the phase follows the calendar of the moon", () => {
  for (const [day, key] of [["2026-12-24", "moonFull"], ["2026-12-30", "moonLastQuarter"], ["2027-01-04", "moonWaningCrescent"], ["2027-01-07", "moonNew"], ["2027-01-15", "moonFirstQuarter"]]) {
    assert.equal(phaseKey(moonOn(day).phase), key, day);
  }
  assert.ok(moonOn("2026-12-24").fraction > 0.99);
  assert.ok(moonOn("2027-01-07").fraction < 0.01);
});

test("a full moon is up at midnight and highest around then", () => {
  const night = { sunset: at("2026-12-23T15:54"), nextSunrise: at("2026-12-24T08:05") };
  const { rise, set, highest, isUp, percent } = moonOn("2026-12-23", { ...night, now: at("2026-12-24T00:00") });
  assert.ok(rise < at("2026-12-23T17:00") && set > at("2026-12-24T07:00"), `${rise?.toISOString()} to ${set?.toISOString()}`);
  assert.ok(Math.abs(highest - at("2026-12-24T00:10")) < HOUR_MS, highest.toISOString());
  assert.ok(isUp);
  assert.ok(percent > 40 && percent < 60, `${percent}%`);
});

test("today shows the moon that is up or comes next, another day its own", () => {
  const before = moonOn("2027-01-15", { now: at("2027-01-15T03:00") });
  assert.ok(before.rise > at("2027-01-15T03:00") && before.set > before.rise, "the next one");
  assert.equal(before.isUp, false);
  const other = moonOn("2027-01-16");
  assert.ok(other.rise >= at("2027-01-16T00:00") && other.rise <= at("2027-01-17T00:00"));
  assert.equal(other.percent, 0);
});

test("where the moon stays down or up for days there is no time for it", () => {
  const pole = { lat: 89, lon: 0 };
  const days = Array.from({ length: 28 }, (_, day) => moonOfDay({ dayStart: new Date(at("2027-01-01T00:00").getTime() + day * 24 * HOUR_MS), place: pole }));
  assert.ok(days.some(({ rise, set }) => !rise && !set));
  assert.ok(days.every(({ highest }) => highest), "but always a time it is highest");
});
