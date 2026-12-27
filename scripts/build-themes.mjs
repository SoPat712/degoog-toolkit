// Builds the compact files the themes ship to browsers from their readable sources:
//   style.min.css        style.css and image-filters.css
//   phone.min.css        phone.css (LiterallyGoogle only)
//   scripts/page.min.js  every script of the results page, in the order they run
// degoog sends files as they are, so on an instance without a compressing web
// server in front the sources would cost a slow phone several seconds.
// Run `node scripts/build-themes.mjs` after changing one of the sources; the
// tests fail while the compact files are out of date.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const COMMON = ["scripts/image-filters.js", "scripts/search.js", "scripts/result-about.js"];
export const THEMES = {
  literallygoogle: {
    "style.min.css": ["style.css", "image-filters.css"],
    "phone.min.css": ["phone.css"],
    "scripts/page.min.js": [...COMMON, "scripts/phone-layout.js"],
  },
  literallyapple: {
    "style.min.css": ["style.css", "image-filters.css"],
    "scripts/page.min.js": COMMON,
  },
};

const fileIn = (theme, file) => new URL(`../themes/${theme}/${file}`, import.meta.url);

export async function build(theme, output) {
  const parts = await Promise.all(THEMES[theme][output].map(async (file) => {
    const source = await readFile(fileIn(theme, file), "utf8");
    // Each script keeps its own scope, as separate files have in degoog.
    const options = file.endsWith(".js") ? { loader: "js", format: "iife" } : { loader: "css" };
    return (await transform(source, { ...options, minify: true, charset: "utf8", legalComments: "none" })).code;
  }));
  return parts.join("");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [theme, outputs] of Object.entries(THEMES)) {
    for (const output of Object.keys(outputs)) {
      const code = await build(theme, output);
      await writeFile(fileIn(theme, output), code);
      console.log(`${theme}/${output}: ${(code.length / 1000).toFixed(1)} KB`);
    }
  }
}
