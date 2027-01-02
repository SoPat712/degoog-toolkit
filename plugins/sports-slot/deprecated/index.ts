import {
  ROSTER_FOLDED,
  ROSTER_SHORT_ROWS,
  eventsOf,
  placed,
  scoreboardStatus,
  shootoutStatus,
  shortKind,
  shotsOf,
  sidesOf,
  spotOf,
  statOf,
  statusOf,
  tableOf,
} from "../card.ts";
import {
  normalizeEspnEvent,
  normalizeEspnScoreValue,
  normalizeEspnStandings,
  pickEspnAutoFocusGame,
} from "../espn.ts";
import {
  applyLineupSubstitutions,
  assignPlayersToFormationRows,
  getFormationRows,
  getFormationRowY,
  layoutPitchPlayers,
  namesMatch,
  resolveEffectiveFormation,
} from "../lineups.ts";
import { getFallbackAbbreviation, getLogoUrlForTeam } from "../logos.ts";
import { toStatusTone } from "../models.ts";
import { asksForSports, parseQuery, parseRosterQuery, readQuery } from "../searches.ts";
import { configureSharedSettings, debugMode, PLUGIN_VERSION, sharedSettingsSchema, useEspnApi } from "../settings.ts";
import { findSports, load, routesFor } from "../sports.ts";
import {
  extractPenaltyShootout,
  parseCommentaryAthleteTeam,
  parseCommentaryEventTeam,
  parseShootoutScoreText,
  parseSoccerCommentaryTimeline,
  resolveTimelineTeamSide,
} from "../timeline.ts";
import { LOCAL_TIME_FORMATTERS, formatMaybeTimestamp, formatShortDate } from "../times.ts";
import { currentLocale, phrase, t, ui } from "../words.ts";

const PLUGIN_NAME = "Sports";

const PLUGIN_DESCRIPTION =
  "Shows live sports scores, schedules, and standings for soccer, NFL, NBA, and MLB above search results.";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderLocalTime(dateLike, style, fallbackText = "") {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime()) || !LOCAL_TIME_FORMATTERS[style]) {
    return escapeHtml(fallbackText);
  }
  const text = fallbackText || LOCAL_TIME_FORMATTERS[style](date);
  return `<time class="sports-slot__local-time" datetime="${escapeHtml(
    date.toISOString(),
  )}" data-sports-time="${style}">${escapeHtml(text)}</time>`;
}

const renderStatus = ({ text, at, style }) => (at ? renderLocalTime(at, style, text) : escapeHtml(text));

function renderProviderErrorNotice({ message }) {
  return `
    <div class="sports-slot sports-slot--notice" data-theme-panel-title="${escapeHtml(
      t("sportsResults"),
    )}" data-sports-debug="true">
      <p class="sports-slot__notice">${escapeHtml(t("providerFailed"))}${
        message ? ` (${escapeHtml(message)})` : ""
      }</p>
    </div>
  `;
}

function renderTeamMark(brand, teamName, fallbackAbbreviation) {
  const abbreviation =
    brand?.abbreviation ||
    fallbackAbbreviation ||
    getFallbackAbbreviation(teamName);
  const colorStyle = brand?.color
    ? ` style="--team-color:${escapeHtml(brand.color)}"`
    : "";
  const imageHtml = brand?.logoUrl
    ? `<img class="sports-slot__team-mark-image" src="${escapeHtml(
        brand.logoUrl,
      )}" alt="" loading="lazy" decoding="async" width="56" height="56" referrerpolicy="no-referrer" />`
    : "";

  const failedClass = imageHtml ? "" : " sports-slot__team-mark--logo-failed";

  return `
    <span class="sports-slot__team-mark${failedClass}"${colorStyle}>
      ${imageHtml}
      <span class="sports-slot__team-mark-fallback">${escapeHtml(
        abbreviation,
      )}</span>
    </span>
  `;
}

function renderLiveIndicator(text, { clock = false, game = null, refreshable = false } = {}) {
  const liveClockAttr =
    clock && game?.liveClockSeconds != null
      ? `data-live-status data-live-prefix="${escapeHtml(
          game.liveStatusPrefix || "",
        )}" data-live-seconds="${escapeHtml(
          game.liveClockSeconds,
        )}" data-live-direction="down"`
      : "";

  const liveStatusInner = `
      <span class="sports-slot__live-status-text">${escapeHtml(ui(text))}</span>
      <span class="sports-slot__live-track" aria-hidden="true">
        <span class="sports-slot__live-bar"></span>
      </span>`;

  if (!refreshable) {
    return `<span class="sports-slot__live-status"${
      liveClockAttr ? ` ${liveClockAttr}` : ""
    }>${liveStatusInner}</span>`;
  }

  return `
    <span class="sports-slot__live-control" data-sports-refresh-control>
      <span class="sports-slot__live-refresh-spinner" aria-hidden="true"></span>
      <span class="sports-slot__live-status sports-slot__live-status--refresh"${
        liveClockAttr ? ` ${liveClockAttr}` : ""
      } data-sports-refresh-trigger role="button" tabindex="0" aria-label="${escapeHtml(
        t("refresh"),
      )}">${liveStatusInner}</span>
    </span>`;
}

function renderLiveBadge(label, game = null, refreshable = false) {
  return `
    <span class="sports-slot__badge sports-slot__badge--live">
      ${renderLiveIndicator(label, { clock: true, game, refreshable })}
    </span>
  `;
}

function renderFooter({ source, url, link, text, note }) {
  if (note) return `<div class="sports-slot__footer-note">${escapeHtml(note)}</div>`;
  if (link) {
    return `<a class="glance-link sports-slot__link" href="${escapeHtml(link)}" target="_blank" rel="noreferrer">${escapeHtml(text)}</a>`;
  }
  // The version is a troubleshooting detail, so only debug mode shows it.
  const debugSuffix = debugMode
    ? ` <span class="sports-slot__footer-debug">• v${escapeHtml(PLUGIN_VERSION)} debug</span>`
    : "";

  return `
    <div class="sports-slot__footer-meta">
      <a class="glance-link sports-slot__link" href="${escapeHtml(
        url,
      )}" target="_blank" rel="noreferrer">Data by ${escapeHtml(source)}</a>${debugSuffix}
    </div>
  `;
}

function renderFocusStatRow(stat) {
  const { key, label, home, away, homeShare, awayShare } = statOf(stat);
  return `
    <div class="sports-slot__stat-row" data-stat-key="${escapeHtml(key)}">
      <span class="sports-slot__stat-val sports-slot__stat-val--home">${escapeHtml(home)}</span>
      <div class="sports-slot__stat-bar-track">
        <div
          class="sports-slot__stat-bar sports-slot__stat-bar--home"
          style="width: ${homeShare}%"
          data-stat-home-pct="${homeShare}"
        ></div>
        <div
          class="sports-slot__stat-bar sports-slot__stat-bar--away"
          style="width: ${awayShare}%"
          data-stat-away-pct="${awayShare}"
        ></div>
      </div>
      <span class="sports-slot__stat-val sports-slot__stat-val--away">${escapeHtml(away)}</span>
      <span class="sports-slot__stat-label">${escapeHtml(label)}</span>
    </div>
  `;
}

function renderToolbar(model) {
  const badgeHtml = model.badge
    ? model.badgeTone === "live"
      ? renderLiveBadge(model.badge, model.focusGame, model.refreshable)
      : `<span class="sports-slot__badge sports-slot__badge--${escapeHtml(
          model.badgeTone || "scheduled",
        )}">${escapeHtml(ui(model.badge))}</span>`
    : "";

  return `
    <header class="sports-slot__toolbar" data-compact-more>
      <div class="sports-slot__toolbar-copy">
        ${model.brand ? renderTeamMark(model.brand, model.title) : ""}
        ${
          model.eyebrow
            ? `<span class="sports-slot__kicker">${escapeHtml(ui(model.eyebrow))}</span>`
            : ""
        }
        ${
          model.title
            ? `<span class="sports-slot__headline">${escapeHtml(model.title)}</span>`
            : ""
        }
        ${
          model.subtitle
            ? `<span class="sports-slot__meta">${escapeHtml(model.subtitle)}</span>`
            : ""
        }
      </div>
      <div class="sports-slot__toolbar-actions">
        ${badgeHtml}
      </div>
    </header>
  `;
}

