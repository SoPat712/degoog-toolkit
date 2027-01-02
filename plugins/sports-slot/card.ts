import { layoutPitchPlayers } from "./lineups.ts";
import { getFallbackAbbreviation } from "./logos.ts";
import { toStatusTone } from "./models.ts";
import { PLUGIN_VERSION, debugMode } from "./settings.ts";
import { annotateTimelineScores, getTimelineEventKey, getTimelineTeamColor, resolveTimelineTeamSide, timelineEventIcon, timelineEventTone } from "./timeline.ts";
import { LOCAL_TIME_FORMATTERS, formatMaybeTimestamp, isIsoLikeTimestamp } from "./times.ts";
import { currentLocale, phrase, t, ui } from "./words.ts";

// What the card shows, ready to draw: every word is in the language of the search, and a time is an
// instant that the browser writes in its own time zone.

export const ROSTER_FOLDED = new Set(["rosterOut", "rosterPractice"]);
export const ROSTER_SHORT_ROWS = 5;
const SHOTS = 5;

const markOf = (brand, name, abbreviation = "") => ({
  text: brand?.abbreviation || abbreviation || getFallbackAbbreviation(name),
  color: brand?.color || "",
  logo: brand?.logoUrl || "",
});

const sideOf = (game, side) => ({
  name: game[`${side}Team`],
  short: game[`${side}Abbr`] || game[`${side}Team`],
  mark: markOf(game[`${side}Brand`], game[`${side}Team`], game[`${side}Abbr`]),
  score: game[`${side}Score`],
});

// A time is written once more in the browser, which may be in another time zone than the server.
const timeOf = (at, style) => ({ at, style, lang: currentLocale() });

/** A status says a time when it is the start of the game itself ("Nov 8, 12:30 AM") or a date from the provider. */
export function statusOf(status, game = null) {
  const raw = String(status ?? "");
  const text = ui(formatMaybeTimestamp(raw));
  const startsAt = Number(game?.sortDate || 0);
  if (raw && game?.state === "scheduled" && startsAt > 0) {
    const style = Object.keys(LOCAL_TIME_FORMATTERS).find((name) => raw === LOCAL_TIME_FORMATTERS[name](startsAt));
    if (style) return { text, ...timeOf(new Date(startsAt).toISOString(), style) };
  }
  const date = new Date(isIsoLikeTimestamp(raw.trim()) ? raw.trim() : NaN);
  return Number.isNaN(date.getTime()) ? { text } : { text, ...timeOf(date.toISOString(), "compact") };
}

const liveOf = (text, game) => ({
  text: ui(text),
  clock: game?.liveClockSeconds != null ? { prefix: game.liveStatusPrefix || "", seconds: Number(game.liveClockSeconds) } : null,
});

const statusNow = (status, game) => (game.state === "live" ? { live: liveOf(formatMaybeTimestamp(status), game) } : statusOf(status, game));

// ESPN sends these two as a share of one.
const SHARES = { "passing accuracy": "Passing accuracy %", "shot accuracy": "Shot accuracy %" };
const PERCENTS = { ...SHARES, possession: "Possession %" };

/** One line of the match stats, with how long the bar of each side is. */
export function statOf(stat) {
  const name = stat.label.toLowerCase();
  const label = PERCENTS[name] || stat.label;
  const read = (value) => {
    const text = String(value || "").trim();
    const number = parseFloat(text);
    if (SHARES[name] && !text.includes("%") && number > 0 && number <= 1) return String(Math.round(number * 100));
    return PERCENTS[name] ? text.replace("%", "") : text;
  };
  const [home, away] = [read(stat.home), read(stat.away)];
  const [homeValue, awayValue] = [parseFloat(home) || 0, parseFloat(away) || 0];
  const total = homeValue + awayValue;
  return {
    key: label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    label: ui(label),
    home,
    away,
    homeShare: total > 0 ? (homeValue / total) * 100 : 50,
    awayShare: total > 0 ? (awayValue / total) * 100 : 50,
  };
}

