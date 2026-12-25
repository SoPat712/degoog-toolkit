// Runs every check-*-browser.mjs, one after another, in the engine named by
// PLAYWRIGHT_BROWSER (chromium by default), and reports all failures at the end.
import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const engine = process.env.PLAYWRIGHT_BROWSER || "chromium";
// Safari's native select popup keeps the keys to itself and Safari's Tab order
// skips buttons, which is what the unit converter's keyboard walk is about.
const SKIPPED = { webkit: ["check-unit-converter-browser.mjs"] };

const folder = fileURLToPath(new URL(".", import.meta.url));
const checks = (await readdir(folder)).filter((name) => /^check-.*-browser\.mjs$/.test(name)).sort();
const failed = [];
for (const name of checks) {
  if (SKIPPED[engine]?.includes(name)) {
    console.log(`- ${name}: not run in ${engine}`);
    continue;
  }
  console.log(`\n> ${name} (${engine})`);
  const started = Date.now();
  const { status } = spawnSync(process.execPath, [folder + name], { stdio: "inherit", timeout: 300_000 });
  console.log(`${status === 0 ? "ok" : "FAILED"} after ${Math.round((Date.now() - started) / 1000)}s`);
  if (status !== 0) failed.push(name);
}
console.log(failed.length ? `\nFailed in ${engine}: ${failed.join(", ")}` : `\nAll browser checks pass in ${engine}.`);
process.exitCode = failed.length ? 1 : 0;