function renderSlotRootAttrs(model, short = "") {
  const awayColor = model.focusGame?.awayBrand?.color || "var(--primary)";
  const homeColor = model.focusGame?.homeBrand?.color || "var(--primary)";
  const styleAttr = ` style="--sports-away-color:${escapeHtml(
    awayColor,
  )};--sports-home-color:${escapeHtml(homeColor)};"`;

  const compactLabel =
    model.compactLabel || t(short.includes("sports-short__game") ? "compactMore" : "compactTable");

  return `
      class="sports-slot sports-slot--${escapeHtml(model.sport)} sports-slot--full-width"
      data-theme-panel-title="${escapeHtml(t("sportsResults"))}"
      ${short ? `data-compact-label="${escapeHtml(compactLabel)}"` : ""}
      data-sports-query="${escapeHtml(model.query || "")}"
      data-sports-lang="${escapeHtml(currentLocale())}"
      data-sports-provider="${escapeHtml(model.provider || "")}"
      data-sports-sport="${escapeHtml(model.sport || "")}"
      data-sports-version="${escapeHtml(PLUGIN_VERSION)}"
      data-refresh-ms="${escapeHtml(model.refreshMinIntervalMs || "")}"
      data-refresh-after-ms="${model.refreshAfterMs || ""}"
      data-sports-default-event-id="${escapeHtml(model.defaultFocusGameId || model.focusGame?.id || "")}"
      data-sports-focus-event-id="${escapeHtml(model.focusGame?.id || "")}"
      ${model.refreshable ? 'data-refreshable="true"' : ""}
      ${model.focusGame?.state === "live" ? 'data-sports-live="true"' : ""}
      ${debugMode ? 'data-sports-debug="true"' : ""}
      ${styleAttr}
  `;
}

function renderFocusScoreboard(
  game,
  sport,
  scorersHtml = "",
  { refreshable = false } = {},
) {
  if (!game) return "";

  // Providers send 0-0 for games that have not started; that is not a score.
  const scoreText = (score) => escapeHtml(game.state === "scheduled" ? "—" : score);

  const statusText = scoreboardStatus(game, sport);

  // Server-timezone guess; script.js re-checks "today" in the viewer's zone.
  const isToday =
    game.sortDate &&
    new Date(game.sortDate).toDateString() === new Date().toDateString();
  const todayHtml = game.sortDate
    ? `<span class="sports-slot__today-label" data-sports-today="${escapeHtml(
        new Date(game.sortDate).toISOString(),
      )}"${isToday ? "" : " hidden"}> • ${escapeHtml(t("label_today"))}</span>`
    : "";
  const metaLeftHtml = `${escapeHtml(game.competitionLabel || "")}${todayHtml}`;
  const metaRight = ui(formatMaybeTimestamp(statusText));
  const statusHtml =
    game.state === "live"
      ? renderLiveIndicator(metaRight, { clock: true, game, refreshable })
      : renderStatus(statusOf(statusText, game));

  const subLabelHtml = game.subLabel
    ? `<div class="sports-slot__scoreboard-sublabel">${escapeHtml(game.subLabel)}</div>`
    : "";
  const venueHtml = game.meta
    ? `<div class="sports-slot__scoreboard-meta">${escapeHtml(game.meta)}</div>`
    : "";
  const penaltyHtml = sport === "soccer" ? renderPenaltyShootout(game.penaltyShootout, game) : "";

  return `
    <section class="sports-slot__scoreboard sports-slot__scoreboard--horizontal sports-slot__scoreboard--${escapeHtml(
      game.state,
    )}">
      <div class="sports-slot__scoreboard-header">
        <span class="sports-slot__scoreboard-header-meta">${metaLeftHtml}</span>
        <span class="sports-slot__scoreboard-header-status${
          game.state === "live" ? " sports-slot__scoreboard-header-status--live" : ""
        }">${statusHtml}</span>
      </div>
      <div class="sports-slot__scoreboard-body">
        <div class="sports-slot__scoreboard-team sports-slot__scoreboard-team--home">
          ${renderTeamMark(game.homeBrand, game.homeTeam, game.homeAbbr)}
          <div class="sports-slot__scoreboard-team-name">${escapeHtml(game.homeTeam)}</div>
        </div>
        <div class="sports-slot__scoreboard-score">
          <span class="sports-slot__score-val">${scoreText(game.homeScore)}</span>
          <span class="sports-slot__score-divider">-</span>
          <span class="sports-slot__score-val">${scoreText(game.awayScore)}</span>
        </div>
        <div class="sports-slot__scoreboard-team sports-slot__scoreboard-team--away">
          ${renderTeamMark(game.awayBrand, game.awayTeam, game.awayAbbr)}
          <div class="sports-slot__scoreboard-team-name">${escapeHtml(game.awayTeam)}</div>
        </div>
      </div>
      ${subLabelHtml}
      ${penaltyHtml}
      ${scorersHtml}
      ${venueHtml}
    </section>
  `;
}

// The short version for themes with a compact phone layout: the game that
// matters, or the top of the table when the search asks for standings. Hidden
// here; the theme shows it and folds the rest of the card behind one row.
function renderShort(model) {
  const { table, game } = shortKind(model);
  if (!table && !game) return "";

  const team = (brand, name, abbr, score) => `
    <div class="sports-short__team">
      ${renderTeamMark(brand, name, abbr)}
      <span>${escapeHtml(name)}</span>
      ${game.state === "scheduled" ? "" : `<strong>${escapeHtml(score)}</strong>`}
    </div>`;
  const status = game
    ? game.state === "live"
      ? renderLiveIndicator(ui(formatMaybeTimestamp(game.status || "")), {
          clock: true,
          game,
          refreshable: model.refreshable,
        })
      : renderStatus(statusOf(game.status || "", game))
    : "";
  const body = table
    ? renderStandingsTableRows(table.rows.slice(0, 3), model.sport)
    : `<div class="sports-short__game">
        <div class="sports-short__teams">
          ${team(game.homeBrand, game.homeTeam, game.homeAbbr, game.homeScore)}
          ${team(game.awayBrand, game.awayTeam, game.awayAbbr, game.awayScore)}
        </div>
        <div class="sports-short__status">${status}</div>
      </div>`;
  const note = table ? table.title : model.subtitle || game.competitionLabel;

  return `
    <div class="sports-short" data-compact-only hidden>
      <div class="sports-short__head">
        <strong>${escapeHtml(model.title || t("sportsResults"))}</strong>
        ${note ? `<span>${escapeHtml(note)}</span>` : ""}
      </div>
      ${body}
    </div>
  `;
}

