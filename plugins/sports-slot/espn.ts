import { extractLineups } from "./lineups.ts";
import { buildTeamBrand, getBrandColorForTeam, getFallbackAbbreviation, getLogoUrlForTeam } from "./logos.ts";
import {
  emptyCard,
  getLiveBadgeLabel,
  RECENT_FINAL_FOCUS_MS,
  toStatusTone,
  UPCOMING_ONLY_WINDOW_MS,
} from "./models.ts";
import { normalizeSoccerName, normalizeText } from "./names.ts";
import { ESPN_LIVE_REFRESH_MS, fetchJson, providerJsonCache } from "./requests.ts";
import { getSportDisplayName, isClub } from "./teams.ts";
import { extractMatchTimeline, extractPenaltyShootout, extractSoccerGoals } from "./timeline.ts";
import { formatDisplayTime } from "./times.ts";
import { t } from "./words.ts";
import { getWorldCupGroupForTeam, isWorldCupQuery } from "./world-cup-2026.ts";

// ESPN, which answers first and needs no key.

// 2-3 letter aliases that are distinctive on their own. Every other short
// code ("was", "new", "as", "mil", "liv", "ind") needs a sport or league word
// next to it, or a matchup, before it can stand for a team.
// ESPN answers a date range with an error, and a whole year with every match.
const WORLD_CUP_DATES = "2026";

const ESPN_SOCCER_LEAGUES = {
  WC: "fifa.world",
  PL: "eng.1",
  PD: "esp.1",
  BL1: "ger.1",
  SA: "ita.1",
  FL1: "fra.1",
  CL: "uefa.champions",
  BL2: "ger.2",
  BSA: "bra.1",
  PPL: "por.1",
  DED: "ned.1",
  TUR: "tur.1",
  RPL: "rus.1",
  MX: "mex.1",
  ARG: "arg.1",
};

function getEspnSportAndLeague(parsed) {
  if (parsed.sport === "soccer") {
    const code = parsed.competition?.code || parsed.team?.competitionCode || parsed.left?.competitionCode || "WC";
    const league = ESPN_SOCCER_LEAGUES[code] || "fifa.world";
    return { sport: "soccer", league };
  }
  if (parsed.sport === "nba") return { sport: "basketball", league: "nba" };
  if (parsed.sport === "nfl") return { sport: "football", league: "nfl" };
  if (parsed.sport === "mlb") return { sport: "baseball", league: "mlb" };
  if (parsed.sport === "hockey") return { sport: "hockey", league: "nhl" };
  return null;
}

async function fetchEspnScoreboard(sport, league, dates = null) {
  const season = dates ? `?dates=${encodeURIComponent(dates)}&limit=200` : "";
  return fetchJson(`https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard${season}`);
}

async function fetchEspnStandings(sport, league) {
  const url = `https://site.api.espn.com/apis/v2/sports/${sport}/${league}/standings`;
  return fetchJson(url);
}

const espnTeamScheduleUrl = (sport, league, teamId) =>
  `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${teamId}/schedule`;

async function fetchEspnTeamSchedule(sport, league, teamId) {
  return fetchJson(espnTeamScheduleUrl(sport, league, teamId));
}

// ESPN lists a soccer team's played matches in one place, and the running and coming ones in another, which has all
// competitions under "all". Every other sport has the whole season in one list.
async function fetchEspnTeamEvents(parsed, sport, league, teamId) {
  const wantsNext = parsed.intent === "schedule" || parsed.wantsNext;
  const hasRunning = parsed.intent === "score" && isClub(parsed.team);
  const fetchPlayed = async () => (await fetchEspnTeamSchedule(sport, league, teamId))?.events || [];
  if (sport !== "soccer" || !(wantsNext || hasRunning) || isWorldCupQuery(normalizeText(parsed.query))) return fetchPlayed();

  const fetchComing = async () => (await fetchJson(`${espnTeamScheduleUrl(sport, "all", teamId)}?fixture=true`))?.events || [];
  if (wantsNext) return fetchComing();
  const [played, coming] = await Promise.all([fetchPlayed(), fetchComing().catch(() => [])]);
  const typeOf = (event) => event.competitions?.[0]?.status?.type || {};
  // The match moves to the played list when it ends, so an older copy of that list would bring the previous one back.
  if (coming.some((event) => typeOf(event).state === "in")) await providerJsonCache.forget(espnTeamScheduleUrl(sport, league, teamId));
  const isPlayed = new Set(played.map((event) => event.id));
  const started = coming.filter((event) => (typeOf(event).state === "in" || typeOf(event).completed) && !isPlayed.has(event.id));
  return started.length || played.length ? [...started, ...played] : coming;
}

async function fetchEspnTeamRoster(sport, league, teamId) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams/${teamId}/roster`;
  return fetchJson(url);
}

async function fetchEspnSummary(sport, league, eventId) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/summary?event=${eventId}`;
  return fetchJson(url);
}

