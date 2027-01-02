import { pickEspnAutoFocusGame } from "./espn.ts";
import { buildTeamBrand, getFallbackAbbreviation } from "./logos.ts";
import { emptyCard, pickFocusAndExtras, setupCard, simpleCard, toStatusTone } from "./models.ts";
import { normalizeSoccerName } from "./names.ts";
import { fetchJson } from "./requests.ts";
import { footballDataApiKey, preferredSoccerCompetitions } from "./settings.ts";
import { getWorldCupCompetition, SOCCER_COMPETITIONS } from "./teams.ts";
import { addDays, formatDate, formatDisplayTime } from "./times.ts";
import { t } from "./words.ts";

// football-data.org, the backup for soccer.

const FOOTBALL_DATA_BASE = "https://api.football-data.org/v4";

function footballDataHeaders() {
  return { "X-Auth-Token": footballDataApiKey, Accept: "application/json" };
}

async function getSoccerCompetitionTeams(competitionCode) {
  if (!footballDataApiKey) {
    throw new Error("Missing football-data.org API key");
  }

  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/competitions/${competitionCode}/teams`,
    {
      headers: footballDataHeaders(),
    },
  );

  return Array.isArray(data?.teams) ? data.teams : [];
}

function scoreSoccerTeamMatch(entity, apiTeam) {
  // Only the searched team's names: comparing the API team with its own
  // names gave every team a perfect score, so the longest name always won.
  const aliases = [
    entity.canonicalName,
    ...(entity.aliases ?? []),
  ].filter(Boolean);

  const apiVariants = [
    normalizeSoccerName(apiTeam?.name ?? ""),
    normalizeSoccerName(apiTeam?.shortName ?? ""),
    normalizeSoccerName(apiTeam?.tla ?? ""),
  ];

  let score = 0;
  for (const alias of aliases) {
    const normalizedAlias = normalizeSoccerName(alias);
    if (!normalizedAlias) continue;
    for (const variant of apiVariants) {
      if (!variant) continue;
      if (variant === normalizedAlias)
        score = Math.max(score, 200 + normalizedAlias.length);
      else if (` ${variant} `.includes(` ${normalizedAlias} `)) {
        score = Math.max(score, 120 + normalizedAlias.length);
      } else if (` ${normalizedAlias} `.includes(` ${variant} `)) {
        score = Math.max(score, 80 + variant.length);
      }
    }
  }

  return score;
}

function findSoccerTeam(entity, teams) {
  let best = null;

  for (const team of teams) {
    const score = scoreSoccerTeamMatch(entity, team);
    if (!best || score > best.score) {
      best = { team, score };
    }
  }

  return best?.score >= 120 ? best.team : null;
}

async function fetchSoccerTeamMatches(teamId, options = {}) {
  const params = new URLSearchParams();
  if (options.dateFrom) params.set("dateFrom", options.dateFrom);
  if (options.dateTo) params.set("dateTo", options.dateTo);
  if (options.limit) params.set("limit", String(options.limit));

  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/teams/${teamId}/matches?${params.toString()}`,
    {
      headers: footballDataHeaders(),
    },
  );

  return Array.isArray(data?.matches) ? data.matches : [];
}

async function fetchSoccerCompetitionMatches(competitionCode, options = {}) {
  const params = new URLSearchParams();
  if (options.dateFrom) params.set("dateFrom", options.dateFrom);
  if (options.dateTo) params.set("dateTo", options.dateTo);

  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/competitions/${competitionCode}/matches?${params.toString()}`,
    {
      headers: footballDataHeaders(),
    },
  );

  return Array.isArray(data?.matches) ? data.matches : [];
}

async function fetchSoccerStandings(competitionCode) {
  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/competitions/${competitionCode}/standings`,
    {
      headers: footballDataHeaders(),
    },
  );

  const total = Array.isArray(data?.standings)
    ? (data.standings.find((standing) => standing.type === "TOTAL") ??
      data.standings[0])
    : null;

  return Array.isArray(total?.table) ? total.table : [];
}