function renderMiniGameCard(game, options = {}) {
  const { focusGameId = "", selectable = false } = options;
  const isFocus =
    focusGameId && game.id && String(game.id) === String(focusGameId);
  const selectableClass =
    selectable && game.id ? " sports-slot__mini-game--selectable" : "";
  const focusClass = isFocus ? " sports-slot__mini-game--focus" : "";
  const browseAttrs =
    selectable && game.id
      ? ` data-sports-match-id="${escapeHtml(String(game.id))}" role="button" tabindex="0" aria-pressed="${isFocus ? "true" : "false"}"`
      : "";

  let statusText = game.status;
  let statusHtml = "";
  if (game.state === "scheduled") {
    const date = new Date(game.sortDate || game.date || game.datetime);
    if (!Number.isNaN(date.getTime())) {
      statusText = formatShortDate(date);
      statusHtml = renderLocalTime(date, "short", statusText);
    } else {
      statusText = String(game.status).split(/ • |, /)[0];
    }
  }

  const scoreHtml =
    game.state === "scheduled"
      ? ""
      : `<strong>${escapeHtml(formatMaybeTimestamp(game.score))}</strong>`;

  return `
    <article class="sports-slot__mini-game sports-slot__mini-game--card${
      game.state === "scheduled" ? " sports-slot__mini-game--scheduled" : ""
    }${selectableClass}${focusClass}"${browseAttrs}>
      <div class="sports-slot__mini-game-top">
        <span class="sports-slot__mini-game-label">${escapeHtml(ui(game.label || "Game"))}</span>
        <span class="sports-slot__mini-game-status sports-slot__mini-game-status--${escapeHtml(
          toStatusTone(game.state),
        )}">${statusHtml || renderStatus(statusOf(statusText, game))}</span>
      </div>
      <div class="sports-slot__mini-game-score">
        <span class="sports-slot__mini-game-matchup">
          ${renderTeamMark(game.homeBrand, game.homeTeam, game.homeAbbr)}
          <span>${escapeHtml(game.homeAbbr || game.homeTeam)}</span>
          <span class="sports-slot__mini-game-separator">vs</span>
          ${renderTeamMark(game.awayBrand, game.awayTeam, game.awayAbbr)}
          <span>${escapeHtml(game.awayAbbr || game.awayTeam)}</span>
        </span>
        ${scoreHtml}
      </div>
      ${
        game.meta
          ? `<div class="sports-slot__mini-game-meta">${escapeHtml(game.meta)}</div>`
          : ""
      }
    </article>
  `;
}

// Long team schedules stay scannable: phones show three tiles and wider
// cards six, with a pill to reveal the rest (the caps live in style.css).
const MINI_GAMES_PHONE_LIMIT = 3;
const MINI_GAMES_DESKTOP_LIMIT = 6;

function renderMiniGamesGrid(gamesHtml, count) {
  if (count <= MINI_GAMES_PHONE_LIMIT) {
    return `<div class="sports-slot__mini-games sports-slot__mini-games--grid">${gamesHtml}</div>`;
  }
  const manyAttr = count > MINI_GAMES_DESKTOP_LIMIT ? " data-sports-many" : "";
  return `
    <div class="sports-slot__mini-games sports-slot__mini-games--grid" data-sports-capped${manyAttr}>${gamesHtml}</div>
    <button type="button" class="sports-slot__games-more" data-sports-games-more aria-expanded="false" data-more="${escapeHtml(
      t("showMore"),
    )}" data-less="${escapeHtml(t("showLess"))}">${escapeHtml(t("showMore"))}</button>
  `;
}

function renderGamesSectionHead(title, model) {
  const showLatest =
    model.defaultFocusGameId &&
    model.focusGame?.id &&
    String(model.focusGame.id) !== String(model.defaultFocusGameId);

  return `
    <div class="sports-slot__games-head">
      <h4 class="sports-slot__section-label">${escapeHtml(ui(title))}</h4>
      ${
        showLatest
          ? `<button type="button" class="sports-slot__latest-btn" data-sports-latest>${escapeHtml(t("label_latest"))}</button>`
          : ""
      }
    </div>
  `;
}

function renderStandingsTableRows(rows, sport) {
  const table = tableOf(rows, sport);
  const cell = ({ isWide }, content) => `<span${isWide ? ' class="sports-slot__table-wide"' : ""}>${content}</span>`;
  // Narrow cards switch to ESPN's short names ("Man Utd", "Bucks").
  const teamName = ({ team, short }) =>
    short
      ? `<span class="sports-slot__table-wide">${escapeHtml(team)}</span><span class="sports-slot__table-short">${escapeHtml(short)}</span>`
      : `<span>${escapeHtml(team)}</span>`;
  const head = table.columns.map((column) => cell(column, column.title ? renderAbbr(column.label, column.title) : escapeHtml(column.label)));
  return `
    <div class="sports-slot__table" style="--sports-table-cols:${table.widths};--sports-table-cols-narrow:${table.narrowWidths}">
      <div class="sports-slot__table-row sports-slot__table-row--head">
        ${table.isRanked ? "<span>#</span>" : ""}
        <span>${escapeHtml(t("team"))}</span>
        ${head.join("")}
      </div>
      ${table.rows
        .map(
          (row) => `
        <div class="sports-slot__table-row${row.isHighlighted ? " sports-slot__table-row--highlight" : ""}">
          ${table.isRanked ? `<span>${escapeHtml(row.rank)}</span>` : ""}
          <span class="sports-slot__table-team">
            <img src="${escapeHtml(row.logo)}" alt="" />
            ${teamName(row)}
          </span>
          ${row.cells.map((text, at) => cell(table.columns[at], escapeHtml(text))).join("")}
        </div>`,
        )
        .join("")}
    </div>
  `;
}

function renderAbbr(shortLabel, titleText) {
  return `<abbr class="sports-slot__abbr" title="${escapeHtml(ui(titleText))}">${escapeHtml(shortLabel)}</abbr>`;
}

function renderSoccerGroupTableHead() {
  return `
    <div class="sports-slot__group-row sports-slot__group-row--head sports-slot__group-row--soccer">
      <span>${t("team")}</span>
      <span>${renderAbbr("GP", t("abbrGp"))}</span>
      <span>${renderAbbr("W", t("abbrW"))}</span>
      <span>${renderAbbr("D", t("abbrD"))}</span>
      <span>${renderAbbr("L", t("abbrL"))}</span>
      <span>${renderAbbr("GF", t("abbrGf"))}</span>
      <span>${renderAbbr("GA", t("abbrGa"))}</span>
      <span>${renderAbbr("GD", t("abbrGd"))}</span>
      <span>${renderAbbr("Pts", t("abbrPts"))}</span>
    </div>
  `;
}

function renderSoccerGroupTableRow(row) {
  return `
    <div class="sports-slot__group-row sports-slot__group-row--soccer ${
      row.highlight ? "sports-slot__group-row--highlight" : ""
    }">
      <span class="sports-slot__group-team">
        ${
          row.logoUrl
            ? `<img class="sports-slot__group-team-logo" src="${escapeHtml(row.logoUrl)}" alt="" />`
            : ""
        }
        <span title="${escapeHtml(row.abbreviation || "")}">${escapeHtml(row.team)}</span>
      </span>
      <span>${escapeHtml(row.played || "—")}</span>
      <span>${escapeHtml(row.wins || "—")}</span>
      <span>${escapeHtml(row.ties || "—")}</span>
      <span>${escapeHtml(row.losses || "—")}</span>
      <span>${escapeHtml(row.pointsFor || "—")}</span>
      <span>${escapeHtml(row.pointsAgainst || "—")}</span>
      <span>${escapeHtml(row.goalDiff || "—")}</span>
      <strong>${escapeHtml(row.points || "—")}</strong>
    </div>
  `;
}

function renderSoccerGroupCard(group) {
  return `
    <article class="sports-slot__group-card">
      <div class="sports-slot__group-card-head">
        <strong>${escapeHtml(group.title)}</strong>
      </div>
      <div class="sports-slot__group-table-scroll">
        <div class="sports-slot__group-table sports-slot__group-table--soccer">
          ${renderSoccerGroupTableHead()}
          ${(group.rows ?? []).map((row) => renderSoccerGroupTableRow(row)).join("")}
        </div>
      </div>
    </article>
  `;
}

function renderMatchFactsStrip(facts) {
  if (!facts?.length) return "";
  return `
    <section class="sports-slot__match-facts" aria-label="${t("matchInfo")}">
      ${facts
        .map(
          (fact) => `
            <div class="sports-slot__match-fact">
              <span class="sports-slot__match-fact-label">${escapeHtml(ui(fact.label))}</span>
              <span class="sports-slot__match-fact-value">${escapeHtml(fact.value)}</span>
            </div>
          `,
        )
        .join("")}
    </section>
  `;
}

