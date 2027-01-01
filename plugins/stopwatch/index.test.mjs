import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { formatTime, parseTime } from "./duration.client.js";
import { slot } from "./index.js";

const read = (file) => readFile(new URL(file, import.meta.url), "utf8");

test("unitless numbers start a timer only in a bare timer query", async () => {
  await slot.init({ template: "{{mode}}|{{duration_seconds}}|{{autostart}}" });
  for (const query of ["555 timer pinout", "the final countdown 1986", "countdown to christmas 2026", "egg timer 5", "timer 555 pinout", "555 timer", "556 timer", "countdown 2019", "countdown 2027"]) {
    assert.equal(slot.trigger(query), false, query);
    assert.equal((await slot.execute(query, {})).html, "", query);
  }
  for (const [query, html] of [
    ["timer 5", "timer|300|true"], ["5 timer", "timer|300|true"], ["countdown 10", "timer|600|true"],
    ["set a timer for 5", "timer|300|true"], ["45 timer", "timer|2700|true"], ["countdown 60", "timer|3600|true"], ["minuteur 5", "timer|300|true"],
    ["timer 5 minutes", "timer|300|true"], ["10 min timer", "timer|600|true"], ["countdown 2 hours", "timer|7200|true"],
    ["timer", "timer|300|false"], ["stopwatch", "stopwatch|300|false"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal((await slot.execute(query, {})).html, html, query);
  }
});

test("a number behind the last unit counts the next smaller one", async () => {
  await slot.init({ template: "{{mode}}|{{duration_seconds}}|{{autostart}}" });
  for (const [query, seconds] of [
    ["timer 1 hour 30", 5400], ["timer 1h 30", 5400], ["1 hour 30 timer", 5400], ["timer 1 hour and 15", 4500], ["timer 5 min 30", 330],
    ["set a timer for 2 minutes 5", 125], ["minuteur 1 heure 30", 5400], ["temporizador 1 hora y 30", 5400],
    ["timer 1 hour 30 minutes", 5400], ["timer 1 hour 30 min 10 sec", 5410], ["timer 1.5 hours", 5400], ["timer 30 seconds", 30], ["timer 1 hour", 3600],
  ]) {
    assert.equal((await slot.execute(query, {})).html, `timer|${seconds}|true`, query);
  }
});

test("timer digits scale with the ring and the length of the readout", async () => {
  const [script, ...styles] = await Promise.all(["card.js", "style.css", "index.css"].map(read));
  for (const css of styles) {
    assert.match(css, /\.timer-circle \{[^}]*container-type: inline-size/);
    assert.match(css, /\.timer-display \{[^}]*font-size: min\(2\.5rem, calc\(136cqi \/ var\(--timer-chars, 8\)\)\)/);
  }
  assert.match(script, /display\.style\.setProperty\("--timer-chars", String\(text\.length\)\)/);
});

test("times are shown and read back the same way", () => {
  for (const [ms, shown] of [[0, "0:00.000"], [65_250, "1:05.250"], [599_999, "9:59.999"], [3_605_007, "1:00:05.007"], [86_400_000, "24:00:00.000"]]) {
    assert.equal(formatTime(ms), shown);
  }
  for (const [typed, seconds] of [
    ["5", 300], ["1:30", 90], [" 1:00:05 ", 3605], ["90s", 90], ["1h 30m", 5400], ["2 Minutes", 120], ["1.5", 90], ["99:00:00", 86_400],
  ]) {
    assert.equal(parseTime(typed), seconds * 1000, typed);
  }
  for (const typed of ["", "0", "0:00", "-5", "soon", "1:x"]) assert.equal(parseTime(typed), null, typed);
});
