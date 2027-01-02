/** @jsxImportSource degoog */
import { Mark } from "./parts.client.jsx";

const Side = ({ side, team }) => (
  <div class={`sports-slot__timeline-scorebar-team sports-slot__timeline-scorebar-team--${side}`}>
    <Mark mark={team.mark} />
    <span class="sports-slot__timeline-scorebar-abbr">{team.short}</span>
  </div>
);

function Score({ game: { state, home, away, penalties } }, { t }) {
  return (
    <div class="sports-slot__timeline-scorebar" aria-label={t("plugin-sports-slot.label_match_score")}>
      <Side side="home" team={home} />
      <div class="sports-slot__timeline-scorebar-center">
        {state === "scheduled" ? <span class="sports-slot__timeline-scorebar-vs">vs</span> : (
          <div class="sports-slot__timeline-scorebar-score">
            <span class="sports-slot__timeline-scorebar-val">{home.score ?? "—"}</span>
            <span class="sports-slot__timeline-scorebar-divider">-</span>
            <span class="sports-slot__timeline-scorebar-val">{away.score ?? "—"}</span>
          </div>
        )}
        {penalties && (
          <div class={`sports-slot__timeline-scorebar-penalties${penalties.isLive ? " sports-slot__timeline-scorebar-penalties--live" : ""}`}>
            <span class="sports-slot__timeline-scorebar-penalties-label">{t("plugin-sports-slot.penalties")}</span>
            <span class="sports-slot__timeline-scorebar-penalties-score">{penalties.score}</span>
          </div>
        )}
      </div>
      <Side side="away" team={away} />
    </div>
  );
}

function Event({ event }, { t }) {
  const { tone, minute, icon, score, title, team, text, assist, isSwap, detail } = event;
  return (
    <div class={`sports-slot__timeline-card sports-slot__timeline-card--${tone}`}>
      <div class="sports-slot__timeline-card-head">
        <span class="sports-slot__timeline-minute">{minute}</span>
        <span class="sports-slot__timeline-icon" aria-hidden="true">{icon}</span>
        {score && <span class="sports-slot__timeline-score-pill" title={score.title}>{score.text}</span>}
      </div>
      <div class="sports-slot__timeline-card-body">
        <div class="sports-slot__timeline-top">
          <strong>{title}</strong>
          {team && <span class="sports-slot__timeline-team">{team}</span>}
        </div>
        <span class="sports-slot__timeline-text">{text}</span>
        {assist && <span class="sports-slot__timeline-assist">{`↳ ${isSwap ? `${t("plugin-sports-slot.replaces")} ` : ""}${assist}`}</span>}
        {detail && <p class="sports-slot__timeline-detail">{detail}</p>}
      </div>
    </div>
  );
}

const Node = () => <span class="sports-slot__timeline-node" aria-hidden="true" />;
const Spacer = () => <span class="sports-slot__timeline-spacer" aria-hidden="true" />;

function Entry({ event }) {
  const { key, tone, place, color, isPeriod, text } = event;
  if (isPeriod) {
    return (
      <article key={key} class="sports-slot__timeline-event sports-slot__timeline-event--period">
        <div class="sports-slot__timeline-period-pill">{text}</div>
      </article>
    );
  }
  return (
    <article key={key} class={`sports-slot__timeline-event sports-slot__timeline-event--${place === "center" ? "neutral" : place} sports-slot__timeline-event--${tone}`} style={`--sports-timeline-color:${color}`}>
      {place === "right" && <><Spacer /><Node /></>}
      <Event event={event} />
      {place === "left" && <><Node /><Spacer /></>}
    </article>
  );
}

export const Timeline = ({ events, game }) => (
  <div class="sports-slot__timeline">
    {game && <Score game={game} />}
    <div class="sports-slot__timeline-body">
      <div class="sports-slot__timeline-events">
        <div class="sports-slot__timeline-spine" aria-hidden="true" />
        {events.map((event) => <Entry event={event} />)}
      </div>
    </div>
  </div>
);
