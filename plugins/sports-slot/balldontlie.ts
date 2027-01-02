import { buildTeamBrand, getFallbackAbbreviation } from "./logos.ts";
import { emptyCard, limitCard, pickFocusAndExtras, setupCard, simpleCard, toStatusTone } from "./models.ts";
import { normalizeText } from "./names.ts";
import { BALLDONTLIE_FREE_REFRESH_MS, fetchJson } from "./requests.ts";
import { balldontlieApiKey } from "./settings.ts";
import { getSportDisplayName } from "./teams.ts";
import {
  addDays,
  formatCompactDateTime,
  formatDate,
  formatMaybeTimestamp,
  formatMlbPeriodLabel,
  formatNbaPeriodLabel,
  formatNflPeriodLabel,
  formatShortDate,
  isIsoLikeTimestamp,
  parseClockToSeconds,
} from "./times.ts";
import { t } from "./words.ts";

// BALLDONTLIE, the backup for the NBA, the NFL and MLB.

const BALLDONTLIE_BASE = {
  nba: "https://api.balldontlie.io/v1",
  nfl: "https://api.balldontlie.io/nfl/v1",
  mlb: "https://api.balldontlie.io/mlb/v1",
};

function balldontlieHeaders() {
  return { Authorization: balldontlieApiKey, Accept: "application/json" };
}

async function getBalldontlieTeams(sport) {
  if (!balldontlieApiKey) {
    throw new Error("Missing BALLDONTLIE API key");
  }

  const data = await fetchJson(`${BALLDONTLIE_BASE[sport]}/teams`, {
    headers: balldontlieHeaders(),
  });

  return Array.isArray(data?.data) ? data.data : [];
}

function findBalldontlieTeam(entity, teams) {
  return teams.find(
    (team) =>
      normalizeText(team.abbreviation) === normalizeText(entity.abbreviation) ||
      normalizeText(team.full_name || team.display_name || team.name) ===
        normalizeText(entity.canonicalName),
  );
}

async function fetchBalldontlieGames(sport, params) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        searchParams.append(`${key}[]`, String(item));
      }
      continue;
    }
    searchParams.set(key, String(value));
  }

  const data = await fetchJson(
    `${BALLDONTLIE_BASE[sport]}/games?${searchParams.toString()}`,
    {
      headers: balldontlieHeaders(),
    },
  );

  return Array.isArray(data?.data) ? data.data : [];
}

// BALLDONTLIE documents status_state as the lifecycle field on every sport;
// MLB's status also carries ESPN-style codes such as STATUS_FINAL. Anything
// else (delayed, unknown, missing) falls back to each sport's heuristics.
const BALLDONTLIE_STATES = new Map([
  ["scheduled", "scheduled"],
  ["in_progress", "live"],
  ["final", "final"],
  ["postponed", "warning"],
  ["canceled", "warning"],
  ["cancelled", "warning"],
  ["suspended", "warning"],
  ["abandoned", "warning"],
]);

function balldontlieState(game) {
  const lifecycle = String(game?.status_state ?? "").toLowerCase();
  const code = /^STATUS_(\w+)$/i.exec(String(game?.status ?? ""))?.[1]?.toLowerCase();
  return BALLDONTLIE_STATES.get(lifecycle) || BALLDONTLIE_STATES.get(code) || null;
}

