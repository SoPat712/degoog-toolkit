import { mapLinks } from "./map-links.client.js";
import { TILE_SIZE, centerOf, kilometersBetween, latLonToTile, tileToLatLon, zoomFor } from "./mercator.client.js";

const GEO_OPTIONS = { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 };
// Also the longest a permission prompt may stay unanswered: Firefox reports nothing when it is dismissed.
const LOCATE_TIMEOUT_MS = 30000;
const LOCATE_ZOOM = 14;
const STATUS_MS = 10000;
// A visitor far from every result would zoom the map out to a continent.
const HERE_FIT_KM = 80;

const APPEARANCE_KEY = "places-map-appearance";
let chosenAppearance; // "light" or "dark" once the switch was used
function rememberedAppearance() {
  try {
    return window.localStorage.getItem(APPEARANCE_KEY) || "";
  } catch {
    // Storage can be blocked; the switch then lasts until the page closes.
    return "";
  }
}

const clampZoom = (zoom) => Math.max(2, Math.min(19, zoom));
const between = (from, to, part) => (part === 1 ? to : from + (to - from) * part);
const escaped = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function pointsOn(map) {
  try {
    return JSON.parse(map.dataset.placesPoints || "[]").filter((point) => point && isFinite(point.lat) && isFinite(point.lon));
  } catch {
    return [];
  }
}

/**
 * The map of a card: what it shows and how it moves. `here` is the visitor's position when the browser gave one. It
 * moves the map and places the dot, and nothing here sends it anywhere.
 */