function renderPenaltyShootout(shootout, game) {
  if (!shootout) return "";

  const suddenDeathActive = Math.max(shootout.homeShots.length, shootout.awayShots.length) > 5;
  return `
    <section class="sports-slot__penalties${
      shootout.active ? " sports-slot__penalties--live" : ""
    }" aria-label="${escapeHtml(t("label_penalty_shootout"))}">
      <div class="sports-slot__penalties-head">
        <div>
          <div class="sports-slot__penalties-kicker">${escapeHtml(t("label_penalty_shootout"))}</div>
          <div class="sports-slot__penalties-status">${escapeHtml(shootoutStatus(shootout))}</div>
        </div>
        ${
          shootout.summaryText
            ? `<div class="sports-slot__penalties-summary">${escapeHtml(shootout.summaryText)}</div>`
            : ""
        }
      </div>
      ${renderPenaltyShootoutRow("home", shootout, game)}
      ${renderPenaltyShootoutRow("away", shootout, game)}
      ${
        suddenDeathActive
          ? `<div class="sports-slot__penalties-note">${escapeHtml(t("label_sd_markers_appear_after_the_first_five_kicks"))}</div>`
          : ""
      }
    </section>
  `;
}

function renderPenaltyShootoutRow(side, shootout, game) {
  const total = side === "home" ? shootout.homeTotal : shootout.awayTotal;
  const teamName = side === "home" ? game.homeTeam : game.awayTeam;
  const teamAbbr = side === "home" ? game.homeAbbr : game.awayAbbr;
  const brand = side === "home" ? game.homeBrand : game.awayBrand;
  const shotCells = shotsOf(shootout, side).map(({ key, text, state, isLatest }, at) => {
    const late = at >= 5 ? ` sports-slot__penalty-shot--sudden-death${at === 5 ? " sports-slot__penalty-shot--sudden-death-start" : ""}` : "";
    const latest = isLatest ? " sports-slot__penalty-shot--latest" : "";
    return `<span class="sports-slot__penalty-shot${late} sports-slot__penalty-shot--${state}${latest}" data-penalty-shot-key="${escapeHtml(key)}" title="${escapeHtml(text)}" aria-label="${escapeHtml(text)}">
      <span class="sports-slot__penalty-shot-core"></span>
    </span>`;
  }).join("");

  return `
    <div class="sports-slot__penalty-row sports-slot__penalty-row--${side}">
      <div class="sports-slot__penalty-team">
        ${renderTeamMark(brand, teamName, teamAbbr)}
        <div class="sports-slot__penalty-team-copy">
          <strong>${escapeHtml(teamAbbr || teamName)}</strong>
          <span>${escapeHtml(teamName)}</span>
        </div>
      </div>
      <div class="sports-slot__penalty-shots">${shotCells}</div>
      <div class="sports-slot__penalty-total">${escapeHtml(total)}</div>
    </div>
  `;
}

function renderTimelineScoreBar(focusGame, _sport = "soccer") {
  if (!focusGame) return "";

  const awayScore = escapeHtml(focusGame.awayScore ?? "—");
  const homeScore = escapeHtml(focusGame.homeScore ?? "—");
  const showScores = focusGame.state !== "scheduled";
  const penaltySummaryHtml = focusGame.penaltyShootout
    ? `<div class="sports-slot__timeline-scorebar-penalties${
        focusGame.penaltyShootout.active ? " sports-slot__timeline-scorebar-penalties--live" : ""
      }">
        <span class="sports-slot__timeline-scorebar-penalties-label">${escapeHtml(t("penalties"))}</span>
        <span class="sports-slot__timeline-scorebar-penalties-score">${escapeHtml(
          `${focusGame.penaltyShootout.homeTotal}-${focusGame.penaltyShootout.awayTotal}`,
        )}</span>
      </div>`
    : "";

  return `
    <div class="sports-slot__timeline-scorebar" aria-label="${escapeHtml(t("label_match_score"))}">
      <div class="sports-slot__timeline-scorebar-team sports-slot__timeline-scorebar-team--home">
        ${renderTeamMark(focusGame.homeBrand, focusGame.homeTeam, focusGame.homeAbbr)}
        <span class="sports-slot__timeline-scorebar-abbr">${escapeHtml(
          focusGame.homeAbbr || focusGame.homeTeam,
        )}</span>
      </div>
      <div class="sports-slot__timeline-scorebar-center">
        ${
          showScores
            ? `<div class="sports-slot__timeline-scorebar-score">
                <span class="sports-slot__timeline-scorebar-val">${homeScore}</span>
                <span class="sports-slot__timeline-scorebar-divider">-</span>
                <span class="sports-slot__timeline-scorebar-val">${awayScore}</span>
              </div>`
            : `<span class="sports-slot__timeline-scorebar-vs">vs</span>`
        }
        ${penaltySummaryHtml}
      </div>
      <div class="sports-slot__timeline-scorebar-team sports-slot__timeline-scorebar-team--away">
        ${renderTeamMark(focusGame.awayBrand, focusGame.awayTeam, focusGame.awayAbbr)}
        <span class="sports-slot__timeline-scorebar-abbr">${escapeHtml(
          focusGame.awayAbbr || focusGame.awayTeam,
        )}</span>
      </div>
    </div>
  `;
}

function renderTimelineEventCard(event) {
  const assistHtml = event.assist
    ? `<span class="sports-slot__timeline-assist">${event.isSwap ? `↳ ${escapeHtml(t("replaces"))} ` : "↳ "}${escapeHtml(event.assist)}</span>`
    : "";
  const scoreHtml = event.score
    ? `<span class="sports-slot__timeline-score-pill" title="${escapeHtml(event.score.title)}">${escapeHtml(event.score.text)}</span>`
    : "";

  return `
    <div class="sports-slot__timeline-card sports-slot__timeline-card--${event.tone}">
      <div class="sports-slot__timeline-card-head">
        <span class="sports-slot__timeline-minute">${escapeHtml(event.minute)}</span>
        <span class="sports-slot__timeline-icon" aria-hidden="true">${event.icon}</span>
        ${scoreHtml}
      </div>
      <div class="sports-slot__timeline-card-body">
        <div class="sports-slot__timeline-top">
          <strong>${escapeHtml(event.title)}</strong>
          ${event.team ? `<span class="sports-slot__timeline-team">${escapeHtml(event.team)}</span>` : ""}
        </div>
        <span class="sports-slot__timeline-text">${escapeHtml(event.text)}</span>
        ${assistHtml}
        ${event.detail ? `<p class="sports-slot__timeline-detail">${escapeHtml(event.detail)}</p>` : ""}
      </div>
    </div>
  `;
}

const TIMELINE_NODE = '<span class="sports-slot__timeline-node" aria-hidden="true"></span>';
const TIMELINE_SPACER = '<span class="sports-slot__timeline-spacer" aria-hidden="true"></span>';

function renderTimelineEvent(event) {
  const key = escapeHtml(event.key);
  if (event.isPeriod) {
    return `
      <article class="sports-slot__timeline-event sports-slot__timeline-event--period" data-timeline-key="${key}">
        <div class="sports-slot__timeline-period-pill">${escapeHtml(event.text)}</div>
      </article>
    `;
  }
  const card = renderTimelineEventCard(event);
  const inside = { left: [card, TIMELINE_NODE, TIMELINE_SPACER], right: [TIMELINE_SPACER, TIMELINE_NODE, card], center: [card] }[event.place];
  return `
    <article
      class="sports-slot__timeline-event sports-slot__timeline-event--${event.place === "center" ? "neutral" : event.place} sports-slot__timeline-event--${event.tone}"
      data-timeline-key="${key}"
      style="--sports-timeline-color:${escapeHtml(event.color)}"
    >
      ${inside.join("")}
    </article>
  `;
}