const ESPN_STATS_KEYS = {
  soccer: [
    { name: "possessionPct", label: "Possession" },
    { name: "totalShots", label: "Shots" },
    { name: "shotsOnTarget", label: "Shots on goal" },
    { name: "wonCorners", label: "Corner kicks" },
    { name: "totalPasses", label: "Total passes" },
    { name: "passPct", label: "Passing accuracy" },
    { name: "offsides", label: "Offsides" },
    { name: "foulsCommitted", label: "Fouls" },
    { name: "yellowCards", label: "Yellow cards" },
    { name: "redCards", label: "Red cards" },
    { name: "shotPct", label: "Shot accuracy" },
    { name: "saves", label: "Saves" },
    { name: "accuratePasses", label: "Accurate passes" },
    { name: "blockedShots", label: "Blocked shots" },
    { name: "totalCrosses", label: "Crosses" },
    { name: "accurateCrosses", label: "Accurate crosses" },
    { name: "totalLongBalls", label: "Long balls" },
    { name: "accurateLongBalls", label: "Accurate long balls" },
    { name: "effectiveTackles", label: "Tackles won" },
    { name: "totalTackles", label: "Total tackles" },
    { name: "interceptions", label: "Interceptions" },
    { name: "effectiveClearance", label: "Clearances" },
    { name: "penaltyKickGoals", label: "Penalty goals" },
  ],
  nba: [
    { name: "fieldGoalPct", label: "Field Goal %" },
    { name: "threePointFieldGoalPct", label: "3-Point %" },
    { name: "freeThrowPct", label: "Free Throw %" },
    { name: "rebounds", label: "Rebounds" },
    { name: "assists", label: "Assists" },
    { name: "steals", label: "Steals" },
    { name: "blocks", label: "Blocks" },
    { name: "turnovers", label: "Turnovers" },
    { name: "fastBreakPoints", label: "Fast Break Points" },
    { name: "pointsInPaint", label: "Points in Paint" },
    { name: "personalFouls", label: "Fouls" },
  ],
  nfl: [
    { name: "firstDowns", label: "First Downs" },
    { name: "thirdDownEff", label: "3rd Down Eff" },
    { name: "fourthDownEff", label: "4th Down Eff" },
    { name: "totalYards", label: "Total Yards" },
    { name: "rushingYards", label: "Rushing Yards" },
    { name: "netPassingYards", label: "Passing Yards" },
    { name: "sacksYardsLost", label: "Sacks-Yards Lost" },
    { name: "turnovers", label: "Turnovers" },
    { name: "totalPenaltiesYards", label: "Penalties-Yards" },
    { name: "possessionTime", label: "Possession Time" },
  ],
  mlb: [
    { name: "runs", label: "Runs" },
    { name: "hits", label: "Hits" },
    { name: "errors", label: "Errors" },
    { name: "homeRuns", label: "Home Runs" },
    { name: "strikeouts", label: "Strikeouts" },
    { name: "walks", label: "Walks" },
    { name: "leftOnBase", label: "Left on Base" },
  ],
  hockey: [
    { name: "shotsOnGoal", label: "Shots on Goal" },
    { name: "blockedShots", label: "Blocked Shots" },
    { name: "hits", label: "Hits" },
    { name: "powerPlayGoals", label: "Power Play Goals" },
    { name: "penaltyMinutes", label: "Penalty Minutes" },
    { name: "faceOffWinPct", label: "Faceoff Win %" },
    { name: "giveaways", label: "Giveaways" },
    { name: "takeaways", label: "Takeaways" },
  ],
};

function extractMatchFacts(summaryData) {
  const gameInfo = summaryData?.gameInfo || {};
  const headerComp = summaryData?.header?.competitions?.[0] || {};
  const broadcasts = [
    ...(summaryData?.broadcasts || []),
    ...(headerComp.broadcasts || []),
  ]
    .map((item) => item.media?.shortName || item.media?.name || item.names?.[0])
    .filter(Boolean);
  const uniqueBroadcasts = [...new Set(broadcasts)];
  const officials = (gameInfo.officials || [])
    .map((official) => official.displayName || official.fullName)
    .filter(Boolean);
  const venueBits = [
    gameInfo.venue?.fullName,
    gameInfo.venue?.address?.city,
    gameInfo.venue?.address?.country,
  ].filter(Boolean);

  const facts = [];
  if (venueBits.length) {
    facts.push({ label: t("venue"), value: venueBits.join(", ") });
  }
  if (gameInfo.attendance) {
    facts.push({
      label: "Attendance",
      value: Number(gameInfo.attendance).toLocaleString(),
    });
  }
  if (officials[0]) {
    facts.push({ label: "Referee", value: officials[0] });
  }
  if (uniqueBroadcasts.length) {
    facts.push({ label: "Broadcast", value: uniqueBroadcasts.join(" • ") });
  }
  const weather = headerComp.weather?.displayValue || headerComp.weather?.conditionId;
  if (weather) {
    facts.push({ label: "Weather", value: String(weather) });
  }
  return facts;
}

function teamFormBlockMatchesFocus(block, needles) {
  const blockNeedles = [block.abbreviation, block.team]
    .map(normalizeText)
    .filter(Boolean);
  return blockNeedles.some((candidate) =>
    needles.some(
      (needle) =>
        candidate === needle ||
        candidate.includes(needle) ||
        needle.includes(candidate),
    ),
  );
}

function orderTeamFormForMatch(teamForm, focusGame) {
  if (!teamForm?.length || !focusGame) return teamForm ?? [];

  const awayNeedles = [focusGame.awayAbbr, focusGame.awayTeam]
    .map(normalizeText)
    .filter(Boolean);
  const homeNeedles = [focusGame.homeAbbr, focusGame.homeTeam]
    .map(normalizeText)
    .filter(Boolean);

  const awayBlock = teamForm.find((block) =>
    teamFormBlockMatchesFocus(block, awayNeedles),
  );
  const homeBlock = teamForm.find((block) =>
    teamFormBlockMatchesFocus(block, homeNeedles),
  );

  const ordered = [];
  if (homeBlock) ordered.push(homeBlock);
  if (awayBlock) ordered.push(awayBlock);
  for (const block of teamForm) {
    if (block !== awayBlock && block !== homeBlock) ordered.push(block);
  }

  return ordered.length ? ordered : teamForm;
}

