import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { slot } from "./index.js";

test("the language lists are in the reader's language", async () => {
  await slot.init({
    template: await readFile(new URL("./template.html", import.meta.url), "utf8"),
    fetch: async () => { throw new Error("Unexpected network request"); },
  });
  for (const lang of ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"]) {
    const names = new Intl.DisplayNames([lang], { type: "language" });
    // degoog passes the page's language as locale; older versions called it lang.
    for (const context of [{ locale: lang }, { lang }]) {
      const { html } = await slot.execute("!translate", context);
      for (const code of ["de", "ja"]) assert.ok(html.includes(`>${names.of(code)}</option>`), `${lang}: ${names.of(code)}`);
    }
  }
});
