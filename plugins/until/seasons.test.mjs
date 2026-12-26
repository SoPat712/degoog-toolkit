import assert from "node:assert/strict";
import test from "node:test";
import { parseUntilQuery } from "./index.js";
import { seasonInstant } from "./seasons.mjs";

const now = new Date(2026, 9, 1, 12);
const answer = (query, calendar = "US", at = now) => {
  const target = parseUntilQuery(query, { now: at, calendar })?.target;
  return target ? [target.date.getFullYear(), target.date.getMonth() + 1, target.date.getDate()].join("-") : null;
};

test("solstices and equinoxes match the published times to within two minutes", () => {
  const published = [
    [2025, 0, "2025-03-20T09:01Z"], [2025, 3, "2025-12-21T15:03Z"],
    [2026, 0, "2026-03-20T14:46Z"], [2026, 1, "2026-06-21T08:25Z"],
    [2026, 2, "2026-09-23T00:05Z"], [2026, 3, "2026-12-21T20:50Z"],
  ];
  for (const [year, quarter, time] of published) {
    assert.ok(Math.abs(seasonInstant(year, quarter) - new Date(time)) < 120000, `${year}/${quarter}`);
  }
});

test("seasons follow the hemisphere and the local date of the chosen calendar", () => {
  assert.equal(answer("days until summer"), "2027-6-21");
  assert.equal(answer("when does summer start", "AU"), "2026-12-22");
  assert.equal(answer("shortest day of the year 2026"), "2026-12-21");
  assert.equal(answer("shortest day of the year 2026", "AU"), "2026-6-21");
  // Just after midnight UTC, so still the evening before in New York.
  assert.equal(answer("autumn equinox 2026", "US"), "2026-9-22");
  assert.equal(answer("autumn equinox 2026", "GB"), "2026-9-23");
  assert.equal(answer("when did summer start"), "2026-6-21");
  // This year's day is still the answer once it has passed.
  assert.equal(answer("longest day of the year"), "2026-6-21");
});

test("clock changes follow the calendar's country", () => {
  assert.equal(answer("when does daylight saving time end"), "2026-11-1");
  assert.equal(answer("when does daylight savings start"), "2027-3-14");
  assert.equal(answer("when do the clocks go back", "GB"), "2026-10-25");
  assert.equal(answer("when do the clocks go forward", "GB"), "2027-3-28");
  assert.equal(answer("when does dst start", "AU"), "2026-10-4");
  assert.equal(answer("when does daylight saving time start", "IN"), null);
});

test("Ramadan is dated in every calendar", () => {
  for (const query of ["ramadan", "when is ramadan", "days until ramadan", "when does ramadan start"]) {
    assert.equal(answer(query), "2027-2-7", query);
  }
});

test("a birthday counts down when its date is given", () => {
  assert.equal(answer("days until my birthday june 3"), "2027-6-3");
  assert.equal(answer("days until my birthday"), null);
});

test("season words alone or in names are left to search results", () => {
  for (const query of ["summer", "summer 2027", "fall guys", "winter soldier", "when is winter soldier",
    "time to fall", "daylight saving time", "spring boot", "ramadan recipes"]) {
    assert.equal(answer(query), null, query);
  }
});