export function mapOf(map, { say, signal, here = null }) {
  chosenAppearance ??= rememberedAppearance();
  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
  const layer = map.querySelector(".places-tile-layer");
  const pins = map.querySelector(".places-pin-layer");
  const panel = map.closest("[data-map-panel]");
  const points = pointsOn(map);
  const shown = here && points.some((point) => kilometersBetween(here, point) <= HERE_FIT_KM) ? [...points, here] : points;
  const startZoom = Number(map.dataset.zoom || 15);
  const center = shown === points ? { lat: Number(map.dataset.lat), lon: Number(map.dataset.lon) } : centerOf(shown);
  const state = { ...center, here, zoomFloat: startZoom, offsetX: 0, offsetY: 0, activeIndex: 0, isDragging: false };
  let placeName = panel?.dataset.placeName || "";
  let isFitted = map.dataset.fitBounds !== "1";
  let lastDrawn = null;
  let moving = null;
  let locating = null;
  let statusTimer = null;

  // Tiles exist for whole zoom levels. What is between two is the lower one, scaled.
  const level = () => Math.floor(state.zoomFloat);
  const scale = () => 2 ** (state.zoomFloat - level());
  const middle = () => ({ x: map.clientWidth / 2 + state.offsetX, y: map.clientHeight / 2 + state.offsetY });

  function latLonAt(x, y) {
    const view = middle();
    const tile = latLonToTile(state.lat, state.lon, level());
    const size = scale() * TILE_SIZE;
    return tileToLatLon(tile.x + (x - view.x) / size, tile.y + (y - view.y) / size, level());
  }

  /** Moves the map so that a point sits at x, y. */
  function hold({ lat, lon }, x, y) {
    const view = middle();
    const tile = latLonToTile(lat, lon, level());
    const size = scale() * TILE_SIZE;
    Object.assign(state, tileToLatLon(tile.x - (x - view.x) / size, tile.y - (y - view.y) / size, level()));
  }

  function transform(origin, value) {
    for (const { style } of [layer, pins].filter(Boolean)) {
      style.transformOrigin = `${origin.x}px ${origin.y}px`;
      style.transform = value;
    }
  }

  const isOnHere = () =>
    Boolean(state.here) && !state.offsetX && !state.offsetY &&
    Math.abs(state.lat - state.here.lat) < 1e-4 && Math.abs(state.lon - state.here.lon) < 1e-4;

  // What the map shows until the switch is used: the plugin's setting, or the page.
  function isDarkByDefault() {
    const preference = map.dataset.mapAppearance || "auto";
    if (preference !== "auto") return preference === "dark";
    const theme = document.documentElement.getAttribute("data-theme");
    return theme === "dark" || (theme !== "light" && darkMedia.matches);
  }

  function isDark() {
    const isChosen = ["light", "dark"].includes(chosenAppearance) && map.querySelector("[data-map-switch]");
    return isChosen ? chosenAppearance === "dark" : isDarkByDefault();
  }

  function showAppearance(dark) {
    const { dataset } = map;
    // Native dark tiles need dark controls too; the filter is only for the standard OpenStreetMap tiles.
    dataset.mapTheme = dark || dataset.baseMapDark === "true" ? "dark" : "light";
    dataset.mapDarkened = String(dark && dataset.filterDark === "true");
    dataset.mapCentered = String(isOnHere());
    map.querySelector("[data-map-switch]")?.setAttribute("aria-pressed", String(dark));
  }

  function draw() {
    if (!layer) return;
    const dark = isDark();
    showAppearance(dark);
    const template = (dark && map.dataset.darkTileTemplate) || map.dataset.tileTemplate;
    if (!template || ![state.lat, state.lon, state.zoomFloat].every(Number.isFinite)) return;

    const width = Math.max(map.clientWidth, TILE_SIZE);
    const height = Math.max(map.clientHeight, TILE_SIZE);
    // The first time the map has a size, it shows all pins.
    if (!isFitted && map.clientWidth > 0 && shown.length > 1) {
      state.zoomFloat = zoomFor(shown, width, height, startZoom);
      isFitted = true;
    }

    const { lat, lon, offsetX, offsetY } = state;
    const key = [template, level(), lat, lon, offsetX, offsetY, width, height].join("|");
    if (key !== lastDrawn) {
      lastDrawn = key;
      const tile = latLonToTile(lat, lon, level());
      // What to add to a place in the world, in pixels, to get its place on the map.
      const left = width / 2 + offsetX - tile.x * TILE_SIZE;
      const top = height / 2 + offsetY - tile.y * TILE_SIZE;
      drawTiles(template, { left, top, width, height });
      drawPins(left, top);
    }
    transform(middle(), `scale(${scale()})`);
  }

  function drawTiles(template, { left, top, width, height }) {
    const count = 2 ** level();
    let html = "";
    for (let x = Math.floor(-left / TILE_SIZE); x <= Math.floor((width - left) / TILE_SIZE); x++) {
      for (let y = Math.floor(-top / TILE_SIZE); y <= Math.floor((height - top) / TILE_SIZE); y++) {
        if (y < 0 || y >= count) continue;
        const wrapped = ((x % count) + count) % count;
        const src = template.replace(/\{z\}/g, level()).replace(/\{x\}/g, wrapped).replace(/\{y\}/g, y);
        html += `<img class="places-tile" alt="" draggable="false" referrerpolicy="strict-origin-when-cross-origin" src="${escaped(src)}" style="left:${Math.round(x * TILE_SIZE + left)}px;top:${Math.round(y * TILE_SIZE + top)}px">`;
      }
    }
    layer.innerHTML = html;
  }

  function drawPins(left, top) {
    if (!pins) return;
    const at = ({ lat, lon }) => {
      const tile = latLonToTile(lat, lon, level());
      return `left:${Math.round(tile.x * TILE_SIZE + left)}px;top:${Math.round(tile.y * TILE_SIZE + top)}px`;
    };
    const places = points.map((point) => {
      const name = escaped(point.name || "");
      const active = point.index === state.activeIndex ? " places-pin-active" : "";
      return `<button class="places-pin${active}" type="button" data-place-index="${point.index}" style="${at(point)}" title="${name}" aria-label="${name}"><span class="places-pin-label">${point.index + 1}</span></button>`;
    });
    if (state.here && points.length) {
      const label = escaped(say("youAreHere"));
      places.push(`<span class="places-here" role="img" style="${at(state.here)}" title="${label}" aria-label="${label}"></span>`);
    }
    pins.innerHTML = places.join("");
  }

  function linkTo(lat, lon) {
    for (const [site, href] of Object.entries(mapLinks(lat, lon, placeName))) {
      const link = panel?.querySelector(`[data-map-ext="${site}"]`);
      if (link) link.href = href;
    }
  }

  // The links open the view on other sites. Finding yourself on this map must not put your position into them.
  const updateLinks = () => isOnHere() || linkTo(state.lat, state.lon);

  function stop() {
    if (moving) cancelAnimationFrame(moving);
    moving = null;
  }

  function animate(ms, step) {
    stop();
    const start = performance.now();
    const frame = (now) => {
      if (signal.aborted) return;
      const part = Math.min(1, (now - start) / ms);
      step(1 - (1 - part) ** 3);
      draw();
      moving = part < 1 ? requestAnimationFrame(frame) : null;
      if (!moving) updateLinks();
    };
    moving = requestAnimationFrame(frame);
  }

  function slideTo({ lat, lon }, zoom) {
    const from = { ...state };
    Object.assign(state, { offsetX: 0, offsetY: 0 });
    animate(400, (part) => Object.assign(state, {
      lat: between(from.lat, lat, part),
      lon: between(from.lon, lon, part),
      zoomFloat: clampZoom(between(from.zoomFloat, zoom, part)),
    }));
  }

  function zoomBy(steps) {
    const from = state.zoomFloat;
    const to = clampZoom(Math.round(from) + steps);
    if (to === from) return;
    stop();
    const [x, y] = [map.clientWidth / 2, map.clientHeight / 2];
    const point = latLonAt(x, y);
    animate(220, (part) => {
      state.zoomFloat = clampZoom(between(from, to, part));
      hold(point, x, y);
    });
  }

  function zoomAt(x, y, zoom) {
    if (zoom === state.zoomFloat) return false;
    const point = latLonAt(x, y);
    state.zoomFloat = zoom;
    hold(point, x, y);
    return true;
  }

  /** Shows one of the places; the others keep their pins. */
  function showPlace({ lat, lon, name, index }) {
    placeName = name;
    const label = `${say("mapFor")}: ${name}`;
    panel.setAttribute("aria-label", label);
    map.setAttribute("aria-label", label);
    linkTo(lat, lon);
    if (Number.isFinite(index)) state.activeIndex = index;
    slideTo({ lat, lon }, Math.max(16, state.zoomFloat));
  }

  function dragFrom(x, y) {
    stop();
    Object.assign(state, { isDragging: true, startX: x, startY: y });
  }

  // While it is dragged the map is only shifted; new tiles come once it was moved far enough.
  function dragTo(x, y) {
    stop();
    state.offsetX = x - state.startX;
    state.offsetY = y - state.startY;
    transform(
      { x: map.clientWidth / 2, y: map.clientHeight / 2 },
      `translate3d(${state.offsetX}px,${state.offsetY}px,0) scale(${scale()})`,
    );
    if (Math.max(Math.abs(state.offsetX), Math.abs(state.offsetY)) <= TILE_SIZE * 0.75) return;
    settle();
    Object.assign(state, { startX: x, startY: y });
  }

  function settle() {
    const tile = latLonToTile(state.lat, state.lon, level());
    const size = scale() * TILE_SIZE;
    Object.assign(state, tileToLatLon(tile.x - state.offsetX / size, tile.y - state.offsetY / size, level()), { offsetX: 0, offsetY: 0 });
    draw();
  }

  function drop() {
    state.isDragging = false;
    settle();
    updateLinks();
  }

  function setStatus(text, isProblem = false) {
    const status = map.querySelector("[data-map-status]");
    if (!status) return;
    window.clearTimeout(statusTimer);
    // Problems are shown; the rest the map itself makes visible, so it is only for screen readers.
    status.classList.toggle("places-map-status-shown", isProblem);
    status.textContent = text;
    if (isProblem) statusTimer = window.setTimeout(() => setStatus(""), STATUS_MS);
  }

  function locate(button) {
    if (button.getAttribute("aria-busy") === "true") return;
    if (window.isSecureContext === false) return setStatus(say("locationNeedsHttps"), true);
    if (!navigator.geolocation) return setStatus(say("locationNotFound"), true);

    const request = {};
    locating = request;
    const finish = (key, isProblem) => {
      window.clearTimeout(timer);
      button.removeAttribute("aria-busy");
      setStatus(say(key), isProblem);
    };
    const timer = window.setTimeout(() => finish("timeout", true), LOCATE_TIMEOUT_MS);
    button.setAttribute("aria-busy", "true");
    setStatus(say("locating"));

    // A prompt allowed after the time limit still counts, unless the button was pressed again since.
    const isCurrent = () => locating === request && !signal.aborted;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!isCurrent()) return;
        finish("youAreHere", false);
        showHere({ lat: coords.latitude, lon: coords.longitude });
      },
      (error) => isCurrent() && finish({ 1: "locationBlocked", 3: "timeout" }[error?.code] || "locationNotFound", true),
      GEO_OPTIONS,
    );
  }

  function showHere(position) {
    stop();
    const zoom = Math.max(LOCATE_ZOOM, state.zoomFloat);
    const hadDot = Boolean(state.here);
    state.here = position;
    if (hadDot && zoom === state.zoomFloat && isOnHere()) return;
    lastDrawn = null; // draws the dot even when the map doesn't move
    const from = latLonToTile(state.lat, state.lon, zoom);
    const to = latLonToTile(position.lat, position.lon, zoom);
    // Sliding across a country would fetch every tile on the way.
    const isNear = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) < 4;
    if (!isOnHere() && isNear && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) return slideTo(position, zoom);
    Object.assign(state, position, { offsetX: 0, offsetY: 0, zoomFloat: zoom });
    draw();
  }

  function switchAppearance() {
    const dark = !isDark();
    // Back to what the page would show anyway: follow the page again.
    chosenAppearance = dark === isDarkByDefault() ? "" : dark ? "dark" : "light";
    try {
      if (chosenAppearance) window.localStorage.setItem(APPEARANCE_KEY, chosenAppearance);
      else window.localStorage.removeItem(APPEARANCE_KEY);
    } catch {
      // As above.
    }
    draw();
  }

  const themes = new MutationObserver(draw);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  darkMedia.addEventListener("change", draw, { signal });
  signal.addEventListener("abort", () => {
    themes.disconnect();
    stop();
  });

  return { state, draw, stop, zoomBy, zoomAt, showPlace, dragFrom, dragTo, drop, locate, switchAppearance, updateLinks };
}

