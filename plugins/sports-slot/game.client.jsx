/** @jsxImportSource degoog */
import { Mark, Status, Time, withKeys } from "./parts.client.jsx";

const REGULAR_SHOTS = 5;
// The stylesheet has the same two limits.
const PHONE_TILES = 3;
const TILES = 6;

const today = () => new Date().toDateString();

const Team = ({ side, team }) => (
  <div class={`sports-slot__scoreboard-team sports-slot__scoreboard-team--${side}`}>
    <Mark mark={team.mark} />
    <div class="sports-slot__scoreboard-team-name">{team.name}</div>
  </div>
);

function Shots({ side, team, total, shots }) {
  const classOf = ({ state, isLatest }, at) => [
    "",
    at >= REGULAR_SHOTS && "--sudden-death",
    at === REGULAR_SHOTS && "--sudden-death-start",
    `--${state}`,
    isLatest && "--latest",
  ].filter((name) => name !== false).map((name) => `sports-slot__penalty-shot${name}`).join(" ");
  return (
    <div class={`sports-slot__penalty-row sports-slot__penalty-row--${side}`}>
      <div class="sports-slot__penalty-team">
        <Mark mark={team.mark} />
        <div class="sports-slot__penalty-team-copy">
          <strong>{team.short}</strong>
          <span>{team.name}</span>
        </div>
      </div>
      <div class="sports-slot__penalty-shots">
        {shots.map((shot, at) => (
          <span key={shot.key} class={classOf(shot, at)} title={shot.text} aria-label={shot.text}><span class="sports-slot__penalty-shot-core" /></span>
        ))}
      </div>
      <div class="sports-slot__penalty-total">{total}</div>
    </div>
  );
}

function Penalties({ penalties: { isLive, status, summary, isSuddenDeath, home, away }, game }, { t }) {
  const title = t("plugin-sports-slot.label_penalty_shootout");
  return (
    <section class={`sports-slot__penalties${isLive ? " sports-slot__penalties--live" : ""}`} aria-label={title}>
      <div class="sports-slot__penalties-head">
        <div>
          <div class="sports-slot__penalties-kicker">{title}</div>
          <div class="sports-slot__penalties-status">{status}</div>
        </div>
        {summary && <div class="sports-slot__penalties-summary">{summary}</div>}
      </div>
      <Shots side="home" team={game.home} {...home} />
      <Shots side="away" team={game.away} {...away} />
      {isSuddenDeath && <div class="sports-slot__penalties-note">{t("plugin-sports-slot.label_sd_markers_appear_after_the_first_five_kicks")}</div>}
    </section>
  );
}

const Scorers = ({ side, names }) => (
  <div class={`sports-slot__scorers-col sports-slot__scorers-col--${side}`}>{names.map((name) => <div class="sports-slot__scorer-item">{name}</div>)}</div>
);

export function Scoreboard({ game, onRefresh }, { t }) {
  const { state, competition, day, status, home, away, label, penalties, goals, place } = game;
  // Providers send 0-0 for games that have not started; that is not a score.
  const scoreOf = (team) => (state === "scheduled" ? "—" : team.score);
  return (
    <section class={`sports-slot__scoreboard sports-slot__scoreboard--horizontal sports-slot__scoreboard--${state}`}>
      <div class="sports-slot__scoreboard-header">
        <span class="sports-slot__scoreboard-header-meta">
          {competition}
          {day && new Date(day).toDateString() === today() && <span class="sports-slot__today-label">{` • ${t("plugin-sports-slot.label_today")}`}</span>}
        </span>
        <span class={`sports-slot__scoreboard-header-status${state === "live" ? " sports-slot__scoreboard-header-status--live" : ""}`}><Status status={status} onRefresh={onRefresh} /></span>
      </div>
      <div class="sports-slot__scoreboard-body">
        <Team side="home" team={home} />
        <div class="sports-slot__scoreboard-score">
          <span class="sports-slot__score-val">{scoreOf(home)}</span>
          <span class="sports-slot__score-divider">-</span>
          <span class="sports-slot__score-val">{scoreOf(away)}</span>
        </div>
        <Team side="away" team={away} />
      </div>
      {label && <div class="sports-slot__scoreboard-sublabel">{label}</div>}
      {penalties && <Penalties penalties={penalties} game={game} />}
      {goals && (
        <div class="sports-slot__scorers-row">
          <Scorers side="home" names={goals.home} />
          <div class="sports-slot__scorers-icon">⚽</div>
          <Scorers side="away" names={goals.away} />
        </div>
      )}
      {place && <div class="sports-slot__scoreboard-meta">{place}</div>}
    </section>
  );
}

