import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { routes, slot } from "./index.js";
import { load } from "./panels.ts";

const encodeAsset = (url) =>
  Buffer.from(url, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const movieDetails = (id, title, releaseDate = "2021-09-15") => ({
  id,
  title,
  overview: "Plot.",
  release_date: releaseDate,
  vote_average: 7.5,
  genres: [],
});

let searches;
let calls;
let tmdb;
let other;

const memoryCache = () => {
  const store = new Map();
  return {
    get: async (key) => store.get(key) ?? null,
    set: async (key, value) => void store.set(key, value),
    delete: async (key) => void store.delete(key),
    clear: async () => store.clear(),
  };
};

async function setup(settings = {}, { cache = false } = {}) {
  searches = [];
  calls = [];
  tmdb = () => ({});
  other = () => new Response("not found", { status: 404 });
  const fetch = async (address, init) => {
    const url = new URL(String(address));
    calls.push(url);
    if (url.hostname !== "api.themoviedb.org") return other(url, init);
    if (url.pathname === "/3/search/multi") searches.push(url.searchParams.get("query"));
    return Response.json(tmdb(url));
  };
  await slot.init({
    apiBase: "/api/plugin/test-tmdb",
    template: '<div class="tmdb-result">{{content}}</div>',
    fetch,
    ...(cache ? { useCache: () => memoryCache() } : {}),
  });
  slot.configure({ apiKey: "test-key", ...settings });
  return fetch;
}

const titleOf = (html) => html.match(/tmdb-title-text">([^<]*)/)?.[1] ?? null;

async function render(query, results = []) {
  const out = await slot.execute(query, { locale: "en-US", results });
  return out.html ? titleOf(out.html) : null;
}

beforeEach(() => setup());

test("asset proxy no longer serves files from general-purpose CDNs", async () => {
  const asset = routes.find(({ path }) => path === "asset");
  for (const url of [
    "https://cdn.jsdelivr.net/gh/attacker/repo@main/x.svg",
    "https://cdn.simpleicons.org/themoviedatabase",
  ]) {
    const response = await asset.handler(
      new Request(`https://degoog.test/api/plugin/test-tmdb/asset?u=${encodeAsset(url)}`),
    );
    assert.equal(response.status, 400, url);
  }
  assert.equal(calls.length, 0, "rejected hosts are never fetched");
});

test("asset proxy refuses SVG even from an allowed host and hardens raster responses", async () => {
  const asset = routes.find(({ path }) => path === "asset");
  const request = (path) =>
    asset.handler(
      new Request(
        `https://degoog.test/api/plugin/test-tmdb/asset?u=${encodeAsset(`https://image.tmdb.org/t/p/w92${path}`)}`,
      ),
    );

  other = (url) =>
    url.pathname.endsWith(".svg")
      ? new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
          headers: { "content-type": "image/svg+xml" },
        })
      : new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          headers: { "content-type": "image/jpeg; charset=binary" },
        });

  // image.tmdb.org is not api.themoviedb.org, so the mock routes it to `other`.
  const svg = await request("/logo.svg");
  assert.equal(svg.status, 415);
  assert.doesNotMatch(await svg.text(), /<script/);

  const jpeg = await request("/poster.jpg");
  assert.equal(jpeg.status, 200);
  assert.equal(jpeg.headers.get("content-type"), "image/jpeg");
  assert.equal(jpeg.headers.get("x-content-type-options"), "nosniff");
  assert.match(jpeg.headers.get("content-security-policy"), /default-src 'none'.*sandbox/);
});