function normalizeSoccerMatch(match) {
  const utcDate = match?.utcDate ? new Date(match.utcDate) : null;
  const status = String(match?.status ?? "");
  // football-data.org v4 statuses: extra time and shootouts are still live,
  // and an awarded result is final.
  const state = /IN_PLAY|LIVE|PAUSED|EXTRA_TIME|PENALTY_SHOOTOUT/.test(status)
    ? "live"
    : /FINISHED|AWARDED/.test(status)
      ? "final"
      : /POSTPONED|SUSPENDED|CANCELLED/.test(status)
        ? "warning"
        : "scheduled";

  const score = match?.score?.fullTime ?? {};
  const awayTeam =
    match?.awayTeam?.shortName || match?.awayTeam?.name || "Away";
  const homeTeam =
    match?.homeTeam?.shortName || match?.homeTeam?.name || "Home";
  const awayAbbr = match?.awayTeam?.tla || getFallbackAbbreviation(awayTeam);
  const homeAbbr = match?.homeTeam?.tla || getFallbackAbbreviation(homeTeam);

  const metaBits = [
    match?.stage,
    match?.group,
    match?.matchday ? `Matchday ${match.matchday}` : "",
    match?.venue,
  ].filter(Boolean);

  return {
    state,
    competitionLabel:
      match?.competition?.name ||
      SOCCER_COMPETITIONS.find((item) => item.code === match?.competition?.code)
        ?.name ||
      "Soccer",
    status:
      state === "scheduled"
        ? formatDisplayTime(utcDate)
        : state === "live"
          ? "Live"
          : state === "final"
            ? "Final"
            : status.replace(/_/g, " "),
    awayTeam,
    homeTeam,
    awayAbbr,
    homeAbbr,
    awayBrand: buildTeamBrand({
      sport: "soccer",
      abbreviation: awayAbbr,
      teamName: awayTeam,
      crestUrl: match?.awayTeam?.crest,
    }),
    homeBrand: buildTeamBrand({
      sport: "soccer",
      abbreviation: homeAbbr,
      teamName: homeTeam,
      crestUrl: match?.homeTeam?.crest,
    }),
    awayScore: score.away ?? "—",
    homeScore: score.home ?? "—",
    meta: metaBits.join(" • "),
    sortDate: utcDate ? utcDate.getTime() : 0,
    providerFixtureId: match?.id ? String(match.id) : "",
  };
}

function buildStandingsModel(competitionName, standings, highlightTeamName) {
  const rows = standings.slice(0, 6).map((row) => ({
    position: String(row.position ?? ""),
    team: row.team?.shortName || row.team?.name || "",
    played: String(row.playedGames ?? ""),
    goalDiff: String(row.goalDifference ?? ""),
    points: String(row.points ?? ""),
    highlight:
      normalizeSoccerName(row.team?.name ?? "") ===
        normalizeSoccerName(highlightTeamName ?? "") ||
      normalizeSoccerName(row.team?.shortName ?? "") ===
        normalizeSoccerName(highlightTeamName ?? ""),
  }));

  const highlightedOutsideTop = highlightTeamName
    ? standings.find(
        (row) =>
          normalizeSoccerName(row.team?.name ?? "") ===
            normalizeSoccerName(highlightTeamName) ||
          normalizeSoccerName(row.team?.shortName ?? "") ===
            normalizeSoccerName(highlightTeamName),
      )
    : null;

  if (highlightedOutsideTop && !rows.some((row) => row.highlight)) {
    rows.push({
      position: String(highlightedOutsideTop.position ?? ""),
      team:
        highlightedOutsideTop.team?.shortName ||
        highlightedOutsideTop.team?.name ||
        "",
      played: String(highlightedOutsideTop.playedGames ?? ""),
      goalDiff: String(highlightedOutsideTop.goalDifference ?? ""),
      points: String(highlightedOutsideTop.points ?? ""),
      highlight: true,
    });
  }

  return {
    title: `${competitionName} table`,
    rows,
  };
}

