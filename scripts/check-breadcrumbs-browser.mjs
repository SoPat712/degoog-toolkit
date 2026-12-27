import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadCoreFixtureStyles } from "./degoog-core-fixture.mjs";
import { launchBrowser } from "./browser-engine.mjs";

// The breadcrumbs of both themes: every visible part is a link to its own level
// that looks like plain text until it is hovered.
const core = await loadCoreFixtureStyles();
const themes = await Promise.all([["literallygoogle", ["style.css", "phone.css"]], ["literallyapple", ["style.css"]]].map(async ([folder, styles]) => {
  const read = (path) => readFile(new URL(`../themes/${folder}/${path}`, import.meta.url), "utf8");
  return { folder, style: (await Promise.all(styles.map(read))).join("\n"), about: await read("scripts/result-about.js") };
}));
const address = "https://www.example.com/guides/a%20long%20folder%20name/more/and-more/page?ref=x#top";
const pageOf = ({ style }) => `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width"><style>${core.css}\n${style}\n${core.fontsCss}</style></head>
<body class="has-results" style="margin:0"><div id="results-page"><div id="results-layout"><div id="results-main"><div id="results-list">
<div class="result-item"><div class="result-item-inner"><div class="result-body"><div class="result-url-row"><div class="lg-result-site"><span class="lg-result-site-name"></span>
<div class="lg-result-site-line"><cite class="result-cite">www.example.com</cite></div></div></div>
<a class="result-title" href="${address}" target="_blank" rel="noopener">Result</a><p class="result-snippet">Words</p></div></div></div>
</div></div></div></div></body></html>`;
const expected = ["https://www.example.com/", "https://www.example.com/guides", "https://www.example.com/guides/a%20long%20folder%20name",
  "https://www.example.com/guides/a%20long%20folder%20name/more", "https://www.example.com/guides/a%20long%20folder%20name/more/and-more", address];

const browser = await launchBrowser();
try {
  await Promise.all(themes.flatMap((theme) => [320, 402, 1280].map(async (width) => {
    const at = `${theme.folder}, ${width}px`;
    const tab = await browser.newPage({ viewport: { width, height: 764 } });
    tab.setDefaultTimeout(15_000);
    await tab.setContent(pageOf(theme));
    await tab.addScriptTag({ content: `(() => {${theme.about}\n})();` });
    await tab.locator("a.lg-crumb").first().waitFor();
    await tab.evaluate(() => {
      window.opened = [];
      document.addEventListener("click", (event) => { event.preventDefault(); window.opened.push(event.target.closest("a")?.href ?? "nothing"); });
    });
    const crumbs = await tab.locator("a.lg-crumb").evaluateAll((nodes) => {
      const line = nodes[0].getBoundingClientRect().top;
      const cite = getComputedStyle(nodes[0].parentElement);
      return nodes.map((node) => ({
        href: node.href, target: node.target, rel: node.rel, tab: node.tabIndex, shown: node.getBoundingClientRect().top - line < 1,
        plain: getComputedStyle(node).color === cite.color && getComputedStyle(node).textDecorationLine === "none",
      }));
    });
    assert.deepEqual(crumbs.map(({ href }) => href), expected, `${at}: every part has its own address`);
    assert.ok(crumbs.every((crumb) => crumb.target === "_blank" && crumb.rel === "noopener" && crumb.tab === -1 && crumb.plain), `${at}: like the title's link, but plain text`);
    const shown = crumbs.filter((crumb) => crumb.shown).length;
    assert.ok(shown >= 1 && (width < 1280 || shown > 2), `${at}: ${shown} parts fit`);
    for (let index = 0; index < shown; index++) {
      const crumb = tab.locator("a.lg-crumb").nth(index);
      await crumb.hover();
      assert.deepEqual(await tab.locator("a.lg-crumb").evaluateAll((nodes) => nodes.flatMap((node, at) => getComputedStyle(node).textDecorationLine === "underline" ? [at] : [])), [index], `${at}: only the hovered part is underlined`);
      await crumb.click();
    }
    assert.deepEqual(await tab.evaluate(() => window.opened), expected.slice(0, shown), `${at}: a click opens that part`);
    await tab.close();
  })));
  console.log("Breadcrumbs lead to their own level on phones and computers.");
} finally {
  await browser.close();
}
