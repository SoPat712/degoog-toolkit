import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("./style.css", import.meta.url), "utf8");
const rule = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1];
  assert.ok(body, `Missing ${selector}`);
  return body;
};

test("TV title and episode rail occupy separate grid rows", () => {
  const band = ".tmdb-panel--tv .tmdb-tv-band--with-head";
  const head = rule(`${band} .tmdb-tv-band-head`);
  const main = rule(`${band} .tmdb-tv-main`);
  const rail = rule(`${band} .tmdb-tv-rail`);
  assert.match(head, /grid-column:\s*1 \/ -1;/);
  assert.match(head, /grid-row:\s*1;/);
  assert.match(main, /grid-column:\s*1;/);
  assert.match(main, /grid-row:\s*2;/);
  assert.match(rail, /grid-column:\s*2;/);
  assert.match(rail, /grid-row:\s*2;/);
  assert.doesNotMatch(css, /grid-row:\s*1 \/ span 2;/);
});

test("long TMDB titles wrap without hiding the title picker or year", () => {
  const title = rule(".tmdb-header-title-row .tmdb-title");
  assert.match(title, /min-width:\s*0;/);
  assert.match(title, /max-width:\s*100%;/);
  assert.match(title, /white-space:\s*normal;/);
  assert.doesNotMatch(title, /overflow:\s*hidden|text-overflow:\s*ellipsis/);
  const text = rule(".tmdb-result .tmdb-panel .tmdb-title-link .tmdb-title-text");
  assert.match(text, /min-width:\s*0;/);
  assert.match(text, /overflow-wrap:\s*anywhere;/);
  assert.match(rule(".tmdb-title-picker-icon"), /flex:\s*0 0 auto;/);
});

test("film and TV heroes share one layout and the poster keeps its shape (#19)", async () => {
  const { load } = await import("cheerio");
  const { routes, slot } = await import("./index.js");
  const videos = { results: [] };
  slot.configure({ apiKey: "test-key" });
  await slot.init({
    apiBase: "/api/plugin/test-tmdb",
    template: '<div class="tmdb-result">{{content}}</div>',
    signProxyUrl: (url) => `/img?u=${encodeURIComponent(url)}`,
    fetch: async (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/videos")) return Response.json(videos);
      if (path === "/3/movie/7") return Response.json({ id: 7, title: "Film", poster_path: "/p.jpg", overview: "Plot." });
      if (path === "/3/tv/8") return Response.json({ id: 8, name: "Show", poster_path: "/p.jpg", overview: "Plot.", seasons: [] });
      return Response.json({ cast: [], crew: [], posters: [], backdrops: [{ file_path: "/b.jpg" }] });
    },
  });
  const render = async (type, id) => load((await (await routes.find((r) => r.path === type)
    .handler(new Request(`https://degoog.test/api/plugin/test-tmdb/${type}?id=${id}`))).json()).html);

  for (const $ of [await render("movie", 7), await render("tv", 8)]) {
    assert.equal($(".tmdb-feature").length, 1);
    assert.equal($(".tmdb-feature-poster > img[data-tmdb-modal-src]").length, 1, "one poster, still opens the viewer");
    assert.equal($(".tmdb-feature-trailer").length, 0);
    assert.equal($(".tmdb-feature-grid > .tmdb-plot").text(), "Plot.");
    assert.doesNotMatch($.html(), /b\.jpg/, "backdrops are not cropped into a collage");
  }
  videos.results = [{ site: "YouTube", key: "AbCdEf123_-", type: "Trailer", iso_639_1: "en" }];
  const withTrailer = await render("movie", 7);
  assert.equal(withTrailer(".tmdb-feature.tmdb-feature--trailer .tmdb-feature-trailer .tmdb-trailer-link").length, 1);

  const poster = rule(".tmdb-feature-poster > img,\n.tmdb-feature-poster > .tmdb-combo-placeholder");
  assert.match(poster, /aspect-ratio:\s*2 \/ 3;/);
  assert.match(poster, /height:\s*auto;/);
  // The old collage and its per-layout overrides are gone for good.
  assert.doesNotMatch(css, /tmdb-hero|tmdb-img-combo|tmdb-combo-img/);
  // Columns follow the hero's own width, not the window or the whole card.
  assert.match(css, /container:\s*tmdb-feature \/ inline-size;/);
  assert.match(css, /@container tmdb-feature \(min-width: 600px\)/);
});