// Soccer tables read P/W/D/L/GD/Pts; the US leagues read record, PCT and GB.
const columnsOf = (sport) => (sport === "soccer"
  ? [
      { key: "played", label: t("playedAbbr"), title: t("abbrGp") },
      { key: "wins", label: t("wonAbbr"), title: t("abbrWon"), isWide: true },
      { key: "ties", label: t("drawnAbbr"), title: t("abbrDrawn"), isWide: true },
      { key: "losses", label: t("lostAbbr"), title: t("abbrLost"), isWide: true },
      { key: "goalDiff", label: t("goalDiffAbbr"), title: t("abbrGd") },
      { key: "points", label: t("pointsAbbr"), title: t("abbrPts") },
    ]
  : [
      { key: "record", label: t("label_record"), width: "3.25rem" },
      { key: "pct", label: "PCT" },
      { key: "gb", label: "GB" },
    ]);

/** A standings table. Columns a provider leaves empty for every row are dropped, the rank too. */
export function tableOf(rows, sport) {
  const filled = rows.map((row) => ({ ...row, record: row.record || [row.wins, row.losses, row.ties].filter(Boolean).join("-") }));
  const has = (key) => filled.some((row) => String(row[key] ?? "").trim());
  const isRanked = has("position");
  const columns = columnsOf(sport).filter(({ key }) => has(key));
  const widths = (rank, list) => [isRanked ? rank : "", "minmax(0, 1fr)", ...list.map(({ width }) => width || "2.25rem")].join(" ").trim();
  return {
    isRanked,
    widths: widths("2rem", columns),
    // Narrow cards keep only the essentials, so that the names stay readable.
    narrowWidths: widths("1.5rem", columns.filter(({ isWide }) => !isWide)),
    columns: columns.map(({ label, title = "", isWide = false }) => ({ label, title: title && ui(title), isWide })),
    rows: filled.map((row) => ({
      rank: row.position ?? "",
      team: row.team,
      short: row.shortTeam && row.shortTeam !== row.team ? row.shortTeam : "",
      logo: row.logoUrl || "",
      isHighlighted: Boolean(row.highlight),
      cells: columns.map(({ key }) => row[key] || "—"),
    })),
  };
}

/** The kicks of a penalty shootout, five each and more once it goes on. */
export function shotsOf(shootout, side) {
  const length = Math.max(SHOTS, shootout.homeShots.length, shootout.awayShots.length);
  return Array.from({ length }, (_, at) => {
    const shot = shootout[`${side}Shots`][at];
    const text = shot ? phrase(shot.didScore ? "scored" : "missed", { player: shot.player || t("kick") }) : phrase("kickPending", { number: at + 1 });
    return {
      key: `${side}:${shot?.id || `${side}-pending-${at + 1}`}`,
      text: ui(text),
      state: !shot ? "pending" : shot.didScore ? "scored" : "missed",
      isLatest: Boolean(shootout.latestShotId && shot?.id === shootout.latestShotId),
    };
  });
}

export function shootoutStatus(shootout) {
  const score = `${shootout.homeTotal}-${shootout.awayTotal}`;
  if (shootout.complete) return ui(`Pens ${score}`);
  return ui(shootout.active ? shootout.phaseLabel || `Pens ${score}` : `Penalty shootout ${score}`);
}

const penaltiesOf = (shootout) => shootout && {
  isLive: Boolean(shootout.active),
  score: `${shootout.homeTotal}-${shootout.awayTotal}`,
  status: shootoutStatus(shootout),
  summary: shootout.summaryText || "",
  isSuddenDeath: Math.max(shootout.homeShots.length, shootout.awayShots.length) > SHOTS,
  home: { total: shootout.homeTotal, shots: shotsOf(shootout, "home") },
  away: { total: shootout.awayTotal, shots: shotsOf(shootout, "away") },
};

/** What the scoreboard says about the state of a game. */
export function scoreboardStatus(game, sport) {
  if (game.penaltyShootout?.complete) return "After pens";
  const isOver = game.state === "final" && game.status === "Final" && !game.penaltyShootout;
  return sport === "soccer" && isOver ? "Full-time" : game.status || "";
}

