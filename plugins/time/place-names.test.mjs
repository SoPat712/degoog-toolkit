import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("every plugin that uses the place names has the same copy", async () => {
  const read = (folder) => readFile(new URL(`../${folder}/place-names.ts`, import.meta.url), "utf8");
  const original = await read("time");
  for (const folder of ["weather-slot", "osm-slot"]) assert.equal(await read(folder), original, folder);
});