test("everyday words are not media intent on their own", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/search/multi") {
      const query = url.searchParams.get("query");
      if (query === "dog") return { results: [{ id: 626735, media_type: "movie", title: "Dog", popularity: 3 }] };
      if (query === "apple") {
        return { results: [{ id: 9, media_type: "tv", name: "Apple Cider Vinegar", popularity: 30 }] };
      }
      return { results: [] };
    }
    const match = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    return match ? movieDetails(Number(match[1]), "Dog", "2022-02-18") : {};
  };

  for (const query of ["dog show", "apple watch", "product review", "smart tv"]) {
    assert.equal(await render(query), null, query);
  }
  assert.deepEqual(searches, [], "no TMDB search without a strong media keyword");

  // A strong keyword still finds the same exact-title movie.
  assert.equal(await render("dog movie"), "Dog");
  // A one-word prefix of a longer title is not a match, even with intent.
  assert.equal(await render("apple series"), null);
});

test("partial or obscure title matches need an audience", async () => {
  tmdb = (url) =>
    url.pathname === "/3/search/multi"
      ? { results: [{ id: 1, media_type: "movie", title: "Dogville", popularity: 50, vote_count: 4000 }] }
      : movieDetails(1, "Dogville");
  assert.equal(await render("dog movie"), null, "whole words only: dog is not Dogville");

  tmdb = (url) =>
    url.pathname === "/3/search/multi"
      ? { results: [{ id: 2, media_type: "movie", title: "Lamp", popularity: 0.2, vote_count: 1 }] }
      : movieDetails(2, "Lamp");
  assert.equal(await render("lamp film"), null, "exact title with no audience");
});

test("plural keywords, punctuation and repeated keywords still find the title", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/search/multi") {
      const query = url.searchParams.get("query");
      const results = {
        "tom hanks": [{ id: 31, media_type: "person", name: "Tom Hanks", popularity: 60 }],
        "alien romulus": [{ id: 945961, media_type: "movie", title: "Alien: Romulus", popularity: 150 }],
        "oceans eleven": [{ id: 161, media_type: "movie", title: "Ocean's Eleven", popularity: 60 }],
        dune: [{ id: 438631, media_type: "movie", title: "Dune", popularity: 200 }],
        "the truman": [{ id: 37165, media_type: "movie", title: "The Truman Show", popularity: 40, vote_count: 19000 }],
      }[query];
      return { results: results || [] };
    }
    const person = url.pathname.match(/^\/3\/person\/(\d+)$/);
    if (person) return { id: 31, name: "Tom Hanks" };
    const movie = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    if (movie) {
      const names = { 945961: "Alien: Romulus", 161: "Ocean's Eleven", 438631: "Dune", 37165: "The Truman Show" };
      return movieDetails(Number(movie[1]), names[movie[1]]);
    }
    return {};
  };

  assert.equal(await render("tom hanks movies"), "Tom Hanks");
  assert.equal(await render("tom hanks films"), "Tom Hanks");
  assert.equal(await render("alien romulus movie"), "Alien: Romulus");
  assert.equal(await render("oceans eleven movie"), "Ocean's Eleven");
  assert.equal(await render("watch dune movie"), "Dune");
  assert.equal(searches.at(-1), "dune", "every keyword is stripped, not just the first");
  assert.equal(await render("the truman show movie"), "The Truman Show");
});

test("the first supported result link wins over a lower-ranked TMDB link", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/find/tt15239678") return { movie_results: [{ id: 693134 }] };
    const movie = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    if (movie) return movieDetails(Number(movie[1]), movie[1] === "693134" ? "Dune: Part Two" : "Dune");
    return {};
  };
  const results = [
    { url: "https://www.imdb.com/title/tt15239678/" },
    ...Array.from({ length: 8 }, (_, i) => ({ url: `https://example.com/${i}` })),
    { url: "https://www.themoviedb.org/movie/841-dune" },
  ];
  assert.equal(await render("dune", results), "Dune: Part Two");

  // A TMDB link ranked first still wins over a later IMDb link.
  assert.equal(
    await render("dune", [
      { url: "https://www.themoviedb.org/movie/841-dune" },
      { url: "https://www.imdb.com/title/tt15239678/" },
    ]),
    "Dune",
  );
});