function scoreboardOf(game, sport) {
  const { away = [], home = [] } = game.goals || {};
  return {
    id: game.id ? String(game.id) : "",
    state: game.state,
    competition: game.competitionLabel || "",
    day: game.sortDate ? new Date(game.sortDate).toISOString() : "",
    status: statusNow(scoreboardStatus(game, sport), game),
    home: sideOf(game, "home"),
    away: sideOf(game, "away"),
    label: game.subLabel || "",
    place: game.meta || "",
    penalties: sport === "soccer" ? penaltiesOf(game.penaltyShootout) : null,
    goals: away.length || home.length ? { home, away } : null,
  };
}

/** A tile of the schedule. */
function tileOf(game, { focusId = "", isSelectable = false } = {}) {
  const day = new Date(game.sortDate || game.date || game.datetime);
  const isScheduled = game.state === "scheduled";
  const status = !isScheduled ? statusOf(game.status, game)
    : Number.isNaN(day.getTime()) ? statusOf(String(game.status).split(/ • |, /)[0], game)
    : timeOf(day.toISOString(), "short");
  return {
    id: isSelectable && game.id ? String(game.id) : "",
    isOpen: Boolean(focusId && game.id && String(game.id) === String(focusId)),
    isScheduled,
    label: ui(game.label || "Game"),
    tone: toStatusTone(game.state),
    status,
    home: sideOf(game, "home"),
    away: sideOf(game, "away"),
    score: isScheduled ? "" : formatMaybeTimestamp(game.score),
    meta: game.meta || "",
  };
}

/** Where each event of a match stands, newest first. */
export function eventsOf(timeline, game) {
  return annotateTimelineScores(timeline, game).map((event) => {
    const key = getTimelineEventKey(event);
    const tone = timelineEventTone(event);
    if (event.isPeriod) return { key, tone, isPeriod: true, text: ui(event.text || event.type) };
    const side = resolveTimelineTeamSide(event.team, game, event);
    const { shootoutScoreAfter: shootout, scoreAfter } = event;
    return {
      key,
      tone,
      place: { home: "left", away: "right" }[side] || "center",
      color: getTimelineTeamColor(side, game),
      icon: timelineEventIcon(event),
      minute: event.minute || "—",
      title: event.athlete || event.type,
      team: event.team || "",
      text: event.text,
      assist: event.assist || "",
      isSwap: Boolean(event.substitution),
      detail: event.detail && event.detail !== event.text ? event.detail : "",
      score: shootout ? { text: `Pens ${shootout.label}`, title: ui("Penalty score after this kick") }
        : scoreAfter ? { text: scoreAfter.label, title: ui("Score after this event") }
        : null,
    };
  }).reverse();
}

const surnameOf = (name) => String(name ?? "").trim().split(/\s+/).pop();

/** A player on the pitch: where, and what their picture and their tooltip say. */
export function spotOf(player, side) {
  const number = player.number || player.jersey || "?";
  const tooltip = [
    player.fullName || player.name,
    `No. ${number} · ${player.position || ""}`,
    player.isCaptain && t("captain"),
    { yellow: "Yellow Card", red: "Red Card" }[player.card],
    player.subbedOut && "Subbed Out",
    player.subbedIn && "Subbed In",
  ];
  const label = [player.name, `number ${number}`, player.isGoalkeeper && "goalkeeper", player.isCaptain && t("captain"), player.card && t("booked")];
  return {
    x: player.x,
    y: player.y,
    number,
    name: surnameOf(player.name),
    picture: player.imageUrl || player.image || "",
    color: player.isGoalkeeper ? "var(--sports-slot-gk-color, #5b8a3a)" : `var(--sports-slot-${side}-color)`,
    marks: [player.subbedOut ? "out" : player.subbedIn && "in", player.isCaptain && "captain", player.card && `card-${player.card}`].filter(Boolean),
    tooltip: tooltip.filter(Boolean).map(ui).join("\n"),
    label: label.filter(Boolean).join(", "),
  };
}

const playerOf = (player) => ({
  number: player.jersey || "",
  name: player.name,
  fullName: player.fullName || player.name,
  position: player.position || "",
  picture: player.imageUrl || "",
  marks: [player.subbedIn && "in", player.subbedOut && "out"].filter(Boolean),
});

