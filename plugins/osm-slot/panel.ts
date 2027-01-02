import { mapLinks } from "./map-links.client.js";
import { mapTiles } from "./map-tiles.ts";
import {
  PLUGIN_VERSION, _attachPlacesDebug, _clientIpFromRequest, _classifyPlaceQuery, _debugLog, _debugWarn, _effectiveSearchRadiusMiles, _fetch,
  _findPlaces, _geocodePlan, _ipGeolocate, _makeWrapFetch, _normalizeMatchText, _requestLanguage, _settings, findPlaces, load as loadPlaces,
  logPlaces, newApiStatus, unusedStatus,
} from "./places.ts";

// Draws the card of the places that were found, as HTML.

let _localeBanks = {};

function t(key, context) {
  if (context?.isCard) return context.t(`plugin-osm-slot.${key}`);
  if (context?.resolveTranslations) {
    const requested = String(context.locale || context.lang || "en").split(",")[0].split(";")[0].trim();
    let language = "en";
    try {
      language = (Intl.getCanonicalLocales(requested)[0] || "en").split("-")[0];
    } catch {
      // Malformed language tags fall back to the English catalog.
    }
    return _localeBanks[language]?.[key] || _localeBanks.en?.[key] || key;
  }
  return `{{ t:plugin-osm-slot.${key} }}`;
}

let _osmProviderIconSvg = "";

function _pickPrimaryCategoryLabel(place) {
  const food = (place.foodTypes || [])[0];
  if (food) return String(food).trim();
  for (const raw of place.categories || []) {
    const label = String(raw || "").trim();
    if (!label) continue;
    if (label.length <= 36) return label;
  }
  const first = String((place.categories || [])[0] || "").trim();
  if (!first) return null;
  return first.length > 36 ? `${first.slice(0, 33)}…` : first;
}

function _normalizeMapExtIconSvg(svg, viewBox = "0 0 24 24") {
  return String(svg || "")
    .replace(/<\?xml[^?]*\?>\s*/i, "")
    .replace(/<svg\b[^>]*>/i, `<svg class="places-map-ext-icon" viewBox="${viewBox}" width="18" height="18" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">`);
}

function _mapProviderIconSvg(provider) {
  const iconAttrs =
    'class="places-map-ext-icon" width="18" height="18" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"';

  if (provider === "google") {
    return `<svg ${iconAttrs} viewBox="1 0 22 24">
      <defs>
        <clipPath id="places-gmaps-pin">
          <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
        </clipPath>
      </defs>
      <g clip-path="url(#places-gmaps-pin)">
        <rect x="0" y="0" width="12" height="10" fill="#4285F4"/>
        <rect x="12" y="0" width="12" height="10" fill="#FBBC04"/>
        <rect x="0" y="10" width="12" height="14" fill="#EA4335"/>
        <rect x="12" y="10" width="12" height="14" fill="#34A853"/>
      </g>
      <circle cx="12" cy="9" r="2.35" fill="#FFFFFF"/>
    </svg>`;
  }
  if (provider === "osm") {
    if (_osmProviderIconSvg) return _osmProviderIconSvg;
    return `<svg ${iconAttrs} viewBox="0 0 24 24">
      <rect width="24" height="24" rx="5" fill="#7EBC6F"/>
      <path fill="#CEEEAB" d="M4 6.5c1.8 1.2 3.8.8 5.5-.8 1.6-1.5 3.8-1.2 5.2.2 1.5 1.5 2.8 3.8 2.5 5.8-.3 2-2 3.5-3.8 3.2-1.5-.2-2.8-1.2-4.2-.8-1.5.5-2.8 1.8-3.5 3.2-.8 1.6-.5 3.5.3 4.8.8 1.2 2 2 3.5 1.8 1.2-.2 2.2-1 3.2-2 1.2-1.2 2-2.8 2.2-4.5.2-1.5-.2-3-1.2-4.2-.8-1-2-1.8-3.2-2-1-.2-2 .2-2.8.8-.5.4-1 .9-1.5 1.2z"/>
      <circle cx="16.75" cy="16.75" r="4.25" fill="#2D3335"/>
      <circle cx="16.75" cy="16.75" r="3" fill="#87D531"/>
      <path fill="#2D3335" d="m19.1 19.1 3.4 3.4-1.1 1.1-3.4-3.4z"/>
    </svg>`;
  }
  return `<svg ${iconAttrs} viewBox="0 0 24 24">
      <path fill="#1d1d1f" d="M17.05 13.05c-.03-2.54 2.08-3.75 2.1-3.77-1.28-1.85-3.25-2.1-3.97-2.13-1.68-.18-3.28 1-4.13 1-.85 0-2.18-.97-3.58-.94-1.84.03-3.55 1.08-4.49 2.73-1.91 3.31-.49 8.21 1.38 10.9 1.38 2.63 2.79 2.63 3.58 2.79.89-.05 1.9-.89 3.58-.89 1.48 0 2.13.89 3.58.86 1.48-.03 2.42-1.34 3.33-2.65 1.05-1.53 1.48-3 1.5-3.08-.04-.01-2.88-1.1-2.9-4.38zM15.34 5.25c.76-.93 1.29-2.21 1.15-3.5-1.11.05-2.45.74-3.25 1.65-.72.83-1.34 2.15-1.18 3.43 1.25.1 2.53-.64 3.28-1.58z"/>
    </svg>`;
}

