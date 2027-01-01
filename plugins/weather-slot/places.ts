import { clearName, findPlace, placeLabel } from "./place-names.ts";
import { DAY_MS, ask, recall, remember } from "./requests.ts";

function geocodeUrl(place, extra = "") {
  return `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&limit=5&addressdetails=1${extra}`;
}

// What a town, region or country is called in Nominatim's answers. Streets, shops and offices also carry names.
const AREA_TYPES = new Set([
  "country", "state", "region", "province", "state_district", "county", "district", "city", "town", "village", "hamlet",
  "municipality", "city_district", "borough", "suburb", "quarter", "neighbourhood", "island", "islet", "archipelago",
  "peninsula", "locality", "postcode",
]);
const SETTLEMENT_TYPES = ["city", "town", "village", "municipality"];

const nameKey = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s-]+/g, " ").trim();

// Names in the language of the page come first in the answer, however small: "crete" on a German page is a village in
// Illinois before it is the island. Things with a similar name are in it too: "bali" also finds Paris.
function pickKnownLocation(places, name, locale) {
  const names = [name, clearName(name), placeLabel(name, "en"), placeLabel(name, locale)].map(nameKey).filter(Boolean);
  // "Greater London", "Guatemala City", "北京市"
  const named = places.filter((place) => names.some((one) => ` ${nameKey(place.name)} `.includes(/\p{Script=Han}/u.test(one) ? one : ` ${one} `)));
  if (!named.length) return places.find((place) => SETTLEMENT_TYPES.includes(place.addresstype)) || places[0];
  const importance = (place) => Number(place.importance) || 0;
  const best = named.reduce((left, right) => (importance(right) > importance(left) ? right : left));
  const town = named.find((place) => SETTLEMENT_TYPES.includes(place.addresstype));
  return town && importance(town) >= importance(best) - 0.15 ? town : best;
}

// Any other name in another language is also a guess at the wording, so the answer has to be an area, and one that has
// this name when the search gives a case form or Chinese.
function pickNamedLocation(places, name, asked) {
  const areas = places.filter((place) => AREA_TYPES.has(place.addresstype));
  if (!["ru", "uk", "zh"].includes(asked.lang)) return areas.find((place) => SETTLEMENT_TYPES.includes(place.addresstype)) || areas[0] || null;
  const wanted = nameKey(name);
  // "无锡" is listed as "无锡市", and "Петропавловск" as "Петропавловск-Камчатский".
  const isNamed = (value) => {
    const key = nameKey(value);
    return key === wanted || (key.startsWith(wanted) && (asked.lang === "zh" || key[wanted.length] === " "));
  };
  return areas.find((place) => [place.name, ...Object.values(place.namedetails || {})].some(isNamed)) || null;
}

async function findLocation(name, context, locale, asked) {
  const isGuess = asked && !asked.place.isKnown;
  const wanted = asked && !isGuess ? clearName(name) : name;
  const key = `geo:${locale.toLowerCase()}:${isGuess ? "named:" : ""}${wanted.toLowerCase()}`;
  const options = { headers: { "User-Agent": "degoog-weather-slot/1.1", "Accept-Language": locale } };
  let found = await recall(key);
  if (!found) {
    const response = await ask(context, geocodeUrl(wanted, isGuess ? "&namedetails=1" : ""), options);
    if (!response.ok) throw new Error(`Geocoder answered ${response.status}`);
    found = await response.json();
    if (Array.isArray(found) && found.length) await remember(key, found, DAY_MS);
  }
  if (!found?.length) return null;
  const [known = ""] = asked ? [name] : findPlace(name, "en").names;
  if (asked?.place.isKnown || (!asked && placeLabel(known, "en"))) return pickKnownLocation(found, known, locale);
  if (asked) return pickNamedLocation(found, name, asked);

  const location = found.find((place) => SETTLEMENT_TYPES.includes(place.addresstype)) || found[0];
  if (!["amenity", "shop", "tourism", "leisure", "office", "craft", "club", "road"].includes(location.addresstype)) return location;

  // A venue named after a town ("Paris, Texas" is a bar in Budapest) can
  // outrank the town itself, so look for a settlement before accepting it.
  const townKey = `${key}:settlement`;
  let towns = await recall(townKey);
  if (!towns) {
    const response = await ask(context, geocodeUrl(wanted, "&featureType=settlement"), options);
    towns = response.ok ? await response.json() : [];
    if (response.ok) await remember(townKey, towns, DAY_MS);
  }
  return Array.isArray(towns) && towns.length ? towns[0] : location;
}

/** The place of a search, as Nominatim describes it. */
export async function locate({ names, asked }, context, locale) {
  for (const name of names) {
    const location = await findLocation(name, context, locale, asked);
    if (location) return location;
  }
  return null;
}

/** "Albany, New York, United States", each part once. */
export function nameOf(location, fallback) {
  const address = location.address || {};
  const town = address.city || address.town || address.village || address.municipality || address.county || location.name || fallback;
  const parts = [town, address.state || address.region, address.country].map((part) => String(part ?? "").trim()).filter(Boolean);
  const isFirst = (part, at) => parts.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === at;
  return parts.filter(isFirst).join(", ");
}