function extractTeamForm(summaryData) {
  return (summaryData?.lastFiveGames || []).map((block) => ({
    team: block.team?.displayName || block.team?.abbreviation || "Team",
    abbreviation: block.team?.abbreviation || "",
    events: (block.events || []).slice(0, 5).map((event) => ({
      result: event.gameResult || "—",
      opponent: event.opponent?.displayName || event.opponent?.abbreviation || "",
      score: event.score || `${event.homeTeamScore || "0"}-${event.awayTeamScore || "0"}`,
      competition: event.competitionName || event.leagueAbbreviation || "",
      dateLabel: event.gameDate ? formatDisplayTime(new Date(event.gameDate)) : "",
    })),
  }));
}

function extractHeadToHead(summaryData) {
  return (summaryData?.headToHeadGames || []).flatMap((block) =>
    (block.events || []).map((event) => ({
      dateLabel: event.gameDate ? formatDisplayTime(new Date(event.gameDate)) : "",
      date: event.gameDate || "",
      label: [
        block.team?.abbreviation || block.team?.displayName,
        event.atVs,
        event.opponent?.abbreviation || event.opponent?.displayName,
      ]
        .filter(Boolean)
        .join(" "),
      score: event.score || "",
      competition: event.competitionName || event.roundName || "",
    })),
  );
}

function buildEspnSummaryEnrichment(summaryData, focusGame, sport) {
  if (!summaryData || !focusGame) {
    return {
      teamStats: [],
      timeline: [],
      matchFacts: [],
      teamForm: [],
      headToHead: [],
      lineups: [],
    };
  }

  if (sport === "soccer") {
    focusGame.goals = extractSoccerGoals(
      summaryData,
      focusGame.awayTeamId,
      focusGame.homeTeamId,
    );
    focusGame.penaltyShootout = extractPenaltyShootout(summaryData, focusGame);
  }

  return {
    teamStats: parseEspnStats(
      summaryData.boxscore,
      focusGame.awayAbbr,
      focusGame.homeAbbr,
      sport,
    ),
    timeline: extractMatchTimeline(summaryData, sport),
    matchFacts: extractMatchFacts(summaryData),
    teamForm: orderTeamFormForMatch(extractTeamForm(summaryData), focusGame),
    headToHead: extractHeadToHead(summaryData),
    lineups: extractLineups(summaryData, sport),
  };
}

function buildEspnExtrasList(events, focusGameId, limitOrOptions = 24) {
  if (typeof limitOrOptions === "number") {
    const extras = events.filter((event) => event.id !== focusGameId);
    const live = extras.filter((event) => event.state === "live");
    const upcoming = extras
      .filter((event) => event.state === "scheduled")
      .sort((a, b) => a.sortDate - b.sortDate);
    const completed = extras
      .filter((event) => event.state === "final")
      .sort((a, b) => b.sortDate - a.sortDate);
    return [...live, ...upcoming, ...completed]
      .slice(0, limitOrOptions)
      .map((event) => mapEspnExtraGame(event));
  }

  const pastLimit = limitOrOptions.pastLimit ?? 4;
  const futureLimit = limitOrOptions.futureLimit ?? 4;
  const extras = events.filter((event) => event.id !== focusGameId);
  const seen = new Set();
  const picked = [];

  const addEvent = (event) => {
    if (!event || seen.has(event.id)) return;
    seen.add(event.id);
    picked.push(event);
  };

  for (const event of extras
    .filter((item) => item.state === "live")
    .sort((a, b) => b.sortDate - a.sortDate)) {
    if (picked.length >= pastLimit) break;
    addEvent(event);
  }

  for (const event of extras
    .filter((item) => item.state === "final")
    .sort((a, b) => b.sortDate - a.sortDate)) {
    if (picked.length >= pastLimit) break;
    addEvent(event);
  }

  const futureStart = picked.length;
  for (const event of extras
    .filter((item) => item.state === "scheduled")
    .sort((a, b) => a.sortDate - b.sortDate)) {
    if (picked.length - futureStart >= futureLimit) break;
    addEvent(event);
  }

  return picked.map((event) => mapEspnExtraGame(event));
}

export function pickEspnAutoFocusGame(events = [], { intent = "", now = Date.now() } = {}) {
  const liveGames = events.filter((event) => event.state === "live");
  const upcomingGames = events
    .filter((event) => event.state === "scheduled")
    .sort((a, b) => a.sortDate - b.sortDate);
  const completedGames = events
    .filter((event) => event.state === "final")
    .sort((a, b) => b.sortDate - a.sortDate);

  // "lakers score" the morning after a game wants that result, not a
  // tip-off two days away; schedule queries still lead with the next game.
  // Matchups use the shorter window findMatchInEvents applies on ESPN. The
  // football-data.org and BALLDONTLIE fallbacks share this rule.
  const latestFinal = completedGames[0];
  const finalAge = latestFinal?.sortDate ? now - latestFinal.sortDate : Infinity;
  const recentWindow =
    intent === "score" ? RECENT_FINAL_FOCUS_MS : intent === "matchup" ? UPCOMING_ONLY_WINDOW_MS : -1;
  if (finalAge >= 0 && finalAge <= recentWindow) {
    return liveGames[0] || latestFinal;
  }

  return liveGames[0] || upcomingGames[0] || completedGames[0] || null;
}

function getSportsBrowseOptions(context = {}) {
  const focusEventId = String(context?.sportsFocusEventId ?? "").trim();
  const defaultEventId = String(context?.sportsDefaultEventId ?? "").trim();
  return { focusEventId, defaultEventId };
}