function normalizeNbaGame(game) {
  const date = new Date(game?.datetime ?? game?.date);
  const status = String(game?.status ?? "");
  const scheduledStatus =
    formatCompactDateTime(date) ||
    formatMaybeTimestamp(game?.datetime) ||
    formatMaybeTimestamp(game?.date) ||
    formatMaybeTimestamp(status) ||
    "Scheduled";
  const scheduled =
    /\bET\b/i.test(status) ||
    status.toLowerCase() === "scheduled" ||
    isIsoLikeTimestamp(status) ||
    (game?.period ?? 0) === 0;
  const final = /^Final/i.test(status);
  const awayTeam =
    game?.visitor_team?.full_name || game?.visitor_team?.name || "Away";
  const homeTeam =
    game?.home_team?.full_name || game?.home_team?.name || "Home";
  const awayAbbr =
    game?.visitor_team?.abbreviation || getFallbackAbbreviation(awayTeam);
  const homeAbbr =
    game?.home_team?.abbreviation || getFallbackAbbreviation(homeTeam);
  const clockText =
    String(game?.time ?? "")
      .replace(/^Q\d+\s*/i, "")
      .trim() || "";
  const livePrefix =
    status && !/^live$/i.test(status) ? status : formatNbaPeriodLabel(game);
  const state = balldontlieState(game) || (game?.postponed
    ? "warning"
    : final
      ? "final"
      : scheduled
        ? "scheduled"
        : "live");

  return {
    state,
    competitionLabel: game?.postseason ? "NBA Playoffs" : "NBA",
    status:
      state === "scheduled"
        ? scheduledStatus
        : state === "live"
          ? [livePrefix, clockText || "Live"].filter(Boolean).join(" • ")
          : state === "final"
            ? "Final"
            : "Postponed",
    liveStatusPrefix: livePrefix,
    liveClockSeconds: parseClockToSeconds(clockText),
    awayTeam,
    homeTeam,
    awayAbbr,
    homeAbbr,
    awayBrand: buildTeamBrand({
      sport: "nba",
      abbreviation: awayAbbr,
      teamName: awayTeam,
    }),
    homeBrand: buildTeamBrand({
      sport: "nba",
      abbreviation: homeAbbr,
      teamName: homeTeam,
    }),
    awayScore: game?.visitor_team_score ?? "—",
    homeScore: game?.home_team_score ?? "—",
    meta: [
      formatShortDate(date),
      game?.postseason ? "Postseason" : "Regular season",
    ]
      .filter(Boolean)
      .join(" • "),
    sortDate: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
  };
}

function normalizeNflGame(game) {
  const date = new Date(game?.date);
  const status = String(game?.status ?? "");
  const scheduledStatus =
    formatCompactDateTime(date) ||
    formatMaybeTimestamp(game?.date) ||
    formatMaybeTimestamp(status) ||
    "Scheduled";
  const warning = /postponed|suspended|cancelled/i.test(status);
  const final = /^Final/i.test(status);
  const scheduled =
    !warning &&
    !final &&
    (/scheduled/i.test(status) || date.getTime() > Date.now());
  const state = balldontlieState(game) || (warning
    ? "warning"
    : final
      ? "final"
      : scheduled
        ? "scheduled"
        : "live");

  const awayTeam =
    game?.visitor_team?.full_name || game?.visitor_team?.name || "Away";
  const homeTeam =
    game?.home_team?.full_name || game?.home_team?.name || "Home";
  const awayAbbr =
    game?.visitor_team?.abbreviation || getFallbackAbbreviation(awayTeam);
  const homeAbbr =
    game?.home_team?.abbreviation || getFallbackAbbreviation(homeTeam);
  const clockText = String(game?.time ?? "").trim();
  const livePrefix = formatNflPeriodLabel(game);

  return {
    state,
    competitionLabel: game?.postseason
      ? "NFL Playoffs"
      : `NFL • Week ${game?.week ?? "?"}`,
    status:
      state === "warning"
        ? status || "Postponed"
        : state === "scheduled"
          ? scheduledStatus
          : state === "live"
            ? [livePrefix, clockText || status || "Live"]
                .filter(Boolean)
                .join(" • ")
            : "Final",
    liveStatusPrefix: livePrefix,
    liveClockSeconds: parseClockToSeconds(clockText),
    awayTeam,
    homeTeam,
    awayAbbr,
    homeAbbr,
    awayBrand: buildTeamBrand({
      sport: "nfl",
      abbreviation: awayAbbr,
      teamName: awayTeam,
    }),
    homeBrand: buildTeamBrand({
      sport: "nfl",
      abbreviation: homeAbbr,
      teamName: homeTeam,
    }),
    awayScore: game?.visitor_team_score ?? "—",
    homeScore: game?.home_team_score ?? "—",
    meta: [game?.venue, game?.summary].filter(Boolean).join(" • "),
    sortDate: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
  };
}