/** Starts the map of a card: dragging, the wheel and its buttons. */
export default function startMap(map, options) {
  const { signal } = options;
  const view = mapOf(map, options);
  const { state } = view;
  view.draw();

  const sizes = new ResizeObserver(() => state.isDragging || view.draw());
  sizes.observe(map);
  signal.addEventListener("abort", () => sizes.disconnect());

  const isControl = ({ target }) => target.closest("button, a");
  map.addEventListener("mousedown", (event) => {
    if (isControl(event)) return;
    view.dragFrom(event.clientX, event.clientY);
    map.style.cursor = "grabbing";
    event.preventDefault();
  });
  document.addEventListener("mousemove", ({ clientX, clientY }) => state.isDragging && view.dragTo(clientX, clientY), { signal });
  document.addEventListener("mouseup", () => {
    if (!state.isDragging) return;
    map.style.cursor = "grab";
    view.drop();
  }, { signal });

  map.addEventListener("touchstart", (event) => {
    if (isControl(event) || event.touches.length !== 1) return;
    view.dragFrom(event.touches[0].clientX, event.touches[0].clientY);
  }, { passive: true });
  map.addEventListener("touchmove", (event) => {
    if (!state.isDragging || event.touches.length !== 1) return;
    event.preventDefault();
    view.dragTo(event.touches[0].clientX, event.touches[0].clientY);
  }, { passive: false });
  const release = () => state.isDragging && view.drop();
  map.addEventListener("touchend", release);
  map.addEventListener("touchcancel", release);

  let isDrawing = false;
  map.addEventListener("wheel", (event) => {
    event.preventDefault();
    view.stop();
    const lines = { 1: 16, 2: map.clientHeight }[event.deltaMode] || 1;
    const box = map.getBoundingClientRect();
    const zoom = clampZoom(state.zoomFloat - event.deltaY * lines * 0.0025);
    if (!view.zoomAt(event.clientX - box.left, event.clientY - box.top, zoom) || isDrawing) return;
    isDrawing = true;
    requestAnimationFrame(() => {
      isDrawing = false;
      view.draw();
      view.updateLinks();
    });
  }, { passive: false });

  const onPress = (selector, press) => map.querySelector(selector)?.addEventListener("click", press);
  onPress("[data-zoom-in]", () => view.zoomBy(1));
  onPress("[data-zoom-out]", () => view.zoomBy(-1));
  onPress("[data-map-locate]", ({ currentTarget }) => view.locate(currentTarget));
  onPress("[data-map-switch]", view.switchAppearance);
  return view;
}