function resolveEspnFocusSelection(events = [], options = {}) {
  const autoFocusGame = pickEspnAutoFocusGame(events, options);
  const defaultFocusGameId = options.defaultEventId || autoFocusGame?.id || "";

  if (!options.focusEventId) {
    const focusGame = options.defaultEventId
      ? events.find((event) => String(event.id) === String(options.defaultEventId)) ||
        autoFocusGame
      : autoFocusGame;
    return { focusGame, defaultFocusGameId, autoFocusGame };
  }

  const focusGame =
    events.find((event) => String(event.id) === String(options.focusEventId)) ||
    autoFocusGame;

  return { focusGame, defaultFocusGameId, autoFocusGame };
}

function mapEspnExtraGame(event) {
  return {
    id: event.id ? String(event.id) : "",
    label:
      event.state === "live"
        ? "Live"
        : event.state === "scheduled"
          ? "Next"
          : "Recent",
    state: event.state,
    status: event.status,
    sortDate: event.sortDate || 0,
    awayTeam: event.awayTeam,
    homeTeam: event.homeTeam,
    awayAbbr: event.awayAbbr,
    homeAbbr: event.homeAbbr,
    awayBrand: event.awayBrand,
    homeBrand: event.homeBrand,
    score:
      event.state === "scheduled"
        ? ""
        : `${event.homeScore} - ${event.awayScore}`,
    // Schedule tiles all share the card's league, so only a stage name is
    // worth repeating on each one.
    meta: [event.subLabel, event.meta, event.competitionStage]
      .filter(Boolean)
      .join(" • "),
  };
}

export function normalizeEspnScoreValue(score) {
  const value =
    score && typeof score === "object"
      ? score.displayValue ?? score.value ?? score.score
      : score;
  return value == null || value === "" ? "—" : String(value);
}

// ESPN tags ordinary fixtures with a "Standard" competition type; only a
// real stage name (playoffs, knockout rounds) is worth showing over the league.
function getEspnCompetitionStage(event) {
  const type = event?.competitions?.[0]?.type || {};
  const isStandard = [type.slug, type.type, type.text].some(
    (value) => String(value ?? "").trim().toLowerCase() === "standard",
  );
  return isStandard ? "" : String(type.text ?? "").trim();
}

function getEspnCompetitionLabel(event, sport, leagueName = "") {
  const eventLeague = typeof event?.league === "object" ? event.league?.name : "";
  return (
    getEspnCompetitionStage(event) ||
    eventLeague ||
    leagueName ||
    getSportDisplayName(sport)
  );
}

export function normalizeEspnEvent(event, sport, leagueName = "") {
  const comp = event?.competitions?.[0];
  const date = new Date(event?.date || comp?.date || "");
  const statusType = comp?.status?.type || {};
  const statusDetail = statusType.detail || statusType.shortDetail || "Scheduled";
  const hasPenaltyFinish =
    String(statusType.name || "").includes("PEN") ||
    /pens|penalties/i.test(
      `${statusType.description || ""} ${statusType.detail || ""} ${statusType.shortDetail || ""}`,
    );
  const state = statusType.state === "in"
    ? "live"
    : statusType.state === "post"
      ? "final"
      : /postponed|cancelled|suspended/i.test(statusType.description || "")
        ? "warning"
        : "scheduled";

  const homeCompetitor = comp?.competitors?.find(c => c.homeAway === "home");
  const awayCompetitor = comp?.competitors?.find(c => c.homeAway === "away");

  const homeTeam = homeCompetitor?.team?.displayName || homeCompetitor?.team?.name || "Home";
  const awayTeam = awayCompetitor?.team?.displayName || awayCompetitor?.team?.name || "Away";
  const homeAbbr = homeCompetitor?.team?.abbreviation || getFallbackAbbreviation(homeTeam);
  const awayAbbr = awayCompetitor?.team?.abbreviation || getFallbackAbbreviation(awayTeam);

  // Scoreboard teams carry a single "logo"; summary and team payloads use "logos".
  const homeLogo = homeCompetitor?.team?.logos?.[0]?.href || homeCompetitor?.team?.logo || "";
  const awayLogo = awayCompetitor?.team?.logos?.[0]?.href || awayCompetitor?.team?.logo || "";

  const homeColor = homeCompetitor?.team?.color ? `#${homeCompetitor.team.color}` : "";
  const awayColor = awayCompetitor?.team?.color ? `#${awayCompetitor.team.color}` : "";

  const homeScore = normalizeEspnScoreValue(homeCompetitor?.score);
  const awayScore = normalizeEspnScoreValue(awayCompetitor?.score);

  // Build brands
  const homeBrand = {
    abbreviation: homeAbbr,
    color: homeColor || getBrandColorForTeam(sport, homeAbbr),
    logoUrl: getLogoUrlForTeam(sport, homeAbbr, homeLogo, homeCompetitor?.team?.id),
  };
  const awayBrand = {
    abbreviation: awayAbbr,
    color: awayColor || getBrandColorForTeam(sport, awayAbbr),
    logoUrl: getLogoUrlForTeam(sport, awayAbbr, awayLogo, awayCompetitor?.team?.id),
  };

  let subLabel = comp?.notes?.[0]?.text || "";
  if (!subLabel && sport === "soccer") {
    const awayGroup = getWorldCupGroupForTeam(awayAbbr);
    const homeGroup = getWorldCupGroupForTeam(homeAbbr);
    if (awayGroup && homeGroup && awayGroup.code === homeGroup.code) {
      subLabel = `Group Stage • Group ${awayGroup.code}`;
    }
  }

  const broadcasts = (comp?.broadcasts || comp?.geoBroadcasts || [])
    .flatMap((item) => item.names || [item.media?.shortName, item.media?.name])
    .filter(Boolean);
  const broadcastLabel = [...new Set(broadcasts)].join(" • ");

  return {
    id: event.id,
    state,
    competitionLabel: getEspnCompetitionLabel(event, sport, leagueName),
    competitionStage: getEspnCompetitionStage(event),
    status: state === "scheduled"
      ? formatDisplayTime(date)
      : state === "live"
        ? (sport === "mlb" ? (statusDetail || "Live") : (comp?.status?.displayClock || statusDetail || "Live"))
        : state === "final"
          ? hasPenaltyFinish
            ? "After pens"
            : "Final"
          : statusDetail || "Postponed",
    awayTeam,
    homeTeam,
    awayAbbr,
    homeAbbr,
    awayBrand,
    homeBrand,
    awayScore,
    homeScore,
    awayTeamId: awayCompetitor?.team?.id || "",
    homeTeamId: homeCompetitor?.team?.id || "",
    awayShootoutScore:
      awayCompetitor?.shootoutScore == null || awayCompetitor?.shootoutScore === ""
        ? null
        : Number(awayCompetitor.shootoutScore),
    homeShootoutScore:
      homeCompetitor?.shootoutScore == null || homeCompetitor?.shootoutScore === ""
        ? null
        : Number(homeCompetitor.shootoutScore),
    subLabel,
    meta: [
      comp?.venue?.fullName,
      comp?.venue?.address?.city,
      broadcastLabel,
    ].filter(Boolean).join(" • "),
    sortDate: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
    providerFixtureId: event.id ? String(event.id) : "",
    statusDetail,
    statusDescription: statusType.description || "",
    period: Number(comp?.status?.period || 0),
  };
}

