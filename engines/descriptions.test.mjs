import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { engines } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

// degoog shows the Store text before an engine is installed and the engine's own
// `description` export on Settings, Engines after that.
for (const { path, name, description } of engines) {
  test(`${name}: Settings describes it in the Store's words`, async () => {
    const engine = await import(new URL(`../${path}/index.js`, import.meta.url));
    assert.equal(engine.description, description.split("\n\nIf you love ")[0]);
  });
}
