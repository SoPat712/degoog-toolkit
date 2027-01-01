import { askerOf, warmUp } from "./answers.client.js";
import { episodeLoader, seasonOpener } from "./seasons.client.js";

// Cast members fetched ahead once their strip is in view.
const WARM_CAST = 4;
const LOADING = "tmdb-loading";

/** More cast arrives in batches; the panel only brings the first people. */
export const castLoader = (ask) => {
  const loading = new WeakSet();
  return async (carousel, refresh) => {
    const { tmdbCastType: type, tmdbCastId: id, tmdbCastNext: from } = carousel.dataset;
    if (!from || loading.has(carousel)) return;
    loading.add(carousel);
    try {
      const { html, next } = await ask("cast", { type, id, from }).promise;
      carousel.querySelector(".tmdb-cast-strip").insertAdjacentHTML("beforeend", html);
      if (next) carousel.dataset.tmdbCastNext = next;
      else delete carousel.dataset.tmdbCastNext;
    } catch {
      // The next swipe tries again.
      return;
    } finally {
      loading.delete(carousel);
    }
    refresh();
  };
};

// One and a half times a bit more than a card, so the last one seen stays in view.
function scrollStep(strip, item) {
  const width = strip.querySelector(item)?.getBoundingClientRect().width;
  return Math.round(1.5 * (width ? Math.ceil(width * 1.35 + 14) : Math.max(220, Math.floor(strip.clientWidth * 0.88))));
}

const STRIPS = [
  { box: ".tmdb-cast-carousel", strip: ".tmdb-cast-scroll", item: ".tmdb-cast-card", arrow: "data-tmdb-cast-nav", back: "prev", on: "next" },
  { box: ".tmdb-seasons-carousel", strip: ".tmdb-seasons-scroll", item: ".tmdb-season-tab", arrow: "data-tmdb-season-scroll", back: "left", on: "right" },
];

/** What takes the place of a picture that can't be loaded. */
const WITHOUT_PICTURE = {
  combo: (image) => image.replaceWith(Object.assign(document.createElement("div"), { className: "tmdb-combo-placeholder" })),
  cast(image) {
    image.hidden = true;
    image.nextElementSibling?.style.setProperty("display", "flex");
  },
  person(image) {
    (image.closest(".tmdb-person-photo, .tmdb-person-portrait-button, .tmdb-person-gallery-item") || image).hidden = true;
  },
};
const replacePicture = (image) => WITHOUT_PICTURE[image.dataset?.tmdbImageFallback]?.(image);

