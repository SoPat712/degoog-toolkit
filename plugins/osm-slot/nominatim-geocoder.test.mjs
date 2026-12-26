import assert from "node:assert/strict";
import test from "node:test";
import {
  createNominatimGeocoder,
  NOMINATIM_NEGATIVE_TTL_MS,
  NOMINATIM_POSITIVE_TTL_MS,
} from "./nominatim-geocoder.mjs";

function response(places, ok = true) {
  return { ok, json: async () => places };
}

const place = (name, region, extra = {}) => ({
  name, display_name: `${name}, ${region}`, lat: "0.5", lon: "0.25",
  category: "boundary", addresstype: "city", importance: 0.5, ...extra,
});

test("geocodes and caches a matching feature", async () => {
  const calls = [];
  const writes = [];
  const cacheValues = new Map();
  const geocoder = createNominatimGeocoder({
    fetch: async (url, init) => {
      calls.push({ url, init });
      return response([place("Example City", "Test Region")]);
    },
    cache: {
      get: (key) => cacheValues.get(key),
      set: (key, value, ttl) => {
        cacheValues.set(key, value);
        writes.push({ ttl });
      },
    },
  });

  const first = await geocoder.geocode("Example City");
  const second = await geocoder.geocode("Example City");
  assert.equal(first.source, "nominatim");
  assert.equal(second.cached, true);
  assert.equal(calls.length, 1);
  assert.equal(writes[0].ttl, NOMINATIM_POSITIVE_TTL_MS);
  assert.match(calls[0].init.headers["User-Agent"], /degoog-toolkit-places/);
});

test("negative results use the shorter cache lifetime", async () => {
  const writes = [];
  const geocoder = createNominatimGeocoder({
    fetch: async () => response([]),
    cache: { get: () => null, set: (_key, value, ttl) => writes.push({ value, ttl }) },
  });

  assert.equal(await geocoder.geocode("not a real place"), null);
  assert.equal(writes[0].value.empty, true);
  assert.equal(writes[0].ttl, NOMINATIM_NEGATIVE_TTL_MS);
});

test("serializes requests and enforces one second spacing", async () => {
  let clock = 1000;
  const sleeps = [];
  const geocoder = createNominatimGeocoder({
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetch: async (url) => response([place(new URL(url).searchParams.get("q"), "Test Region")]),
  });

  await Promise.all([geocoder.geocode("Example City"), geocoder.geocode("Sample Town")]);
  assert.deepEqual(sleeps, [1000]);
});

test("returns null on provider failure", async () => {
  const geocoder = createNominatimGeocoder({
    fetch: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(await geocoder.geocode("Example City"), null);
});

test("a famous city wins over a building or village of the same name nearby", async () => {
  const world = {
    bigtown: [place("Bigtown", "Far Region", { lat: "30", importance: 0.71 })],
    twinville: [place("Twinville", "Far Region", { lat: "31", importance: 0.71 })],
    oldquarter: [place("Oldquarter", "Far Region", { lat: "32", importance: 0.56 })],
    capital: [place("Greater Capital", "Far Region", { lat: "34", importance: 0.89 }), place("Capital", "Other Region", { lat: "35", importance: 0.61 })],
    "example station": [place("Example Station", "Far Region", { lat: "33", category: "railway", importance: 0.6 })],
  };
  const near = {
    bigtown: [place("Bigtown Jones House", "Near Region", { lat: "1", category: "building", importance: 0.36 })],
    twinville: [place("Twinville", "Near Region", { lat: "2", importance: 0.45 })],
    oldquarter: [place("Oldquarter", "Near Region", { lat: "3", category: "place", importance: 0.53 })],
    capital: [],
    "example station": [place("1st Street-Example Station", "Near Region", { lat: "4", category: "railway", importance: 0.46 })],
  };
  const geocoder = createNominatimGeocoder({
    sleep: async () => {},
    fetch: async (url) => {
      const { searchParams } = new URL(url);
      return response((searchParams.has("viewbox") ? near : world)[searchParams.get("q")]);
    },
  });
  const latitude = async (query) => (await geocoder.geocode(query, { lat: 1, lon: 1 })).lat;
  assert.equal(await latitude("bigtown"), 30);
  assert.equal(await latitude("twinville"), 31);
  assert.equal(await latitude("oldquarter"), 3);
  assert.equal(await latitude("capital"), 34);
  assert.equal(await latitude("example station"), 4);
});