function normalizeMlbGame(game) {
  const date = new Date(game?.date ?? game?.datetime);
  const status = String(game?.status ?? "");
  const scheduledStatus =
    formatCompactDateTime(date) ||
    formatMaybeTimestamp(game?.datetime) ||
    formatMaybeTimestamp(game?.date) ||
    formatMaybeTimestamp(status) ||
    "Scheduled";
  // A finished game reports status "STATUS_FINAL", which the text checks
  // below would read as live.
  const lifecycle = balldontlieState(game);
  const warning = lifecycle
    ? lifecycle === "warning"
    : /postponed|suspended|cancelled/i.test(status);
  const final = lifecycle ? lifecycle === "final" : /^Final/i.test(status);
  const scheduled = lifecycle
    ? lifecycle === "scheduled"
    : !warning &&
      !final &&
      (status.toLowerCase() === "scheduled" ||
        isIsoLikeTimestamp(status) ||
        date.getTime() > Date.now());
  // MLB games name the visitors away_team and carry runs in *_team_data;
  // the NBA/NFL-style visitor_team and *_team_score remain the fallback.
  const away = game?.away_team || game?.visitor_team;
  const awayTeam =
    away?.full_name ||
    away?.display_name ||
    game?.away_team_name ||
    away?.name ||
    "Away";
  const homeTeam =
    game?.home_team?.full_name ||
    game?.home_team?.display_name ||
    game?.home_team_name ||
    game?.home_team?.name ||
    "Home";
  const awayAbbr =
    away?.abbreviation || getFallbackAbbreviation(awayTeam);
  const homeAbbr =
    game?.home_team?.abbreviation || getFallbackAbbreviation(homeTeam);

  // display_clock is the documented clock (always 0:00 in baseball); the
  // inning_state/inning_half/time fields are older fallbacks.
  const rawTime = String(game?.display_clock || game?.time || "").trim();
  const isTimeZero = rawTime === "0:00" || rawTime === "00:00";
  const time = isTimeZero ? "" : rawTime;

  const inningState = String(game?.inning_state || "").trim();
  const inningHalf = String(game?.inning_half || "").trim();

  const inningText =
    formatMlbPeriodLabel(game) ||
    (inningState && inningHalf
      ? `${inningHalf} ${inningState}`
      : inningState || inningHalf || time);

  return {
    state: warning
      ? "warning"
      : final
        ? "final"
        : scheduled
          ? "scheduled"
          : "live",
    competitionLabel: game?.postseason ? "MLB Playoffs" : "MLB",
    status: warning
      ? status || "Postponed"
      : final
        ? "Final"
        : scheduled
          ? scheduledStatus
          : inningText || "Live",
    awayTeam,
    homeTeam,
    awayAbbr,
    homeAbbr,
    awayBrand: buildTeamBrand({
      sport: "mlb",
      abbreviation: awayAbbr,
      teamName: awayTeam,
    }),
    homeBrand: buildTeamBrand({
      sport: "mlb",
      abbreviation: homeAbbr,
      teamName: homeTeam,
    }),
    awayScore: game?.away_team_data?.runs ?? game?.visitor_team_score ?? "—",
    homeScore: game?.home_team_data?.runs ?? game?.home_team_score ?? "—",
    meta: [
      formatShortDate(date),
      game?.postseason ? "Postseason" : "Regular season",
    ]
      .filter(Boolean)
      .join(" • "),
    sortDate: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
  };
}