function renderTimelinePanel(timeline, focusGame = null, sport = "soccer") {
  if (!timeline?.length) return "";
  return `
    <div class="sports-slot__tab-panel" data-panel="timeline" style="display: none;">
      <div class="sports-slot__timeline">
        ${renderTimelineScoreBar(focusGame, sport)}
        <div class="sports-slot__timeline-body">
        <div class="sports-slot__timeline-events">
          <div class="sports-slot__timeline-spine" aria-hidden="true"></div>
          ${eventsOf(timeline, focusGame).map(renderTimelineEvent).join("")}
        </div>
        </div>
      </div>
    </div>
  `;
}

function renderLineupPlayer(player, side) {
  const { x, y, number, name, picture, color, marks, tooltip, label } = spotOf(player, side);
  const pictureHtml = picture
    ? `<img class="sports-slot__pitch-player-image" src="${escapeHtml(picture)}" alt="" loading="lazy">`
    : `<span class="sports-slot__pitch-player-initials">${escapeHtml(number)}</span>`;

  return `
    <div
      class="${["sports-slot__pitch-player", ...marks.map((mark) => `sports-slot__pitch-player--${mark}`)].join(" ")}"
      style="left:${x}%;top:${y}%"
      title="${escapeHtml(tooltip)}"
      tabindex="0"
      role="img"
      aria-label="${escapeHtml(label)}">
      <div class="sports-slot__pitch-player-avatar" style="background:${color}" data-jersey="${escapeHtml(number)}">
        ${pictureHtml}
      </div>
      <span class="sports-slot__pitch-player-name">${escapeHtml(name)}</span>
    </div>`;
}

function renderPitchTeamBar(team, placement) {
  if (!team) return "";
  return `
    <div class="sports-slot__pitch-team-bar sports-slot__pitch-team-bar--${placement}">
      <span class="sports-slot__pitch-team-name">${escapeHtml(team.team)}</span>
      ${
        team.formation
          ? `<span class="sports-slot__pitch-formation-pill">${escapeHtml(team.formation)}</span>`
          : ""
      }
    </div>
  `;
}

function renderPitchMarkings() {
  return `
    <div class="sports-slot__pitch-six-yard sports-slot__pitch-six-yard--top"></div>
    <div class="sports-slot__pitch-six-yard sports-slot__pitch-six-yard--bottom"></div>
    <div class="sports-slot__pitch-penalty-arc sports-slot__pitch-penalty-arc--top"></div>
    <div class="sports-slot__pitch-penalty-arc sports-slot__pitch-penalty-arc--bottom"></div>
    <div class="sports-slot__pitch-corner-arc sports-slot__pitch-corner-arc--tl"></div>
    <div class="sports-slot__pitch-corner-arc sports-slot__pitch-corner-arc--tr"></div>
    <div class="sports-slot__pitch-corner-arc sports-slot__pitch-corner-arc--bl"></div>
    <div class="sports-slot__pitch-corner-arc sports-slot__pitch-corner-arc--br"></div>
    <div class="sports-slot__pitch-goal sports-slot__pitch-goal--top"></div>
    <div class="sports-slot__pitch-goal sports-slot__pitch-goal--bottom"></div>
  `;
}

function renderLineupBench(team) {
  if (!team.subs?.length) return "";
  return `
    <div class="sports-slot__lineup-bench">
      <h5 class="sports-slot__lineup-bench-label">${escapeHtml(team.team)} · ${escapeHtml(t("bench"))}</h5>
      <ul class="sports-slot__lineup-bench-list">
        ${team.subs
          .map(
            (player) => `
              <li class="sports-slot__lineup-bench-item${
                player.subbedIn ? " sports-slot__lineup-bench-item--in" : ""
              }${
                player.subbedOut ? " sports-slot__lineup-bench-item--out" : ""
              }">
                ${
                  player.imageUrl
                    ? `<span class="sports-slot__lineup-bench-avatar"><span class="sports-slot__lineup-bench-fallback">${escapeHtml(player.jersey || "?")}</span><img class="sports-slot__lineup-bench-image" src="${escapeHtml(player.imageUrl)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`
                    : `<span class="sports-slot__lineup-bench-fallback">${escapeHtml(player.jersey || "?")}</span>`
                }
                <span class="sports-slot__lineup-bench-num">${escapeHtml(player.jersey)}</span>
                <span class="sports-slot__lineup-bench-name">${escapeHtml(player.name)}</span>
                <span class="sports-slot__lineup-bench-pos">${escapeHtml(player.position)}</span>
              </li>
            `,
          )
          .join("")}
      </ul>
    </div>
  `;
}

function renderLineupPanel(lineups, sport = "soccer") {
  if (!lineups?.length) return "";

  const { home: homeTeam, away: awayTeam } = sidesOf(lineups);

  if (sport !== "soccer") {
    const renderTeamRosterList = (team) => {
      if (!team) return "";
      const starters = team.starters || [];
      const subs = team.subs || [];

      const renderPlayerRow = (player) => {
        const fallback = player.jersey || "?";
        const avatarHtml = player.imageUrl
          ? `<span class="sports-slot__lineup-player-avatar"><span class="sports-slot__lineup-player-avatar-fallback">${escapeHtml(fallback)}</span><img class="sports-slot__lineup-player-avatar-image" src="${escapeHtml(player.imageUrl)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`
          : `<span class="sports-slot__lineup-player-avatar-fallback">${escapeHtml(fallback)}</span>`;

        return `
          <div class="sports-slot__lineup-player-item">
            ${avatarHtml}
            <span class="sports-slot__lineup-player-num">${escapeHtml(player.jersey || "")}</span>
            <span class="sports-slot__lineup-player-name">${escapeHtml(player.fullName || player.name)}</span>
            <span class="sports-slot__lineup-player-pos">${escapeHtml(player.position || "")}</span>
          </div>
        `;
      };

      const startersHtml = starters.length
        ? `<div class="sports-slot__lineup-section">
            <h5 class="sports-slot__lineup-section-title">${escapeHtml(t("starters"))}</h5>
            <div class="sports-slot__lineup-player-list">
              ${starters.map(renderPlayerRow).join("")}
            </div>
           </div>`
        : "";

      const subsHtml = subs.length
        ? `<div class="sports-slot__lineup-section">
            <h5 class="sports-slot__lineup-section-title">${escapeHtml(t("label_bench_reserves"))}</h5>
            <div class="sports-slot__lineup-player-list">
              ${subs.map(renderPlayerRow).join("")}
            </div>
           </div>`
        : "";

      return `
        <div class="sports-slot__lineup-team-list" style="--team-brand-color: ${escapeHtml(team.color || "var(--primary)")}">
          <h4 class="sports-slot__lineup-team-name">${escapeHtml(team.team)}</h4>
          ${startersHtml}
          ${subsHtml}
        </div>
      `;
    };

    return `
      <div class="sports-slot__tab-panel" data-panel="lineup" style="display: none;">
        <div class="sports-slot__lineup-lists">
          ${renderTeamRosterList(homeTeam)}
          ${renderTeamRosterList(awayTeam)}
        </div>
      </div>
    `;
  }

  const pitchPlayers = [[homeTeam, "home"], [awayTeam, "away"]]
    .flatMap(([team, side]) => placed(team, side).map((player) => renderLineupPlayer(player, side)))
    .join("");

  const benchHtml = lineups.map((team) => renderLineupBench(team)).join("");
  const pitchStyle =
    `--sports-slot-home-color:${escapeHtml(homeTeam?.color || "#1c3f60")};` +
    `--sports-slot-away-color:${escapeHtml(awayTeam?.color || "#7a2734")};` +
    `--sports-slot-gk-color:#5b8a3a;`;

  return `
    <div class="sports-slot__tab-panel" data-panel="lineup" style="display: none;">
      <section class="sports-slot__lineup">
        <div class="sports-slot__pitch-wrap">
          <div class="sports-slot__pitch" aria-label="${escapeHtml(t("label_match_lineup"))}" style="${pitchStyle}">
            ${renderPitchTeamBar(homeTeam, "home")}
            <div class="sports-slot__pitch-surface"></div>
            <div class="sports-slot__pitch-center-circle"></div>
            <div class="sports-slot__pitch-halfway"></div>
            <div class="sports-slot__pitch-box sports-slot__pitch-box--top"></div>
            <div class="sports-slot__pitch-box sports-slot__pitch-box--bottom"></div>
            ${renderPitchMarkings()}
            <div class="sports-slot__pitch-players">${pitchPlayers}</div>
            ${renderPitchTeamBar(awayTeam, "away")}
          </div>
        </div>
        <div class="sports-slot__lineup-bench-grid">${benchHtml}</div>
      </section>
    </div>
  `;
}

