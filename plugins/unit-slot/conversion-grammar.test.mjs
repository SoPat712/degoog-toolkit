import assert from "node:assert/strict";
import test from "node:test";
import { slot } from "./index.js";

test("numbers and unit words without a conversion stay silent", () => {
  for (const query of [
    "shortest day of the year 2026", "longest day of the year 2027", "30 day month", "day to day life 2026",
    "iphone 15 pro 256 gb", "2% milk 1 gallon", "5 minute crafts", "24 hour fitness", "100 days of code",
  ]) assert.equal(slot.trigger(query), false, query);
});

test("real conversions, compound amounts and stone still convert", () => {
  for (const query of [
    "100 lb to kg", "5 foot 10 inches in cm", "12 stone 5 pounds in kg", "how many feet are there in a mile?",
    "convert 10 miles to km", "72 fahrenheit to celsius", "6 ft 2 in to cm", "how many days in a year",
  ]) assert.equal(slot.trigger(query), true, query);
});
