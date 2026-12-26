import assert from "node:assert/strict";
import test from "node:test";
import { analyzePlaceIntent } from "./intent-engine.mjs";
import slot from "./index.js";

const HOME = { lat: 1, lon: 1 };
const here = (title, extra = {}) => ({
  id: title, title, position: { lat: HOME.lat, lng: HOME.lon }, distance: 100,
  address: { label: `${title}, 1 Main St, Example City`, city: "Example City" }, ...extra,
});

async function search(query, { items = [here("Example Place")], osm = [], locale } = {}) {
  const requests = [];
  const fetch = async (address) => {
    const url = new URL(address);
    requests.push(url);
    return Response.json(url.hostname.includes("hereapi") ? { items } : osm);
  };
  slot.init({ template: "", fetch, useCache: () => null });
  slot.configure({ hereApiKey: "test-key", defaultLat: String(HOME.lat), defaultLon: String(HOME.lon), useOsmGeocoder: true });
  const { html } = await slot.execute(query, { fetch, results: [], locale });
  return { html, here: requests.find((url) => url.hostname.includes("hereapi")) };
}

test("praise and late night are not sent to the map search as part of a name", async () => {
  assert.equal((await search("best sushi near me")).here.searchParams.get("q"), "sushi");
  assert.equal((await search("pizza places open now")).here.searchParams.get("q"), "pizza");
  assert.equal((await search("late night food near me")).here.searchParams.get("categories"), "100-1000");
});

test("names and categories come back in the reader's language", async () => {
  assert.equal((await search("sushi near me")).here.searchParams.get("lang"), "en");
  assert.equal((await search("sushi near me", { locale: "fr-FR" })).here.searchParams.get("lang"), "fr-FR");
  assert.equal((await search("sushi near me", { locale: "not a tag" })).here.searchParams.get("lang"), "en");
});

test("open now lists closed places when nothing is open", async () => {
  const hours = (isOpen) => ({ openingHours: [{ isOpen, text: ["Mon-Sun: 09:00 - 17:00"] }] });
  const closed = await search("coffee shops open now", { items: [here("Day Cafe", hours(false))] });
  assert.match(closed.html, /Day Cafe/);
  const mixed = await search("coffee shops open now", { items: [here("Day Cafe", hours(false)), here("Night Cafe", hours(true))] });
  assert.match(mixed.html, /Night Cafe/);
  assert.doesNotMatch(mixed.html, /Day Cafe/);
});

test("a mountain is found on the map, not a shop named after it", async () => {
  const osm = [{ name: "Mount Example", display_name: "Mount Example, Example Region", lat: "27", lon: "86", category: "natural", addresstype: "peak", importance: 0.6 }];
  const { html } = await search("where is mount example", { items: [here("Mount Example Ski Shop")], osm });
  assert.match(html, /Example Region/);
  assert.doesNotMatch(html, /Ski Shop/);
});

test("place words in other phrases stay silent", () => {
  for (const query of ["things to do", "things to do when bored", "things to do in winter", "breakfast ideas",
    "breakfast at tiffanys", "breakfast in bed", "fatal attraction", "pizza in march", "jobs in may"]) {
    assert.equal(analyzePlaceIntent(query), null, query);
  }
  for (const query of ["things to do near me", "attractions in london", "breakfast near me", "bookstores in portland"]) {
    assert.equal(analyzePlaceIntent(query)?.kind, "category", query);
  }
  assert.ok(!analyzePlaceIntent("where is mount sinai hospital")?.isFeature);
});