test("Jellyfin links only to the library item with the same TMDB id", async () => {
  await setup(
    {
      jellyfinUrl: "http://jellyfin.test:8096",
      jellyfinApiKey: "jf-key",
    },
    { cache: true },
  );
  const jellyfinRequests = [];
  tmdb = (url) => {
    const movie = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    if (movie) return movieDetails(Number(movie[1]), "Dune", movie[1] === "841" ? "1984-12-14" : "2021-09-15");
    const tv = url.pathname.match(/^\/3\/tv\/(\d+)$/);
    if (tv) return { id: Number(tv[1]), name: "Dune", first_air_date: "2000-12-03", seasons: [] };
    return {};
  };
  other = (url) => {
    jellyfinRequests.push(url);
    const type = url.searchParams.get("IncludeItemTypes");
    const items =
      type === "Series"
        ? [{ Id: "series-dune", Name: "Frank Herbert's Dune", Type: "Series", ProviderIds: { Tmdb: "1906" } }]
        : [
            { Id: "part-two", Name: "Dune: Part Two", Type: "Movie", ProductionYear: 2024, ProviderIds: { Tmdb: "693134" } },
            { Id: "dune-1984", Name: "Dune", Type: "Movie", ProductionYear: 1984, ProviderIds: { Tmdb: "841" } },
            { Id: "dune-2021", Name: "Dune", Type: "Movie", ProductionYear: 2021, ProviderIds: { Tmdb: "438631" } },
          ];
    return Response.json({ Items: items });
  };

  const html = async (results) => (await slot.execute("dune", { locale: "en-US", results })).html;

  const dune2021 = await html([{ url: "https://www.themoviedb.org/movie/438631-dune" }]);
  assert.match(dune2021, /details\?id=dune-2021/);
  assert.doesNotMatch(dune2021, /details\?id=part-two/);
  assert.equal(jellyfinRequests.at(-1).searchParams.get("IncludeItemTypes"), "Movie");
  assert.match(jellyfinRequests.at(-1).searchParams.get("Fields"), /ProviderIds/);

  const dune1984 = await html([{ url: "https://www.themoviedb.org/movie/841-dune" }]);
  assert.match(dune1984, /details\?id=dune-1984/);

  // A series with the same title must not reuse the movie's library item.
  const series = await html([{ url: "https://www.themoviedb.org/tv/1906-dune" }]);
  assert.match(series, /details\?id=series-dune/);
  assert.equal(jellyfinRequests.at(-1).searchParams.get("IncludeItemTypes"), "Series");
});

test("Jellyfin items without provider ids need the exact title and year", async () => {
  await setup({
    jellyfinUrl: "http://jellyfin.test:8096",
    jellyfinApiKey: "jf-key",
  });
  tmdb = (url) => (/^\/3\/movie\/438631$/.test(url.pathname) ? movieDetails(438631, "Dune") : {});
  let items = [
    { Id: "part-two", Name: "Dune: Part Two", ProductionYear: 2024 },
    { Id: "dune-1984", Name: "Dune", ProductionYear: 1984 },
  ];
  other = () => Response.json({ Items: items });
  const html = async () =>
    (await slot.execute("dune", { locale: "en-US", results: [{ url: "https://www.themoviedb.org/movie/438631" }] })).html;

  assert.doesNotMatch(await html(), /tmdb-rating-item--jellyfin/);

  items = [...items, { Id: "dune-2021", Name: "Dune", ProductionYear: 2021 }];
  assert.match(await html(), /details\?id=dune-2021/);
});

test("French media keywords count as media intent", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/search/multi") {
      const results = {
        "le bureau des legendes": [],
        "le bureau des légendes": [{ id: 64439, media_type: "tv", name: "Le Bureau des Légendes", popularity: 30 }],
      }[url.searchParams.get("query")];
      return { results: results || [] };
    }
    if (url.pathname === "/3/tv/64439") return { id: 64439, name: "Le Bureau des Légendes", first_air_date: "2015-04-27" };
    return {};
  };
  assert.equal(await render("le bureau des légendes série"), "Le Bureau des Légendes");
  assert.equal(searches.at(-1), "le bureau des légendes", "the accented keyword is stripped");
  assert.equal(await render("le bureau des légendes saison 2"), null, "a season number is not part of the title");
  assert.equal(await render("serie a"), null, "unaccented singular serie is not media intent");
  assert.deepEqual(searches.filter((query) => query === "serie a"), []);
});