function _renderMapExtLinks(lat, lon, name, context) {
  const urls = mapLinks(lat, lon, name);
  return `
        <div class="places-map-extlinks" data-map-extlinks>
          <a class="places-map-ext-btn places-map-ext-osm" data-map-ext="osm" href="${_esc(urls.osm)}" target="_blank" rel="noopener noreferrer" aria-label="${_esc(t("openInOsm", context))}" title="${_esc(t("openInOsm", context))}">
            ${_mapProviderIconSvg("osm")}
          </a>
          <a class="places-map-ext-btn places-map-ext-google" data-map-ext="google" href="${_esc(urls.google)}" target="_blank" rel="noopener noreferrer" aria-label="${_esc(t("openInGoogle", context))}" title="${_esc(t("openInGoogle", context))}">
            ${_mapProviderIconSvg("google")}
          </a>
          <a class="places-map-ext-btn places-map-ext-apple" data-map-ext="apple" href="${_esc(urls.apple)}" target="_blank" rel="noopener noreferrer" aria-label="${_esc(t("openInApple", context))}" title="${_esc(t("openInApple", context))}">
            ${_mapProviderIconSvg("apple")}
          </a>
        </div>`;
}

function _renderCard(places, rawQuery, locationLabel, showGeoBtn, apiStatus, context) {
  const unit = _settings.distanceUnit || "miles";
  const unitAbbr = unit === "km" ? "km" : "mi";

  const cards = places
    .map((p, index) => {
      const distVal = unit === "km" ? p.distanceMeters / 1000 : p.distanceMeters / 1609.34;
      const dist = distVal < 0.1 ? "<0.1" : distVal.toFixed(1);
      const displayAddress = _shortAddress(p.address, p.name, p.postalCode);
      const categoryLabel = _pickPrimaryCategoryLabel(p);
      const weekText = p.hours && Array.isArray(p.hours.text) && p.hours.text.length ? p.hours.text : null;

      const metaParts = [];
      if (categoryLabel) {
        metaParts.push(`<span class="places-meta-type">${_esc(categoryLabel)}</span>`);
      }
      if (p.hours) {
        const openNow = p.hours.openNow;
        if (openNow === true) {
          metaParts.push(`<span class="places-hours places-hours-open">${_esc(t("open", context))}</span>`);
        } else if (openNow === false) {
          metaParts.push(`<span class="places-hours places-hours-closed">${_esc(t("closed", context))}</span>`);
        }
        const summaryFor = (dayIdx) => _todayHoursText(_todayHoursSummary(p.hours, dayIdx), openNow, context);
        // HERE's show=tz gives the place's weekday. Without it the server's
        // weekday is only a guess (UTC hosts), so script.js re-picks the line
        // from the browser's weekday.
        const placeDay = _placeWeekdayIndex(p.timeZone);
        const summary = summaryFor(placeDay ?? new Date().getDay());
        const byDay = placeDay == null && weekText ? [0, 1, 2, 3, 4, 5, 6].map(summaryFor) : null;
        if (summary) {
          const byDayAttr = byDay ? ` data-hours-by-day="${_esc(JSON.stringify(byDay))}"` : "";
          metaParts.push(`<span class="places-today-hours"${byDayAttr}>${_esc(summary)}</span>`);
        }
      }
      const metaHtml = metaParts.length
        ? `<p class="places-meta">${metaParts.join('<span class="places-meta-sep" aria-hidden="true"> · </span>')}</p>`
        : "";

      const weekHtml = weekText
        ? `<div class="places-week" data-week-hours hidden>${weekText
            .map((line) => `<div class="places-week-row">${_esc(_formatHoursLineDisplay(line))}</div>`)
            .join("")}</div>`
        : "";

      const hoursToggleHtml = weekText
        ? `<button type="button" class="places-hours-toggle" data-hours-toggle aria-expanded="false">${_esc(t("seeHours", context))}</button>`
        : "";

      return `
<div
  class="places-card${index === 0 ? " places-card-selected" : ""}"
  data-place-card
  data-place-index="${index}"
  data-lat="${_esc(String(p.lat))}"
  data-lon="${_esc(String(p.lon))}"
  data-place-name="${_esc(p.name)}"
  tabindex="0"
  role="button"
  aria-label="${_esc(t("showOnMap", context))}: ${_esc(p.name)}"
>
  <div class="places-card-main">
    <div class="places-card-copy">
      <div class="places-card-title-row">
        <h3 class="places-name">${_esc(p.name)}</h3>
        <span class="places-distance">${dist} ${unitAbbr}</span>
      </div>
      ${metaHtml}
      <p class="places-address" title="${_esc(p.address)}">${_esc(displayAddress)}</p>
      ${hoursToggleHtml}
      ${weekHtml}
    </div>
  </div>
  <div class="places-actions">
    <a class="places-action-btn places-action-call${p.phone ? "" : " places-disabled"}" ${p.phone ? `href="tel:${_esc(p.phone)}"` : ""} title="${_esc(t("call", context))}" aria-label="${_esc(t("call", context))}">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
      </svg>
    </a>
    <a class="places-action-btn places-action-website${p.website ? "" : " places-disabled"}" ${p.website ? `href="${_esc(p.website)}" target="_blank" rel="noopener noreferrer"` : ""} title="${_esc(t("website", context))}" aria-label="${_esc(t("website", context))}">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="2" y1="12" x2="22" y2="12"></line>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
      </svg>
    </a>
    <button class="places-action-btn places-action-directions${(p.lat && p.lon) ? "" : " places-disabled"}" ${(p.lat && p.lon) ? `data-directions-btn data-place-name="${_esc(p.name)}" data-lat="${p.lat}" data-lon="${p.lon}" data-address="${_esc(p.address)}"` : ""} type="button" title="${_esc(t("directions", context))}" aria-label="${_esc(t("directions", context))}">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="3 11 22 2 13 21 11 13 3 11"></polygon>
      </svg>
    </button>
  </div>
</div>`;
    })
    .join("");

  const geoBtn = showGeoBtn
    ? `<button type="button" class="places-geo-btn" data-query="${_esc(rawQuery)}">${_esc(t("useMyLocation", context))}</button>`
    : "";
  const mapHtml = _renderMap(places, context);
  const osmAttribution =
    apiStatus?.osm?.status === "success"
      ? `<div class="places-osm-attribution" data-compact-more>${_esc(t("locationResolvedByOsm", context))} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></div>`
      : "";
  const debugAttributes = _settings.debugMode
    ? ` data-places-debug="true" data-places-apis="${_esc(JSON.stringify(apiStatus || {}))}"`
    : "";

  // The data-t-… lines are for the old version; the new one reads them from the locale files.
  return `
<div data-t-locating="${_esc(t("locating", context))}" data-t-searching="${_esc(t("searching", context))}" data-t-noResults="${_esc(t("noResults", context))}" data-t-timeout="${_esc(t("timeout", context))}" data-t-refreshError="${_esc(t("refreshError", context))}" data-t-mapFor="${_esc(t("mapFor", context))}" data-t-youAreHere="${_esc(t("youAreHere", context))}" data-t-locationBlocked="${_esc(t("locationBlocked", context))}" data-t-locationNotFound="${_esc(t("locationNotFound", context))}" data-t-locationNeedsHttps="${_esc(t("locationNeedsHttps", context))}" class="places-wrap" data-compact-label="${_esc(t("compactMap", context))}" data-places-version="${PLUGIN_VERSION}"${debugAttributes}>
  <div class="places-header">
    <span class="places-label">${_esc(t("places", context))}</span>
    <span class="places-subhead">${t("nearLabel", context)} ${_esc(locationLabel)}</span>
    ${geoBtn}
  </div>
  <div class="places-layout">
    <div class="places-list-col">
      <div class="places-grid">
        ${cards}
      </div>
    </div>
    ${mapHtml}
  </div>
  ${osmAttribution}
  <div class="places-modal" data-places-modal hidden role="dialog" aria-modal="true" aria-label="${_esc(t("getDirections", context))}">
    <div class="places-modal-backdrop" data-modal-close></div>
    <div class="places-modal-content" tabindex="-1">
      <div class="places-modal-header">
        <span class="places-modal-title">${_esc(t("getDirections", context))}</span>
        <button class="places-modal-close-btn" data-modal-close type="button" aria-label="${_esc(t("closeDirections", context))}">&times;</button>
      </div>
      <div class="places-modal-body">
        <a class="places-modal-option" data-modal-option="apple" href="#" target="_blank" rel="noopener noreferrer">Apple Maps</a>
        <a class="places-modal-option" data-modal-option="google" href="#" target="_blank" rel="noopener noreferrer">Google Maps</a>
        <a class="places-modal-option" data-modal-option="osm" href="#" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
      </div>
    </div>
  </div>
</div>`;
}

