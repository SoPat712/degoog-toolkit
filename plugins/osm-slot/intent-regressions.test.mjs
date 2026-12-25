import assert from "node:assert/strict";
import test from "node:test";
import places from "./index.js";
import { analyzePlaceIntent, registerIntentAdapter } from "./intent-engine.mjs";

const rejected = [
  "IP address", "email address", "MAC address", "phone reviews", "app reviews",
  "where is config", "where is memory stored", "where is my order", "where is pizza from",
  "where does coffee come from", "Acme Technologies", "OpenAI", "cloud services",
  "coffee benefits", "Indian holidays", "Diwali", "whens christmas", "time to hannukah",
  "Diwali in India", "where is Christmas", "hermes agent near me", "software settings address",
  "restaurant website tutorial", "pizza menu calories", "Python library near me",
  "chinese food recipes", "chinese food calories", "Italian food history", "food",
];
for (const query of rejected) test(`reject locally: ${query}`, () => assert.equal(analyzePlaceIntent(query), null));

for (const [query, kind, searchText] of [
  ["vegan restaurants near me", "category", "vegan restaurants"],
  ["gluten free restaurants in Rome", "category", "gluten free restaurants"],
  ["Starbucks hours", "business", "Starbucks"],
  ["Apple Store near me", "business", "Apple Store"],
  ["libraries near me", "category", "libraries"],
  ["great wall flemington near me", "business", "great wall flemington"],
  ["great wall in flemington near me", "business", "great wall"],
  ["where is great wall", "business", "great wall"],
  ["Tower of London", "landmark", "Tower of London"],
  ["directions to Eiffel Tower", "landmark", "Eiffel Tower"],
  ["restaurant opening hours", "category", "restaurant"],
  ["chinese food near me", "category", "chinese food"],
  ["Chinese Restaurants near me", "category", "Chinese Restaurants"],
  ["thai food near me", "category", "thai food"],
  ["south indian restaurants near me", "category", "south indian restaurants"],
  ["cheap italian food near me", "category", "cheap italian food"],
  ["halal chinese restaurants near me", "category", "halal chinese restaurants"],
  ["food near me", "category", "food"],
  ["italian food in Rome", "category", "italian food"],
  ["Chinese Kitchen near me", "business", "Chinese Kitchen"],
  ["Golden Chinese Restaurant near me", "business", "Golden Chinese Restaurant"],
]) test(`keep local: ${query}`, () => {
  const intent = analyzePlaceIntent(query);
  assert.ok(intent);
  assert.equal(intent.kind, kind);
  assert.equal(intent.searchText, searchText);
});

test("rejected searches make zero network requests even if execute is called directly", async () => {
  places.configure({ hereApiKey: "test-not-a-real-key", defaultLat: "40", defaultLon: "-74" });
  let requests = 0;
  for (const query of rejected) {
    const result = await places.execute(query, { fetch: async () => { requests++; throw new Error("Unexpected network access"); } });
    assert.equal(result.html, "", query);
  }
  assert.equal(requests, 0);
});

test("unambiguous cheap negatives do not invoke the NLP adapter", () => {
  let parses = 0;
  registerIntentAdapter("test", () => { parses++; throw new Error("Unexpected NLP"); });
  for (const query of ["IP address", "where is config", "Diwali", "time to hannukah", "a".repeat(101)]) {
    assert.equal(analyzePlaceIntent(query, { locale: "test" }), null);
  }
  assert.equal(parses, 0);
});

test("a search is parsed once, however often it is judged", () => {
  let parses = 0;
  const nothing = { places: [], organizations: [], topics: [], nouns: [], adjectives: [], isQuestion: false, isImperative: false };
  registerIntentAdapter("once", (query) => ((parses += 1), { locale: "once", ...nothing, nouns: [query] }));
  const first = analyzePlaceIntent("pizza near me", { locale: "once" });
  assert.deepEqual(analyzePlaceIntent("pizza near me", { locale: "once" }), first);
  assert.ok(parses <= 1, `parsed ${parses} times`);
});
