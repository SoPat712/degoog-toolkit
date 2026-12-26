import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import command, { slot } from "./index.js";

const template = await readFile(new URL("./template.html", import.meta.url), "utf8");
await slot.init({ template });
test.beforeEach(() => slot.configure({ defaultCity: "" }));

async function placeAsked(query, plugin = slot) {
  let place = null;
  await plugin.execute(query, {
    fetch: async (url) => {
      place = new URL(url).searchParams.get("q");
      return Response.json([]);
    },
  });
  return place;
}

const hours = Array.from({ length: 48 }, (_, h) => new Date(Date.UTC(2026, 10, 8, h)).toISOString().slice(0, 16));
const days = ["2026-11-08", "2026-11-09"];
const forecast = {
  utc_offset_seconds: 0,
  current: { temperature_2m: 10, apparent_temperature: 8, weather_code: 0, is_day: 1 },
  hourly: { time: hours, temperature_2m: hours.map(() => 10) },
  daily: {
    time: days, weather_code: [3, 3], temperature_2m_max: [16, 16], temperature_2m_min: [3, 3],
    sunrise: days.map((day) => `${day}T07:00`), sunset: days.map((day) => `${day}T17:00`),
  },
};
let nextLatitude = 30;
async function card(query, { country = "us", type = "city", station = () => Response.json({ properties: { radarStation: "KXYZ" } }) } = {}) {
  // Every place gets its own point, because stations are remembered.
  const lat = String((nextLatitude += 0.5));
  const asked = [];
  const { html } = await slot.execute(query, {
    signProxyUrl: (url) => `/api/proxy/image?url=${encodeURIComponent(url)}&sig=test`,
    fetch: async (url) => {
      asked.push(String(url));
      if (String(url).includes("nominatim")) {
        return Response.json([{ lat, lon: "-80.5", addresstype: type, address: { city: "Testville", country_code: country } }]);
      }
      return String(url).includes("api.weather.gov") ? station() : Response.json(forecast);
    },
  });
  return { html, lat, asked };
}

test("radar searches reach the weather card with the right place", async () => {
  for (const [query, place] of [
    ["tampa weather radar", "tampa"],
    ["radar tampa", "tampa"],
    ["tampa radar", "tampa"],
    ["tampa fl radar", "tampa fl"],
    ["albany, ny radar", "albany, ny"],
    ["90210 radar", "90210"],
    ["rain radar london", "london"],
    ["doppler radar miami", "miami"],
    ["storm radar dallas", "dallas"],
    ["weather radar in ocala", "ocala"],
    ["ocala weather radar", "ocala"],
    ["weather radar map chicago", "chicago"],
    ["chicago weather radar loop", "chicago"],
    ["live weather radar for boston", "boston"],
    ["uk weather radar", "uk"],
    ["georgia radar", "georgia"],
    ["regenradar berlin", "berlin"],
    ["wetterradar münchen", "münchen"],
    ["radar météo paris", "paris"],
  ]) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal(await placeAsked(query), place, query);
  }
  assert.equal(await placeAsked("ocala radar", command), "ocala", "!weather ocala radar");
});

test("a bare weather radar search means the default city", async () => {
  const queries = ["weather radar", "doppler radar", "rain radar", "weather radar near me", "live weather radar"];
  for (const query of queries) assert.equal(slot.trigger(query), false, query);
  slot.configure({ defaultCity: "Testville, Exampleland" });
  for (const query of queries) {
    assert.equal(slot.trigger(query), true, query);
    assert.equal(await placeAsked(query), "Testville, Exampleland", query);
  }
  for (const query of ["radar", "radar near me"]) assert.equal(slot.trigger(query), false, query);
});

test("other radars show no weather", () => {
  slot.configure({ defaultCity: "Testville, Exampleland" });
  for (const query of [
    "radar detector", "tampa radar detector", "radar 2023 film", "speed radar", "chicago speed radar",
    "radar chart", "radar gun", "radar love", "radar meaning", "under the radar", "police radar",
    "ground penetrating radar", "phased array radar", "x band weather radar", "aircraft weather radar",
    "weather radar in aviation", "best weather radar app", "fox 13 weather radar", "rain radar arduino",
    "how does weather radar work", "what is doppler radar", "doppler radar theory",
    "iran radar", "china radar", "radar russia",
  ]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

test("American places show the weather service's map through the image proxy", async () => {
  const { html, lat, asked } = await card("tampa weather radar");
  assert.ok(asked.includes(`https://api.weather.gov/points/${Number(lat).toFixed(4)},-80.5000`));
  assert.match(html, /<a class="weather-radar" href="https:\/\/radar\.weather\.gov\/station\/KXYZ\/standard"/);
  const [still, loop] = [...html.matchAll(/(?:srcset|src)="(\/api\/proxy\/image\?[^"]+)"/g)]
    .map(([, src]) => new URL(src.replaceAll("&amp;", "&"), "https://example.test").searchParams.get("url"));
  assert.match(loop, /^https:\/\/radar\.weather\.gov\/ridge\/standard\/KXYZ_loop\.gif\?t=\d+$/);
  assert.match(still, /KXYZ_0\.gif\?t=\d+$/, "reduced motion gets one frame");
  assert.doesNotMatch(html, /(?:src|srcset)="https?:/, "the browser contacts no other site");
  assert.match(html, /<\/a><div data-compact-row><\/div>/, "phones keep the map above the row");
});

test("the whole country uses the national map without a station lookup", async () => {
  const { html, asked } = await card("us weather radar", { type: "country" });
  assert.ok(!asked.some((url) => url.includes("api.weather.gov")));
  assert.match(html, /href="https:\/\/radar\.weather\.gov\/region\/conus\/standard"/);
  assert.match(html, /CONUS_loop\.gif/);
});

test("elsewhere, or when the lookup fails, the card links to a radar for that place", async () => {
  for (const options of [
    { country: "gb" },
    { station: () => new Response("", { status: 500 }) },
    { station: () => Response.json({ properties: { radarStation: "../x" } }) },
    { station: () => { throw new Error("offline"); } },
  ]) {
    const { html, lat, asked } = await card("weather radar in ocala", options);
    assert.ok(html.includes(`href="https://www.windy.com/-Weather-radar-radar?radar,${Number(lat).toFixed(3)},-80.500,8"`));
    assert.doesNotMatch(html, /<picture>/);
    assert.match(html, /t:plugin-weather-slot\.openRadar/);
    assert.equal(asked.some((url) => url.includes("api.weather.gov")), options.country !== "gb");
  }
});

test("ordinary weather searches carry no radar", async () => {
  const { html, asked } = await card("weather in Rome");
  assert.doesNotMatch(html, /weather-radar|\{\{radar\}\}/);
  assert.ok(!asked.some((url) => url.includes("api.weather.gov")));
});
