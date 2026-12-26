import assert from "node:assert/strict";
import test from "node:test";
import { slot } from "./index.js";

test("a tempo beside another subject does not open the metronome", () => {
  for (const query of [
    "60 bpm heart rate", "resting heart rate 72 bpm", "120 bpm songs", "songs with 120 bpm", "60 bpm song",
    "170 bpm running playlist", "is 100 bpm normal", "174 bpm drum and bass",
  ]) {
    assert.equal(slot.trigger(query), false, query);
  }
  for (const query of ["120bpm", "set tempo to 90 bpm", "click track 120 bpm", "metronome app 120 bpm", "80 bpm metronome for guitar"]) {
    assert.equal(slot.trigger(query), true, query);
  }
});

test("a bare tempo or bpm query needs a BPM number or the word metronome", () => {
  for (const query of ["tempo", "Tempo", "bpm", "song tempo", "tempo app", "metronome 20 bpm", "metronome 241 bpm"]) {
    assert.equal(slot.trigger(query), false, query);
  }
  for (const query of ["metronome", "online metronome", "tap tempo", "metronome 120 bpm", "120 bpm", "tempo 90", "bpm 120"]) {
    assert.equal(slot.trigger(query), true, query);
  }
});
