// What "Debug mode" writes to the browser's console about a card.

const API_DETAILS = [
  ["count", "Results"], ["cached", "Cached"], ["source", "Source"], ["mode", "Mode"], ["query", "Hint/query"], ["label", "Resolved"],
  ["endpoint", "Endpoint"], ["radiusMiles", "Radius"], ["request", "Request"], ["categories", "Categories"], ["error", "Error"],
];

const asText = (key, value) => (key === "cached" ? "yes" : key === "radiusMiles" ? `${value} mi` : value);

function describe({ configured, status, lat, lon, ...api }) {
  const details = API_DETAILS.filter(([key]) => api[key] || api[key] === 0).map(([key, name]) => `${name}: ${asText(key, api[key])}`);
  if (lat != null && lon != null) details.push(`Coords: ${lat}, ${lon}`);
  return [`Status: ${configured === false ? "not configured" : status}`, ...details].join(" | ");
}

export default function logPlaces(card) {
  const say = (text) => console.log(`[Places Client v${card.dataset.placesVersion}] ${text}`);
  const places = [...card.querySelectorAll("[data-place-card]")];
  if (!places.length) return;

  say("Active Place Cards Summary:");
  places.forEach((place, index) => {
    const text = (selector, missing = "Unknown") => place.querySelector(selector)?.textContent || missing;
    const has = (selector) => (place.querySelector(selector)?.classList.contains("places-disabled") ? "MISSING" : "AVAILABLE");
    console.log(`  [${index}] ` + [
      `Name: ${text(".places-name")}`, `Dist: ${text(".places-distance")}`, `Lat: ${place.dataset.lat}`, `Lon: ${place.dataset.lon}`,
      `Phone: ${has(".places-action-call")}`, `Website: ${has(".places-action-website")}`,
      `Hours Badge: ${text(".places-hours", "NONE")}`, `Hours Detail: ${text(".places-today-hours", "NONE")}`,
      `Address: ${place.querySelector(".places-address")?.title || "Unknown"}`,
    ].join(" | "));
  });

  const { debug: plan, searchCenter: center, ...apis } = JSON.parse(card.dataset.placesApis);
  if (plan) {
    say("Query plan:");
    console.log(`  Original: ${plan.originalQuery || "?"} | Search text: ${plan.searchText || "?"} | Near hint: ${plan.placeHint || "none"} | Mode: ${plan.planMode || "?"}/${plan.planConfidence || "?"} | Radius: ${plan.searchRadiusMiles ?? "?"} mi`);
  }
  if (center) say(`Search center: ${center.label || "?"} (${center.lat}, ${center.lon})`);
  say("API Execution Status:");
  for (const [name, api] of Object.entries(apis)) if (api) console.log(`  - ${name}: ${describe(api)}`);
}
