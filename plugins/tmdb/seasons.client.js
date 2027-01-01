const line = (text) => String(text || "").replace(/\s+/g, " ").trim();

/** "2010-07-15" in the words of the page's language. */
export function mediumDate(iso) {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(line(iso)) || [];
  if (!year) return "";
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  const options = { month: "short", day: "numeric", year: "numeric" };
  try {
    return date.toLocaleDateString(document.documentElement.lang.trim() || undefined, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
}

const escape = (text) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const DOT = '<span class="tmdb-season-facts__sep" aria-hidden="true">·</span>';

/** Writes the date, length and number of episodes of a season, in that order. */
function showFacts(el, { dateRange, runtimeTotal, episodeCount }, say) {
  const episodes = episodeCount > 0 ? `${episodeCount} ${say(episodeCount === 1 ? "episode" : "episodes")}` : "";
  const known = [line(dateRange), line(runtimeTotal), episodes].filter(Boolean);
  const facts = known.length ? known : ["—"];
  el.setAttribute("aria-label", facts.join(" · "));
  el.innerHTML = facts.map((fact) => `<span class="tmdb-season-facts__seg" dir="ltr">${escape(fact)}</span>`).join(DOT);
}

const note = (name, text) => `<div class="tmdb-episodes-${name}">${escape(text)}</div>`;

/** `load(pane, tv, season, factsEl)` fills the pane with the episodes of a season. */
export function episodeLoader({ ask, say }) {
  const wanted = new WeakMap();
  return async (pane, tv, season, factsEl) => {
    // The season tapped last owns the pane. A slower answer for an earlier one is kept, but never shown over it.
    wanted.set(pane, season);
    const show = ({ html, seasonFacts }) => {
      pane.innerHTML = html;
      if (factsEl && seasonFacts) showFacts(factsEl, seasonFacts, say);
    };
    const answer = ask("season", { tv, season });
    if (answer.data) return show(answer.data);

    pane.innerHTML = note("loading", say("loadingEpisodes"));
    try {
      const data = await answer.promise;
      if (wanted.get(pane) === season) show(data);
    } catch (error) {
      console.warn("[tmdb] season fetch failed:", error);
      if (wanted.get(pane) === season) pane.innerHTML = note("error", say("episodesError"));
    }
  };
}

const decoded = (text) => {
  try {
    return decodeURIComponent(text || "");
  } catch {
    return "";
  }
};

/** Opens the season of a tab: its facts and plot at once, its episodes when they arrive. */
export function seasonOpener({ say, loadEpisodes, warmSoon }) {
  return async (rail, tab) => {
    const find = (name) => rail.querySelector(`[data-tmdb-${name}]`);
    const tabs = [...rail.querySelectorAll("[data-tmdb-season-tab]")];
    const { tmdbSeasonTv: tv, tmdbSeasonNumber: season, tmdbSeasonEpisodeCount: count, tmdbSeasonAirDate: airDate, tmdbSeasonOverviewUri: plot } = tab.dataset;
    const factsEl = find("season-facts");
    const plotEl = find("season-overview");
    for (const other of tabs) {
      other.classList.toggle("is-active", other === tab);
      other.ariaSelected = String(other === tab);
    }
    showFacts(factsEl, { dateRange: mediumDate(airDate), episodeCount: parseInt(count, 10) || 0 }, say);
    plotEl.textContent = line(decoded(plot));
    plotEl.classList.toggle("tmdb-season-overview--empty", !plotEl.textContent);

    await loadEpisodes(find("episodes"), tv, season, factsEl);
    // The seasons beside the open one are the likely next taps.
    const at = tabs.indexOf(tab);
    warmSoon([tabs[at + 1], tabs[at + 2], tabs[at - 1]].filter(Boolean));
  };
}