function Tile({ game, onOpen }) {
  const { id, isOpen, isScheduled, label, tone, status, home, away, score, meta } = game;
  const classes = [isScheduled && "--scheduled", id && "--selectable", isOpen && "--focus"].filter(Boolean).map((name) => ` sports-slot__mini-game${name}`).join("");
  const open = () => onOpen(id);
  const button = id && { role: "button", tabindex: "0", "aria-pressed": String(isOpen), onClick: open, onKeydown: withKeys(open) };
  return (
    <article class={`sports-slot__mini-game sports-slot__mini-game--card${classes}`} {...button}>
      <div class="sports-slot__mini-game-top">
        <span class="sports-slot__mini-game-label">{label}</span>
        <span class={`sports-slot__mini-game-status sports-slot__mini-game-status--${tone}`}><Status status={status} /></span>
      </div>
      <div class="sports-slot__mini-game-score">
        <span class="sports-slot__mini-game-matchup">
          <Mark mark={home.mark} />
          <span>{home.short}</span>
          <span class="sports-slot__mini-game-separator">vs</span>
          <Mark mark={away.mark} />
          <span>{away.short}</span>
        </span>
        {!isScheduled && <strong>{score}</strong>}
      </div>
      {meta && <div class="sports-slot__mini-game-meta">{meta}</div>}
    </article>
  );
}

/** The other games. Long schedules stay short until someone asks for the rest. */
export function Games({ games, onOpen }, { state, t }) {
  const isLong = games.length > PHONE_TILES;
  const isOpen = Boolean(state.isExpanded);
  return (
    <>
      <div class="sports-slot__mini-games sports-slot__mini-games--grid" data-sports-capped={isLong && !isOpen} data-sports-many={games.length > TILES}>
        {games.map((game) => <Tile game={game} onOpen={onOpen} />)}
      </div>
      {isLong && (
        <button type="button" class="sports-slot__games-more" aria-expanded={String(isOpen)} onClick={() => { state.isExpanded = !isOpen; }}>
          {t(`plugin-sports-slot.${isOpen ? "showLess" : "showMore"}`)}
        </button>
      )}
    </>
  );
}

export const Facts = ({ facts, of, label }) => (
  <section class={`sports-slot__${of}s`} aria-label={label}>
    {facts.map((fact) => (
      <div class={`sports-slot__${of}`}>
        <span class={`sports-slot__${of}-label`}>{fact.label}</span>
        <span class={`sports-slot__${of}-value`}>{fact.value}</span>
      </div>
    ))}
  </section>
);

/** The last games of both teams. */
export const Forms = ({ forms }, { t }) => (
  <section class="sports-slot__form-grid">
    {forms.map(({ team, games }) => (
      <article class="sports-slot__form-block">
        <h4 class="sports-slot__section-label">{`${team} ${t("plugin-sports-slot.recentForm")}`}</h4>
        <ul class="sports-slot__form-list">
          {games.map(({ result, opponent, score, competition }) => (
            <li class={`sports-slot__form-item sports-slot__form-item--${(result || "draw").toLowerCase()}`}>
              <span class="sports-slot__form-result">{result || "—"}</span>
              <span class="sports-slot__form-opponent">{opponent}</span>
              <span class="sports-slot__form-score">{score}</span>
              <span class="sports-slot__form-comp">{competition}</span>
            </li>
          ))}
        </ul>
      </article>
    ))}
  </section>
);

/** Earlier games of the same two teams. */
export const Meetings = ({ meetings }, { t }) => (
  <section class="sports-slot__h2h">
    <h4 class="sports-slot__section-label">{t("plugin-sports-slot.headToHead")}</h4>
    <ul class="sports-slot__h2h-list">
      {meetings.map(({ time, label, score, competition }) => (
        <li class="sports-slot__h2h-item">
          <span class="sports-slot__h2h-date">{time && <Time {...time} />}</span>
          <span class="sports-slot__h2h-matchup">{label}</span>
          <strong class="sports-slot__h2h-score">{score}</strong>
          {competition && <span class="sports-slot__h2h-comp">{competition}</span>}
        </li>
      ))}
    </ul>
  </section>
);