function _renderDebugEmptyCard(query, locationLabel, apiStatus, context) {
  const debugAttributes = ` data-places-debug="true" data-places-apis="${_esc(JSON.stringify(apiStatus || {}))}"`;
  return `
<div data-t-locating="${_esc(t("locating", context))}" data-t-searching="${_esc(t("searching", context))}" data-t-noResults="${_esc(t("noResults", context))}" data-t-timeout="${_esc(t("timeout", context))}" data-t-refreshError="${_esc(t("refreshError", context))}" data-t-mapFor="${_esc(t("mapFor", context))}" data-t-youAreHere="${_esc(t("youAreHere", context))}" class="places-wrap" data-places-version="${PLUGIN_VERSION}"${debugAttributes}>
  <div class="places-header">
    <span class="places-label">${_esc(t("places", context))} (${_esc(t("debugMode", context))})</span>
    <span class="places-subhead">${t("nearLabel", context)} ${_esc(locationLabel)}</span>
  </div>
  <div class="places-debug-empty" style="padding: 24px; text-align: center; color: var(--text-muted, #777); font-size: 14px; background: rgba(0,0,0,0.02); border-radius: 8px; margin-top: 12px; border: 1px dashed var(--border-color, #ccc);">
    <strong>${_esc(t("debugMode", context))}:</strong> ${_esc(t("noResults", context))}: "${_esc(query)}".
  </div>
</div>`;
}

