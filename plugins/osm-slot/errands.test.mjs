import assert from "node:assert/strict";
import test from "node:test";
import places from "./index.js";
import { ERRAND_KINDS, readErrand } from "./errands.mjs";
import { analyzePlaceIntent } from "./intent-engine.mjs";

const item = (title) => ({
  id: title, title, position: { lat: 40.1, lng: -74.1 }, distance: 300, address: { label: `${title}, 1 Main St` },
});

async function search(query, settings = {}) {
  const requests = [];
  const fetch = async (address) => {
    const url = new URL(String(address));
    requests.push(url);
    if (url.hostname.includes("hereapi")) return Response.json({ items: [item("Corner Branch")] });
    return Response.json([{ name: "Example City", display_name: "Example City, Test Region", lat: "10", lon: "20", category: "boundary", addresstype: "city", importance: 0.6 }]);
  };
  places.init({ template: "", fetch, useCache: () => null });
  places.configure({ hereApiKey: "test-key", defaultLat: "40", defaultLon: "-74", useOsmGeocoder: true, ...settings });
  const { html } = await places.execute(query, { fetch, results: [] });
  return { html, requests, browse: requests.find((url) => url.pathname === "/v1/browse") };
}

const errands = [
  ["where can I buy stamps near me", "post office"],
  ["Where can I buy stamps near me?", "post office"],
  ["where to buy stamps", "post office"],
  ["where do i mail a package", "post office"],
  ["where can I get cough medicine", "pharmacy"],
  ["where can i get a flu shot near me", "pharmacy"],
  ["where can I get groceries tonight", "supermarket"],
  ["where can i buy petrol near here", "gas station"],
  ["where can I charge my car", "ev charging"],
  ["where can I get cash near me open now", "atm"],
  ["where can I exchange money", "currency exchange"],
  ["where can I get a haircut today", "haircut"],
  ["best place to get a haircut near me", "haircut"],
  ["where can I get my nails done", "nail salon"],
  ["where can I get keys cut", "key cutting"],
  ["where can i get a key copied near me", "key cutting"],
  ["where can I get passport photos taken", "passport photos"],
  ["where can I refill a propane tank near me", "hardware store"],
  ["buy flowers near me", "florist"],
  ["where can I get my bike fixed", "bike shop"],
  ["where can i get my car washed", "car wash"],
  ["where can I get an oil change on sunday", "car repair"],
  ["where can I get a flat tire fixed", "tire shop"],
  ["where can i do laundry", "laundromat"],
  ["where can I get my pants hemmed", "tailor"],
  ["where can I get my ears pierced", "tattoo shop"],
  ["where can I print documents near me", "print shop"],
  ["where can I get my phone screen repaired", "phone repair"],
  ["where can I buy a sim card", "mobile phone store"],
  ["where can I get an eye test", "optician"],
  ["where can I donate blood", "blood donation center"],
  ["where can I recycle old batteries", "recycling center"],
  ["where can I find a public toilet near me", "public restroom"],
  ["where can I park", "parking"],
  ["where can i eat near me", "restaurants"],
];

test("everyday errands name the kind of place that handles them", () => {
  for (const [query, kind] of errands) {
    assert.ok(places.trigger(query), query);
    const intent = analyzePlaceIntent(query);
    assert.equal(intent.searchText, kind, query);
    assert.equal(intent.kind, "category", query);
    assert.equal(intent.locationText, null, query);
  }
});

test("the place in an errand is kept, and times are not places", () => {
  for (const [query, kind, place] of [
    ["where can I buy stamps in Chicago", "post office", "Chicago"],
    ["where can i get my keys cut in nyc", "key cutting", "New York City"],
    ["where can I get cash at Heathrow Airport", "atm", "Heathrow Airport"],
    ["where to get a haircut near Union Square tomorrow", "haircut", "Union Square"],
    ["best place to buy flowers in Portland, Oregon", "florist", "Portland, Oregon"],
    ["where can I get a haircut at 8pm", null],
    ["where can I buy stamps by friday", null],
  ]) {
    const errand = analyzePlaceIntent(query);
    if (!kind) {
      assert.notEqual(errand?.evidence[0], "errand", query);
      continue;
    }
    assert.equal(errand.searchText, kind, query);
    assert.equal(errand.locationText, place, query);
  }
});

const online = [
  "where can I buy bitcoin", "where can I buy taylor swift tickets", "where can I watch the office",
  "where can I buy a domain name", "where to buy nvidia stock", "where can I buy a ps5",
  "where can I buy stamps online", "where can I buy stamps in bulk", "where to buy rare stamps",
  "where can I buy flowers in stardew valley", "where can I buy bread in minecraft",
  "where can I buy a gas can", "where can i buy gas for my lawn mower", "where can I buy an iphone",
  "where can I buy the office on dvd", "where can I stream the bear", "where can I read one piece",
  "where can I park my money", "where can I print money", "where can i eat for free",
  "where can i download milk", "where can I learn spanish", "where to buy", "where can I",
  "get gas", "buy flowers", "get cash back", "best place to buy flowers", "place to get a haircut",
  "stamps", "how to get stamps off an envelope", "why do people buy stamps", "cash for clunkers",
];

test("online shopping, games and other questions get no card and no lookup", async () => {
  for (const query of online) {
    assert.equal(readErrand(query), null, query);
    assert.equal(analyzePlaceIntent(query), null, query);
    const { html, requests } = await search(query);
    assert.equal(html, "", query);
    assert.equal(requests.length, 0, query);
  }
});

test("a longer wish than the table knows is left to the older rules", () => {
  for (const query of ["where can I get flowers delivered", "where can I get medicine for my dog", "where can I find bread",
    "where can I get a haircut like brad pitt", "where can I get cash for my car", "where can I find milk in stardew valley"]) {
    assert.equal(readErrand(query), null, query);
  }
});

test("every kind in the table is a category the map service knows", async () => {
  assert.deepEqual(new Set(errands.map(([, kind]) => kind)), new Set(ERRAND_KINDS));
  for (const [query, kind] of new Map(errands.map((errand) => [errand[1], errand])).values()) {
    const { browse } = await search(query);
    assert.match(browse?.searchParams.get("categories") || "", /^\d{3}-\d{4}(?:-\d{4})?(?:,\d{3}-\d{4}(?:-\d{4})?)*$/, kind);
  }
});

test("an errand browses the category around the configured spot, or around the named city", async () => {
  const near = await search("where can I buy stamps near me");
  assert.match(near.html, /data-place-name="Corner Branch"/, "a result needn't be called Post Office");
  assert.equal(near.requests.length, 1);
  assert.equal(near.browse.searchParams.get("categories"), "700-7450-0114");
  assert.equal(near.browse.searchParams.get("at"), "40,-74");

  const city = await search("where can I buy stamps in Example City");
  assert.equal(city.browse.searchParams.get("at"), "10,20");
  assert.match(city.html, /Example City/);
});

test("the location button repeats the errand as it was typed", async () => {
  const { html } = await search("where can I buy stamps near me", { useBrowserGeolocation: true });
  assert.match(html, /class="places-geo-btn" data-query="where can I buy stamps near me"/);
});
