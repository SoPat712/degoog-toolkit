import assert from "node:assert/strict";
import test from "node:test";
import { load } from "cheerio";
import { routes, slot } from "./index.js";

const people = (count) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `Person ${i + 1}`,
    roles: [{ character: `Role ${i + 1}` }],
    total_episode_count: count - i,
  }));

const ask = (path, query) =>
  routes
    .find((route) => route.path === path)
    .handler(new Request(`https://degoog.test/api/plugin/test-tmdb/${path}?${query}`));

async function setUp(count) {
  slot.configure({ apiKey: "test-key" });
  await slot.init({
    apiBase: "/api/plugin/test-tmdb",
    template: '<div class="tmdb-result">{{content}}</div>',
    signProxyUrl: (url) => `/img?u=${encodeURIComponent(url)}`,
    fetch: async (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/aggregate_credits")) return Response.json({ cast: people(count), crew: [] });
      if (path === "/3/tv/8") return Response.json({ id: 8, name: "Show", first_air_date: "2019-01-01", seasons: [] });
      if (path === "/3/tv/404") return new Response("{}", { status: 404 });
      return Response.json({ cast: [], crew: [], results: [], posters: [], backdrops: [] });
    },
  });
}

test("a long cast arrives in batches, without losing anyone", async () => {
  await setUp(200);
  const $ = load((await (await ask("tv", "id=8")).json()).html);
  const names = $(".tmdb-cast-name").map((_, el) => $(el).text()).get();
  assert.equal(names.length, 24);
  assert.match($.html(), /200/, "the count still names everyone");
  const strip = $(".tmdb-cast-carousel");
  assert.equal(strip.attr("data-tmdb-cast-type"), "tv");
  let next = strip.attr("data-tmdb-cast-next");
  while (next) {
    const data = await (await ask("cast", `type=tv&id=8&from=${next}`)).json();
    const batch = load(data.html);
    names.push(...batch(".tmdb-cast-name").map((_, el) => batch(el).text()).get());
    next = data.next;
  }
  assert.deepEqual(names, people(200).map((person) => person.name));
});

test("a cast that is only a little longer comes whole", async () => {
  await setUp(30);
  const $ = load((await (await ask("tv", "id=8")).json()).html);
  assert.equal($(".tmdb-cast-name").length, 30);
  assert.equal($(".tmdb-cast-carousel").attr("data-tmdb-cast-next"), undefined);
});

test("the browser may keep an answer for a while, never a failure", async () => {
  await setUp(3);
  assert.match((await ask("tv", "id=8")).headers.get("cache-control"), /^private, max-age=\d+$/);
  for (const query of ["type=person&id=8&from=0", "type=tv&id=x&from=0", "type=tv&id=8&from=-1"]) {
    const answer = await ask("cast", query);
    assert.equal(answer.status, 400, query);
    assert.equal(answer.headers.get("cache-control"), "no-store");
  }
});
