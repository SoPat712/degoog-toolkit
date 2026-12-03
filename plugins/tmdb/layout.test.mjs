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

test("TV episode rail runs from the title line to the end of the hero, beside the title", () => {
  const band = ".tmdb-panel--tv .tmdb-tv-band--with-head";
  const head = rule(`${band} .tmdb-tv-band-head`);
  const main = rule(`${band} .tmdb-tv-main`);
  const rail = rule(`${band} .tmdb-tv-rail`);
  // The title keeps its own column, so a long title wraps instead of running under the rail.
  assert.match(head, /grid-column:\s*1;/);
  assert.match(head, /grid-row:\s*1;/);
  assert.match(main, /grid-column:\s*1;/);
  assert.match(main, /grid-row:\s*2;/);
  assert.match(rail, /grid-column:\s*2;/);
  assert.match(rail, /grid-row:\s*1 \/ -1;/);
  // No trailing hero margin, so the rail ends with the plot rather than below it.
  assert.match(rule(`${band} .tmdb-hero,\n    ${band} .tmdb-hero-info > :last-child`), /margin-bottom:\s*0;/);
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

test("films without a trailer show a backdrop beside the poster, and TV keeps its collage (#19)", async () => {
  const { load } = await import("cheerio");
  const { routes, slot } = await import("./index.js");
  const videos = { results: [] };
  const images = { posters: [], backdrops: [{ file_path: "/titled.jpg", iso_639_1: "en" }, { file_path: "/clean.jpg", iso_639_1: null }] };
  slot.configure({ apiKey: "test-key" });
  await slot.init({
    apiBase: "/api/plugin/test-tmdb",
    template: '<div class="tmdb-result">{{content}}</div>',
    signProxyUrl: (url) => `/img?u=${encodeURIComponent(url)}`,
    fetch: async (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/videos")) return Response.json(videos);
      if (path.endsWith("/images")) return Response.json(images);
      if (path === "/3/movie/7") return Response.json({ id: 7, title: "Film", release_date: "2019-01-01", poster_path: "/p.jpg", overview: "Plot." });
      if (path === "/3/tv/8") return Response.json({ id: 8, name: "Show", first_air_date: "2019-01-01", poster_path: "/p.jpg", overview: "Plot.", seasons: [] });
      return Response.json({ cast: [], crew: [] });
    },
  });
  const render = async (type, id) => load((await (await routes.find((r) => r.path === type)
    .handler(new Request(`https://degoog.test/api/plugin/test-tmdb/${type}?id=${id}`))).json()).html);

  // No trailer: a textless backdrop stands in for it, so the poster never stretches.
  let $ = await render("movie", 7);
  assert.equal($(".tmdb-hero--movie-split .tmdb-hero-media .tmdb-img-combo--single").length, 1);
  const backdrop = $(".tmdb-hero--movie-split .tmdb-hero-trailer .tmdb-hero-backdrop > img[data-tmdb-modal-src]");
  assert.equal(backdrop.length, 1);
  assert.match(backdrop.attr("src"), /clean\.jpg/);
  assert.equal($(".tmdb-hero-info .tmdb-plot").text(), "Plot.");

  // The year follows the title, before the picker arrow.
  const button = $(".tmdb-header .tmdb-title-link");
  assert.equal(button.find(".tmdb-title-text > .tmdb-year").text(), "(2019)");
  assert.ok(button.html().indexOf("tmdb-year") < button.html().indexOf("tmdb-title-picker-icon"));

  // A trailer wins over the backdrop.
  videos.results = [{ site: "YouTube", key: "AbCdEf123_-", type: "Trailer", iso_639_1: "en" }];
  $ = await render("movie", 7);
  assert.equal($(".tmdb-hero--movie-split .tmdb-hero-trailer .tmdb-trailer-link").length, 1);
  assert.equal($(".tmdb-hero-backdrop").length, 0);

  // Neither: the poster sits beside the details instead of filling the card.
  videos.results = [];
  images.backdrops = [];
  $ = await render("movie", 7);
  assert.equal($(".tmdb-hero--movie-split").length, 0);
  assert.equal($(".tmdb-hero--movie > .tmdb-hero-info").length, 1);
  assert.match(rule(".tmdb-hero.tmdb-hero--movie:not(.tmdb-hero--movie-split)"), /grid-template-columns:\s*clamp\(/);

  // TV keeps the poster and backdrop collage.
  images.backdrops = [{ file_path: "/b1.jpg" }, { file_path: "/b2.jpg" }];
  $ = await render("tv", 8);
  assert.equal($(".tmdb-panel--tv .tmdb-hero-media .tmdb-img-combo--triple").length, 1);
  assert.equal(button.length, 1);
  assert.equal($(".tmdb-header .tmdb-title-text > .tmdb-year").text(), "(2019)");

  // Only TV gets the tall collage; a lone film poster is never forced to a banner height.
  assert.doesNotMatch(css, /tmdb-hero--movie:not\([^)]*\)\s+\.tmdb-hero-media\s+\.tmdb-img-combo/);
  assert.equal(css.match(/\.tmdb-panel--tv \.tmdb-hero-media \.tmdb-img-combo \{/g)?.length, 3);
  // Narrow films put poster and trailer in one row; wide ones restore the side column.
  assert.match(css, /\.tmdb-hero--movie-split \.tmdb-hero-side \{\s*display:\s*contents;/);
  assert.match(css, /\.tmdb-hero--movie-split \.tmdb-hero-side \{\s*display:\s*flex;/);
  // Fact tiles only go four across when the details column is wide enough.
  assert.match(css, /@container tmdb-hero-info \(min-width: 520px\)/);
});