// ESPN sends some tables worst team first (the NBA's), so the order comes from
// the numbers: its own rank, else win percentage or points, then playoff seed.
function sortEspnStandings(entries) {
  const stat = (entry, name) => {
    const value = (entry.stats || []).find((item) => item.name === name)?.value;
    return value === undefined || value === null || value === "" ? NaN : Number(value);
  };
  const by = (name, direction) => (left, right) => {
    const difference = stat(left, name) - stat(right, name);
    return Number.isFinite(difference) ? difference * direction : 0;
  };
  const steps = [by("rank", 1), by("winPercent", -1), by("points", -1), by("playoffSeed", 1)];
  return [...entries].sort((left, right) => {
    for (const step of steps) {
      const order = step(left, right);
      if (order) return order;
    }
    return 0;
  });
}

export function normalizeEspnStandings(standingsData, sport) {
  const children = standingsData?.children || [];
  return children.map(child => {
    const title = child.name || child.abbreviation || "Table";
    const entries = sortEspnStandings(child.standings?.entries || []);
    const rows = entries.map(entry => {
      const stats = entry.stats || [];
      return {
        teamId: entry.team?.id || "",
        team: entry.team?.displayName || entry.team?.name || "",
        shortTeam: entry.team?.shortDisplayName || "",
        abbreviation: entry.team?.abbreviation || "",
        logoUrl: getLogoUrlForTeam(
          sport,
          entry.team?.abbreviation || "",
          entry.team?.logos?.[0]?.href || entry.team?.logo || "",
          entry.team?.id,
        ),
        position: String(stats.find(s => s.name === "rank")?.value ?? stats.find(s => s.type === "rank")?.value ?? ""),
        played: String(stats.find(s => s.name === "gamesPlayed")?.value ?? ""),
        wins: String(stats.find(s => s.name === "wins")?.value ?? ""),
        losses: String(stats.find(s => s.name === "losses")?.value ?? ""),
        ties: String(stats.find(s => s.name === "ties")?.value ?? ""),
        goalDiff: String(stats.find(s => s.name === "pointDifferential")?.displayValue ?? stats.find(s => s.name === "pointDifferential")?.value ?? ""),
        points: String(stats.find(s => s.name === "points")?.value ?? ""),
        pointsFor: String(
          stats.find(s => s.name === "pointsFor")?.displayValue ??
            stats.find(s => s.name === "pointsFor")?.value ??
            "",
        ),
        pointsAgainst: String(
          stats.find(s => s.name === "pointsAgainst")?.displayValue ??
            stats.find(s => s.name === "pointsAgainst")?.value ??
            "",
        ),
        pct: String(stats.find(s => s.name === "winPercent")?.displayValue || ""),
        gb: String(stats.find(s => s.name === "gamesBehind")?.displayValue || ""),
        record: stats.find(s => s.name === "overall")?.displayValue || stats.find(s => s.type === "total")?.displayValue || "",
      };
    });
    return { title, rows };
  });
}

// By name first: two clubs of one league can share an abbreviation.
function findEspnTeamId(parsed, standings) {
  const rows = standings.flatMap((table) => table.rows);
  const names = teamNames(parsed.team);
  const codes = [parsed.team.abbreviation, ...(parsed.team.aliases || [])].filter(Boolean).map((code) => code.toLowerCase());
  const row = rows.find(({ team }) => names.has(normalizeText(team))) ||
    rows.find(({ abbreviation }) => codes.includes(abbreviation.toLowerCase()));
  return row?.teamId || null;
}

const teamNames = (team) => new Set([team.canonicalName, ...(team.aliases || [])].map(normalizeText));

function findMatchInEvents(events, left, right) {
  const [leftNames, rightNames] = [left, right].map(teamNames);
  const leftClean = normalizeSoccerName(left.canonicalName);
  const rightClean = normalizeSoccerName(right.canonicalName);
  const isMatch = (event, names, clean) => (event.competitions?.[0]?.competitors || []).some(({ team }) => {
    const name = team?.displayName || team?.name || "";
    return names.has(normalizeText(name)) || normalizeSoccerName(name) === clean;
  });

  const matching = events.filter((event) => isMatch(event, leftNames, leftClean) && isMatch(event, rightNames, rightClean));
  const live = matching.find((item) => item.competitions?.[0]?.status?.type?.state === "in");
  if (live) return live;
  const latest = matching.filter((item) => item.competitions?.[0]?.status?.type?.state === "post")
    .sort((left, right) => Date.parse(right.date) - Date.parse(left.date))[0];
  const elapsed = latest ? Date.now() - Date.parse(latest.date) : Infinity;
  if (elapsed >= 0 && elapsed <= UPCOMING_ONLY_WINDOW_MS) return latest;
  const next = matching.filter((item) => item.competitions?.[0]?.status?.type?.state === "pre")
    .sort((left, right) => Date.parse(left.date) - Date.parse(right.date));
  if (next.length) return next[0];
  return matching.sort((left, right) => Date.parse(right.date) - Date.parse(left.date))[0];
}