function renderFormPanels(teamForm) {
  if (!teamForm?.length) return "";
  return `
    <section class="sports-slot__form-grid">
      ${teamForm
        .map(
          (block) => `
            <article class="sports-slot__form-block">
              <h4 class="sports-slot__section-label">${escapeHtml(block.team)} ${t("recentForm")}</h4>
              <ul class="sports-slot__form-list">
                ${(block.events ?? [])
                  .map(
                    (event) => `
                      <li class="sports-slot__form-item sports-slot__form-item--${escapeHtml(
                        event.result || "draw",
                      ).toLowerCase()}">
                        <span class="sports-slot__form-result">${escapeHtml(event.result || "—")}</span>
                        <span class="sports-slot__form-opponent">${escapeHtml(event.opponent || "")}</span>
                        <span class="sports-slot__form-score">${escapeHtml(event.score || "")}</span>
                        <span class="sports-slot__form-comp">${escapeHtml(event.competition || "")}</span>
                      </li>
                    `,
                  )
                  .join("")}
              </ul>
            </article>
          `,
        )
        .join("")}
    </section>
  `;
}

function renderHeadToHeadPanel(headToHead) {
  if (!headToHead?.length) return "";
  return `
    <section class="sports-slot__h2h">
      <h4 class="sports-slot__section-label">${t("headToHead")}</h4>
      <ul class="sports-slot__h2h-list">
        ${headToHead
          .map(
            (match) => `
              <li class="sports-slot__h2h-item">
                <span class="sports-slot__h2h-date">${
                  match.date
                    ? renderLocalTime(match.date, "display", match.dateLabel || "")
                    : escapeHtml(match.dateLabel || "")
                }</span>
                <span class="sports-slot__h2h-matchup">${escapeHtml(match.label || "")}</span>
                <strong class="sports-slot__h2h-score">${escapeHtml(match.score || "")}</strong>
                ${
                  match.competition
                    ? `<span class="sports-slot__h2h-comp">${escapeHtml(match.competition)}</span>`
                    : ""
                }
              </li>
            `,
          )
          .join("")}
      </ul>
    </section>
  `;
}

function renderCard(model) {
  const factsHtml = (model.facts ?? [])
    .filter((fact) => fact?.value)
    .map(
      (fact) => `
        <div class="sports-slot__fact">
          <span class="sports-slot__fact-label">${escapeHtml(ui(fact.label))}</span>
          <span class="sports-slot__fact-value">${escapeHtml(fact.value)}</span>
        </div>
      `,
    )
    .join("");

  const gamesHtml = (model.games ?? []).map((game) => renderMiniGameCard(game)).join("");

  const standingsHtml = model.standings
    ? `
      <section class="sports-slot__pane sports-slot__pane--standings">
        <h4 class="sports-slot__section-label">${escapeHtml(model.standings.title)}</h4>
        <div class="sports-slot__table">
          <div class="sports-slot__table-row sports-slot__table-row--head">
            <span>#</span>
            <span>${t("team")}</span>
            <span>${t("playedAbbr")}</span>
            <span>${t("goalDiffAbbr")}</span>
            <span>${t("pointsAbbr")}</span>
          </div>
          ${model.standings.rows
            .map(
              (row) => `
                <div class="sports-slot__table-row ${
                  row.highlight ? "sports-slot__table-row--highlight" : ""
                }">
                  <span>${escapeHtml(row.position)}</span>
                  <span>${escapeHtml(row.team)}</span>
                  <span>${escapeHtml(row.played)}</span>
                  <span>${escapeHtml(row.goalDiff)}</span>
                  <span>${escapeHtml(row.points)}</span>
                </div>
              `,
            )
            .join("")}
        </div>
      </section>
    `
    : "";

  const groupTablesHtml = (model.groupTables ?? []).length
    ? `
      <section class="sports-slot__pane sports-slot__pane--groups">
        <h4 class="sports-slot__section-label">${escapeHtml(
          model.groupTablesTitle || "Group stage",
        )}</h4>
        <div class="sports-slot__group-grid ${
          model.sport === "soccer" ? "sports-slot__group-grid--wide" : ""
        }">
          ${model.groupTables
            .map((group) =>
              model.sport === "soccer"
                ? renderSoccerGroupCard(group)
                : `
                <article class="sports-slot__group-card">
                  <div class="sports-slot__group-card-head">
                    <strong>${escapeHtml(group.title)}</strong>
                    ${
                      group.subtitle
                        ? `<span>${escapeHtml(group.subtitle)}</span>`
                        : ""
                    }
                  </div>
                  <div class="sports-slot__group-table">
                    <div class="sports-slot__group-row sports-slot__group-row--head">
                      <span>${t("team")}</span>
                      <span>${renderAbbr(t("playedAbbr"), t("abbrGp"))}</span>
                      <span>${renderAbbr(t("goalDiffAbbr"), t("abbrGd"))}</span>
                      <span>${renderAbbr(t("pointsAbbr"), t("abbrPts"))}</span>
                    </div>
                    ${group.rows
                      .map(
                        (row) => `
                          <div class="sports-slot__group-row ${
                            row.highlight
                              ? "sports-slot__group-row--highlight"
                              : ""
                          }">
                            <span>${escapeHtml(row.team)}</span>
                            <span>${escapeHtml(row.played)}</span>
                            <span>${escapeHtml(row.goalDiff)}</span>
                            <span>${escapeHtml(row.points)}</span>
                          </div>
                        `,
                      )
                      .join("")}
                  </div>
                </article>
              `,
            )
            .join("")}
        </div>
      </section>
    `
    : "";

  const teamStatsHtml = (model.teamStats ?? []).length
    ? `
      <section class="sports-slot__pane sports-slot__pane--stats">
        <h4 class="sports-slot__section-label">${escapeHtml(
          model.teamStatsTitle || "Match stats",
        )}</h4>
        <div class="sports-slot__stats-list">
          ${model.teamStats
            .map(
              (stat) => `
                <div class="sports-slot__stat-row">
                  <strong>${escapeHtml(stat.home ?? "")}</strong>
                  <span>${escapeHtml(ui(stat.label))}</span>
                  <strong>${escapeHtml(stat.away ?? "")}</strong>
                </div>
              `,
            )
            .join("")}
        </div>
      </section>
    `
    : "";

  const bracketHtml = (model.bracket ?? []).length
    ? `
      <section class="sports-slot__pane sports-slot__pane--bracket">
        <h4 class="sports-slot__section-label">${escapeHtml(
          model.bracketTitle || "Round of 32 path",
        )}</h4>
        <div class="sports-slot__bracket-grid">
          ${model.bracket
            .map(
              (match) => `
                <article class="sports-slot__bracket-match">
                  <span>${escapeHtml(match.id)}</span>
                  <strong>${escapeHtml(match.home)}</strong>
                  <em>vs</em>
                  <strong>${escapeHtml(match.away)}</strong>
                </article>
              `,
            )
            .join("")}
        </div>
      </section>
    `
    : "";

  const scoreboardHtml = renderFocusScoreboard(model.focusGame, model.sport, "", {
    refreshable: model.refreshable,
  });
  const gamesSectionHtml = gamesHtml
    ? `
      <section class="sports-slot__pane sports-slot__pane--games">
        <h4 class="sports-slot__section-label">${escapeHtml(
          model.gamesTitle || t("recentAndNext"),
        )}</h4>
        ${renderMiniGamesGrid(gamesHtml, (model.games ?? []).length)}
      </section>
    `
    : "";
  const secondaryHtml =
    gamesSectionHtml + standingsHtml + teamStatsHtml + groupTablesHtml + bracketHtml;
  const splitClass =
    scoreboardHtml && secondaryHtml
      ? "sports-slot__split sports-slot__split--active"
      : "sports-slot__split";

  const short = renderShort(model);
  return `
    <div
      ${renderSlotRootAttrs(model, short)}
    >
      ${short}
      ${renderToolbar(model)}
      ${
        scoreboardHtml || factsHtml || secondaryHtml
          ? `<div class="sports-slot__body" data-compact-more>
        <div class="${splitClass}">
          ${
            scoreboardHtml || factsHtml
              ? `<div class="sports-slot__split-pane sports-slot__split-pane--primary">
                  ${scoreboardHtml}
                  ${factsHtml ? `<section class="sports-slot__facts">${factsHtml}</section>` : ""}
                </div>`
              : ""
          }
          ${
            secondaryHtml
              ? `<div class="sports-slot__split-pane sports-slot__split-pane--secondary">${secondaryHtml}</div>`
              : ""
          }
        </div>
      </div>`
          : ""
      }
      ${model.footer ? `<div class="sports-slot__footer">${renderFooter(model.footer)}</div>` : ""}
    </div>
  `;
}

