import logPlaces from "./debug.client.js";
import startMap from "./map.client.js";

const POSITION_TIMEOUT_MS = 8000;
const REFRESH_TIMEOUT_MS = 22000;

/** The browser's own position, or null when it's refused, unknown or takes too long. */
const askPosition = (isDebug) =>
  new Promise((done) => {
    if (!navigator.geolocation) return done(null);
    setTimeout(done, POSITION_TIMEOUT_MS, null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ lat: coords.latitude, lon: coords.longitude }),
      (error) => {
        if (isDebug) console.warn("[places] Browser geolocation unavailable, using server IP geo:", error?.message);
        done(null);
      },
      { enableHighAccuracy: false, timeout: POSITION_TIMEOUT_MS, maximumAge: 60000 },
    );
  });

/** "Use my location": asks the same search again around the visitor. Without a position the server estimates one. */
function startNearby(button, { say, post, isDebug, replace }) {
  const label = (key, isBusy) => {
    button.textContent = say(key);
    button.disabled = isBusy;
  };
  button.addEventListener("click", async () => {
    label("locating", true);
    const here = await askPosition(isDebug);
    label("searching", true);
    try {
      const answer = await Promise.race([
        post("refresh", { lat: null, lon: null, ...here, query: button.dataset.query, lang: document.documentElement.lang }),
        new Promise((done) => setTimeout(done, REFRESH_TIMEOUT_MS, "late")),
      ]);
      if (answer === "late") return label("timeout", false);
      if (!answer?.html) return label("noResults", false);
      // Only the browser's own position is marked. An estimated or configured one stays on the server: it can be the
      // owner's home.
      replace(answer.html, here);
    } catch {
      label("refreshError", false);
    }
  });
}

/** The box that asks which map site should show the way. */
function startDirections(dialog, signal) {
  let opener;
  const close = () => {
    dialog.hidden = true;
    opener.focus();
  };
  dialog.addEventListener("click", ({ target }) => target.closest("[data-modal-close], [data-modal-option]") && close());
  document.addEventListener("keydown", (event) => {
    if (dialog.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    if (event.key !== "Tab") return;
    const stops = [...dialog.querySelectorAll("a, button")];
    const [edge, other] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
    if (document.activeElement !== edge) return;
    event.preventDefault();
    other.focus();
  }, { signal });

  return (button) => {
    const { placeName, lat, lon, address } = button.dataset;
    const links = {
      apple: `https://maps.apple.com/?q=${encodeURIComponent(placeName)}&ll=${lat},${lon}`,
      google: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${placeName} ${address}`)}`,
      osm: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`,
    };
    for (const link of dialog.querySelectorAll("[data-modal-option]")) link.href = links[link.dataset.modalOption];
    opener = button;
    dialog.hidden = false;
    dialog.querySelector("[data-modal-option]").focus();
  };
}

function toggleHours(button) {
  const week = button.closest(".places-card").querySelector("[data-week-hours]");
  week.hidden = !week.hidden;
  button.setAttribute("aria-expanded", String(!week.hidden));
  button.classList.toggle("places-hours-toggle-open", !week.hidden);
}

/**
 * The line for today. It comes with one for every weekday when nobody knows the place's time zone: the browser's weekday
 * is a better guess than the server's.
 */
export function showToday(line) {
  const today = JSON.parse(line.dataset.hoursByDay)[new Date().getDay()];
  if (today) line.textContent = today;
}

/** Starts a card: its places, opening hours, directions and map. `replace` puts another card in its place. */
export default function startCard(card, { say, post, signal, here, replace }) {
  const isDebug = card.dataset.placesDebug === "true";
  const mapBox = card.querySelector(".places-tile-map");
  const map = mapBox && startMap(mapBox, { say, signal, here });
  const dialog = card.querySelector("[data-places-modal]");
  const showDirections = dialog && startDirections(dialog, signal);
  const nearby = card.querySelector(".places-geo-btn");
  if (nearby) startNearby(nearby, { say, post, isDebug, replace });
  card.querySelectorAll("[data-hours-by-day]").forEach(showToday);
  if (isDebug) setTimeout(logPlaces, 100, card);

  function select(place) {
    const { placeName: name, placeIndex: index } = place.dataset;
    const [lat, lon] = [Number(place.dataset.lat), Number(place.dataset.lon)];
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    card.querySelector(".places-card-selected")?.classList.remove("places-card-selected");
    place.classList.add("places-card-selected");
    place.scrollIntoView({ behavior: "smooth", block: "nearest" });
    map.showPlace({ lat, lon, name, index: Number(index) });
  }

  card.addEventListener("click", ({ target }) => {
    const control = target.closest("a, button");
    if (control?.matches("[data-hours-toggle]")) return toggleHours(control);
    if (control?.matches("[data-directions-btn]")) return showDirections(control);
    if (control?.matches(".places-pin")) return select(card.querySelector(`.places-card[data-place-index="${control.dataset.placeIndex}"]`));
    const place = target.closest("[data-place-card]");
    if (place && !control) select(place);
  });
  card.addEventListener("keydown", (event) => {
    if (!["Enter", " "].includes(event.key) || !event.target.matches("[data-place-card]")) return;
    event.preventDefault();
    select(event.target);
  });
}