/** Starts the card: its tabs, strips and seasons, and the views that open inside it, with a way back. */
export default function browse(card, { api, t, signal, openImage, openServices }) {
  const say = (key, values) => t(`plugin-tmdb.${key}`, values);
  const ask = askerOf(api);
  const warmSoon = warmUp(card, ask, signal);
  const addCast = castLoader(ask);
  const openSeason = seasonOpener({ say, loadEpisodes: episodeLoader({ ask, say }), warmSoon });
  // The views behind the one that shows: { html, label }.
  const behind = [];
  let observers = [];

  const stopWatching = () => {
    for (const observer of observers) observer.disconnect();
    observers = [];
  };
  signal.addEventListener("abort", stopWatching);

  const watchStrip = (box, { strip: name, arrow, back, on }) => {
    const strip = box.querySelector(name);
    const [backArrow, onArrow] = [back, on].map((way) => box.querySelector(`[${arrow}="${way}"]`));
    if (!strip || !backArrow || !onArrow) return;
    const refresh = () => {
      const end = strip.scrollWidth - strip.clientWidth;
      backArrow.disabled = end <= 2 || strip.scrollLeft <= 2;
      onArrow.disabled = end <= 2 || strip.scrollLeft >= end - 2;
      // Two screens before the end, the next people are fetched.
      if (strip.scrollLeft > 0 && strip.scrollWidth - strip.scrollLeft < strip.clientWidth * 3) addCast(box, refresh);
    };
    strip.addEventListener("scroll", refresh, { passive: true });
    const sizes = new ResizeObserver(refresh);
    sizes.observe(strip);
    sizes.observe(box);
    observers.push(sizes);
    refresh();
  };

  const startView = () => {
    stopWatching();
    for (const strip of STRIPS) for (const box of card.querySelectorAll(strip.box)) watchStrip(box, strip);

    const inView = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        inView.unobserve(target);
        warmSoon([...target.querySelectorAll("[data-tmdb-nav]")].slice(0, WARM_CAST));
      }
    });
    for (const cast of card.querySelectorAll(".tmdb-cast-carousel")) inView.observe(cast);
    observers.push(inView);

    const rail = card.querySelector("[data-tmdb-seasons-rail]");
    const season = rail?.querySelector("[data-tmdb-season-tab].is-active");
    if (season) openSeason(rail, season);
    // Pictures that failed before anybody listened.
    for (const image of card.querySelectorAll("img[data-tmdb-image-fallback]")) {
      if (image.complete && !image.naturalWidth) replacePicture(image);
    }
  };

  const showView = (html, before) => {
    card.innerHTML = html;
    if (before) {
      const back = Object.assign(document.createElement("button"), { type: "button", className: "tmdb-back-btn" });
      back.dataset.tmdbBack = "1";
      back.ariaLabel = before.label ? say("backTo", { title: before.label }) : say("back");
      back.textContent = `← ${before.label || say("back")}`;
      card.prepend(back);
    }
    startView();
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const showError = (retry) => {
    const error = Object.assign(document.createElement("div"), { className: "tmdb-navigation-error", role: "alert" });
    const message = Object.assign(document.createElement("span"), { textContent: say("navigationError") });
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: say("retry"), onclick: retry });
    error.append(message, button);
    card.append(error);
  };

  async function open(type, id) {
    if (!["movie", "tv", "person"].includes(type) || !/^\d+$/.test(id) || card.classList.contains(LOADING)) return;
    card.querySelector(".tmdb-navigation-error")?.remove();
    const before = { html: card.innerHTML, label: card.querySelector(".tmdb-panel")?.dataset.tmdbLabel || "" };
    card.classList.add(LOADING);
    card.ariaBusy = "true";
    try {
      const answer = ask(type, { id });
      const { html } = answer.data || (await answer.promise);
      if (signal.aborted) return;
      behind.push(before);
      showView(html, before);
    } catch (error) {
      console.warn("[tmdb] navigation failed:", error, { type, id });
      showError(() => open(type, id));
    } finally {
      card.classList.remove(LOADING);
      card.ariaBusy = null;
    }
  }

  const goBack = () => {
    const before = !card.classList.contains(LOADING) && behind.pop();
    if (before) showView(before.html);
  };

  const openTab = (tab) => {
    const index = Number(tab.dataset.tmdbTabIndex);
    const tabs = tab.closest(".tmdb-tabs");
    tabs.querySelectorAll(".tmdb-tab-btn").forEach((button, at) => {
      button.classList.toggle("tmdb-tab-btn--active", at === index);
      button.ariaSelected = String(at === index);
    });
    tabs.querySelectorAll(".tmdb-tab-panel").forEach((panel, at) => {
      panel.hidden = at !== index;
    });
  };

  const scroll = (button) => {
    const { box, strip: name, item, arrow, back } = STRIPS.find((strip) => button.hasAttribute(strip.arrow));
    const strip = button.closest(box).querySelector(name);
    const step = scrollStep(strip, item);
    strip.scrollBy({ left: button.getAttribute(arrow) === back ? -step : step, behavior: "smooth" });
  };

  const openFrom = ({ dataset }) => open(dataset.tmdbNav, dataset.tmdbId);

  // The first of these that was pressed counts: an arrow lies over the cards, and a picture inside one.
  const PRESSES = [
    ["[data-tmdb-tab-index]", openTab],
    ["[data-tmdb-service-picker]", openServices],
    ["[data-tmdb-modal-src]", openImage],
    ["[data-tmdb-cast-nav]:enabled, [data-tmdb-season-scroll]:enabled", scroll],
    ["[data-tmdb-season-tab]", (tab) => openSeason(tab.closest("[data-tmdb-seasons-rail]"), tab)],
    ["[data-tmdb-back]", goBack],
  ];

  card.addEventListener("click", (event) => {
    const { target } = event;
    for (const [selector, press] of PRESSES) {
      const pressed = target.closest(selector);
      if (!pressed) continue;
      event.preventDefault();
      return press(pressed);
    }
    const link = target.closest("[data-tmdb-nav]");
    // The second half of a double-click would land on the view that just opened.
    if (!link || event.detail > 1) return;
    const inner = target.closest("a");
    if (inner && inner !== link && link.contains(inner)) return;
    event.preventDefault();
    openFrom(link);
  }, { signal });

  const KEYS = [["[data-tmdb-back]", goBack], ["[data-tmdb-modal-src]", openImage], ["[data-tmdb-nav]", openFrom]];
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const [, press] = KEYS.find(([selector]) => event.target.matches(selector)) || [];
    if (!press) return;
    event.preventDefault();
    press(event.target);
  }, { signal });

  // An error doesn't bubble, so it's caught on the way down.
  card.addEventListener("error", ({ target }) => replacePicture(target), { capture: true, signal });

  startView();
}