export async function handleBalldontlieTeamOrLeagueQuery(parsed, sport) {
  if (!balldontlieApiKey) {
    return setupCard(
      "balldontlie",
      `${getSportDisplayName(sport)} ${t("setupBalldontlie")}`,
      t("addApiKeyBalldontlie"),
      sport,
    );
  }

  if (parsed.intent === "standings") {
    return limitCard(
      sport,
      `${getSportDisplayName(sport)} ${t("standings")}`,
      t("standingsUnsupportedBalldontlie"),
    );
  }

  const teams = await getBalldontlieTeams(sport);
  const now = new Date();

  if (parsed.kind === "league") {
    const params =
      sport === "nba"
        ? {
            start_date: formatDate(addDays(now, -1)),
            end_date: formatDate(addDays(now, 3)),
            per_page: 25,
          }
        : sport === "mlb"
          ? {
              dates: [0, 1, 2, 3].map((offset) =>
                formatDate(addDays(now, offset)),
              ),
              per_page: 50,
            }
          : {
              dates: [0, 1, 2, 3].map((offset) =>
                formatDate(addDays(now, offset)),
              ),
              per_page: 50,
            };

    const games = await fetchBalldontlieGames(sport, params);
    const normalizeGame =
      sport === "nba"
        ? normalizeNbaGame
        : sport === "nfl"
          ? normalizeNflGame
          : normalizeMlbGame;
    const normalizedGames = games.map(normalizeGame);
    const { focus, extras, gamesTitle } = pickFocusAndExtras(normalizedGames, { intent: parsed.intent });

    if (!focus) {
      return emptyCard(
        sport,
        getSportDisplayName(sport),
        t("noRecentGames"),
      );
    }

    return simpleCard({
      sport,
      provider: "balldontlie",
      query: parsed.query,
      intent: parsed.intent,
      refreshable: true,
      refreshMinIntervalMs: BALLDONTLIE_FREE_REFRESH_MS,
      eyebrow: t("sportsResults"),
      badge:
        focus.state === "live"
          ? t("live")
          : focus.state === "scheduled"
            ? t("tonight")
            : t("final"),
      badgeTone: toStatusTone(focus.state),
      title: `${getSportDisplayName(sport)} scoreboard`,
      subtitle: focus.meta,
      focusGame: focus,
      games: extras,
      gamesTitle,
      footer: { source: "BALLDONTLIE", url: "https://www.balldontlie.io/docs" },
    });
  }

  if (parsed.kind === "team") {
    const apiTeam = findBalldontlieTeam(parsed.team, teams);
      if (!apiTeam) {
        return emptyCard(
          sport,
          parsed.team.canonicalName,
          t("teamNotFound"),
        );
      }

    const params =
      sport === "nba"
        ? {
            team_ids: [apiTeam.id],
            start_date: formatDate(addDays(now, -7)),
            end_date: formatDate(addDays(now, 10)),
            per_page: 25,
          }
        : sport === "mlb"
          ? {
              team_ids: [apiTeam.id],
              dates: Array.from({ length: 21 }, (_, index) =>
                formatDate(addDays(now, index - 7)),
              ),
              per_page: 50,
            }
          : {
              team_ids: [apiTeam.id],
              dates: Array.from({ length: 21 }, (_, index) =>
                formatDate(addDays(now, index - 7)),
              ),
              per_page: 50,
            };

    let games = await fetchBalldontlieGames(sport, params);

    if (!games.length && sport === "nfl" && parsed.intent === "schedule") {
      games = await fetchBalldontlieGames(sport, {
        team_ids: [apiTeam.id],
        seasons: [now.getFullYear()],
        weeks: Array.from({ length: 18 }, (_, index) => index + 1),
        per_page: 100,
      });
    }

    const normalizeGame =
      sport === "nba"
        ? normalizeNbaGame
        : sport === "nfl"
          ? normalizeNflGame
          : normalizeMlbGame;
    const normalizedGames = games.map(normalizeGame);
    const { focus, extras, gamesTitle } = pickFocusAndExtras(normalizedGames, { intent: parsed.intent });

    if (!focus) {
      return emptyCard(
        sport,
        apiTeam.full_name || apiTeam.display_name || apiTeam.name,
        t("noRecentGamesInLookup"),
      );
    }

    return simpleCard({
      sport,
      provider: "balldontlie",
      query: parsed.query,
      intent: parsed.intent,
      refreshable: true,
      refreshMinIntervalMs: BALLDONTLIE_FREE_REFRESH_MS,
      eyebrow: t("sportsResults"),
      badge:
        focus.state === "live"
          ? t("live")
          : focus.state === "scheduled"
            ? t("nextGame")
            : t("latestResult"),
      badgeTone: toStatusTone(focus.state),
      title: apiTeam.full_name || apiTeam.display_name || apiTeam.name,
      subtitle: `${getSportDisplayName(sport)} team`,
      focusGame: focus,
      facts: [
        {
          label: t("conference"),
          value: apiTeam.conference || apiTeam.league || "",
        },
        {
          label: t("division"),
          value: apiTeam.division || apiTeam.league_abbreviation || "",
        },
      ],
      games: extras,
      gamesTitle,
      footer: { source: "BALLDONTLIE", url: "https://www.balldontlie.io/docs" },
    });
  }

  if (parsed.kind === "matchup") {
    const leftTeam = findBalldontlieTeam(parsed.left, teams);
    const rightTeam = findBalldontlieTeam(parsed.right, teams);

    if (!leftTeam || !rightTeam) {
      return emptyCard(
        sport,
        `${parsed.left.canonicalName} vs ${parsed.right.canonicalName}`,
        t("teamNotFoundInResponse"),
      );
    }

    const params =
      sport === "nba"
        ? {
            team_ids: [leftTeam.id, rightTeam.id],
            start_date: formatDate(addDays(now, -30)),
            end_date: formatDate(addDays(now, 45)),
            per_page: 50,
          }
        : sport === "mlb"
          ? {
              team_ids: [leftTeam.id, rightTeam.id],
              dates: Array.from({ length: 120 }, (_, index) =>
                formatDate(addDays(now, index - 60)),
              ),
              per_page: 100,
            }
          : {
              team_ids: [leftTeam.id, rightTeam.id],
              seasons: [now.getFullYear(), now.getFullYear() - 1],
              per_page: 100,
            };

    const games = await fetchBalldontlieGames(sport, params);
    const directGames = games.filter((game) => {
      // MLB calls the visitors away_team.
      const ids = [game?.home_team?.id, (game?.visitor_team ?? game?.away_team)?.id];
      return ids.includes(leftTeam.id) && ids.includes(rightTeam.id);
    });

    const normalizeGame =
      sport === "nba"
        ? normalizeNbaGame
        : sport === "nfl"
          ? normalizeNflGame
          : normalizeMlbGame;
    const normalizedGames = directGames.map(normalizeGame);
    const { focus, extras, gamesTitle } = pickFocusAndExtras(normalizedGames, { intent: parsed.intent });

    if (!focus) {
      return emptyCard(
        sport,
        `${leftTeam.full_name || leftTeam.display_name || leftTeam.name} vs ${
          rightTeam.full_name || rightTeam.display_name || rightTeam.name
        }`,
        t("noMeetingFoundShort"),
      );
    }

    return simpleCard({
      sport,
      provider: "balldontlie",
      query: parsed.query,
      intent: parsed.intent,
      refreshable: true,
      refreshMinIntervalMs: BALLDONTLIE_FREE_REFRESH_MS,
      eyebrow: t("sportsResults"),
      badge:
        focus.state === "live"
          ? t("live")
          : focus.state === "scheduled"
            ? t("upcoming")
            : t("latestMeeting"),
      badgeTone: toStatusTone(focus.state),
      title: `${leftTeam.full_name || leftTeam.display_name || leftTeam.name} vs ${
        rightTeam.full_name || rightTeam.display_name || rightTeam.name
      }`,
      subtitle: `${getSportDisplayName(sport)} matchup`,
      focusGame: focus,
      games: extras,
      gamesTitle,
      footer: { source: "BALLDONTLIE", url: "https://www.balldontlie.io/docs" },
    });
  }

  return emptyCard(
    sport,
    sport === "nba" ? "Basketball" : sport === "nfl" ? "Football" : "Baseball",
    t("queryUnsupported"),
  );
}