export async function handleSoccerQuery(parsedQuery) {
  let parsed = { ...parsedQuery };
  if (parsed.kind === "worldCup") {
    parsed.kind = "competition";
    parsed.competition = parsed.competition || getWorldCupCompetition();
  } else if (parsed.kind === "worldCupTeam") {
    parsed.kind = "team";
  } else if (parsed.kind === "worldCupMatchup") {
    parsed.kind = "matchup";
  }

  if (!footballDataApiKey) {
    return setupCard(
      "soccer",
      t("setupSoccer"),
      t("addApiKeySoccer"),
      "soccer",
    );
  }

  if (parsed.kind === "competition") {
    if (parsed.intent === "standings") {
      const standings = await fetchSoccerStandings(parsed.competition.code);
      if (!standings.length) {
        return emptyCard(
          "soccer",
          parsed.competition.name,
          t("noStandings"),
        );
      }

      return simpleCard({
        sport: "soccer",
        provider: "football-data",
        query: parsed.query,
        intent: parsed.intent,
        eyebrow: t("sportsResults"),
        badge: t("standings"),
        badgeTone: "scheduled",
        title: parsed.competition.name,
        subtitle: t("standings"),
        standings: buildStandingsModel(parsed.competition.name, standings),
        footer: { source: "football-data.org", url: "https://www.football-data.org/" },
      });
    }

    const now = new Date();
    const matches = await fetchSoccerCompetitionMatches(
      parsed.competition.code,
      {
        dateFrom: formatDate(addDays(now, -1)),
        dateTo: formatDate(addDays(now, 5)),
      },
    );
    const normalizedGames = matches.map(normalizeSoccerMatch);
    const { focus, extras, gamesTitle } = pickFocusAndExtras(normalizedGames, { intent: parsed.intent });

    if (!focus) {
      return emptyCard(
        "soccer",
        parsed.competition.name,
        t("noFixtures"),
      );
    }

    return simpleCard({
      sport: "soccer",
      provider: "football-data",
      query: parsed.query,
      intent: parsed.intent,
      eyebrow: t("sportsResults"),
      badge:
        focus.state === "live"
          ? t("live")
          : focus.state === "scheduled"
            ? t("upcoming")
            : t("final"),
      badgeTone: toStatusTone(focus.state),
      title: parsed.competition.name,
      subtitle: focus.meta,
      focusGame: focus,
      games: extras,
      gamesTitle,
      footer: { source: "football-data.org", url: "https://www.football-data.org/" },
    });
  }

  if (parsed.kind === "league" && parsed.competition) {
    return handleSoccerQuery({
      ...parsed,
      kind: "competition",
      competition: parsed.competition,
      intent: parsed.intent,
    });
  }

  const competitionCode =
    parsed.kind === "team"
      ? parsed.team.competitionCode
      : parsed.competition?.code ||
        parsed.left?.competitionCode ||
        preferredSoccerCompetitions[0];

  const teams = await getSoccerCompetitionTeams(competitionCode);

  if (parsed.kind === "team") {
    const apiTeam = findSoccerTeam(parsed.team, teams);
    if (!apiTeam) {
      return emptyCard(
        "soccer",
        parsed.team.canonicalName,
        t("clubNotFound"),
        t("ambiguousTeamHint"),
      );
    }

    const now = new Date();
    const matches = await fetchSoccerTeamMatches(apiTeam.id, {
      dateFrom: formatDate(addDays(now, -14)),
      dateTo: formatDate(addDays(now, 14)),
      limit: 8,
    });
    const normalizedGames = matches.map(normalizeSoccerMatch);
    const { focus, extras, gamesTitle } = pickFocusAndExtras(normalizedGames, { intent: parsed.intent });
    const facts = [
      { label: t("team"), value: apiTeam.shortName || apiTeam.name },
      {
        label: t("league"),
        value: parsed.competition?.name || apiTeam.area?.name || t("soccerSport"),
      },
      { label: t("venue"), value: apiTeam.venue || "" },
    ];

    let standingsModel = null;
    if (parsed.intent === "standings" || parsed.intent === "score") {
      const standings = await fetchSoccerStandings(competitionCode);
      if (standings.length) {
        standingsModel = buildStandingsModel(
          parsed.competition?.name || "League",
          standings,
          apiTeam.name,
        );
      }
    }

    if (!focus) {
      return emptyCard(
        "soccer",
        apiTeam.shortName || apiTeam.name,
        t("noRecentMatches"),
      );
    }

    return simpleCard({
      sport: "soccer",
      provider: "football-data",
      query: parsed.query,
      intent: parsed.intent,
      eyebrow: t("sportsResults"),
      badge:
        focus.state === "live"
          ? t("live")
          : focus.state === "scheduled"
            ? t("nextMatch")
            : t("latestResult"),
      badgeTone: toStatusTone(focus.state),
      title: apiTeam.shortName || apiTeam.name,
      subtitle: parsed.competition?.name || apiTeam.area?.name || t("soccerSport"),
      focusGame: focus,
      facts,
      games: extras,
      gamesTitle,
      standings: standingsModel,
      footer: { source: "football-data.org", url: "https://www.football-data.org/" },
    });
  }

  if (parsed.kind === "matchup") {
    const leftTeam = findSoccerTeam(parsed.left, teams);
    const rightTeam = findSoccerTeam(parsed.right, teams);

    if (!leftTeam || !rightTeam) {
      return emptyCard(
        "soccer",
        `${parsed.left.canonicalName} vs ${parsed.right.canonicalName}`,
        t("clubNotFoundInSameComp"),
      );
    }

    const matches = await fetchSoccerTeamMatches(leftTeam.id, {
      dateFrom: formatDate(addDays(new Date(), -60)),
      dateTo: formatDate(addDays(new Date(), 60)),
      limit: 20,
    });

    const meetings = matches.filter((match) => {
      const homeName = normalizeSoccerName(match?.homeTeam?.name ?? "");
      const awayName = normalizeSoccerName(match?.awayTeam?.name ?? "");
      const leftName = normalizeSoccerName(leftTeam.name ?? "");
      const rightName = normalizeSoccerName(rightTeam.name ?? "");
      return (
        (homeName === leftName && awayName === rightName) ||
        (homeName === rightName && awayName === leftName)
      );
    });
    // The window holds up to four months of meetings: pick the live one, a
    // recent result or the next one, as ESPN does, not simply the earliest.
    const normalizedMeetings = meetings.map(normalizeSoccerMatch);
    const picked = pickEspnAutoFocusGame(normalizedMeetings, { intent: parsed.intent });
    const headToHead = meetings[Math.max(0, normalizedMeetings.indexOf(picked))];

    if (!headToHead) {
      return emptyCard(
        "soccer",
        `${leftTeam.shortName || leftTeam.name} vs ${
          rightTeam.shortName || rightTeam.name
        }`,
        t("noMeetingFound"),
      );
    }

    const normalized = normalizeSoccerMatch(headToHead);
    return simpleCard({
      sport: "soccer",
      provider: "football-data",
      query: parsed.query,
      intent: parsed.intent,
      eyebrow: t("sportsResults"),
      badge:
        normalized.state === "live"
          ? t("live")
          : normalized.state === "scheduled"
            ? t("upcoming")
            : t("latestMeeting"),
      badgeTone: toStatusTone(normalized.state),
      title: `${leftTeam.shortName || leftTeam.name} vs ${
        rightTeam.shortName || rightTeam.name
      }`,
      subtitle:
        parsed.competition?.name || headToHead?.competition?.name || t("soccerSport"),
      focusGame: normalized,
      facts: [
        {
          label: t("competition"),
          value:
            headToHead?.competition?.name || parsed.competition?.name || "",
        },
        { label: t("stage"), value: headToHead?.stage || "" },
        { label: t("venue"), value: headToHead?.venue || "" },
      ],
      footer: { source: "football-data.org", url: "https://www.football-data.org/" },
    });
  }

  return emptyCard(
    "soccer",
    "Soccer",
    t("queryUnsupported"),
  );
}
