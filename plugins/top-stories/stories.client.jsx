/** @jsxImportSource degoog */
import { loadNews, proxied } from "./load-news.client.js";
import { pickStories, relativeTime, splitLead } from "./pick-stories.client.js";

const HOUR_MS = 3_600_000;

const without = (pool, broken) => pool.map((story) => (broken.includes(story.url) ? { ...story, image: "", thumb: "" } : story));

const Thumb = ({ src, onError }) => (
  <span class="tstories__thumb"><img src={src} alt="" loading="lazy" decoding="async" onError={onError} /></span>
);

const StoryText = ({ story, now, locale }) => (
  <>
    <span class="tstories__source">
      {story.favicon && (
        <img class="tstories__favicon" src={story.favicon} alt="" width="16" height="16" loading="lazy" decoding="async"
          onError={(event) => { event.target.hidden = true; }} />
      )}
      <span class="tstories__publisher">{story.source}</span>
    </span>
    <span class="tstories__headline">{story.title}</span>
    <time class="tstories__time" datetime={new Date(story.published).toISOString().slice(0, story.dateOnly ? 10 : 24)}>
      {relativeTime(story, now, locale || undefined)}
    </time>
  </>
);

const More = ({ href, children }) => (
  <a class="tstories__more" href={href} onClick={openNewsTab}>
    {children}
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4 10.6 5.4 16.2 11H4v2h12.2l-5.6 5.6L12 20l8-8z" /></svg>
  </a>
);

// Switches tabs in place when the theme has a News tab; otherwise the link is followed.
function openNewsTab(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const tab = document.querySelector('.results-tab[data-type="news"], .results-tab[data-type="tab:engine:news"]');
  if (!tab) return;
  event.preventDefault();
  tab.click();
  window.scrollTo({ top: 0 });
}

/** Hidden until `mount` has found stories worth showing. */
export default function TopStories({ newsUrl, locale }, { state, t }) {
  const { pool, now, broken = [] } = state;
  const { lead, list } = splitLead(without(pool ?? [], broken));
  const link = (story) => ({ href: story.url, target: "_blank", rel: "noopener noreferrer" });
  // A broken picture leaves its story text-only. Without its picture the featured
  // story makes way for the next one that has one, so the lead never sits text-only.
  const drop = (story) => () => { state.broken = [...broken, story.url]; };
  return (
    <section class="tstories" data-slot-bare aria-label={t("plugin-top-stories.heading")} hidden={!pool}>
      <h2 class="tstories__title">{t("plugin-top-stories.heading")}</h2>
      <div class={lead ? "tstories__grid" : "tstories__grid tstories__grid--list"}>
        {lead && (
          <a key={lead.url} class="tstories__lead" {...link(lead)}>
            <Thumb src={lead.image} onError={drop(lead)} />
            <StoryText story={lead} now={now} locale={locale} />
          </a>
        )}
        <ul class="tstories__list" role="list">
          {list.map((story) => (
            <li key={story.url} class="tstories__item">
              <a class="tstories__story" {...link(story)}>
                <span class="tstories__text"><StoryText story={story} now={now} locale={locale} /></span>
                {story.thumb && <Thumb src={story.thumb} onError={drop(story)} />}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div class="tstories__foot"><More href={newsUrl}>{t("plugin-top-stories.more")}</More></div>
    </section>
  );
}

// Takes degoog's panel along, so no empty frame stays above the results.
const leave = (el) => (el.closest(".results-slot-panel, .results-slot-panel-full-width") ?? el).remove();

export async function mount({ query, hours, explicit, question }, { el, state, signal }) {
  const news = await loadNews(query).catch(() => null);
  if (signal.aborted) return;
  const now = Date.now();
  const picked = news && pickStories(news.results, {
    query, explicit, question, windowMs: hours * HOUR_MS, engines: news.engines, proxied, now,
  });
  if (picked) Object.assign(state, { pool: picked.pool, now });
  else leave(el);
}