function parseEspnStats(boxscore, awayAbbr, homeAbbr, sport = "soccer") {
  if (!boxscore || !boxscore.teams) return [];
  const teams = boxscore.teams;
  const awayTeam = teams.find(t => t.team?.abbreviation === awayAbbr) || teams[0];
  const homeTeam = teams.find(t => t.team?.abbreviation === homeAbbr) || teams[1];
  if (!awayTeam || !homeTeam) return [];

  const getStatVal = (teamObj, statName) => {
    const stat = (teamObj.statistics || []).find(s => s.name === statName);
    return stat ? stat.displayValue : "";
  };

  const statsKeys = ESPN_STATS_KEYS[sport] || ESPN_STATS_KEYS.soccer;

  return statsKeys.map(k => {
    const awayVal = getStatVal(awayTeam, k.name);
    const homeVal = getStatVal(homeTeam, k.name);
    if (!awayVal && !homeVal) return null;
    return {
      label: k.label,
      away: awayVal,
      home: homeVal,
    };
  }).filter(Boolean);
}

function buildEspnWorldCupBracket(events) {
  const rounds = {
    "round-of-32": [],
    "round-of-16": [],
    "quarterfinals": [],
    "semifinals": [],
    "final": [],
  };

  events.forEach(e => {
    const comp = e.competitions?.[0];
    const stageSlug = comp?.type?.slug || "";
    if (rounds[stageSlug]) {
      const match = normalizeEspnEvent(e, "soccer");
      rounds[stageSlug].push({
        id: match.id,
        home: match.homeTeam,
        away: match.awayTeam,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        status: match.status,
        state: match.state,
      });
    }
  });

  return rounds;
}

function buildEspnTabs({
  hasStats = false,
  hasStandings = false,
  hasTimeline = false,
  hasLineup = false,
  hasGroups = false,
  hasBracket = false,
  isMatchup = false,
} = {}) {
  const tabs = [{ id: "matches", label: isMatchup ? "Game" : "Matches" }];
  if (hasTimeline) tabs.push({ id: "timeline", label: t("timeline") });
  if (hasStats) tabs.push({ id: "stats", label: "Stats" });
  if (hasLineup) tabs.push({ id: "lineup", label: t("lineup") });
  if (hasStandings) tabs.push({ id: "standings", label: "Standings" });
  if (hasGroups) tabs.push({ id: "groups", label: "Groups" });
  if (hasBracket) tabs.push({ id: "bracket", label: "Bracket" });
  return tabs;
}

// `sport`/`league` address ESPN's API ("basketball"/"nba"); `dataSport` is
// the plugin's own key ("nba") that stat, timeline and lineup parsers use.
async function loadEspnFocusEnrichment(sport, league, focusGame, dataSport = sport) {
  if (!focusGame?.id) {
    return {
      teamStats: [],
      timeline: [],
      matchFacts: [],
      teamForm: [],
      headToHead: [],
      lineups: [],
    };
  }

  try {
    const summaryData = await fetchEspnSummary(sport, league, focusGame.id);
    return buildEspnSummaryEnrichment(summaryData, focusGame, dataSport);
  } catch {
    return {
      teamStats: [],
      timeline: [],
      matchFacts: [],
      teamForm: [],
      headToHead: [],
      lineups: [],
    };
  }
}

// ESPN sends some rosters in groups, under names of its own, and the others as
// one list, which is grouped by the last letter of the position ("PG", "SF").
const ROSTER_GROUPS = {
  nba: { G: "rosterGuards", F: "rosterWings", C: "rosterCenters" },
  soccer: { G: "rosterGoalkeepers", D: "rosterDefenders", M: "rosterMidfielders", F: "rosterForwards" },
  nfl: {
    offense: "rosterOffense",
    defense: "rosterDefense",
    specialTeam: "rosterSpecialTeams",
    injuredReserveOrOut: "rosterOut",
    suspended: "rosterOut",
    practiceSquad: "rosterPractice",
  },
  mlb: {
    Pitchers: "rosterPitchers",
    Catchers: "rosterCatchers",
    Infielders: "rosterInfielders",
    Outfielders: "rosterOutfielders",
    "Designated Hitter": "rosterHitters",
  },
  hockey: {
    Centers: "rosterForwards",
    "Left Wings": "rosterForwards",
    "Right Wings": "rosterForwards",
    Defense: "rosterDefense",
    Goalies: "rosterGoalies",
  },
};

function normalizeEspnRoster(rosterData, sport) {
  const keys = ROSTER_GROUPS[sport] || {};
  const groups = new Map(Object.values(keys).map((key) => [key, []]));
  for (const entry of rosterData?.athletes || []) {
    for (const athlete of entry.items || [entry]) {
      if (!athlete?.displayName) continue;
      const position = athlete.position?.abbreviation || "";
      const key = keys[entry.items ? entry.position : position.slice(-1)] || "players";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({
        name: athlete.displayName,
        jersey: athlete.jersey || "",
        position,
        positionName: athlete.position?.displayName || "",
      });
    }
  }
  return [...groups]
    .filter(([, players]) => players.length)
    .map(([key, players]) => ({ key, players }));
}

