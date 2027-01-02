/** @jsxImportSource degoog */
import { loadMedia } from "./load-media.client.js";

const SKELETONS = { images: 7, videos: 4 };
const LIMITS = { images: 12, videos: 4 };
const MINIMUM = { images: 4, videos: 2 };
const WORDS = {
  images: { title: "images", all: "viewAllImages" },
  videos: { title: "videos", all: "viewAllVideos" },
};

const Icon = ({ path }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={path} /></svg>;
const PREV = "M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z";
const NEXT = "M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z";
const ARROW = "M12 4 10.6 5.4 16.2 11H4v2h12.2l-5.6 5.6L12 20l8-8z";

const Source = ({ item }) => (
  <span class="mstrips__source">
    {item.favicon && (
      <img class="mstrips__favicon" src={item.favicon} alt="" width="16" height="16" loading="lazy" decoding="async"
        onError={(event) => { event.target.hidden = true; }} />
    )}
    <span class="mstrips__source-name">{item.site}</span>
  </span>
);

const ImageItem = ({ item, onLoad, onError }) => (
  <li class="mstrips__item mstrips__item--image">
    <a class="mstrips__image" href={item.href} target="_blank" rel="noopener noreferrer" title={item.title || null}>
      <span class="mstrips__tile">
        <img src={item.thumb} alt={item.title} loading="lazy" decoding="async" onLoad={onLoad} onError={onError} />
      </span>
      <Source item={item} />
    </a>
  </li>
);

const VideoItem = ({ item, onLoad, onError }) => (
  <li class="mstrips__item mstrips__item--video">
    <a class="mstrips__card" href={item.href} target="_blank" rel="noopener noreferrer">
      <span class="mstrips__thumb">
        {item.thumb && <img src={item.thumb} alt="" loading="lazy" decoding="async" onLoad={onLoad} onError={onError} />}
        {item.duration && <span class="mstrips__duration">{item.duration}</span>}
      </span>
      <span class="mstrips__headline">{item.title}</span>
      <Source item={item} />
    </a>
  </li>
);

const Skeleton = () => (
  <li class="mstrips__item mstrips__item--skeleton" aria-hidden="true"><span class="mstrips__skeleton" /></li>
);

// Switches tabs in place when the theme has the tab; otherwise the link is followed.
const openTab = (kind) => (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const tab = document.querySelector(`.results-tab[data-type="${kind}"], .results-tab[data-type="tab:engine:${kind}"]`);
  if (!tab) return;
  event.preventDefault();
  tab.click();
  window.scrollTo({ top: 0 });
};

const trackOf = (el) => el.querySelector(".mstrips__track");

// The arrows show only while there is more to scroll.
function sync(el, state) {
  const track = trackOf(el);
  const position = Math.abs(track.scrollLeft);
  state.hasPrevious = position > 2;
  state.hasNext = track.scrollWidth - track.clientWidth - position > 2;
}

// Pages by whole items so the next one lines up with the start edge.
function pageWidth(track) {
  const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
  let width = 0;
  for (const item of track.querySelectorAll(".mstrips__item")) {
    const next = width + item.getBoundingClientRect().width + gap;
    if (next > track.clientWidth && width > 0) break;
    width = next;
  }
  return width > 0 ? width : track.clientWidth * 0.8;
}

function turnPage(track, direction) {
  const rtl = getComputedStyle(track).direction === "rtl";
  track.scrollBy({
    left: direction * (rtl ? -1 : 1) * pageWidth(track),
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

// Takes degoog's panel along with the last strip, so an empty frame never stays above the results.
function leave(el) {
  const strips = el.parentElement;
  el.remove();
  if (strips.childElementCount) return;
  (strips.closest(".results-slot-panel, .results-slot-panel-full-width") ?? strips).remove();
}

// A broken tile gives way to a spare; with none left and too few tiles the
// strip goes. A video keeps its card on the plain thumbnail background.
function replaceBroken(item, kind, { el, state }) {
  // Pictures of a strip that is gone can still fail.
  if (!el.isConnected) return;
  if (kind === "videos") {
    state.items = state.items.map((each) => (each === item ? { ...item, thumb: "" } : each));
    return;
  }
  const [spare, ...spares] = state.spares;
  const items = spare ? state.items.map((each) => (each === item ? spare : each)) : state.items.filter((each) => each !== item);
  if (items.length < MINIMUM.images) return leave(el);
  Object.assign(state, { items, spares });
  // Once the new row is drawn.
  queueMicrotask(() => sync(el, state));
}

/** One row of pictures or videos, grey until `mount` has found some. */
export default function Strip({ kind, url }, { el, state, t }) {
  const say = (key) => t(`plugin-media-strips.${key}`);
  const { items, hasPrevious, hasNext } = state;
  const Item = kind === "videos" ? VideoItem : ImageItem;
  return (
    <section class={`mstrips__strip mstrips__strip--${kind}`} aria-label={say(WORDS[kind].title)}>
      <div class="mstrips__head">
        <h2 class="mstrips__title">{say(WORDS[kind].title)}</h2>
        <a class="mstrips__all" href={url} aria-label={say(WORDS[kind].all)} onClick={openTab(kind)}>{say("viewAll")}<Icon path={ARROW} /></a>
      </div>
      <div class="mstrips__carousel">
        <button type="button" class="mstrips__nav mstrips__nav--prev" aria-label={say("previous")} hidden={!hasPrevious}
          onClick={() => turnPage(trackOf(el), -1)}><Icon path={PREV} /></button>
        <ul class="mstrips__track" role="list" aria-busy={items ? null : "true"}>
          {items
            ? items.map((item) => (
              <Item key={item.href} item={item} onLoad={() => sync(el, state)} onError={() => replaceBroken(item, kind, { el, state })} />
            ))
            : Array.from({ length: SKELETONS[kind] }, () => <Skeleton />)}
        </ul>
        <button type="button" class="mstrips__nav mstrips__nav--next" aria-label={say("next")} hidden={!hasNext}
          onClick={() => turnPage(trackOf(el), 1)}><Icon path={NEXT} /></button>
      </div>
    </section>
  );
}

export async function mount({ kind, query }, { el, state, signal }) {
  const found = await loadMedia(query, kind).catch(() => []);
  if (signal.aborted) return;
  if (found.length < MINIMUM[kind]) return leave(el);
  state.items = found.slice(0, LIMITS[kind]);
  state.spares = found.slice(LIMITS[kind]);

  const track = trackOf(el);
  let frame = 0;
  track.addEventListener("scroll", () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      sync(el, state);
    });
  }, { passive: true });
  const resizes = new ResizeObserver(() => sync(el, state));
  resizes.observe(track);
  return () => {
    resizes.disconnect();
    cancelAnimationFrame(frame);
  };
}