const _mapIcon = (name, shapes) =>
  `<svg class="places-map-icon-${name}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
const LOCATE_ICON = _mapIcon("locate", '<circle cx="12" cy="12" r="6.5"/><circle class="places-map-icon-dot" cx="12" cy="12" r="2.5"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/>');
const MOON_ICON = _mapIcon("moon", '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/>');
const SUN_ICON = _mapIcon("sun", '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>');

function _renderMap(places, context) {
  const located = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (located.length === 0) return "";

  // One point per displayed place; index matches the card order.
  const points = places
    .map((p, index) => ({ index, lat: p.lat, lon: p.lon, name: p.name }))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lon));
  const pointsJson = JSON.stringify(points);

  const tiles = mapTiles(_settings);
  // Without a dark version of these tiles a switch would do nothing.
  const canSwitch = tiles.filterDark || Boolean(tiles.dark && tiles.dark !== tiles.light && !tiles.baseDark);

  // Initial center = center of the bounds covering all pins.
  const bounds = _mapBounds(located);
  const centerLat = (parseFloat(bounds.minLat) + parseFloat(bounds.maxLat)) / 2;
  const centerLon = (parseFloat(bounds.minLon) + parseFloat(bounds.maxLon)) / 2;
  const firstName = points[0]?.name || "";

  return `
    <aside
      class="places-map"
      data-compact-more
      data-map-panel
      data-place-name="${_esc(firstName)}"
      data-lat="${_esc(String(centerLat))}"
      data-lon="${_esc(String(centerLon))}"
      aria-label="${_esc(t("mapResults", context))}: ${points.length}"
    >
      <div
        class="places-tile-map"
        data-tile-template="${_esc(tiles.light)}"
        data-dark-tile-template="${_esc(tiles.dark)}"
        data-filter-dark="${tiles.filterDark ? "true" : "false"}"
        data-base-map-dark="${tiles.baseDark ? "true" : "false"}"
        data-map-appearance="${_settings.mapAppearance || "auto"}"
        data-lat="${_esc(String(centerLat))}"
        data-lon="${_esc(String(centerLon))}"
        data-zoom="15"
        data-fit-bounds="1"
        data-places-points="${_esc(pointsJson)}"
        role="group"
        aria-label="${_esc(t("mapResults", context))}"
      >
        ${_renderMapExtLinks(centerLat, centerLon, firstName, context)}
        ${canSwitch ? `<button class="places-map-btn places-map-switch" data-map-switch type="button" aria-pressed="false" title="${_esc(t("darkMap", context))}" aria-label="${_esc(t("darkMap", context))}">${MOON_ICON}${SUN_ICON}</button>` : ""}
        <div class="places-tile-layer"></div>
        <div class="places-pin-layer"></div>
        <div class="places-map-status" data-map-status role="status"></div>
        <div class="places-map-corner">
          <button class="places-map-btn places-map-locate" data-map-locate type="button" title="${_esc(t("showMyLocation", context))}" aria-label="${_esc(t("showMyLocation", context))}">${LOCATE_ICON}</button>
          <div class="places-zoom-controls">
            <button class="places-zoom-btn" data-zoom-in type="button" aria-label="${_esc(t("zoomIn", context))}">+</button>
            <button class="places-zoom-btn" data-zoom-out type="button" aria-label="${_esc(t("zoomOut", context))}">−</button>
          </div>
          <div class="places-map-credits">
            <div class="places-map-attribution">
              ${tiles.maptiler ? '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">© MapTiler</a> · ' : ""}
              ${tiles.carto ? '<a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">© CARTO</a> · ' : ""}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" aria-label="© OpenStreetMap contributors">© OpenStreetMap</a>
            </div>
          </div>
        </div>
      </div>
    </aside>`;
}

const _DOW_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function _fmtHourLabel(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  if (!Number.isFinite(h)) return null;
  if (h === 24 && min === "00") return null; // midnight close — skip a label
  h = h % 24;
  const ampm = h >= 12 ? "PM" : "AM";
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return min === "00" ? `${h12} ${ampm}` : `${h12}:${min} ${ampm}`;
}

function _dayPartIncludesToday(dayPart, todayIdx) {
  const segments = String(dayPart || "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    if (seg.includes("-")) {
      const [a, b] = seg.split("-").map((s) => s.trim());
      const ai = _DOW_ABBR.indexOf(a);
      const bi = _DOW_ABBR.indexOf(b);
      if (ai === -1 || bi === -1) continue;
      let i = ai;
      // Walk the (possibly week-wrapping) range inclusively.
      for (let guard = 0; guard < 8; guard += 1) {
        if (i === todayIdx) return true;
        if (i === bi) break;
        i = (i + 1) % 7;
      }
    } else if (_DOW_ABBR.indexOf(seg) === todayIdx) {
      return true;
    }
  }
  return false;
}
/** Weekday index (0 = Sun) in the place's IANA time zone, or null when unknown. */
function _placeWeekdayIndex(timeZone, now = new Date()) {
  if (!timeZone) return null;
  try {
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
    const index = _DOW_ABBR.indexOf(weekday);
    return index === -1 ? null : index;
  } catch {
    return null;
  }
}

// Returns null (can't parse) or { allDay } | { closed } | { open, close }.
function _todayHoursSummary(hours, todayIdx = new Date().getDay()) {
  if (!hours || !Array.isArray(hours.text) || hours.text.length === 0) return null;

  for (const line of hours.text) {
    const ci = String(line).indexOf(":");
    if (ci === -1) continue;
    const dayPart = line.slice(0, ci).trim();
    const timePart = line.slice(ci + 1).trim();
    if (!_dayPartIncludesToday(dayPart, todayIdx)) continue;

    if (/24\s*\/\s*7/i.test(timePart) || /\b00:00\s*-\s*24:00\b/.test(timePart)) {
      return { allDay: true };
    }
    if (/closed/i.test(timePart)) {
      return { closed: true };
    }
    const range = timePart.split(",")[0].split("-").map((s) => s.trim());
    if (range.length === 2) {
      return { open: _fmtHourLabel(range[0]), close: _fmtHourLabel(range[1]) };
    }
    return null;
  }
  // If no line matches today's weekday, assume the place is closed today.
  return { closed: true };
}

function _todayHoursText(today, openNow, context) {
  if (!today) return "";
  if (today.allDay) return t("open24h", context);
  // Time must sit outside {{ t:… }} — degoog resolves placeholders after render.
  if (openNow === true && today.close) return `${t("closesAt", context)} ${today.close}`;
  if (openNow === false && today.open) return `${t("opensAt", context)} ${today.open}`;
  if (today.open && today.close) return `${today.open} – ${today.close}`;
  if (today.closed) return t("closedToday", context);
  return "";
}

function _formatHoursLineDisplay(line) {
  let out = String(line || "").trim();
  if (!out) return out;
  // Normalize spacing around ranges.
  out = out.replace(/\s*-\s*/g, " - ");
  // Convert 24h time ranges to AM/PM for easier first-glance reading.
  out = out.replace(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g, (_m, a, b) => {
    const aa = _fmtHourLabel(a) || a;
    const bb = _fmtHourLabel(b) || b;
    return `${aa} - ${bb}`;
  });
  return out;
}

// "Heart Coffee, 537 SW 12th Ave, Portland, OR 97205, United States" ->
// "537 SW 12th Ave, Portland". HERE place labels lead with the venue name;
// keep the street line and locality, drop postcode and country. The postcode
// comes from HERE's structured address: a bare 4-6 digit run may be a house
// number ("1026 SW Stark St").
function _shortAddress(address, name, postalCode) {
  if (typeof address !== "string") return "";

  let parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1 && name && _normalizeMatchText(parts[0]) === _normalizeMatchText(name)) {
    parts = parts.slice(1);
  }

  const compact = parts
    .filter((part) => !_looksPostalCode(part) && !_looksCountry(part))
    .map((part) => _stripPostalCode(part, postalCode))
    .filter(Boolean);
  if (!compact.length) return parts.slice(0, 2).join(", ");
  return compact.slice(0, 2).join(", ");
}

function _stripPostalCode(part, postalCode) {
  const code = String(postalCode || "").trim();
  if (!code) return part;
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return part
    .replace(new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, "gi"), " ")
    .replace(/\s+/g, " ")
    .trim();
}

function _looksPostalCode(part) {
  return /^[A-Z]?\d[A-Z\d]?[-\s]?\d[A-Z]{0,2}$/i.test(part) || /^\d{4,10}(-\d{3,6})?$/.test(part);
}

function _looksCountry(part) {
  return /^(united states|usa|us|united kingdom|uk|canada|australia|new zealand)$/i.test(part);
}

function _mapBounds(places) {
  const points = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLatRaw = Math.min(...lats);
  const maxLatRaw = Math.max(...lats);
  const minLonRaw = Math.min(...lons);
  const maxLonRaw = Math.max(...lons);
  const latPad = Math.max(0.01, (maxLatRaw - minLatRaw) * 0.25);
  const lonPad = Math.max(0.01, (maxLonRaw - minLonRaw) * 0.25);

  return {
    minLat: Math.max(-90, minLatRaw - latPad).toFixed(6),
    maxLat: Math.min(90, maxLatRaw + latPad).toFixed(6),
    minLon: Math.max(-180, minLonRaw - lonPad).toFixed(6),
    maxLon: Math.min(180, maxLonRaw + lonPad).toFixed(6),
  };
}

function _esc(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export async function load(ctx) {
  await loadPlaces(ctx);
  if (typeof ctx?.readFile !== "function") return;
  _localeBanks = Object.fromEntries(await Promise.all(
    ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async (language) => {
      try {
        const catalog = JSON.parse(await ctx.readFile(`locales/${language}.json`));
        return [language, catalog["plugin-osm-slot"] || {}];
      } catch {
        return [language, {}];
      }
    }),
  ));
  ctx
    .readFile("icons/osm-provider.svg")
    .then((svg) => {
      _osmProviderIconSvg = _normalizeMapExtIconSvg(svg, "0 0 24 24");
    })
    .catch(() => {});
}

/** The card for a search as HTML, or "" when there's nothing to show. */
export async function findPanel(query, context) {
  try {
    const found = await findPlaces(query, context);
    if (!found) return "";
    const { places, locationLabel, apiStatus } = found;
    if (places.length) {
      // The geo button posts the original query so refresh re-runs the same
      // classification instead of searching the bare extracted text.
      return _renderCard(places, found.query, locationLabel, _settings.useBrowserGeolocation, apiStatus, context);
    }
    return _settings.debugMode ? _renderDebugEmptyCard(found.query, locationLabel, apiStatus, context) : "";
  } catch (err) {
    console.error("[places] lookup failed:", err);
    return "";
  }
}

function _jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const routes = [
  {
    method: "post",
    path: "refresh",
    rateLimit: true,
    handler: async (request) => {
      try {
        if (!_settings.hereApiKey) {
          return _jsonResponse({ error: "Plugin not configured" }, 503);
        }

        let body = {};
        try {
          body = await request.json();
        } catch {
          if (request.body && typeof request.body === "object") body = request.body;
        }
        const query = body.query || "";
        const wrapFetch = _makeWrapFetch(_fetch, " (refresh)");

        // Same classification gate as execute(): unclassified text never reaches HERE.
        const language = _requestLanguage(body.lang || request.headers?.get("accept-language"));
        const plan = _classifyPlaceQuery(query, language);
        if (!plan) {
          return _jsonResponse({ error: "Not a place query", html: "" }, 400);
        }
        const searchText = plan.text;

        const radiusMiles = _effectiveSearchRadiusMiles(plan);
        const radiusMeters = radiusMiles * 1609.34;
        const limit = parseInt(_settings.resultsCount || "5", 10);

        // Coordinate resolution, in priority order:
        //   1. Precise browser coords from "Use my location".
        //   2. Explicit "near Example City" geocoded via HERE Geocoding API.
        //   3. Server-side IP geolocation.
        //   4. Configured default location.
        let latNum = parseFloat(body.lat);
        let lonNum = parseFloat(body.lon);
        // degoog translates a card's lines, and not those in a JSON answer.
        const words = { lang: language, resolveTranslations: true };
        let locationLabel = t("yourLocation", words);
        let geoStatus = null;
        let osmStatus = null;
        const hasBrowserCoords = Number.isFinite(latNum) && Number.isFinite(lonNum);

        if (hasBrowserCoords) {
          locationLabel = t("yourLocation", words);
        } else if (plan?.placeHint) {
          geoStatus = unusedStatus(!!_settings.hereApiKey);
          osmStatus = unusedStatus(_settings.useOsmGeocoder);
          const geo = await _geocodePlan(plan, wrapFetch, geoStatus, osmStatus, language);
          if (geo) {
            latNum = geo.lat;
            lonNum = geo.lon;
            locationLabel = geo.label || plan.placeHint;
            _debugLog(
              `[Places Server] Refresh geocoded "${plan.placeHint}" via ${geo.source}: ${latNum},${lonNum}`,
            );
          } else {
            _debugWarn(`[Places Server] Refresh could not geocode "${plan.placeHint}"`);
            return _jsonResponse({ html: "" });
          }
        }

        if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
          const clientIp = _clientIpFromRequest(request);
          const ipGeo = await _ipGeolocate(wrapFetch, clientIp);
          if (ipGeo) {
            latNum = ipGeo.lat;
            lonNum = ipGeo.lon;
            locationLabel = t("yourArea", words);
            _debugLog(`[Places Server] Refresh resolved via IP geo (${ipGeo.source}): ${latNum},${lonNum}`);
          } else {
            const dLat = parseFloat(_settings.defaultLat);
            const dLon = parseFloat(_settings.defaultLon);
            if (Number.isFinite(dLat) && Number.isFinite(dLon)) {
              latNum = dLat;
              lonNum = dLon;
              locationLabel = _settings.defaultLocationLabel || "Home";
              _debugLog(`[Places Server] Refresh fell back to configured location: ${latNum},${lonNum}`);
            } else {
              return _jsonResponse({ error: "Could not determine location" }, 422);
            }
          }
        }

        _debugLog(`[Places Server] Refresh Query: "${searchText}" (${plan.mode}) at lat=${latNum}, lon=${lonNum} radius=${radiusMiles}mi`);

        const apiStatus = newApiStatus();

        if (plan?.placeHint && geoStatus?.status === "success") {
          Object.assign(apiStatus.geocode, geoStatus);
        }
        if (plan?.placeHint && osmStatus?.status !== "unused") {
          Object.assign(apiStatus.osm, osmStatus);
        }

        _attachPlacesDebug(
          apiStatus,
          plan,
          query,
          searchText,
          { lat: latNum, lon: lonNum, label: locationLabel },
          radiusMiles,
        );

        const { places, top } = await _findPlaces(plan, searchText, latNum, lonNum, radiusMeters, limit, wrapFetch, apiStatus, language);

        if (places.length === 0) _debugLog(`[Places Server] No places found for refresh query.`);
        if (top.length === 0) return _jsonResponse({ html: "" });

        logPlaces(`[Places Server] Final ${top.length} processed places (refresh):`, top);

        const html = _renderCard(top, query, locationLabel, false, apiStatus, words);
        return _jsonResponse({ html });
      } catch (err) {
        console.error("[places] refresh failed:", err);
        return _jsonResponse({ html: "" });
      }
    },
  },
];
