import assert from "node:assert/strict";
import test from "node:test";
import places from "./index.js";
import { analyzePlaceIntent } from "./intent-engine.mjs";

const item = (title, distance = 300) => ({
  id: title, title, position: { lat: 40.1, lng: -74.1 }, distance,
  address: { label: `${title}, 1 Main St` },
});
const configure = () =>
  places.configure({ hereApiKey: "test-not-a-real-key", defaultLat: "40", defaultLon: "-74", useBrowserGeolocation: "true" });

test("a name after where is needs no noun to be looked up", () => {
  for (const query of [
    "where is southern spice", "where is southern spice?", "where's southern spice",
    "where is southern spice located", "southern spice near me", "first watch near me",
  ]) {
    const intent = analyzePlaceIntent(query);
    assert.equal(intent?.kind, "business", query);
    assert.match(intent.searchText, /^(?:southern spice|first watch)$/, query);
  }
  for (const query of ["café luxembourg near me", "where is black tap craft burgers and beer", "southern spice menu"]) {
    assert.ok(analyzePlaceIntent(query), query);
  }
  for (const query of ["where is my phone", "where are your keys", "context menu", "office hours"]) {
    assert.equal(analyzePlaceIntent(query), null, query);
  }
});

test("city abbreviations search for the full name HERE uses", async () => {
  configure();
  for (const [query, name] of [["where is nyc", "New York City"], ["where is sf?", "San Francisco"], ["where is la", "Los Angeles"]]) {
    assert.equal(analyzePlaceIntent(query).searchText, name, query);
  }
  const { html } = await places.execute("where is nyc", {
    fetch: async () => Response.json({ items: [item("New York (New York City), NY, United States")] }),
  });
  assert.match(html, /New York City/);
});

test("a named place without a nearby match gets one wider search", async () => {
  configure();
  const modes = [];
  const { html } = await places.execute("where is little lantern", {
    fetch: async (url) => {
      const local = String(url).includes("circle");
      modes.push(local ? "local" : "wide");
      return Response.json({ items: [local ? item("Corner Hardware") : item("Little Lantern", 90_000)] });
    },
  });
  assert.deepEqual(modes, ["local", "wide"]);
  assert.match(html, /Little Lantern/);
  assert.doesNotMatch(html, /Corner Hardware/);
});

test("a wider search puts the nearest good match first", async () => {
  configure();
  const mile = 1609.34;
  const order = async (query, found) => {
    const { html } = await places.execute(query, {
      fetch: async (url) => Response.json({
        items: String(url).includes("circle") ? [] : found.map(([name, miles]) => item(name, miles * mile)),
      }),
    });
    return [...html.matchAll(/data-place-card[^>]*data-place-name="([^"]+)"/g)].map((m) => m[1]);
  };
  // "Lil" is how many shops write "Little".
  const treats = await order("where is little sweet treat", [
    ["Sweet Little Treat", 1050], ["Sweet Treat", 140], ["Lil Sweet Treat", 45],
  ]);
  assert.equal(treats[0], "Lil Sweet Treat");
  assert.equal(treats.length, 3);
  // The right name a little farther away still beats a similar one.
  assert.equal((await order("where is little lantern", [["Little Lantern Lane", 60], ["Little Lantern", 70]]))[0], "Little Lantern");
});

const venueResults = {
  directory: [{ title: "LITTLE LANTERN - 51 Reviews - Yelp", url: "https://www.yelp.com/biz/little-lantern", snippet: "" }],
  ownSite: [{ title: "Little Lantern | Indian Restaurant", url: "https://littlelantern.example/", snippet: "" }],
};
for (const [kind, results] of Object.entries(venueResults)) {
  test(`a bare venue name is looked up when the results show the venue: ${kind}`, async () => {
    configure();
    assert.equal(places.waitForResults, true);
    assert.equal(places.trigger("little lantern"), true);
    const { html } = await places.execute("little lantern", {
      results,
      fetch: async () => Response.json({ items: [item("Little Lantern")] }),
    });
    assert.match(html, /data-place-name="Little Lantern"/);
    // The refresh route sees no results, so the button must carry place wording.
    assert.match(html, /data-query="little lantern near me"/);
  });
}

test("a bare name without a venue in the results makes no request", async () => {
  configure();
  let requests = 0;
  const fetch = async () => { requests += 1; return Response.json({ items: [] }); };
  const page = (title, url, snippet = "") => [{ title, url, snippet }];
  for (const [query, results] of [
    ["temporary", page("Temporary Definition", "https://dictionary.example/temporary")],
    ["typewriter", page("Typewriter - Wikipedia", "https://en.wikipedia.org/wiki/Typewriter")],
    ["mirrors justin timberlake", page("Mirrors - Justin Timberlake", "https://video.example/mirrors")],
    ["cheesecake", page("The Cheesecake Factory | Menu & Locations", "https://thecheesecakefactory.example/")],
    ["cheesecake", page("The Cheesecake Factory - Yelp", "https://www.yelp.com/biz/the-cheesecake-factory")],
    ["little lantern", undefined],
    ["little lantern", page("Best restaurants in town", "https://guide.example/")],
    ["the bear", [
      ...page("The Bear (TV series) - Wikipedia", "https://en.wikipedia.org/wiki/The_Bear"),
      ...page("Is The Bear restaurant real?", "https://news.example/bear"),
    ]],
  ]) {
    assert.equal((await places.execute(query, { results, fetch })).html, "", query);
  }
  assert.equal(requests, 0);
});

test("a kind of place is browsed by category and keeps places not named after it", async () => {
  configure();
  for (const [query, codes, name] of [
    ["hardware store near me", "600-6600-0000,600-6600-0077", "Corner Tools"],
    ["grocery store near me", "600-6300-0066", "Green Basket"],
    ["best pharmacy near me", "600-6400", "Main Street Drugs"],
    ["gas station near me", "700-7600-0000,700-7600-0116", "Fuel Stop"],
    ["post office near me", "700-7450-0114", "Example Branch"],
    ["atm near me", "700-7010-0108", "Example Bank"],
  ]) {
    const urls = [];
    const { html } = await places.execute(query, {
      fetch: async (url) => { urls.push(new URL(String(url))); return Response.json({ items: [item(name)] }); },
    });
    assert.equal(urls.length, 1, query);
    assert.equal(urls[0].searchParams.get("categories"), codes, query);
    assert.match(html, new RegExp(name), query);
  }
});

test("a late-hours search keeps its wording and never leaves the area", async () => {
  configure();
  const urls = [];
  await places.execute("24 hour pharmacy near me", {
    fetch: async (url) => { urls.push(new URL(String(url))); return Response.json({ items: [] }); },
  });
  assert.equal(urls.length, 1);
  assert.equal(urls[0].searchParams.get("q"), "24 hour pharmacy");
  assert.ok(urls[0].searchParams.has("in"));
});
