/** @jsxImportSource degoog */
import { pictureOf } from "./parts.client.jsx";

const hiddenIf = (isHidden) => (isHidden ? "visibility: hidden" : undefined);

function Name({ row: { team, short } }) {
  // Narrow cards switch to the short names ("Man Utd", "Bucks").
  if (!short) return <span>{team}</span>;
  return <><span class="sports-slot__table-wide">{team}</span><span class="sports-slot__table-short">{short}</span></>;
}

export function Table({ table: { isRanked, widths, narrowWidths, columns, rows } }, { state, t }) {
  const wide = ({ isWide }) => (isWide ? "sports-slot__table-wide" : undefined);
  return (
    <div class="sports-slot__table" style={`--sports-table-cols:${widths};--sports-table-cols-narrow:${narrowWidths}`}>
      <div class="sports-slot__table-row sports-slot__table-row--head">
        {isRanked && <span>#</span>}
        <span>{t("plugin-sports-slot.team")}</span>
        {columns.map((column) => (
          <span class={wide(column)}>{column.title ? <abbr class="sports-slot__abbr" title={column.title}>{column.label}</abbr> : column.label}</span>
        ))}
      </div>
      {rows.map((row) => {
        const { isShown, onError } = pictureOf(row.logo, state);
        return (
          <div class={`sports-slot__table-row${row.isHighlighted ? " sports-slot__table-row--highlight" : ""}`}>
            {isRanked && <span>{row.rank}</span>}
            <span class="sports-slot__table-team">
              <img alt="" style={hiddenIf(!isShown)} onError={onError} src={row.logo} />
              <Name row={row} />
            </span>
            {row.cells.map((text, at) => <span class={wide(columns[at])}>{text}</span>)}
          </div>
        );
      })}
    </div>
  );
}

/** The table of the providers with a key: place, team, played, difference and points. */
export function PlainTable({ rows }, { t }) {
  const heads = ["#", ...["team", "playedAbbr", "goalDiffAbbr", "pointsAbbr"].map((key) => t(`plugin-sports-slot.${key}`))];
  return (
    <div class="sports-slot__table">
      <div class="sports-slot__table-row sports-slot__table-row--head">{heads.map((text) => <span>{text}</span>)}</div>
      {rows.map(({ isHighlighted, cells }) => (
        <div class={`sports-slot__table-row${isHighlighted ? " sports-slot__table-row--highlight" : ""}`}>{cells.map((text) => <span>{text}</span>)}</div>
      ))}
    </div>
  );
}

const GROUP_COLUMNS = [["GP", "abbrGp"], ["W", "abbrW"], ["D", "abbrD"], ["L", "abbrL"], ["GF", "abbrGf"], ["GA", "abbrGa"], ["GD", "abbrGd"], ["Pts", "abbrPts"]];

export function Groups({ groups }, { state, t }) {
  return (
    <div class="sports-slot__group-grid sports-slot__group-grid--wide">
      {groups.map(({ title, rows }) => (
        <article class="sports-slot__group-card">
          <div class="sports-slot__group-card-head"><strong>{title}</strong></div>
          <div class="sports-slot__group-table-scroll">
            <div class="sports-slot__group-table sports-slot__group-table--soccer">
              <div class="sports-slot__group-row sports-slot__group-row--head sports-slot__group-row--soccer">
                <span>{t("plugin-sports-slot.team")}</span>
                {GROUP_COLUMNS.map(([text, key]) => <span><abbr class="sports-slot__abbr" title={t(`plugin-sports-slot.${key}`)}>{text}</abbr></span>)}
              </div>
              {rows.map(({ team, abbreviation, logo, isHighlighted, cells }) => {
                const { isShown, onError } = pictureOf(logo, state);
                return (
                  <div class={`sports-slot__group-row sports-slot__group-row--soccer${isHighlighted ? " sports-slot__group-row--highlight" : ""}`}>
                    <span class="sports-slot__group-team">
                      {logo && <img class="sports-slot__group-team-logo" alt="" style={hiddenIf(!isShown)} onError={onError} src={logo} />}
                      <span title={abbreviation}>{team}</span>
                    </span>
                    {cells.slice(0, -1).map((text) => <span>{text}</span>)}
                    <strong>{cells.at(-1)}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

const Bar = ({ side, share }) => <div class={`sports-slot__stat-bar sports-slot__stat-bar--${side}`} style={`width: ${share}%`} />;

export const Stats = ({ stats }) => (
  <section class="sports-slot__pane sports-slot__pane--stats">
    <div class="sports-slot__stats-list sports-slot__stats-list--wide sports-slot__stats-list--dense">
      {stats.map(({ key, label, home, away, homeShare, awayShare }) => (
        <div key={key} class="sports-slot__stat-row">
          <span class="sports-slot__stat-val sports-slot__stat-val--home">{home}</span>
          <div class="sports-slot__stat-bar-track">
            <Bar side="home" share={homeShare} />
            <Bar side="away" share={awayShare} />
          </div>
          <span class="sports-slot__stat-val sports-slot__stat-val--away">{away}</span>
          <span class="sports-slot__stat-label">{label}</span>
        </div>
      ))}
    </div>
  </section>
);

const BracketTeam = ({ name, score }) => <div class="sports-slot__bracket-team"><span>{name}</span><strong>{score}</strong></div>;

export function Bracket({ rounds }, { state, t }) {
  const open = state.round ?? rounds[0].id;
  return (
    <div class="sports-slot__bracket-container">
      <div class="sports-slot__sub-tabs-wrapper">
        <div class="sports-slot__sub-tabs">
          {rounds.map(({ id, label }) => (
            <button type="button" class={`sports-slot__sub-tab${id === open ? " sports-slot__sub-tab--active" : ""}`} onClick={() => { state.round = id; }}>{label}</button>
          ))}
        </div>
      </div>
      <div class="sports-slot__round-panels">
        {rounds.map(({ id, matches }) => (
          <div class="sports-slot__sub-tab-panel" hidden={id !== open}>
            <div class="sports-slot__bracket-matches-grid">
              {matches.map(({ state: stage, status, home, away, homeScore, awayScore }) => (
                <div class={`sports-slot__bracket-match sports-slot__bracket-match--${stage}`}>
                  <BracketTeam name={home} score={homeScore} />
                  <BracketTeam name={away} score={awayScore} />
                  <div class="sports-slot__bracket-match-status">{status}</div>
                </div>
              ))}
              {!matches.length && <div class="sports-slot__empty-stage">{t("plugin-sports-slot.label_no_matches_scheduled_yet")}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
