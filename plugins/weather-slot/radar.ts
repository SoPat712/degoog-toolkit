import { DAY_MS, ask, recall, remember } from "./requests.ts";

const WHOLE_COUNTRY = "CONUS";

// The US weather service draws a finished map for each of its radars: public
// domain, no key, and one address answers which radar covers a point. No other
// country's radar comes ready-made like that, so elsewhere the card only links.
export async function stationFor(location, { lat, lon }, context) {
  if (!["us", "pr", "gu", "vi"].includes(location.address?.country_code)) return "";
  if (location.addresstype === "country") return WHOLE_COUNTRY;
  const key = `radar:${lat.toFixed(2)}:${lon.toFixed(2)}`;
  try {
    const known = await recall(key);
    if (known) return known;
    const headers = { "User-Agent": "degoog-weather-slot/1.1" };
    const response = await ask(context, `https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { headers });
    const station = response.ok ? (await response.json()).properties?.radarStation : "";
    if (!/^[A-Z]{4}$/.test(station)) return "";
    await remember(key, station, DAY_MS);
    return station;
  } catch {
    return "";
  }
}

/** The radar page of a place, with a moving and a still picture where there is one. */
export function radarAt(station, location, place, context) {
  const isCountry = location.addresstype === "country";
  if (!station) {
    const at = `${place.lat.toFixed(3)},${place.lon.toFixed(3)},${isCountry ? 5 : 8}`;
    return { href: `https://www.windy.com/-Weather-radar-radar?radar,${at}` };
  }
  const isWhole = station === WHOLE_COUNTRY;
  const href = `https://radar.weather.gov/${isWhole ? "region/conus" : `station/${station}`}/standard`;
  if (typeof context?.signProxyUrl !== "function") return { href };
  // The image proxy lets browsers keep a picture for a day, so its address
  // changes every five minutes.
  const turn = Math.floor(Date.now() / 300_000);
  const picture = (frame) => context.signProxyUrl(`https://radar.weather.gov/ridge/standard/${station}_${frame}.gif?t=${turn}`);
  return { href, still: picture("0"), moving: picture("loop"), height: isWhole ? 392 : 550 };
}