// A live match is asked for again on its own, which the two other providers leave to the plan of their key.
const matchCard = (model) => ({
  kind: "match",
  ...model,
  ...(model.focusGame?.state === "live" && { refreshable: true, refreshMinIntervalMs: ESPN_LIVE_REFRESH_MS }),
});

const rosterCard = (model) => ({ kind: "roster", ...model });

export async function handleEspnRosterQuery(parsed) {
  const { sport, league } = getEspnSportAndLeague(parsed);
  const standings = normalizeEspnStandings(await fetchEspnStandings(sport, league), parsed.sport);
  const teamId = findEspnTeamId(parsed, standings);
  if (!teamId) return null;

  const rosterData = await fetchEspnTeamRoster(sport, league, teamId);
  const groups = normalizeEspnRoster(rosterData, parsed.sport);
  if (!groups.length) return null;

  const row = standings.flatMap((table) => table.rows).find((item) => item.teamId === teamId);
  return rosterCard({
    sport: parsed.sport,
    query: parsed.query,
    provider: "espn",
    title: parsed.team.canonicalName,
    subtitle: [t("players"), rosterData.team?.seasonSummary].filter(Boolean).join(" • "),
    brand: { ...buildTeamBrand({ sport: parsed.sport, abbreviation: row.abbreviation }), logoUrl: row.logoUrl },
    groups,
    footer: { source: "ESPN", url: `https://www.espn.com/${sport === "soccer" ? "soccer/team/squad" : `${league}/team/roster`}/_/id/${encodeURIComponent(teamId)}` },
  });
}