/** The two sides of a line-up, whichever order ESPN sent them in. */
export function sidesOf(lineups) {
  const away = lineups.find((team) => team.homeAway === "away") || lineups[0];
  const home = lineups.find((team) => team.homeAway === "home") || lineups.find((team) => team !== away) || lineups[0];
  return { home, away };
}

/** The players of one side on the pitch, top to bottom and left to right, which is the order Tab takes. */
export const placed = (team, side) =>
  layoutPitchPlayers(team.formation, team.starters ?? [], side).sort((a, b) => a.y - b.y || a.x - b.x);

function lineupOf(lineups, sport) {
  if (!lineups?.length) return null;
  const { home, away } = sidesOf(lineups);
  if (sport !== "soccer") {
    const listOf = ({ team, color, starters = [], subs = [] }) => ({ name: team, color: color || "var(--primary)", starters: starters.map(playerOf), subs: subs.map(playerOf) });
    return { lists: [listOf(home), listOf(away)] };
  }
  return {
    home: { name: home.team, formation: home.formation || "", color: home.color || "#1c3f60" },
    away: { name: away.team, formation: away.formation || "", color: away.color || "#7a2734" },
    spots: [...placed(home, "home").map((player) => spotOf(player, "home")), ...placed(away, "away").map((player) => spotOf(player, "away"))],
    benches: lineups.filter(({ subs }) => subs?.length).map(({ team, subs }) => ({ name: team, players: subs.map(playerOf) })),
  };
}

const groupOf = ({ title, rows }) => ({
  title,
  rows: (rows ?? []).map((row) => ({
    team: row.team,
    abbreviation: row.abbreviation || "",
    logo: row.logoUrl || "",
    isHighlighted: Boolean(row.highlight),
    cells: [row.played, row.wins, row.ties, row.losses, row.pointsFor, row.pointsAgainst, row.goalDiff, row.points].map((value) => value || "—"),
  })),
});

const ROUNDS = [["round-of-32", "R32"], ["round-of-16", "R16"], ["quarterfinals", "Quarter"], ["semifinals", "Semi"], ["final", "Final"]];

const roundsOf = (bracket) => ROUNDS.map(([id, label]) => ({
  id,
  label,
  matches: (bracket[id] || []).map(({ state, status, home, away, homeScore, awayScore }) => ({ state, status, home, away, homeScore, awayScore })),
}));

/** What the short version of a phone shows: the game that matters, or the top of the table. */
export function shortKind({ intent, focusGame, standings }) {
  const table = intent === "standings" || !focusGame ? [standings ?? []].flat().find(({ rows }) => rows?.length) : null;
  return { table: table ?? null, game: table ? null : focusGame ?? null };
}

function shortOf(model) {
  const { table, game } = shortKind(model);
  if (!table && !game) return null;
  return {
    title: model.title || t("sportsResults"),
    note: (table ? table.title : model.subtitle || game.competitionLabel) || "",
    table: table && tableOf(table.rows.slice(0, 3), model.sport),
    game: game && { isScheduled: game.state === "scheduled", home: sideOf(game, "home"), away: sideOf(game, "away"), status: statusNow(game.status || "", game) },
  };
}

const toolbarOf = ({ brand, eyebrow, title, subtitle, badge, badgeTone, focusGame }) => ({
  mark: brand ? markOf(brand, title) : null,
  kicker: eyebrow ? ui(eyebrow) : "",
  title: title || "",
  subtitle: subtitle || "",
  badge: !badge ? null : badgeTone === "live" ? { live: liveOf(badge, focusGame) } : { text: ui(badge), tone: badgeTone || "scheduled" },
});

const factsOf = (facts) => (facts ?? []).filter((fact) => fact?.value).map(({ label, value }) => ({ label: ui(label), value }));