function renderEspnCard(model) {
  const tabsList = model.tabs || [];
  const tabsHeaders = tabsList
    .map((tab, idx) => {
      const activeClass = idx === 0 ? "sports-slot__tab--active" : "";
      return `<button type="button" class="sports-slot__tab ${activeClass}" data-tab="${tab.id}">${escapeHtml(ui(tab.label))}</button>`;
    })
    .join("");

  const tabsNavHtml = tabsHeaders
    ? `<nav class="sports-slot__tabs" data-compact-more>${tabsHeaders}</nav>`
    : "";

  const gamesHtml = (model.games ?? [])
    .map((game) =>
      renderMiniGameCard(
        {
          ...game,
          status: game.status || "—",
          score: game.score || "—",
        },
        {
          focusGameId: model.focusGame?.id,
          selectable: model.gamesSelectable && Boolean(game.id),
        },
      ),
    )
    .join("");

  let scorersHtml = "";
  if (model.focusGame?.goals) {
    const awayGoals = model.focusGame.goals.away || [];
    const homeGoals = model.focusGame.goals.home || [];
    if (awayGoals.length > 0 || homeGoals.length > 0) {
      const awayHtml = awayGoals
        .map((g) => `<div class="sports-slot__scorer-item">${escapeHtml(g)}</div>`)
        .join("");
      const homeHtml = homeGoals
        .map((g) => `<div class="sports-slot__scorer-item">${escapeHtml(g)}</div>`)
        .join("");
      scorersHtml = `
        <div class="sports-slot__scorers-row">
          <div class="sports-slot__scorers-col sports-slot__scorers-col--home">${homeHtml}</div>
          <div class="sports-slot__scorers-icon">⚽</div>
          <div class="sports-slot__scorers-col sports-slot__scorers-col--away">${awayHtml}</div>
        </div>
      `;
    }
  }

  const focusGameHtml = renderFocusScoreboard(
    model.focusGame,
    model.sport,
    scorersHtml,
    { refreshable: model.refreshable },
  );
  const matchFactsHtml = renderMatchFactsStrip(model.matchFacts);
  const formHtml = renderFormPanels(model.teamForm);
  const headToHeadHtml = renderHeadToHeadPanel(model.headToHead);

  const hasNoGames = !focusGameHtml && !gamesHtml;
  const matchesSplitClass =
    focusGameHtml && gamesHtml
      ? "sports-slot__split sports-slot__split--active"
      : "sports-slot__split";
  const matchesTabPanel = `
    <div class="sports-slot__tab-panel sports-slot__tab-panel--active" data-panel="matches">
      <div class="${matchesSplitClass}">
        ${
          focusGameHtml || matchFactsHtml || formHtml || headToHeadHtml
            ? `<div class="sports-slot__split-pane sports-slot__split-pane--primary">
                ${focusGameHtml}
                ${matchFactsHtml}
                ${formHtml}
                ${headToHeadHtml}
              </div>`
            : ""
        }
        ${
          gamesHtml
            ? `<div class="sports-slot__split-pane sports-slot__split-pane--games">
                ${renderGamesSectionHead(model.gamesTitle || "Matches", model)}
                ${renderMiniGamesGrid(gamesHtml, (model.games ?? []).length)}
              </div>`
            : ""
        }
      </div>
      ${
        hasNoGames
          ? `<div class="sports-slot__empty-stage">${escapeHtml(t("noFixtures"))}</div>`
          : ""
      }
    </div>
  `;

  const timelineTabPanel = renderTimelinePanel(
    model.timeline,
    model.focusGame,
    model.sport,
  );
  const lineupTabPanel = renderLineupPanel(model.lineups, model.sport);

  let standingsTabPanel = "";
  if (model.standings) {
    standingsTabPanel = `
      <div class="sports-slot__tab-panel" data-panel="standings" style="display: none;">
        <div class="sports-slot__standings-grid">
          ${model.standings
            .map(
              (table) => `
                <section class="sports-slot__pane sports-slot__pane--standings">
                  <h4 class="sports-slot__section-label">${escapeHtml(table.title)}</h4>
                  ${renderStandingsTableRows(table.rows, model.sport)}
                </section>
              `,
            )
            .join("")}
        </div>
      </div>
    `;
  }

  let statsTabPanel = "";
  if (model.teamStats) {
    const statsHtml = (model.teamStats ?? []).map(renderFocusStatRow).join("");

    statsTabPanel = `
      <div class="sports-slot__tab-panel" data-panel="stats" style="display: none;">
        <section class="sports-slot__pane sports-slot__pane--stats">
          <div class="sports-slot__stats-list sports-slot__stats-list--wide sports-slot__stats-list--dense">${statsHtml}</div>
        </section>
      </div>
    `;
  }

  let groupsTabPanel = "";
  if (model.groupTables) {
    const groupTablesHtml = (model.groupTables ?? [])
      .map((group) =>
        model.sport === "soccer"
          ? renderSoccerGroupCard(group)
          : `
          <article class="sports-slot__group-card">
            <div class="sports-slot__group-card-head">
              <strong>${escapeHtml(group.title)}</strong>
            </div>
            <div class="sports-slot__group-table">
              <div class="sports-slot__group-row sports-slot__group-row--head">
                <span>${escapeHtml(t("team"))}</span>
                <span>${renderAbbr("GP", t("abbrGp"))}</span>
                <span>${renderAbbr("GD", t("abbrGd"))}</span>
                <span>${renderAbbr("Pts", t("abbrPts"))}</span>
              </div>
              ${group.rows
                .map(
                  (row) => `
                    <div class="sports-slot__group-row ${
                      row.highlight ? "sports-slot__group-row--highlight" : ""
                    }">
                      <span class="sports-slot__group-team">
                        <img class="sports-slot__group-team-logo" src="${escapeHtml(
                          row.logoUrl,
                        )}" alt="" />
                        <span>${escapeHtml(row.team)}</span>
                      </span>
                      <span>${escapeHtml(row.played)}</span>
                      <span>${escapeHtml(row.goalDiff)}</span>
                      <strong>${escapeHtml(row.points)}</strong>
                    </div>
                  `,
                )
                .join("")}
            </div>
          </article>
        `,
      )
      .join("");

    groupsTabPanel = `
      <div class="sports-slot__tab-panel" data-panel="groups" style="display: none;">
        <div class="sports-slot__group-grid sports-slot__group-grid--wide">${groupTablesHtml}</div>
      </div>
    `;
  }

  let bracketTabPanel = "";
  if (model.bracket) {
    const roundsList = [
      { id: "round-of-32", label: "R32" },
      { id: "round-of-16", label: "R16" },
      { id: "quarterfinals", label: "Quarter" },
      { id: "semifinals", label: "Semi" },
      { id: "final", label: "Final" },
    ];

    const subTabs = roundsList
      .map((r, idx) => {
        const activeClass = idx === 0 ? "sports-slot__sub-tab--active" : "";
        return `<button type="button" class="sports-slot__sub-tab ${activeClass}" data-sub-tab="${r.id}">${r.label}</button>`;
      })
      .join("");

    const roundPanels = roundsList
      .map((r, idx) => {
        const displayStyle = idx === 0 ? "display: grid;" : "display: none;";
        const roundMatches = model.bracket[r.id] || [];

        let matchesHtml = roundMatches
          .map(
            (m) => `
              <div class="sports-slot__bracket-match sports-slot__bracket-match--${m.state}">
                <div class="sports-slot__bracket-team">
                  <span>${escapeHtml(m.home)}</span>
                  <strong>${escapeHtml(m.homeScore)}</strong>
                </div>
                <div class="sports-slot__bracket-team">
                  <span>${escapeHtml(m.away)}</span>
                  <strong>${escapeHtml(m.awayScore)}</strong>
                </div>
                <div class="sports-slot__bracket-match-status">${escapeHtml(m.status)}</div>
              </div>
            `,
          )
          .join("");

        if (!matchesHtml) {
          matchesHtml = `<div class="sports-slot__empty-stage">${escapeHtml(t("label_no_matches_scheduled_yet"))}</div>`;
        }

        return `
          <div class="sports-slot__sub-tab-panel" data-sub-panel="${r.id}" style="${displayStyle}">
            <div class="sports-slot__bracket-matches-grid">${matchesHtml}</div>
          </div>
        `;
      })
      .join("");

    bracketTabPanel = `
      <div class="sports-slot__tab-panel" data-panel="bracket" style="display: none;">
        <div class="sports-slot__bracket-container">
          <div class="sports-slot__sub-tabs-wrapper">
            <div class="sports-slot__sub-tabs">${subTabs}</div>
          </div>
          <div class="sports-slot__round-panels">${roundPanels}</div>
        </div>
      </div>
    `;
  }

  const short = renderShort(model);
  return `
    <div
      ${renderSlotRootAttrs(model, short)}
    >
      ${short}
      ${renderToolbar(model)}
      ${tabsNavHtml}
      <div class="sports-slot__body sports-slot__tab-panels" data-compact-more>
        ${matchesTabPanel}
        ${timelineTabPanel}
        ${statsTabPanel}
        ${lineupTabPanel}
        ${standingsTabPanel}
        ${groupsTabPanel}
        ${bracketTabPanel}
      </div>
      ${model.footer ? `<div class="sports-slot__footer" data-compact-more>${renderFooter(model.footer)}</div>` : ""}
    </div>
  `;
}