test("a TMDB language override still finds titles typed in the interface language", async () => {
  await setup({ language: "en-US" });
  const languages = [];
  tmdb = (url) => {
    const language = url.searchParams.get("language");
    if (url.pathname === "/3/search/multi") {
      languages.push(language);
      const query = url.searchParams.get("query");
      if (query === "intouchables") {
        return { results: [{ id: 77338, media_type: "movie", title: "The Intouchables", original_title: "Intouchables", popularity: 40 }] };
      }
      if (query === "les dents de la mer") {
        const title = language === "fr" ? "Les Dents de la mer" : "Jaws";
        return { results: [{ id: 578, media_type: "movie", title, original_title: "Jaws", popularity: 40 }] };
      }
      return { results: [] };
    }
    const movie = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    if (movie) return movieDetails(Number(movie[1]), movie[1] === "578" ? "Jaws" : "The Intouchables");
    return {};
  };
  const renderFrench = async (query) => {
    const out = await slot.execute(query, { locale: "fr", results: [] });
    return out.html ? titleOf(out.html) : null;
  };

  // The original title matches without a second search.
  assert.equal(await renderFrench("intouchables film"), "The Intouchables");
  assert.deepEqual(languages, ["en-US"]);

  // A translated title needs the interface language; the panel stays in English.
  languages.length = 0;
  assert.equal(await renderFrench("les dents de la mer film"), "Jaws");
  assert.deepEqual(languages, ["en-US", "fr"]);

  // Without an override there is nothing to retry.
  await setup();
  languages.length = 0;
  assert.equal(await render("unknown film"), null);
  assert.equal(searches.length, 1);
});

test("AlloCiné series links are detected", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/search/multi") {
      return { results: [{ id: 1396, media_type: "tv", name: "Breaking Bad", popularity: 300 }] };
    }
    if (url.pathname === "/3/tv/1396") return { id: 1396, name: "Breaking Bad", first_air_date: "2008-01-20" };
    return {};
  };
  assert.equal(
    await render("breaking bad", [{ url: "https://www.allocine.fr/series/ficheserie_gen_cserie=3517.html" }]),
    "Breaking Bad",
  );
});

test("Jellyfin requests carry the Authorization header newer servers require", async () => {
  await setup({ jellyfinUrl: "http://jellyfin.test:8096", jellyfinApiKey: "jf-key" });
  tmdb = (url) => (/^\/3\/movie\/\d+$/.test(url.pathname) ? movieDetails(438631, "Dune") : {});
  const seen = [];
  // Newer Jellyfin servers answer 401 unless the token is in the Authorization header.
  other = (url, init) => {
    const headers = new Headers(init?.headers);
    seen.push(headers);
    if (headers.get("authorization") !== 'MediaBrowser Token="jf-key"') return new Response("", { status: 401 });
    return Response.json({ Items: [{ Id: "dune-2021", Name: "Dune", ProviderIds: { Tmdb: "438631" } }] });
  };
  const { html } = await slot.execute("dune", {
    locale: "en-US",
    results: [{ url: "https://www.themoviedb.org/movie/438631-dune" }],
  });
  assert.match(html, /details\?id=dune-2021/);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].get("x-emby-token"), "jf-key", "older servers still get the token header");
});