/** Everything around the card's own part: who asks, when to ask again, the top and the bottom. */
function frameOf(model) {
  const { focusGame: game } = model;
  return {
    panelTitle: t("sportsResults"),
    sport: model.sport,
    query: model.query || "",
    lang: currentLocale(),
    homeColor: game?.homeBrand?.color || "var(--primary)",
    awayColor: game?.awayBrand?.color || "var(--primary)",
    gameId: game?.id ? String(game.id) : "",
    defaultGameId: String(model.defaultFocusGameId || game?.id || ""),
    isLive: game?.state === "live",
    isRefreshable: Boolean(model.refreshable),
    refreshMs: model.refreshMinIntervalMs || 0,
    refreshAfterMs: model.refreshAfterMs || 0,
    toolbar: toolbarOf(model),
    footer: model.footer || null,
    // A troubleshooting detail, so only debug mode shows it.
    version: debugMode ? PLUGIN_VERSION : "",
  };
}

const CARDS = {
  notice: ({ message }) => ({ panelTitle: t("sportsResults"), text: `${t("providerFailed")}${message ? ` (${message})` : ""}` }),

  roster(model) {
    const groups = model.groups.map(({ key, players }) => ({
      name: t(key),
      isOpen: !ROSTER_FOLDED.has(key),
      players: players.map(({ name, jersey, position, positionName }) => ({ name, number: jersey || "–", position, positionName })),
    }));
    const players = groups.flatMap((group) => group.players);
    return {
      ...frameOf(model),
      compactLabel: phrase("rosterAll", { count: players.length }),
      short: { mark: markOf(model.brand, model.title), title: model.title, note: model.subtitle, players: players.slice(0, ROSTER_SHORT_ROWS) },
      groups,
    };
  },

  simple(model) {
    const short = shortOf(model);
    const { standings } = model;
    return {
      ...frameOf(model),
      compactLabel: short ? t(short.game ? "compactMore" : "compactTable") : "",
      short,
      game: model.focusGame ? scoreboardOf(model.focusGame, model.sport) : null,
      facts: factsOf(model.facts),
      gamesTitle: model.gamesTitle || t("recentAndNext"),
      games: (model.games ?? []).map((game) => tileOf(game)),
      standings: standings ? { title: standings.title, rows: standings.rows.map(({ position, team, played, goalDiff, points, highlight }) => ({ isHighlighted: Boolean(highlight), cells: [position, team, played, goalDiff, points] })) } : null,
    };
  },

  match(model) {
    const { focusGame, sport } = model;
    const short = shortOf(model);
    return {
      ...frameOf(model),
      compactLabel: short ? t(short.game ? "compactMore" : "compactTable") : "",
      short,
      tabs: (model.tabs || []).map(({ id, label }) => ({ id, label: ui(label) })),
      game: focusGame ? scoreboardOf(focusGame, sport) : null,
      facts: factsOf(model.matchFacts),
      forms: (model.teamForm ?? []).map(({ team, events }) => ({ team, games: (events ?? []).map(({ result, opponent, score, competition }) => ({ result, opponent, score, competition })) })),
      meetings: (model.headToHead ?? []).map(({ date, label, score, competition }) => ({ time: date ? timeOf(date, "display") : null, label, score, competition })),
      gamesTitle: ui(model.gamesTitle || "Matches"),
      hasLatest: Boolean(model.defaultFocusGameId && focusGame?.id && String(focusGame.id) !== String(model.defaultFocusGameId)),
      games: (model.games ?? []).map((game) => tileOf({ ...game, status: game.status || "—", score: game.score || "—" }, { focusId: focusGame?.id, isSelectable: model.gamesSelectable })),
      timeline: model.timeline?.length ? eventsOf(model.timeline, focusGame) : null,
      lineup: lineupOf(model.lineups, sport),
      stats: model.teamStats ? model.teamStats.map(statOf) : null,
      standings: model.standings ? model.standings.map(({ title, rows }) => ({ title, ...tableOf(rows, sport) })) : null,
      groups: model.groupTables ? model.groupTables.map(groupOf) : null,
      rounds: model.bracket ? roundsOf(model.bracket) : null,
    };
  },
};

/** The card for what a search found. */
export const cardOf = (model) => model && { kind: model.kind, ...CARDS[model.kind](model) };