function renderRosterRows(players) {
  return `<ul class="sports-slot__roster-list">${players
    .map(
      (player) => `
        <li class="sports-slot__roster-player">
          <span class="sports-slot__roster-num">${escapeHtml(player.jersey || "–")}</span>
          <span class="sports-slot__roster-name">${escapeHtml(player.name)}</span>
          <span class="sports-slot__roster-pos" title="${escapeHtml(player.positionName)}">${escapeHtml(player.position)}</span>
        </li>`,
    )
    .join("")}</ul>`;
}

function renderRosterCard(model) {
  const players = model.groups.flatMap((group) => group.players);
  const short = `
    <div class="sports-short" data-compact-only hidden>
      <div class="sports-short__head">
        ${renderTeamMark(model.brand, model.title)}
        <strong>${escapeHtml(model.title)}</strong>
        <span>${escapeHtml(model.subtitle)}</span>
      </div>
      ${renderRosterRows(players.slice(0, ROSTER_SHORT_ROWS))}
    </div>`;
  const cardModel = { ...model, compactLabel: phrase("rosterAll", { count: players.length }) };
  return `
    <div
      ${renderSlotRootAttrs(cardModel, short)}
    >
      ${short}
      ${renderToolbar(cardModel)}
      <div class="sports-slot__roster" data-compact-more>
        ${model.groups
          .map(
            (group) => `
          <details class="sports-slot__roster-group"${ROSTER_FOLDED.has(group.key) ? "" : " open"}>
            <summary>${escapeHtml(t(group.key))} <span>${group.players.length}</span></summary>
            ${renderRosterRows(group.players)}
          </details>`,
          )
          .join("")}
      </div>
      <div class="sports-slot__footer" data-compact-more>${renderFooter(model.footer)}</div>
    </div>
  `;
}

const HTML_BY_KIND = { simple: renderCard, match: renderEspnCard, roster: renderRosterCard, notice: renderProviderErrorNotice };
const print = (model) => (model ? HTML_BY_KIND[model.kind](model) : "");

// Links stay on this instance when degoog is served under a sub-path.
function basePath() {
  const raw = String(globalThis.process?.env?.DEGOOG_BASE_URL || "").trim().replace(/\/+$/, "");
  try {
    const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
    return /^(?:\/[\w.~%-]+)+$/.test(path) ? path : "";
  } catch {
    return "";
  }
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

// Where degoog serves the routes. Early versions only told the folder.
function routesOf(ctx) {
  const folder = String(ctx?.dir || "").split(/[\\/]/).filter(Boolean).pop() || "sports-slot";
  const path = ctx?.apiBase || ctx?.routeUrl?.() || ["", "api", "plugin", encodeURIComponent(folder)].join("/");
  return withBasePath(path);
}

export const routes = routesFor((model) => ({ html: print(model) }));

export const slot = {
  id: "sports-results",
  name: PLUGIN_NAME,
  description: PLUGIN_DESCRIPTION,
  isClientExposed: true,
  position: "full-width-above-results",
  settingsSchema: sharedSettingsSchema,
  init: (ctx) => load(ctx, routesOf(ctx)),
  configure: configureSharedSettings,
  trigger: asksForSports,
  async execute(query, context) {
    return { title: "", html: (await findSports(query, context, print)) || "" };
  },
};

// ── Exports ───────────────────────────────────────────────────
// Slot-only shape: a previous version of this file also exported a
// bang `command` (trigger "sports", alias "scoreboard"), but degoog's
// Settings → Plugins page renders one row per exported capability,
// which produced a duplicate "Sports Results" entry with its own
// (redundant) Configure panel. Keeping only the slot collapses that
// to a single row.
//
// The slot renders above search results for natural sports queries.
export const slotPlugin = slot;

export const lineupLayoutTestHelpers = {
  layoutPitchPlayers,
  getFormationRows,
  assignPlayersToFormationRows,
  getFormationRowY,
  resolveEffectiveFormation,
  namesMatch,
  applyLineupSubstitutions,
};

export const timelineTestHelpers = {
  parseSoccerCommentaryTimeline,
  parseCommentaryAthleteTeam,
  parseCommentaryEventTeam,
  resolveTimelineTeamSide,
  parseShootoutScoreText,
  extractPenaltyShootout,
};

export const sportsDataTestHelpers = {
  normalizeEspnScoreValue,
  normalizeEspnStandings,
  normalizeEspnEvent,
  parseQuery,
  parseRosterQuery,
  readQuery,
  pickEspnAutoFocusGame,
  getLogoUrlForTeam,
  configureSharedSettings,
  isDebugMode: () => debugMode,
  isEspnEnabled: () => useEspnApi,
};

export default slot;