test("the owner's Jellyfin and Seerr are asked past the outgoing proxy, TMDB through it", async () => {
  const hosts = { proxy: new Set(), own: new Set() };
  const asked = (way) => async (address) => {
    const url = new URL(String(address));
    hosts[way].add(url.hostname);
    return Response.json(/^\/3\/movie\/\d+$/.test(url.pathname) ? movieDetails(438631, "Dune") : {});
  };
  await load({ fetch: asked("proxy"), fetchOwn: asked("own") });
  slot.configure({
    apiKey: "test-key", jellyfinUrl: "http://jellyfin.test:8096", jellyfinApiKey: "jf-key", seerrUrl: "http://seerr.test", seerrApiKey: "s-key",
  });
  await slot.execute("dune", { results: [{ url: "https://www.themoviedb.org/movie/438631-dune" }] });
  await load({ fetch: asked("proxy") });
  assert.deepEqual([...hosts.proxy], ["api.themoviedb.org"]);
  assert.deepEqual([...hosts.own].sort(), ["jellyfin.test", "seerr.test"]);
});

test("searches that name no title or person never reach TMDB", async () => {
  tmdb = () => { throw new Error("must not search"); };
  for (const query of [
    "new movies", "best movies", "100 best movies", "free movies", "movies near me", "movies out now", "time travel movies",
    "tv shows", "soundtrack", "screenplay", "plaster cast", "manic episode", "flu season", "travel trailer", "xbox series x",
  ]) {
    assert.equal(await render(query), null, query);
  }
  assert.deepEqual(searches, []);
});

test("a plural asks for a list, so only a name in full gets a card", async () => {
  tmdb = (url) => {
    if (url.pathname === "/3/search/multi") {
      const results = {
        "star wars": [{ id: 11, media_type: "movie", title: "Star Wars", popularity: 90 }],
        "space travel": [{ id: 12, media_type: "movie", title: "Space Travel Girl", popularity: 20, vote_count: 500 }],
        "hurricane": [{ id: 13, media_type: "movie", title: "Hurricane", popularity: 20 }],
      }[url.searchParams.get("query")];
      return { results: results || [] };
    }
    const movie = url.pathname.match(/^\/3\/movie\/(\d+)$/);
    return movie ? movieDetails(Number(movie[1]), { 11: "Star Wars", 12: "Space Travel Girl", 13: "Hurricane" }[movie[1]]) : {};
  };
  assert.equal(await render("star wars movies"), "Star Wars");
  assert.equal(await render("space travel movies"), null);
  assert.equal(await render("space travel movie"), "Space Travel Girl", "one film may be named in part");
  assert.equal(await render("hurricane movie"), "Hurricane");
});

test("a title that reads like another kind of search needs its own page among the first results", async () => {
  const names = { 1: "Green Book", 2: "About Time", 3: "How I Met Your Mother", 4: "Dune" };
  tmdb = (url) => {
    const found = url.pathname.match(/^\/3\/find\/tt(\d)$/);
    if (found) return { movie_results: [{ id: Number(found[1]) }] };
    const movie = url.pathname.match(/^\/3\/movie\/(\d)$/);
    return movie ? movieDetails(Number(movie[1]), names[movie[1]]) : {};
  };
  const other = { title: "Something else", url: "https://example.com/" };
  const page = (id, title) => ({ title, url: `https://www.imdb.com/title/tt${id}` });
  for (const [query, id, title] of [
    ["green book", 1, "Green Book (2018) ⭐ 8.2 | Biography, Comedy, Drama"],
    ["about time", 2, "About Time (2013) - IMDb"],
    ["how i met your mother", 3, "How I Met Your Mother (TV Series 2005–2014) - IMDb"],
    ["the green book", 1, "Green Book (2018) - IMDb"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal(await render(query, [other, page(id, title)]), names[id], query);
    assert.equal(await render(query, [other, other, other, other, other, page(id, title)]), null, `${query}: too far down`);
    assert.equal(await render(query, [other]), null, `${query}: no film page`);
  }
  // Another title's page is no evidence, and a color or a bang never becomes a film.
  calls = [];
  assert.equal(await render("dune book", [page(4, "Dune (2021) - IMDb")]), null);
  assert.equal(await render("paris time", [page(4, "Paris (2008) - IMDb")]), null);
  assert.equal(await render("red", [page(4, "Red (2010) - IMDb")]), null);
  assert.equal(slot.trigger("red"), false);
  assert.equal(slot.trigger("!time"), false);
  assert.equal(calls.length, 0);
});
