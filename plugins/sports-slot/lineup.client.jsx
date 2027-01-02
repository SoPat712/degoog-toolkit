/** @jsxImportSource degoog */
import { pictureOf } from "./parts.client.jsx";

const MARKINGS = [
  ["six-yard", ["top", "bottom"]],
  ["penalty-arc", ["top", "bottom"]],
  ["corner-arc", ["tl", "tr", "bl", "br"]],
  ["goal", ["top", "bottom"]],
].flatMap(([name, places]) => places.map((place) => `sports-slot__pitch-${name} sports-slot__pitch-${name}--${place}`));

const classesOf = (name, marks) => [name, ...marks.map((mark) => `${name}--${mark}`)].join(" ");

function Player({ x, y, number, name, picture, color, marks, tooltip, label }, { state }) {
  const { isShown, onError } = pictureOf(picture, state);
  const onLoad = ({ currentTarget }) => currentTarget.parentElement.classList.add("sports-slot__pitch-player-avatar--ready");
  return (
    <div class={classesOf("sports-slot__pitch-player", marks)} style={`left:${x}%;top:${y}%`} title={tooltip} tabindex="0" role="img" aria-label={label}>
      <div key={picture || undefined} class="sports-slot__pitch-player-avatar" style={`background:${color}`}>
        {isShown ? <img class="sports-slot__pitch-player-image" alt="" loading="lazy" onLoad={onLoad} onError={onError} src={picture} />
          : <span class="sports-slot__pitch-player-initials">{number}</span>}
      </div>
      <span class="sports-slot__pitch-player-name">{name}</span>
    </div>
  );
}

const TeamBar = ({ side, team }) => (
  <div class={`sports-slot__pitch-team-bar sports-slot__pitch-team-bar--${side}`}>
    <span class="sports-slot__pitch-team-name">{team.name}</span>
    {team.formation && <span class="sports-slot__pitch-formation-pill">{team.formation}</span>}
  </div>
);

function BenchPlayer({ number, name, position, picture, marks }, { state }) {
  const { isShown, onError } = pictureOf(picture, state);
  const onLoad = ({ currentTarget }) => currentTarget.closest("li").classList.add("sports-slot__lineup-bench-item--ready");
  const fallback = <span class="sports-slot__lineup-bench-fallback">{number || "?"}</span>;
  return (
    <li key={picture ? `${picture} ${marks}` : undefined} class={classesOf("sports-slot__lineup-bench-item", marks)}>
      {picture ? (
        <span class="sports-slot__lineup-bench-avatar">
          {fallback}
          {isShown && <img class="sports-slot__lineup-bench-image" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onLoad={onLoad} onError={onError} src={picture} />}
        </span>
      ) : fallback}
      <span class="sports-slot__lineup-bench-num">{number}</span>
      <span class="sports-slot__lineup-bench-name">{name}</span>
      <span class="sports-slot__lineup-bench-pos">{position}</span>
    </li>
  );
}

function Pitch({ home, away, spots, benches }, { t }) {
  return (
    <section class="sports-slot__lineup">
      <div class="sports-slot__pitch-wrap">
        <div class="sports-slot__pitch" aria-label={t("plugin-sports-slot.label_match_lineup")} style={`--sports-slot-home-color:${home.color};--sports-slot-away-color:${away.color};--sports-slot-gk-color:#5b8a3a;`}>
          <TeamBar side="home" team={home} />
          <div class="sports-slot__pitch-surface" />
          <div class="sports-slot__pitch-center-circle" />
          <div class="sports-slot__pitch-halfway" />
          <div class="sports-slot__pitch-box sports-slot__pitch-box--top" />
          <div class="sports-slot__pitch-box sports-slot__pitch-box--bottom" />
          {MARKINGS.map((name) => <div class={name} />)}
          <div class="sports-slot__pitch-players">{spots.map((spot) => <Player {...spot} />)}</div>
          <TeamBar side="away" team={away} />
        </div>
      </div>
      <div class="sports-slot__lineup-bench-grid">
        {benches.map(({ name, players }) => (
          <div class="sports-slot__lineup-bench">
            <h5 class="sports-slot__lineup-bench-label">{`${name} · ${t("plugin-sports-slot.bench")}`}</h5>
            <ul class="sports-slot__lineup-bench-list">{players.map((player) => <BenchPlayer {...player} />)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const ListedPlayer = ({ number, fullName, position, picture }) => (
  <div class="sports-slot__lineup-player-item">
    {picture ? (
      <span class="sports-slot__lineup-player-avatar">
        <span class="sports-slot__lineup-player-avatar-fallback">{number || "?"}</span>
        <img class="sports-slot__lineup-player-avatar-image" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" src={picture} />
      </span>
    ) : <span class="sports-slot__lineup-player-avatar-fallback">{number || "?"}</span>}
    <span class="sports-slot__lineup-player-num">{number}</span>
    <span class="sports-slot__lineup-player-name">{fullName}</span>
    <span class="sports-slot__lineup-player-pos">{position}</span>
  </div>
);

const Players = ({ title, players }) => players.length > 0 && (
  <div class="sports-slot__lineup-section">
    <h5 class="sports-slot__lineup-section-title">{title}</h5>
    <div class="sports-slot__lineup-player-list">{players.map((player) => <ListedPlayer {...player} />)}</div>
  </div>
);

const Lists = ({ lists }, { t }) => (
  <div class="sports-slot__lineup-lists">
    {lists.map(({ name, color, starters, subs }) => (
      <div class="sports-slot__lineup-team-list" style={`--team-brand-color: ${color}`}>
        <h4 class="sports-slot__lineup-team-name">{name}</h4>
        <Players title={t("plugin-sports-slot.starters")} players={starters} />
        <Players title={t("plugin-sports-slot.label_bench_reserves")} players={subs} />
      </div>
    ))}
  </div>
);

/** A soccer team stands on the pitch; the other sports list their players. */
export const Lineup = ({ lineup }) => (lineup.lists ? <Lists lists={lineup.lists} /> : <Pitch {...lineup} />);
