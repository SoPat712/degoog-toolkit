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
  // A short season's episodes grow to fill the column, up to a cap.
  const episode = rule(`${band} .tmdb-episodes-list > .tmdb-episode`);
  assert.match(episode, /flex:\s*1 0 auto;/);
  assert.match(episode, /max-height:\s*9rem;/);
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
  let show = {};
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
      if (path === "/3/tv/8") return Response.json({ id: 8, name: "Show", first_air_date: "2019-01-01", poster_path: "/p.jpg", overview: "Plot.", seasons: [], ...show });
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

  // The title is just the name and arrow; the year leads the grey line underneath.
  assert.equal($(".tmdb-header .tmdb-title-text").text(), "Film");
  assert.match($(".tmdb-header .tmdb-subtitle").text(), /^2019\b/);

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

  // TV keeps the poster and backdrop collage, preferring backdrops without a title logo.
  images.backdrops = [{ file_path: "/logo.jpg", iso_639_1: "en" }, { file_path: "/b1.jpg", iso_639_1: null }, { file_path: "/b2.jpg" }];
  $ = await render("tv", 8);
  assert.equal($(".tmdb-panel--tv .tmdb-hero-media .tmdb-img-combo--triple").length, 1);
  const collage = $(".tmdb-panel--tv .tmdb-img-combo").html();
  assert.match(collage, /b1\.jpg/);
  assert.match(collage, /b2\.jpg/);
  assert.doesNotMatch(collage, /logo\.jpg/);

  // TV shows the years it ran: a closed range once it ends, open while it runs.
  assert.equal($(".tmdb-header .tmdb-title-text").text(), "Show");
  assert.equal($(".tmdb-header .tmdb-subtitle").text(), "2019");
  const subtitleFor = async (fields) => {
    show = fields;
    return (await render("tv", 8))(".tmdb-header .tmdb-subtitle").text();
  };
  assert.equal(await subtitleFor({ status: "Ended", last_air_date: "2024-05-13" }), "2019–2024 · Ended");
  assert.equal(await subtitleFor({ status: "Canceled", last_air_date: "2019-12-01" }), "2019 · Canceled");
  assert.equal(await subtitleFor({ status: "Returning Series", last_air_date: "2026-11-01" }), "2019– · Returning Series");
  show = {};

  // Only TV gets the tall collage; a lone film poster is never forced to a banner height.
  assert.doesNotMatch(css, /tmdb-hero--movie:not\([^)]*\)\s+\.tmdb-hero-media\s+\.tmdb-img-combo/);
  assert.equal(css.match(/\.tmdb-panel--tv \.tmdb-hero-media \.tmdb-img-combo \{/g)?.length, 3);
  // Narrow films put poster and trailer in one row; wide ones restore the side column.
  assert.match(css, /\.tmdb-hero--movie-split \.tmdb-hero-side \{\s*display:\s*contents;/);
  assert.match(css, /\.tmdb-hero--movie-split \.tmdb-hero-side \{\s*display:\s*flex;/);
  // Fact tiles only go four across when the details column is wide enough.
  assert.match(css, /@container tmdb-hero-info \(min-width: 520px\)/);
});

test("the collage's poster column has a width before its picture loads", () => {
  // Safari gives an unloaded lazy picture no width, and then never loads it.
  assert.equal(css.match(/grid-template-columns: var\(--tmdb-poster-column, auto\) minmax\(0, 1fr\)/g)?.length, 2);
  for (const height of [280, 400, 488, 568]) {
    assert.match(css, new RegExp(`--tmdb-poster-column: calc\\(${height}px \\* 2 / 3\\);\\s*height: ${height}px`), `${height}px`);
  }
});

test("episode rows show dates in the reader's language, and a row without a still stays a row", async () => {
  const { load } = await import("cheerio");
  const { routes, slot } = await import("./index.js");
  slot.configure({ apiKey: "test-key" });
  await slot.init({
    apiBase: "/api/plugin/test-tmdb",
    template: '<div class="tmdb-result">{{content}}</div>',
    signProxyUrl: (url) => `/img?u=${encodeURIComponent(url)}`,
    fetch: async () =>
      Response.json({
        season_number: 1,
        episodes: [
          { id: 1, episode_number: 1, name: "Pilot", air_date: "2001-10-02", runtime: 23, still_path: "/s.jpg", overview: "Plot." },
          { id: 2, episode_number: 2, name: "Second", air_date: "2001", overview: "Plot." },
        ],
      }),
  });
  const season = async (id, language) => {
    const request = new Request(`https://degoog.test/api/plugin/test-tmdb/season?tv=${id}&season=1`, {
      headers: { "accept-language": language },
    });
    return load((await (await routes.find((route) => route.path === "season").handler(request)).json()).html);
  };
  const $ = await season(71, "en-US");
  const metas = $(".tmdb-episode-meta").map((_, el) => $(el).text()).get();
  assert.match(metas[0], /^Oct 2, 2001 · /);
  assert.equal(metas[1], "2001", "a date TMDB left incomplete is shown as it is");
  assert.equal($(".tmdb-episode").eq(0).find(".tmdb-episode-thumb img").length, 1);
  assert.equal($(".tmdb-episode").eq(1).find(".tmdb-episode-thumb").children().length, 0);
  const de = await season(72, "de-DE");
  assert.match(de(".tmdb-episode-meta").first().text(), /^2\. Okt\. 2001 · /);
});