export async function handleEspnQuery(parsed, context) {
  const espnInfo = getEspnSportAndLeague(parsed);
  if (!espnInfo) return null;
  const { sport, league } = espnInfo;
  let standingsError = null;
  const standingsPromise = fetchEspnStandings(sport, league)
    .then((data) => normalizeEspnStandings(data, parsed.sport))
    .catch((error) => { standingsError = error; return []; });

  const title = parsed.competition?.name || (parsed.sport === "soccer" ? "Soccer" : parsed.sport.toUpperCase());

  // 1. MATCHUP INTENT (only when both sides resolved to teams)
  if (parsed.intent === "matchup" && parsed.left && parsed.right) {
    let scoreboardData = null;
    let lookupError = null;
    try {
      const isWC = league === "fifa.world";
      // World Cup: fetch all games
      const dates = isWC ? WORLD_CUP_DATES : null;
      scoreboardData = await fetchEspnScoreboard(sport, league, dates);
    } catch (error) {
      lookupError = error;
      scoreboardData = { events: [] };
    }

    const events = scoreboardData?.events || [];
    let matchEvent = findMatchInEvents(events, parsed.left, parsed.right);

    if (!matchEvent) {
      try {
        const standings = await standingsPromise;
        const leftId = findEspnTeamId({ team: parsed.left }, standings);
        if (leftId) {
          const events = await fetchEspnTeamEvents(parsed, sport, league, leftId);
          matchEvent = findMatchInEvents(events, parsed.left, parsed.right);
        }
      } catch (error) {
        lookupError = error;
      }
    }

    if (!matchEvent) {
      if (lookupError || standingsError) throw lookupError || standingsError;
      return emptyCard(
        parsed.sport,
        `${parsed.left.canonicalName} vs ${parsed.right.canonicalName}`,
        t("noRecentMatches")
      );
    }

    const focusGame = normalizeEspnEvent(
      matchEvent,
      parsed.sport,
      scoreboardData?.leagues?.[0]?.name,
    );
    const [enrichment, allStandings] = await Promise.all([
      loadEspnFocusEnrichment(sport, league, focusGame, parsed.sport),
      standingsPromise,
    ]);
    const standings = allStandings.filter(child => {
      return child.rows.some(r => r.team.toLowerCase() === focusGame.awayTeam.toLowerCase() || r.team.toLowerCase() === focusGame.homeTeam.toLowerCase());
    });
    standings.forEach(child => {
      child.rows.forEach(r => {
        if (r.team.toLowerCase() === focusGame.awayTeam.toLowerCase() || r.team.toLowerCase() === focusGame.homeTeam.toLowerCase()) {
          r.highlight = true;
        }
      });
    });

    const tabs = buildEspnTabs({
      hasLineup: enrichment.lineups.length > 0,
      hasTimeline: enrichment.timeline.length > 0,
      hasStats: enrichment.teamStats.length > 0,
      hasStandings: Boolean(standings?.length),
      isMatchup: true,
    });

    return matchCard({
      sport: parsed.sport,
      query: parsed.query,
      intent: parsed.intent,
      provider: "espn",
      eyebrow: "Matchup Results",
      title: `${focusGame.homeTeam} vs ${focusGame.awayTeam}`,
      subtitle: focusGame.competitionLabel,
      badge:
        focusGame.state === "live"
          ? getLiveBadgeLabel(focusGame) || t("live")
          : focusGame.state === "final"
            ? "Final"
            : "Scheduled",
      badgeTone: toStatusTone(focusGame.state),
      tabs,
      focusGame,
      teamStats: enrichment.teamStats,
      timeline: enrichment.timeline,
      lineups: enrichment.lineups,
      matchFacts: enrichment.matchFacts,
      teamForm: enrichment.teamForm,
      headToHead: enrichment.headToHead,
      standings,
      footer: { source: "ESPN", url: `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}` },
    });
  }

  // 2. TEAM INTENT
  if (parsed.kind === "team" || parsed.kind === "worldCupTeam") {
    const allStandings = await standingsPromise;
    const teamId = findEspnTeamId(parsed, allStandings);

    if (!teamId) {
      if (standingsError) throw standingsError;
      return emptyCard(parsed.sport, parsed.team.canonicalName, t("teamNotFound"));
    }

    const teamEvents = await fetchEspnTeamEvents(parsed, sport, league, teamId)
      .catch((error) => {
        if (parsed.intent === "standings" && allStandings.length) return [];
        throw error;
      });

    const events = teamEvents.map((event) =>
      normalizeEspnEvent(event, parsed.sport),
    );
    const browse = getSportsBrowseOptions(context);
    const { focusGame, defaultFocusGameId } = resolveEspnFocusSelection(
      events,
      { ...browse, intent: parsed.intent },
    );
    const enrichment = focusGame
      ? await loadEspnFocusEnrichment(sport, league, focusGame, parsed.sport)
      : {
          teamStats: [],
          timeline: [],
          matchFacts: [],
          teamForm: [],
          headToHead: [],
          lineups: [],
        };

    const extras = buildEspnExtrasList(events, focusGame?.id, 20);

    // Standings for team's conference/group
    const standings = allStandings.filter(child => {
      return child.rows.some(r => r.teamId === teamId);
    });
    standings.forEach(child => {
      child.rows.forEach(r => {
        if (r.teamId === teamId) r.highlight = true;
      });
    });

    const tabs = buildEspnTabs({
      hasLineup: enrichment.lineups.length > 0,
      hasTimeline: enrichment.timeline.length > 0,
      hasStats: enrichment.teamStats.length > 0,
      hasStandings: Boolean(standings?.length),
    });

    return matchCard({
      sport: parsed.sport,
      query: parsed.query,
      intent: parsed.intent,
      provider: "espn",
      eyebrow: "Team Summary",
      title: parsed.team.canonicalName,
      subtitle: focusGame ? focusGame.competitionLabel : "",
      badge:
        focusGame?.state === "live"
          ? getLiveBadgeLabel(focusGame) || t("live")
          : focusGame?.state === "final"
            ? "Final"
            : "Scheduled",
      badgeTone: toStatusTone(focusGame?.state || "scheduled"),
      tabs,
      focusGame,
      defaultFocusGameId,
      games: extras,
      gamesSelectable: true,
      gamesTitle: "Schedule & Results",
      teamStats: enrichment.teamStats,
      timeline: enrichment.timeline,
      lineups: enrichment.lineups,
      matchFacts: enrichment.matchFacts,
      teamForm: enrichment.teamForm,
      headToHead: enrichment.headToHead,
      standings,
      footer: { source: "ESPN", url: `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}` },
    });
  }

  // 3. TOURNAMENT / LEAGUE INTENT
  const isWC = league === "fifa.world";
  let scoreboardData = null;
  let scoreboardError = null;
  try {
    const dates = isWC ? WORLD_CUP_DATES : null;
    scoreboardData = await fetchEspnScoreboard(sport, league, dates);
  } catch (error) {
    scoreboardError = error;
    scoreboardData = { events: [] };
  }

  const events = (scoreboardData?.events || []).map((event) =>
    normalizeEspnEvent(event, parsed.sport, scoreboardData?.leagues?.[0]?.name),
  );
  const browse = getSportsBrowseOptions(context);
  const { focusGame, defaultFocusGameId } = resolveEspnFocusSelection(
    events,
    { ...browse, intent: parsed.intent },
  );
  const enrichmentPromise = focusGame
    ? loadEspnFocusEnrichment(sport, league, focusGame, parsed.sport)
    : {
        teamStats: [],
        timeline: [],
        matchFacts: [],
        teamForm: [],
        headToHead: [],
        lineups: [],
      };

  const extras = buildEspnExtrasList(events, focusGame?.id, {
    pastLimit: 4,
    futureLimit: 4,
  });

  const [enrichment, allStandings] = await Promise.all([
    enrichmentPromise,
    standingsPromise,
  ]);
  if (parsed.intent === "standings" && standingsError) throw standingsError;
  if (scoreboardError && !(parsed.intent === "standings" && allStandings.length)) throw scoreboardError;
  const bracket = isWC ? buildEspnWorldCupBracket(scoreboardData?.events || []) : null;

  const tabs = buildEspnTabs({
    hasLineup: enrichment.lineups.length > 0,
    hasTimeline: enrichment.timeline.length > 0,
    hasStats: enrichment.teamStats.length > 0,
    hasStandings: !isWC && allStandings.length > 0,
    hasGroups: isWC,
    hasBracket: isWC,
  });

  return matchCard({
    sport: parsed.sport,
    query: parsed.query,
    intent: parsed.intent,
    provider: "espn",
    eyebrow: "League Summary",
    title: isWC ? "FIFA World Cup 2026" : title,
    subtitle: isWC ? "USA • Canada • Mexico" : "Scoreboard & Standings",
    badge:
      focusGame?.state === "live"
        ? getLiveBadgeLabel(focusGame) || t("live")
        : focusGame?.state === "final"
          ? "Final"
          : "Scheduled",
    badgeTone: toStatusTone(focusGame?.state || "scheduled"),
    tabs,
    focusGame,
    defaultFocusGameId,
    games: extras,
    gamesSelectable: true,
    gamesTitle: isWC ? "Tournament Matches" : "Recent & Upcoming",
    teamStats: enrichment.teamStats,
    timeline: enrichment.timeline,
    lineups: enrichment.lineups,
    matchFacts: enrichment.matchFacts,
    teamForm: enrichment.teamForm,
    headToHead: enrichment.headToHead,
    groupTables: isWC ? allStandings : null,
    standings: !isWC ? allStandings : null,
    bracket,
    footer: { source: "ESPN", url: `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}` },
  });
}
