import { AsyncLocalStorage } from "node:async_hooks";
import { createProviderJsonCache } from "./provider-cache.mjs";
import { pickSearch, readSearchPhrases } from "./search-phrases.js";
import { NEEDS_SCORE_WORD, NEEDS_SOCCER_WORD, SOCCER_LEAGUE_CLUBS } from "./soccer-clubs.mjs";
import {
  WORLD_CUP_2026,
  WORLD_CUP_TEAM_ENTITIES,
  getWorldCupGroup,
  getWorldCupGroupForTeam,
  isWorldCupQuery,
  resolveWorldCupGroupFromQuery,
} from "./world-cup-2026.js";

const FOOTBALL_DATA_BASE = "https://api.football-data.org/v4";
const API_FOOTBALL_BASE = "https://v3.football.api-sports.io";
const BALLDONTLIE_BASE = {
  nba: "https://api.balldontlie.io/v1",
  nfl: "https://api.balldontlie.io/nfl/v1",
  mlb: "https://api.balldontlie.io/mlb/v1",
};
const PLUGIN_NAME = "Sports";
const PLUGIN_VERSION = "0.10.0";
const ESPN_LIVE_REFRESH_MS = 10_000;

const FALLBACK_STRINGS = {
  "penaltiesFinished": "Pens finished {score}",
  "teamWin": "{team} win {score}",
  "currentScore": "Current: {score}",
  "captain": "Captain",
  "booked": "Booked",
  "replaces": "replaces",
  "home": "Home",
  "away": "Away",
  "roundOf": "Round {round} of {total}",
  "kickPending": "Kick {number} pending",
  "scored": "{player} scored",
  "missed": "{player} missed",
  "kick": "Kick",
  "scheduled": "Scheduled",
  "penalties": "Pens",
  sportsResults: "Sports",
  live: "Live",
  upcoming: "Upcoming",
  final: "Final",
  nextMatch: "Next match",
  latestResult: "Latest result",
  standings: "Standings",
  team: "Team",
  league: "League",
  venue: "Venue",
  conference: "Conference",
  division: "Division",
  noStandings: "No standings were returned for that competition.",
  noFixtures: "No recent or upcoming fixtures were found.",
  showMore: "Show more",
  wonAbbr: "W",
  drawnAbbr: "D",
  lostAbbr: "L",
  abbrWon: "Won",
  abbrDrawn: "Drawn",
  abbrLost: "Lost",
  showLess: "Show less",
  refresh: "Refresh",
  playedAbbr: "P",
  goalDiffAbbr: "GD",
  pointsAbbr: "Pts",
  abbrGp: "Games played",
  abbrW: "Wins",
  abbrD: "Draws",
  abbrL: "Losses",
  abbrGf: "Goals for",
  abbrGa: "Goals against",
  abbrGd: "Goal difference",
  abbrPts: "Points",
  abbrP: "Played",
  timeline: "Timeline",
  lineup: "Lineup",
  starters: "Starters",
  bench: "Bench",
  matchInfo: "Match info",
  recentForm: "Recent form",
  headToHead: "Head to head",
  recentAndNext: "Recent + next",
  usage: "Usage",
  usageDescription:
    "Run <code>!sports &lt;query&gt;</code> with a team, matchup, schedule, or standings query.",
  example: "Example",
  latestMeeting: "Latest meeting",
  tonight: "Tonight",
  nextGame: "Next game",
  clubNotFound: "That club was not found in the configured competition list.",
  ambiguousTeamHint:
    "Try a league keyword like Premier League or La Liga if the team is ambiguous.",
  noRecentMatches: "No recent or upcoming matches were found in the lookup window.",
  clubNotFoundInSameComp:
    "One of the clubs was not found in the same supported competition.",
  noMeetingFound: "No recent or upcoming meeting was found in the lookup window.",
  teamNotFound: "That team was not found in the provider response.",
  teamNotFoundInResponse: "One of the teams was not found in the provider response.",
  noRecentGames: "No recent or upcoming games were found.",
  noRecentGamesInLookup:
    "No recent or upcoming games were found in the lookup window.",
  noMeetingFoundShort: "No recent or upcoming meeting was found.",
  setupBalldontlie: "results use BALLDONTLIE.",
  addApiKeyBalldontlie: "Add a BALLDONTLIE API key in the plugin settings.",
  setupSoccer: "Soccer results use football-data.org.",
  addApiKeySoccer: "Add a football-data.org API key in the plugin settings.",
  standingsUnsupportedBalldontlie:
    "The free BALLDONTLIE tier does not expose standings for this sport. Scores and schedules still work.",
  queryUnsupported: "That query shape is not supported yet.",
  providerFailed: "The provider request failed.",
  soccerSport: "Soccer",
  competition: "Competition",
  stage: "Stage",
  players: "Players",
  rosterAll: "All {count} players",
  rosterGuards: "Guards",
  rosterWings: "Forwards",
  rosterCenters: "Centers",
  rosterGoalkeepers: "Goalkeepers",
  rosterDefenders: "Defenders",
  rosterMidfielders: "Midfielders",
  rosterForwards: "Forwards",
  rosterPitchers: "Pitchers",
  rosterCatchers: "Catchers",
  rosterInfielders: "Infielders",
  rosterOutfielders: "Outfielders",
  rosterHitters: "Designated hitters",
  rosterDefense: "Defense",
  rosterGoalies: "Goalies",
  rosterOffense: "Offense",
  rosterSpecialTeams: "Special teams",
  rosterOut: "Injured or unavailable",
  rosterPractice: "Practice squad",
};
const PLUGIN_DESCRIPTION =
  "Shows live sports scores, schedules, and standings for soccer, NFL, NBA, and MLB above search results.";
const BALLDONTLIE_FREE_REFRESH_MS = 12_000;
const PROVIDER_TIMEOUT_MS = 10_000;
const UPCOMING_ONLY_WINDOW_MS = 12 * 60 * 60 * 1000;
const RECENT_FINAL_FOCUS_MS = 24 * 60 * 60 * 1000;
const EMBEDDED_TIMESTAMP_PATTERN =
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;

const DEFAULT_SOCCER_COMPETITIONS = ["WC", "PL", "PD", "CL", "BL1", "SA", "FL1"];
const MATCHUP_PATTERN = /(?:^|\s)(?:vs\.?|versus|v|x|against|contra|-)(?:\s|$)/i;
const QUERY_CUE_PATTERN =
  /\b(score|scores|scored|result|results|schedule|schedules|fixtures|fixture|game|games|match|matches|table|tables|standings|standing|rankings|ranking|bracket|knockout|groups?|group stage|today|tonight|tomorrow|live|next|latest|last|who won|world cup|fifa)\b|\bdid\b.+\b(?:win|lose)\b/i;
// Cues that name a sports intent outright. Temporal words ("today", "live",
// "latest") are not enough for a team name that is also an ordinary word, a
// city or a country: "heat wave today", "usa today", "iran latest news".
const STRONG_QUERY_CUE_PATTERN =
  /\b(score|scores|scored|result|results|schedule|schedules|fixtures|fixture|game|games|match|matches|table|tables|standings|standing|rankings|ranking|bracket|knockout|groups?|group stage|who won|world cup|fifa)\b|\bdid\b.+\b(?:win|lose)\b/i;
// Championship names that are sports queries on their own.
const CHAMPIONSHIP_QUERY_PATTERN =
  /^(?:the )?(?:nba finals|super bowl|world series|stanley cup finals?|(?:nba|nfl|mlb|nhl|stanley cup) playoffs?)(?: \d{1,4}| [lxvi]+)?$/;
// 2-3 letter aliases that are distinctive on their own. Every other short
// code ("was", "new", "as", "mil", "liv", "ind") needs a sport or league word
// next to it, or a matchup, before it can stand for a team.
// ESPN answers a date range with an error, and a whole year with every match.
const WORLD_CUP_DATES = "2026";
// Leagues that share a name with a covered one and that the card has no tables for.
const OTHER_LEAGUE_PATTERN = new RegExp([
  "(?:3|dritte|frauen|womens?|handball|basketball|eishockey|austrian) bundesliga",
  "(?:indian|scottish|ukrainian|egyptian|saudi|welsh|bangladesh|caribbean|lanka|womens?|darts) premier league",
  "premier league (?:2|darts|cricket)", "(?:la ?liga|ligue) ?2", "serie [bcd]",
  "(?:womens?|handball|asian|african|afc|caf) champions league",
].map((names) => `\\b${names}\\b`).join("|"));
// Team nicknames that mean the team when searched on their own. Full names
// ("los angeles lakers", "real madrid") do too; every other nickname is also an
// animal, a place or an ordinary word and needs a sports word next to it.
const DISTINCTIVE_TEAM_NAMES = new Set([
  "arsenal", "juventus", "barca", "psg", "bvb", "lfc", "mufc", "mcfc",
  "lakers", "celtics", "knicks", "cavs", "mavs", "sixers", "76ers", "timberwolves", "pacers",
  "steelers", "seahawks", "49ers", "niners", "packers",
  "yankees", "dodgers", "phillies", "astros", "mets", "canucks", "oilers",
  "benfica", "feyenoord", "fenerbahce", "flamengo", "fluminense", "galatasaray", "palmeiras", "trabzonspor",
]);
const AMBIGUOUS_TEAM_NAMES = new Set([
  "athletic club", "blue jackets", "blue jays", "red wings", "golden knights", "trail blazers",
  "crystal palace", "rosario central", "cruz azul",
]);
const SCORE_WORD_PATTERN = /\b(?:scores?|fixtures?|standings?|(?:next|last) (?:game|match)|who won)\b|\bdid\b.+\b(?:win|lose)\b/;
const DISTINCTIVE_SHORT_ALIASES = new Set(["psg", "bvb", "lfc", "usa"]);
// Words that may surround a single-word team, city or country name without
// changing what the query is about ("did the lakers win", "celtics last night").
const ENTITY_FILLER_WORDS = new Set([
  "what", "whats", "was", "is", "are", "did", "does", "do", "how", "when",
  "where", "who", "the", "a", "an", "of", "in", "on", "at", "to", "for",
  "and", "vs", "versus", "v", "against", "night", "yesterday", "today",
  "tonight", "tomorrow", "this", "week", "weekend", "season", "now",
  "current", "win", "won", "lose", "lost", "beat", "play", "plays",
  "playing", "final", "finals", "playoff", "playoffs", "series",
  "highlights", "stats", "roster", "lineup", "lineups", "squad", "team",
  "national", "men", "mens", "women", "womens", "preview", "recap", "box",
  "boxscore", "time", "start", "kickoff", "tv", "channel", "watch",
  "stream", "streaming",
]);
const SETUP_LINKS = {
  soccer: "https://www.football-data.org/client/register",
  balldontlie: "https://app.balldontlie.io",
};


const SOCCER_COMPETITIONS = [
  {
    code: "WC",
    name: WORLD_CUP_2026.name,
    sport: "soccer",
    aliases: [
      "world cup",
      "fifa world cup",
      "fifa world cup 2026",
      "world cup 2026",
      "mens world cup",
      "soccer world cup",
      "football world cup",
      "wc 2026",
    ],
  },
  {
    code: "PL",
    name: "Premier League",
    sport: "soccer",
    aliases: ["premier league", "epl", "english premier league"],
  },
  {
    code: "PD",
    name: "La Liga",
    sport: "soccer",
    aliases: ["la liga", "laliga", "spanish league"],
  },
  {
    code: "BL1",
    name: "Bundesliga",
    sport: "soccer",
    aliases: ["bundesliga", "german league"],
  },
  {
    code: "SA",
    name: "Serie A",
    sport: "soccer",
    aliases: ["serie a", "italian league"],
  },
  {
    code: "FL1",
    name: "Ligue 1",
    sport: "soccer",
    aliases: ["ligue 1", "ligue1", "french league"],
  },
  {
    code: "CL",
    name: "Champions League",
    sport: "soccer",
    aliases: ["champions league", "ucl", "uefa champions league"],
  },
  {
    code: "BL2",
    name: "2. Bundesliga",
    sport: "soccer",
    aliases: ["2 bundesliga", "2nd bundesliga", "second bundesliga", "zweite bundesliga", "bundesliga 2"],
  },
  {
    code: "BSA",
    name: "Brasileirão Série A",
    sport: "soccer",
    aliases: ["brasileirao", "brasileirao serie a", "campeonato brasileiro", "brazilian serie a", "brazil serie a", "brazilian league"],
  },
  {
    code: "PPL",
    name: "Primeira Liga",
    sport: "soccer",
    aliases: ["primeira liga", "liga portugal", "portuguese league", "portuguese primeira liga"],
  },
  {
    code: "DED",
    name: "Eredivisie",
    sport: "soccer",
    aliases: ["eredivisie", "dutch league", "dutch eredivisie"],
  },
  {
    code: "TUR",
    name: "Süper Lig",
    sport: "soccer",
    aliases: ["super lig", "turkish super lig", "turkish league"],
  },
  {
    code: "RPL",
    name: "Russian Premier League",
    sport: "soccer",
    aliases: ["russian premier league", "russian league"],
  },
  {
    code: "MX",
    name: "Liga MX",
    sport: "soccer",
    aliases: ["liga mx", "liga bbva mx", "mexican league"],
  },
  {
    code: "ARG",
    name: "Liga Profesional Argentina",
    sport: "soccer",
    aliases: ["liga profesional argentina", "liga profesional", "liga argentina", "argentine league", "argentine primera division"],
  },
];

const NBA_TEAMS = [
  {
    sport: "nba",
    abbreviation: "ATL",
    canonicalName: "Atlanta Hawks",
    aliases: ["atl", "hawks", "atlanta hawks"],
  },
  {
    sport: "nba",
    abbreviation: "BOS",
    canonicalName: "Boston Celtics",
    aliases: ["bos", "celtics", "boston celtics", "c's"],
  },
  {
    sport: "nba",
    abbreviation: "BKN",
    canonicalName: "Brooklyn Nets",
    aliases: ["bkn", "nets", "brooklyn nets"],
  },
  {
    sport: "nba",
    abbreviation: "CHA",
    canonicalName: "Charlotte Hornets",
    aliases: ["cha", "hornets", "charlotte hornets"],
  },
  {
    sport: "nba",
    abbreviation: "CHI",
    canonicalName: "Chicago Bulls",
    aliases: ["chi", "bulls", "chicago bulls"],
  },
  {
    sport: "nba",
    abbreviation: "CLE",
    canonicalName: "Cleveland Cavaliers",
    aliases: ["cle", "cavs", "cavaliers", "cleveland cavaliers"],
  },
  {
    sport: "nba",
    abbreviation: "DAL",
    canonicalName: "Dallas Mavericks",
    aliases: ["dal", "mavs", "mavericks", "dallas mavericks"],
  },
  {
    sport: "nba",
    abbreviation: "DEN",
    canonicalName: "Denver Nuggets",
    aliases: ["den", "nuggets", "denver nuggets"],
  },
  {
    sport: "nba",
    abbreviation: "DET",
    canonicalName: "Detroit Pistons",
    aliases: ["det", "pistons", "detroit pistons"],
  },
  {
    sport: "nba",
    abbreviation: "GSW",
    canonicalName: "Golden State Warriors",
    aliases: ["gsw", "warriors", "golden state warriors"],
  },
  {
    sport: "nba",
    abbreviation: "HOU",
    canonicalName: "Houston Rockets",
    aliases: ["hou", "rockets", "houston rockets"],
  },
  {
    sport: "nba",
    abbreviation: "IND",
    canonicalName: "Indiana Pacers",
    aliases: ["ind", "pacers", "indiana pacers"],
  },
  {
    sport: "nba",
    abbreviation: "LAC",
    canonicalName: "LA Clippers",
    aliases: ["lac", "clippers", "la clippers", "los angeles clippers"],
  },
  {
    sport: "nba",
    abbreviation: "LAL",
    canonicalName: "Los Angeles Lakers",
    aliases: ["lal", "lakers", "la lakers", "los angeles lakers"],
  },
  {
    sport: "nba",
    abbreviation: "MEM",
    canonicalName: "Memphis Grizzlies",
    aliases: ["mem", "grizzlies", "memphis grizzlies"],
  },
  {
    sport: "nba",
    abbreviation: "MIA",
    canonicalName: "Miami Heat",
    aliases: ["mia", "heat", "miami heat"],
  },
  {
    sport: "nba",
    abbreviation: "MIL",
    canonicalName: "Milwaukee Bucks",
    aliases: ["mil", "bucks", "milwaukee bucks"],
  },
  {
    sport: "nba",
    abbreviation: "MIN",
    canonicalName: "Minnesota Timberwolves",
    aliases: ["min", "timberwolves", "wolves", "minnesota timberwolves"],
  },
  {
    sport: "nba",
    abbreviation: "NOP",
    canonicalName: "New Orleans Pelicans",
    aliases: ["nop", "pelicans", "new orleans pelicans"],
  },
  {
    sport: "nba",
    abbreviation: "NYK",
    canonicalName: "New York Knicks",
    aliases: ["nyk", "knicks", "new york knicks"],
  },
  {
    sport: "nba",
    abbreviation: "OKC",
    canonicalName: "Oklahoma City Thunder",
    aliases: ["okc", "thunder", "oklahoma city thunder"],
  },
  {
    sport: "nba",
    abbreviation: "ORL",
    canonicalName: "Orlando Magic",
    aliases: ["orl", "magic", "orlando magic"],
  },
  {
    sport: "nba",
    abbreviation: "PHI",
    canonicalName: "Philadelphia 76ers",
    aliases: ["phi", "76ers", "sixers", "philadelphia 76ers"],
  },
  {
    sport: "nba",
    abbreviation: "PHX",
    canonicalName: "Phoenix Suns",
    aliases: ["phx", "suns", "phoenix suns"],
  },
  {
    sport: "nba",
    abbreviation: "POR",
    canonicalName: "Portland Trail Blazers",
    aliases: ["por", "blazers", "trail blazers", "portland trail blazers"],
  },
  {
    sport: "nba",
    abbreviation: "SAC",
    canonicalName: "Sacramento Kings",
    aliases: ["sac", "kings", "sacramento kings"],
  },
  {
    sport: "nba",
    abbreviation: "SAS",
    canonicalName: "San Antonio Spurs",
    aliases: ["sas", "spurs", "san antonio spurs"],
  },
  {
    sport: "nba",
    abbreviation: "TOR",
    canonicalName: "Toronto Raptors",
    aliases: ["tor", "raptors", "toronto raptors"],
  },
  {
    sport: "nba",
    abbreviation: "UTA",
    canonicalName: "Utah Jazz",
    aliases: ["uta", "jazz", "utah jazz"],
  },
  {
    sport: "nba",
    abbreviation: "WAS",
    canonicalName: "Washington Wizards",
    aliases: ["was", "wizards", "washington wizards"],
  },
];

const NFL_TEAMS = [
  {
    sport: "nfl",
    abbreviation: "ARI",
    canonicalName: "Arizona Cardinals",
    aliases: ["ari", "cardinals", "arizona cardinals"],
  },
  {
    sport: "nfl",
    abbreviation: "ATL",
    canonicalName: "Atlanta Falcons",
    aliases: ["falcons", "atlanta falcons"],
  },
  {
    sport: "nfl",
    abbreviation: "BAL",
    canonicalName: "Baltimore Ravens",
    aliases: ["bal", "ravens", "baltimore ravens"],
  },
  {
    sport: "nfl",
    abbreviation: "BUF",
    canonicalName: "Buffalo Bills",
    aliases: ["buf", "bills", "buffalo bills"],
  },
  {
    sport: "nfl",
    abbreviation: "CAR",
    canonicalName: "Carolina Panthers",
    aliases: ["car", "panthers", "carolina panthers"],
  },
  {
    sport: "nfl",
    abbreviation: "CHI",
    canonicalName: "Chicago Bears",
    aliases: ["bears", "chicago bears"],
  },
  {
    sport: "nfl",
    abbreviation: "CIN",
    canonicalName: "Cincinnati Bengals",
    aliases: ["cin", "bengals", "cincinnati bengals"],
  },
  {
    sport: "nfl",
    abbreviation: "CLE",
    canonicalName: "Cleveland Browns",
    aliases: ["browns", "cleveland browns"],
  },
  {
    sport: "nfl",
    abbreviation: "DAL",
    canonicalName: "Dallas Cowboys",
    aliases: ["cowboys", "dallas cowboys"],
  },
  {
    sport: "nfl",
    abbreviation: "DEN",
    canonicalName: "Denver Broncos",
    aliases: ["broncos", "denver broncos"],
  },
  {
    sport: "nfl",
    abbreviation: "DET",
    canonicalName: "Detroit Lions",
    aliases: ["lions", "detroit lions"],
  },
  {
    sport: "nfl",
    abbreviation: "GB",
    canonicalName: "Green Bay Packers",
    aliases: ["gb", "packers", "green bay packers"],
  },
  {
    sport: "nfl",
    abbreviation: "HOU",
    canonicalName: "Houston Texans",
    aliases: ["texans", "houston texans"],
  },
  {
    sport: "nfl",
    abbreviation: "IND",
    canonicalName: "Indianapolis Colts",
    aliases: ["colts", "indianapolis colts"],
  },
  {
    sport: "nfl",
    abbreviation: "JAX",
    canonicalName: "Jacksonville Jaguars",
    aliases: ["jax", "jaguars", "jacksonville jaguars"],
  },
  {
    sport: "nfl",
    abbreviation: "KC",
    canonicalName: "Kansas City Chiefs",
    aliases: ["kc", "chiefs", "kansas city chiefs"],
  },
  {
    sport: "nfl",
    abbreviation: "LV",
    canonicalName: "Las Vegas Raiders",
    aliases: ["lv", "raiders", "las vegas raiders"],
  },
  {
    sport: "nfl",
    abbreviation: "LAC",
    canonicalName: "Los Angeles Chargers",
    aliases: ["chargers", "los angeles chargers", "la chargers"],
  },
  {
    sport: "nfl",
    abbreviation: "LAR",
    canonicalName: "Los Angeles Rams",
    aliases: ["rams", "los angeles rams", "la rams"],
  },
  {
    sport: "nfl",
    abbreviation: "MIA",
    canonicalName: "Miami Dolphins",
    aliases: ["dolphins", "miami dolphins"],
  },
  {
    sport: "nfl",
    abbreviation: "MIN",
    canonicalName: "Minnesota Vikings",
    aliases: ["vikings", "minnesota vikings"],
  },
  {
    sport: "nfl",
    abbreviation: "NE",
    canonicalName: "New England Patriots",
    aliases: ["ne", "patriots", "pats", "new england patriots"],
  },
  {
    sport: "nfl",
    abbreviation: "NO",
    canonicalName: "New Orleans Saints",
    aliases: ["saints", "new orleans saints"],
  },
  {
    sport: "nfl",
    abbreviation: "NYG",
    canonicalName: "New York Giants",
    aliases: ["nyg", "giants", "new york giants"],
  },
  {
    sport: "nfl",
    abbreviation: "NYJ",
    canonicalName: "New York Jets",
    aliases: ["nyj", "jets", "new york jets"],
  },
  {
    sport: "nfl",
    abbreviation: "PHI",
    canonicalName: "Philadelphia Eagles",
    aliases: ["eagles", "philadelphia eagles"],
  },
  {
    sport: "nfl",
    abbreviation: "PIT",
    canonicalName: "Pittsburgh Steelers",
    aliases: ["pit", "steelers", "pittsburgh steelers"],
  },
  {
    sport: "nfl",
    abbreviation: "SEA",
    canonicalName: "Seattle Seahawks",
    aliases: ["sea", "seahawks", "seattle seahawks"],
  },
  {
    sport: "nfl",
    abbreviation: "SF",
    canonicalName: "San Francisco 49ers",
    aliases: ["sf", "49ers", "niners", "san francisco 49ers"],
  },
  {
    sport: "nfl",
    abbreviation: "TB",
    canonicalName: "Tampa Bay Buccaneers",
    aliases: ["tb", "bucs", "buccaneers", "tampa bay buccaneers"],
  },
  {
    sport: "nfl",
    abbreviation: "TEN",
    canonicalName: "Tennessee Titans",
    aliases: ["titans", "tennessee titans"],
  },
  {
    sport: "nfl",
    abbreviation: "WAS",
    canonicalName: "Washington Commanders",
    aliases: [
      "was",
      "commanders",
      "washington commanders",
      "washington football team",
    ],
  },
];

const MLB_TEAMS = [
  {
    sport: "mlb",
    abbreviation: "ARI",
    canonicalName: "Arizona Diamondbacks",
    aliases: ["ari", "diamondbacks", "dbacks", "arizona diamondbacks"],
  },
  {
    sport: "mlb",
    abbreviation: "ATL",
    canonicalName: "Atlanta Braves",
    aliases: ["braves", "atlanta braves"],
  },
  {
    sport: "mlb",
    abbreviation: "BAL",
    canonicalName: "Baltimore Orioles",
    aliases: ["orioles", "baltimore orioles"],
  },
  {
    sport: "mlb",
    abbreviation: "BOS",
    canonicalName: "Boston Red Sox",
    aliases: ["bos", "red sox", "boston red sox"],
  },
  {
    sport: "mlb",
    abbreviation: "CHC",
    canonicalName: "Chicago Cubs",
    aliases: ["chc", "cubs", "chicago cubs"],
  },
  {
    sport: "mlb",
    abbreviation: "CWS",
    canonicalName: "Chicago White Sox",
    aliases: ["cws", "white sox", "chicago white sox"],
  },
  {
    sport: "mlb",
    abbreviation: "CIN",
    canonicalName: "Cincinnati Reds",
    aliases: ["reds", "cincinnati reds"],
  },
  {
    sport: "mlb",
    abbreviation: "CLE",
    canonicalName: "Cleveland Guardians",
    aliases: ["cle", "guardians", "cleveland guardians", "indians"],
  },
  {
    sport: "mlb",
    abbreviation: "COL",
    canonicalName: "Colorado Rockies",
    aliases: ["col", "rockies", "colorado rockies"],
  },
  {
    sport: "mlb",
    abbreviation: "DET",
    canonicalName: "Detroit Tigers",
    aliases: ["tigers", "detroit tigers"],
  },
  {
    sport: "mlb",
    abbreviation: "HOU",
    canonicalName: "Houston Astros",
    aliases: ["astros", "houston astros"],
  },
  {
    sport: "mlb",
    abbreviation: "KC",
    canonicalName: "Kansas City Royals",
    aliases: ["kc", "royals", "kansas city royals"],
  },
  {
    sport: "mlb",
    abbreviation: "LAA",
    canonicalName: "Los Angeles Angels",
    aliases: ["laa", "angels", "los angeles angels"],
  },
  {
    sport: "mlb",
    abbreviation: "LAD",
    canonicalName: "Los Angeles Dodgers",
    aliases: ["lad", "dodgers", "la dodgers", "los angeles dodgers"],
  },
  {
    sport: "mlb",
    abbreviation: "MIA",
    canonicalName: "Miami Marlins",
    aliases: ["marlins", "miami marlins"],
  },
  {
    sport: "mlb",
    abbreviation: "MIL",
    canonicalName: "Milwaukee Brewers",
    aliases: ["brewers", "milwaukee brewers"],
  },
  {
    sport: "mlb",
    abbreviation: "MIN",
    canonicalName: "Minnesota Twins",
    aliases: ["twins", "minnesota twins"],
  },
  {
    sport: "mlb",
    abbreviation: "NYM",
    canonicalName: "New York Mets",
    aliases: ["nym", "mets", "new york mets"],
  },
  {
    sport: "mlb",
    abbreviation: "NYY",
    canonicalName: "New York Yankees",
    aliases: ["nyy", "yankees", "new york yankees"],
  },
  {
    sport: "mlb",
    abbreviation: "ATH",
    canonicalName: "Athletics",
    aliases: ["ath", "as", "a's", "athletics", "oakland athletics"],
  },
  {
    sport: "mlb",
    abbreviation: "PHI",
    canonicalName: "Philadelphia Phillies",
    aliases: ["phillies", "philadelphia phillies"],
  },
  {
    sport: "mlb",
    abbreviation: "PIT",
    canonicalName: "Pittsburgh Pirates",
    aliases: ["pirates", "pittsburgh pirates"],
  },
  {
    sport: "mlb",
    abbreviation: "SD",
    canonicalName: "San Diego Padres",
    aliases: ["sd", "padres", "san diego padres"],
  },
  {
    sport: "mlb",
    abbreviation: "SF",
    canonicalName: "San Francisco Giants",
    aliases: ["sf", "giants", "san francisco giants"],
  },
  {
    sport: "mlb",
    abbreviation: "SEA",
    canonicalName: "Seattle Mariners",
    aliases: ["sea", "mariners", "seattle mariners"],
  },
  {
    sport: "mlb",
    abbreviation: "STL",
    canonicalName: "St. Louis Cardinals",
    aliases: ["stl", "cardinals", "st louis cardinals"],
  },
  {
    sport: "mlb",
    abbreviation: "TB",
    canonicalName: "Tampa Bay Rays",
    aliases: ["tb", "rays", "tampa bay rays"],
  },
  {
    sport: "mlb",
    abbreviation: "TEX",
    canonicalName: "Texas Rangers",
    aliases: ["tex", "rangers", "texas rangers"],
  },
  {
    sport: "mlb",
    abbreviation: "TOR",
    canonicalName: "Toronto Blue Jays",
    aliases: ["tor", "blue jays", "toronto blue jays"],
  },
  {
    sport: "mlb",
    abbreviation: "WSH",
    canonicalName: "Washington Nationals",
    aliases: ["wsh", "nationals", "washington nationals", "nats"],
  },
];

const SOCCER_CLUBS = Object.entries(SOCCER_LEAGUE_CLUBS).flatMap(([competitionCode, clubs]) =>
  Object.entries(clubs).map(([canonicalName, aliases]) => ({ sport: "soccer", canonicalName, competitionCode, aliases })),
);

const HOCKEY_TEAMS = [
  {
    sport: "hockey",
    abbreviation: "ANA",
    canonicalName: "Anaheim Ducks",
    aliases: ["ana", "ducks", "anaheim ducks"],
  },
  {
    sport: "hockey",
    abbreviation: "BOS",
    canonicalName: "Boston Bruins",
    aliases: ["bruins", "boston bruins"],
  },
  {
    sport: "hockey",
    abbreviation: "BUF",
    canonicalName: "Buffalo Sabres",
    aliases: ["buf", "sabres", "buffalo sabres"],
  },
  {
    sport: "hockey",
    abbreviation: "CAR",
    canonicalName: "Carolina Hurricanes",
    aliases: ["car", "hurricanes", "canes", "carolina hurricanes"],
  },
  {
    sport: "hockey",
    abbreviation: "CBJ",
    canonicalName: "Columbus Blue Jackets",
    aliases: ["cbj", "blue jackets", "columbus blue jackets"],
  },
  {
    sport: "hockey",
    abbreviation: "CGY",
    canonicalName: "Calgary Flames",
    aliases: ["cgy", "flames", "calgary flames"],
  },
  {
    sport: "hockey",
    abbreviation: "CHI",
    canonicalName: "Chicago Blackhawks",
    aliases: ["chi", "blackhawks", "hawks", "chicago blackhawks"],
  },
  {
    sport: "hockey",
    abbreviation: "COL",
    canonicalName: "Colorado Avalanche",
    aliases: ["col", "avalanche", "avs", "colorado avalanche"],
  },
  {
    sport: "hockey",
    abbreviation: "DAL",
    canonicalName: "Dallas Stars",
    aliases: ["dal", "stars", "dallas stars"],
  },
  {
    sport: "hockey",
    abbreviation: "DET",
    canonicalName: "Detroit Red Wings",
    aliases: ["det", "red wings", "wings", "detroit red wings"],
  },
  {
    sport: "hockey",
    abbreviation: "EDM",
    canonicalName: "Edmonton Oilers",
    aliases: ["edm", "oilers", "edmonton oilers"],
  },
  {
    sport: "hockey",
    abbreviation: "FLA",
    canonicalName: "Florida Panthers",
    aliases: ["fla", "panthers", "florida panthers"],
  },
  {
    sport: "hockey",
    abbreviation: "LAK",
    canonicalName: "Los Angeles Kings",
    aliases: ["lak", "kings", "la kings", "los angeles kings"],
  },
  {
    sport: "hockey",
    abbreviation: "MIN",
    canonicalName: "Minnesota Wild",
    aliases: ["min", "wild", "minnesota wild"],
  },
  {
    sport: "hockey",
    abbreviation: "MTL",
    canonicalName: "Montreal Canadiens",
    aliases: ["mtl", "canadiens", "habs", "montreal canadiens"],
  },
  {
    sport: "hockey",
    abbreviation: "NJ",
    canonicalName: "New Jersey Devils",
    aliases: ["nj", "devils", "new jersey devils"],
  },
  {
    sport: "hockey",
    abbreviation: "NSH",
    canonicalName: "Nashville Predators",
    aliases: ["nsh", "predators", "preds", "nashville predators"],
  },
  {
    sport: "hockey",
    abbreviation: "NYI",
    canonicalName: "New York Islanders",
    aliases: ["nyi", "islanders", "new york islanders"],
  },
  {
    sport: "hockey",
    abbreviation: "NYR",
    canonicalName: "New York Rangers",
    aliases: ["nyr", "rangers", "new york rangers"],
  },
  {
    sport: "hockey",
    abbreviation: "OTT",
    canonicalName: "Ottawa Senators",
    aliases: ["ott", "senators", "sens", "ottawa senators"],
  },
  {
    sport: "hockey",
    abbreviation: "PHI",
    canonicalName: "Philadelphia Flyers",
    aliases: ["phi", "flyers", "philadelphia flyers"],
  },
  {
    sport: "hockey",
    abbreviation: "PIT",
    canonicalName: "Pittsburgh Penguins",
    aliases: ["pit", "penguins", "pens", "pittsburgh penguins"],
  },
  {
    sport: "hockey",
    abbreviation: "SJ",
    canonicalName: "San Jose Sharks",
    aliases: ["sj", "sharks", "san jose sharks"],
  },
  {
    sport: "hockey",
    abbreviation: "SEA",
    canonicalName: "Seattle Kraken",
    aliases: ["sea", "kraken", "seattle kraken"],
  },
  {
    sport: "hockey",
    abbreviation: "STL",
    canonicalName: "St. Louis Blues",
    aliases: ["stl", "blues", "st louis blues"],
  },
  {
    sport: "hockey",
    abbreviation: "TB",
    canonicalName: "Tampa Bay Lightning",
    aliases: ["tb", "lightning", "bolts", "tampa bay lightning"],
  },
  {
    sport: "hockey",
    abbreviation: "TOR",
    canonicalName: "Toronto Maple Leafs",
    aliases: ["tor", "leafs", "maple leafs", "toronto maple leafs"],
  },
  {
    sport: "hockey",
    abbreviation: "UTA",
    canonicalName: "Utah Mammoth",
    aliases: ["uta", "utah", "utah mammoth", "utah hockey club", "coyotes", "arizona coyotes"],
  },
  {
    sport: "hockey",
    abbreviation: "VAN",
    canonicalName: "Vancouver Canucks",
    aliases: ["van", "canucks", "nucks", "vancouver canucks"],
  },
  {
    sport: "hockey",
    abbreviation: "VGK",
    canonicalName: "Vegas Golden Knights",
    aliases: ["vgk", "golden knights", "knights", "vegas golden knights"],
  },
  {
    sport: "hockey",
    abbreviation: "WSH",
    canonicalName: "Washington Capitals",
    aliases: ["wsh", "capitals", "caps", "washington capitals"],
  },
  {
    sport: "hockey",
    abbreviation: "WPG",
    canonicalName: "Winnipeg Jets",
    aliases: ["wpg", "jets", "winnipeg jets"],
  },
];

const KNOWN_ENTITIES = [
  ...NBA_TEAMS,
  ...NFL_TEAMS,
  ...MLB_TEAMS,
  ...HOCKEY_TEAMS,
  ...WORLD_CUP_TEAM_ENTITIES,
  ...SOCCER_CLUBS,
];

// The 2026 teams by country code. England and Scotland have none of their own, so the phrase files name them.
const NATION_REGIONS = {
  MEX: "MX", RSA: "ZA", KOR: "KR", CZE: "CZ", CAN: "CA", BIH: "BA", QAT: "QA", SUI: "CH", BRA: "BR", MAR: "MA",
  HAI: "HT", USA: "US", PAR: "PY", AUS: "AU", TUR: "TR", GER: "DE", CUW: "CW", CIV: "CI", ECU: "EC", NED: "NL",
  JPN: "JP", SWE: "SE", TUN: "TN", BEL: "BE", EGY: "EG", IRN: "IR", NZL: "NZ", ESP: "ES", CPV: "CV", KSA: "SA",
  URU: "UY", FRA: "FR", SEN: "SN", IRQ: "IQ", NOR: "NO", ARG: "AR", ALG: "DZ", AUT: "AT", JOR: "JO", POR: "PT",
  COD: "CD", UZB: "UZ", COL: "CO", CRO: "HR", GHA: "GH", PAN: "PA",
};

const needsMoreWords = (alias) => NEEDS_SCORE_WORD.has(alias) || NEEDS_SOCCER_WORD.has(alias);
const meansOnlyTheTeam = (alias) =>
  DISTINCTIVE_TEAM_NAMES.has(alias) || (alias.includes(" ") && !AMBIGUOUS_TEAM_NAMES.has(alias) && !needsMoreWords(alias));

// Word lists for the phrase files:
// - "club": the soccer clubs, and every other team's full name, for wording that can only be about a match
// - "nick": the nicknames that are also ordinary words ("Magic", "Jazz"), which need a score or a day next to them
// - "sure": the names that mean nothing but the team, for words like "Spielplan" or "calendario"
// - "nation": the countries.
// Two- and three-letter codes are left out: "den", "bar" and "col" are words in these languages. So are the names
// that need more words beside them; a file lists the ones that are clear enough in its language.
function teamWords(lang) {
  const lists = { club: {}, nick: {}, sure: {}, nation: {} };
  const add = (list, name, aliases) => {
    if (aliases.length) lists[list][name] = [...(lists[list][name] || []), ...aliases];
  };
  const countries = (lang === "zh" ? ["zh-Hans", "zh-Hant"] : [lang])
    .map((locale) => new Intl.DisplayNames([locale], { type: "region" }));
  for (const entity of KNOWN_ENTITIES) {
    // What the English search calls it, so it has to be a name that needs nothing else.
    const name = isClub(entity) && needsMoreWords(aliasText(entity.canonicalName))
      ? entity.aliases.find((alias) => !needsMoreWords(alias))
      : entity.canonicalName;
    if (isWorldCupEntity(entity)) {
      const region = NATION_REGIONS[entity.abbreviation];
      if (region) add("nation", name, countries.map((names) => names.of(region)));
      continue;
    }
    const aliases = entity.aliases.map(aliasText)
      .filter((alias) => (alias.length > 3 || DISTINCTIVE_SHORT_ALIASES.has(alias)) && !(isClub(entity) && needsMoreWords(alias)));
    const isNickname = (alias) => entity.sport !== "soccer" && !alias.includes(" ") && !meansOnlyTheTeam(alias);
    add("club", name, aliases.filter((alias) => !isNickname(alias)));
    add("nick", name, aliases.filter(isNickname));
    add("sure", name, aliases.filter(meansOnlyTheTeam));
  }
  return lists;
}

let inOtherLanguages = () => [];
let useEspnApi = true;
let footballDataApiKey = "";
let balldontlieApiKey = "";
let preferredSoccerCompetitions = [...DEFAULT_SOCCER_COMPETITIONS];

let debugMode = false;
let pluginRouteBase = "";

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
let pluginFetch = (...args) => fetch(...args);

const LOGO_CACHE_NAMESPACE = "ext:sports-slot:logos";
const LOGO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let logoCache = null;
const providerTrace = new AsyncLocalStorage();
let providerJsonCache = createProviderJsonCache({ cache: null, load: fetchUncachedJson });

function createExtensionCache(ctx, namespace, ttlMs) {
  if (typeof ctx?.useCache === "function") {
    return ctx.useCache(namespace, ttlMs);
  }
  return typeof ctx?.createCache === "function"
    ? ctx.createCache(ttlMs)
    : null;
}

async function cacheGet(cache, key) {
  return cache ? await cache.get(key) : null;
}

async function cacheSet(cache, key, value, ttlMs) {
  if (cache) await cache.set(key, value, ttlMs);
}

function encodeLogoCacheEntry(bytes, contentType) {
  return {
    contentType,
    data: Buffer.from(bytes).toString("base64"),
  };
}

function decodeLogoCacheEntry(entry) {
  if (!entry?.data) return null;
  return {
    bytes: Uint8Array.from(Buffer.from(entry.data, "base64")),
    contentType: entry.contentType || "image/png",
  };
}

let localeBanks = { en: FALLBACK_STRINGS };
const localeContext = new AsyncLocalStorage();
const currentLocale = () => localeContext.getStore() || "en";

function normalizeRequestLocale(value = "en") {
  const requested = String(value || "en").split(",")[0].split(";")[0].trim() || "en";
  try {
    return Intl.getCanonicalLocales(requested)[0] || "en";
  } catch {
    return "en";
  }
}

function contextLocale(context) {
  return normalizeRequestLocale(context?.locale || context?.lang || context?.acceptLanguage || context?.i18n || "en");
}

function lookupLocaleString(key) {
  const tag = currentLocale().toLowerCase();
  const base = tag.split("-")[0];
  const bank =
    localeBanks[tag] ||
    localeBanks[base] ||
    localeBanks.en ||
    {};
  return bank[key] || localeBanks.en?.[key] || "";
}

function initRuntime(ctx) {
  if (ctx?.apiBase) {
    pluginRouteBase = ctx.apiBase;
  } else if (typeof ctx?.routeUrl === "function") {
    pluginRouteBase = ctx.routeUrl();
  } else {
    const dir = typeof ctx?.dir === "string" ? ctx.dir : "";
    const folder = dir.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop();
    const prefix = ["", "api", "plugin"].join("/");
    pluginRouteBase = folder ? `${prefix}/${encodeURIComponent(folder)}` : `${prefix}/sports-slot`;
  }
  if (typeof ctx?.fetch === "function") {
    pluginFetch = (...args) => ctx.fetch(...args);
  }
  logoCache = createExtensionCache(ctx, LOGO_CACHE_NAMESPACE, LOGO_CACHE_TTL_MS);
  const fetcher = pluginFetch;
  providerJsonCache = createProviderJsonCache({
    cache: createExtensionCache(ctx, "ext:sports-slot:providers", ESPN_LIVE_REFRESH_MS),
    load: (url, options) => fetchUncachedJson(url, options, fetcher),
  });

  if (typeof ctx?.readFile === "function") {
    const phrases = readSearchPhrases(ctx, { words: teamWords }).then((read) => { inOtherLanguages = read; });
    const strings = Promise.all(
      ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"].map(async (lang) => {
        try {
          const raw = await ctx.readFile(`locales/${lang}.json`);
          const parsed = JSON.parse(raw);
          return [lang, parsed?.["plugin-sports-slot"] || {}];
        } catch {
          return [lang, {}];
        }
      }),
    ).then((loaded) => {
      localeBanks = Object.fromEntries(loaded);
      localeBanks.en = { ...FALLBACK_STRINGS, ...(localeBanks.en || {}) };
    });
    return Promise.all([phrases, strings]);
  }
}

const TEAM_PRIMARY_COLORS = {
  nba: {
    ATL: "#E03A3E",
    BOS: "#007A33",
    BKN: "#000000",
    CHA: "#1D1160",
    CHI: "#CE1141",
    CLE: "#860038",
    DAL: "#00538C",
    DEN: "#0E2240",
    DET: "#C8102E",
    GSW: "#1D428A",
    HOU: "#CE1141",
    IND: "#002D62",
    LAC: "#C8102E",
    LAL: "#552583",
    MEM: "#5D76A9",
    MIA: "#98002E",
    MIL: "#00471B",
    MIN: "#0C2340",
    NOP: "#0C2340",
    NYK: "#F58426",
    OKC: "#007AC1",
    ORL: "#0077C0",
    PHI: "#006BB6",
    PHX: "#1D1160",
    POR: "#E03A3E",
    SAC: "#5A2D81",
    SAS: "#C4CED4",
    TOR: "#CE1141",
    UTA: "#002B5C",
    WAS: "#002B5C",
  },
  nfl: {
    ARI: "#97233F",
    ATL: "#A71930",
    BAL: "#241773",
    BUF: "#00338D",
    CAR: "#0085CA",
    CHI: "#0B162A",
    CIN: "#FB4F14",
    CLE: "#311D00",
    DAL: "#003594",
    DEN: "#FB4F14",
    DET: "#0076B6",
    GB: "#203731",
    HOU: "#03202F",
    IND: "#002C5F",
    JAX: "#006778",
    KC: "#E31837",
    LV: "#000000",
    LAC: "#0080C6",
    LAR: "#003594",
    MIA: "#008E97",
    MIN: "#4F2683",
    NE: "#002244",
    NO: "#D3BC8D",
    NYG: "#0B2265",
    NYJ: "#125740",
    PHI: "#004C54",
    PIT: "#FFB612",
    SEA: "#002244",
    SF: "#AA0000",
    TB: "#D50A0A",
    TEN: "#0C2340",
    WAS: "#5A1414",
  },
  mlb: {
    ARI: "#A71930",
    ATL: "#CE1141",
    BAL: "#DF4601",
    BOS: "#BD3039",
    CHC: "#0E3386",
    CWS: "#27251F",
    CIN: "#C6011F",
    CLE: "#0C2340",
    COL: "#333366",
    DET: "#0C2340",
    HOU: "#EB6E1F",
    KC: "#004687",
    LAA: "#BA0021",
    LAD: "#005A9C",
    MIA: "#00A3E0",
    MIL: "#12284B",
    MIN: "#002B5C",
    NYM: "#002D72",
    NYY: "#0C2340",
    ATH: "#003831",
    PHI: "#E81828",
    PIT: "#FDB827",
    SD: "#2F241D",
    SF: "#FD5A1E",
    SEA: "#005C5C",
    STL: "#C41E3A",
    TB: "#092C5C",
    TEX: "#003278",
    WSH: "#AB0003",
  },
  hockey: {
    ANA: "#F47A38",
    BOS: "#FFB81C",
    BUF: "#002654",
    CAR: "#CC0000",
    CBJ: "#002654",
    CGY: "#C8102E",
    CHI: "#CF0A2C",
    COL: "#6F263D",
    DAL: "#006847",
    DET: "#C8102E",
    EDM: "#041E42",
    FLA: "#041E42",
    LAK: "#111111",
    MIN: "#154734",
    MTL: "#AF1E2D",
    NJ: "#CE1126",
    NJD: "#CE1126",
    NSH: "#FFB81C",
    NYI: "#00539C",
    NYR: "#0038A8",
    OTT: "#C8102E",
    PHI: "#F74902",
    PIT: "#FCB827",
    SJ: "#006D75",
    SJS: "#006D75",
    SEA: "#001628",
    STL: "#002F87",
    TB: "#002868",
    TBL: "#002868",
    TOR: "#00205B",
    UTA: "#000000",
    VAN: "#00205B",
    VGK: "#B4975A",
    WSH: "#C8102E",
    WPG: "#004C87",
  },
};

const NBA_LOGO_KEYS = {
  GSW: "gs",
  NOP: "no",
  NYK: "ny",
  SAS: "sa",
  UTA: "utah",
  WAS: "wsh",
};

const NFL_LOGO_KEYS = {
  WAS: "wsh",
};

const HOCKEY_LOGO_KEYS = {
  NJ: "nj",
  NJD: "nj",
  SJ: "sj",
  SJS: "sj",
  TB: "tb",
  TBL: "tb",
  UTA: "utah",
};

const MLB_LOGO_KEYS = {
  ARI: "ari",
  ATH: "oak",
  BAL: "bal",
  BOS: "bos",
  CHC: "chc",
  CWS: "chw",
  CIN: "cin",
  CLE: "cle",
  COL: "col",
  DET: "det",
  HOU: "hou",
  KC: "kc",
  LAA: "laa",
  LAD: "la",
  MIA: "mia",
  MIL: "mil",
  MIN: "min",
  NYM: "nym",
  NYY: "nyy",
  PHI: "phi",
  PIT: "pit",
  SD: "sd",
  SEA: "sea",
  SF: "sf",
  STL: "stl",
  TB: "tb",
  TEX: "tex",
  TOR: "tor",
  WSH: "wsh",
};

function getSportDisplayName(sport) {
  if (sport === "nba") return "NBA";
  if (sport === "nfl") return "NFL";
  if (sport === "mlb") return "MLB";
  if (sport === "hockey") return "NHL";
  if (sport === "soccer") return t("soccerSport");
  return "Sports";
}

function isBalldontlieSport(sport) {
  return sport === "nba" || sport === "nfl" || sport === "mlb";
}

function getEspnLogoKey(sport, abbreviation) {
  const upper = String(abbreviation ?? "").toUpperCase();
  if (!upper) return "";
  if (sport === "nba") return (NBA_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "nfl") return (NFL_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "mlb") return (MLB_LOGO_KEYS[upper] ?? upper).toLowerCase();
  if (sport === "hockey") return (HOCKEY_LOGO_KEYS[upper] ?? upper).toLowerCase();
  return "";
}

// ESPN country crest slugs (abbreviation -> countries/500/{slug}.png).
const SOCCER_COUNTRY_LOGO_SLUGS = {
  ALG: "alg",
  ARG: "arg",
  AUS: "aus",
  AUT: "aut",
  BEL: "bel",
  BIH: "bih",
  BRA: "bra",
  CAN: "can",
  COL: "col",
  CPV: "cpv",
  CRO: "cro",
  CZE: "cze",
  COD: "rdc",
  ECU: "ecu",
  EGY: "egy",
  ENG: "eng",
  ESP: "esp",
  FRA: "fra",
  GER: "ger",
  GHA: "gha",
  HAI: "hai",
  IRQ: "irq",
  IRN: "irn",
  JOR: "jor",
  JPN: "jpn",
  KOR: "kors",
  KSA: "ksa",
  MAR: "mar",
  MEX: "mex",
  NED: "ned",
  NOR: "nor",
  NZL: "nzl",
  PAN: "pan",
  PAR: "par",
  POR: "por",
  QAT: "qat",
  RSA: "rsa",
  SCO: "sco",
  SEN: "sen",
  SUI: "sui",
  SWE: "swe",
  TUN: "tun",
  TUR: "tur",
  URU: "uru",
  USA: "usa",
  UZB: "uzb",
  CIV: "civ",
};

function extractEspnCountryLogoSlug(crestUrl = "") {
  const match = String(crestUrl).match(
    /teamlogos\/countries\/500\/([a-z0-9_-]+)\.png/i,
  );
  return match?.[1] || "";
}

// The logo route is a server-side fetch, so it only ever proxies the image
// hosts this plugin itself links crests from: ESPN team logos and
// football-data.org crests (logo route) and ESPN jersey renders (jersey).
const LOGO_REMOTE_HOST_PATTERN = /^(?:a[1-4]?\.espncdn\.com|crests\.football-data\.org)$/i;
const JERSEY_REMOTE_HOST_PATTERN = /^stitcher\.espn\.com$/i;
const LOGO_KEY_PATTERN = /^[a-z0-9_-]{1,12}$/;
const MAX_REMOTE_IMAGE_BYTES = 2 * 1024 * 1024;

function toAllowedImageUrl(value, hostPattern = LOGO_REMOTE_HOST_PATTERN) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password || url.port) return "";
  if (!hostPattern.test(url.hostname)) return "";
  url.protocol = "https:";
  url.hash = "";
  return url.href;
}

function resolveSoccerLogoRemoteUrl(abbreviation, crestUrl = "") {
  const crest = String(crestUrl ?? "").trim();
  if (crest && /^https?:\/\//i.test(crest)) {
    return toAllowedImageUrl(crest);
  }

  // Only national sides fall back to a country flag; a club abbreviation
  // such as "MAN" must never resolve to a country ("MAN" is the Isle of Man).
  const upper = String(abbreviation ?? "").toUpperCase();
  const slug = (
    extractEspnCountryLogoSlug(crest) ||
    SOCCER_COUNTRY_LOGO_SLUGS[upper] ||
    ""
  ).toLowerCase();
  if (!LOGO_KEY_PATTERN.test(slug)) return "";
  return `https://a.espncdn.com/i/teamlogos/countries/500/${slug}.png`;
}

function getRemoteLogoUrlForTeam(sport, abbreviation, crestUrl = "") {
  if (sport === "soccer") {
    return resolveSoccerLogoRemoteUrl(abbreviation, crestUrl);
  }
  if (crestUrl) return crestUrl;
  const key = getEspnLogoKey(sport, abbreviation);
  if (!LOGO_KEY_PATTERN.test(key)) return "";
  // ESPN files NHL logos under "nhl", not the plugin's "hockey" sport key.
  const logoSport = sport === "hockey" ? "nhl" : sport;
  return `https://a.espncdn.com/i/teamlogos/${logoSport}/500/${key}.png`;
}

function getJerseyImageUrl(jerseyHref = "") {
  if (!jerseyHref || !pluginRouteBase) return "";
  const params = new URLSearchParams({
    sport: "jersey",
    src: jerseyHref,
  });
  return `${basePath()}${pluginRouteBase}/logo?${params.toString()}`;
}

function getEspnSoccerCrestUrl(espnTeamId = "") {
  const id = String(espnTeamId ?? "").trim();
  return /^\d{1,8}$/.test(id)
    ? `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`
    : "";
}

function getLogoUrlForTeam(sport, abbreviation, crestUrl = "", espnTeamId = "") {
  const abbr = String(abbreviation ?? "").toUpperCase();
  if (sport === "nba" || sport === "nfl" || sport === "mlb" || sport === "hockey" || sport === "soccer") {
    if (!abbr && !crestUrl && !(sport === "soccer" && espnTeamId)) return "";
    const params = new URLSearchParams({
      sport,
      abbr: abbr || "TEAM",
    });
    const allowedCrest = sport === "soccer"
      ? toAllowedImageUrl(crestUrl) || getEspnSoccerCrestUrl(espnTeamId)
      : "";
    if (allowedCrest) {
      params.set("crest", allowedCrest);
    }
    return `${basePath()}${pluginRouteBase}/logo?${params.toString()}`;
  }

  return getRemoteLogoUrlForTeam(sport, abbreviation, crestUrl);
}

function getBrandColorForTeam(sport, abbreviation) {
  const map = TEAM_PRIMARY_COLORS[sport];
  return map?.[String(abbreviation ?? "").toUpperCase()] ?? "";
}

function getFallbackAbbreviation(teamName) {
  const words = String(teamName ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

function buildTeamBrand({ sport, abbreviation, teamName, crestUrl }) {
  const fallback = abbreviation || getFallbackAbbreviation(teamName);
  return {
    abbreviation: fallback,
    color: getBrandColorForTeam(sport, fallback),
    logoUrl: getLogoUrlForTeam(sport, fallback, crestUrl),
  };
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Hundreds of team and league names, compared with every search and always the
// same: each is normalized once.
const aliasTexts = new Map();
function aliasText(alias) {
  let text = aliasTexts.get(alias);
  if (text === undefined) aliasTexts.set(alias, (text = normalizeText(alias)));
  return text;
}

function normalizeSoccerName(value) {
  return normalizeText(value)
    .replace(
      /\b(fc|cf|ac|afc|sc|club|de|the|sv|fk|as|ss|saint|saint germain)\b/g,
      " ",
    )
    .trim()
    .replace(/\s+/g, " ");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatDisplayTime(dateLike) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "";

  // Joined here because engines disagree on the word between the two: Node and
  // Chrome write "Nov 8, 12:30 AM", Bun and Safari "Nov 8 at 12:30 AM", so the
  // text would change as soon as card.js formats it again.
  const time = date.toLocaleTimeString(currentLocale(), {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${formatShortDate(date)}${/^zh/i.test(currentLocale()) ? " " : ", "}${time}`;
}

function formatShortDate(dateLike) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString(currentLocale(), {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatCompactDateTime(dateLike) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "";

  const day = date.toLocaleDateString(currentLocale(), {
    month: "short",
    day: "numeric",
  });
  const time = date.toLocaleTimeString(currentLocale(), {
    hour: "numeric",
    minute: "2-digit",
  });

  return `${day} • ${time}`;
}

// Game times are rendered as <time datetime> instants so script.js can
// re-format them in the viewer's own timezone; the server-formatted text
// (server timezone) stays as the no-JS fallback.
const LOCAL_TIME_FORMATTERS = {
  display: formatDisplayTime,
  short: formatShortDate,
  compact: formatCompactDateTime,
};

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

// Escapes a status label, upgrading it to a local-time element when it is
// the server-side rendering of the game's own start time or an ISO stamp.
function renderGameStatusText(statusText, game = null) {
  const raw = String(statusText ?? "");
  const label = ui(formatMaybeTimestamp(raw));
  const sortDate = Number(game?.sortDate || 0);
  if (game?.state === "scheduled" && sortDate > 0) {
    for (const [style, format] of Object.entries(LOCAL_TIME_FORMATTERS)) {
      if (raw && raw === format(sortDate)) {
        return renderLocalTime(sortDate, style, label);
      }
    }
  }
  if (isIsoLikeTimestamp(raw.trim())) {
    return renderLocalTime(raw.trim(), "compact", label);
  }
  return escapeHtml(label);
}

function formatMaybeTimestamp(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (isIsoLikeTimestamp(text)) return formatCompactDateTime(text) || text;

  return text.replace(EMBEDDED_TIMESTAMP_PATTERN, (match) => {
    return formatCompactDateTime(match) || match;
  });
}

function isIsoLikeTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(
      value.trim(),
    )
  );
}

function parseClockToSeconds(rawClock) {
  const match = String(rawClock ?? "").match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}



function ordinal(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? "");
  const mod100 = number % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${number}th`;
  const mod10 = number % 10;
  if (mod10 === 1) return `${number}st`;
  if (mod10 === 2) return `${number}nd`;
  if (mod10 === 3) return `${number}rd`;
  return `${number}th`;
}

function formatNbaPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  if (!period) return "Live";
  if (period <= 4) return `${ordinal(period)} Qtr`;
  return period === 5 ? "OT" : `${period - 4}OT`;
}

function formatNflPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  if (!period) return "Live";
  if (period <= 4) return `Q${period}`;
  return period === 5 ? "OT" : `${period - 4}OT`;
}

// BALLDONTLIE's MLB games give the current inning as period, without the
// half, so live cards read "5th Inning".
function formatMlbPeriodLabel(game) {
  const period = Number(game?.period ?? 0);
  return Number.isInteger(period) && period > 0 ? `${ordinal(period)} Inning` : "";
}

function parseConfiguredCompetitions(rawValue) {
  const configured = String(rawValue ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);

  const valid = configured.filter((code) =>
    SOCCER_COMPETITIONS.some((competition) => competition.code === code),
  );

  return valid.length ? valid : [...DEFAULT_SOCCER_COMPETITIONS];
}

// A bare "x"/"v"/"vs" is not a cue by itself: matchups that resolve to two
// teams return early in parseQuery, and "germany x" is not a sports query.
function hasSportsCue(normalizedQuery) {
  return QUERY_CUE_PATTERN.test(normalizedQuery);
}

function detectIntent(normalizedQuery) {
  if (/\b(bracket|knockout|round of 32|round 32|path)\b/.test(normalizedQuery)) {
    return "bracket";
  }
  if (
    /\b(standings|standing|table|tables|rankings|ranking|groups?|group stage)\b/.test(
      normalizedQuery,
    )
  ) {
    return "standings";
  }
  if (
    /\b(schedule|schedules|fixtures|fixture|next|tomorrow)\b/.test(
      normalizedQuery,
    )
  ) {
    return "schedule";
  }
  if (MATCHUP_PATTERN.test(normalizedQuery)) {
    return "matchup";
  }

  return "score";
}

function detectSportHint(normalizedQuery) {
  const competition = resolveCompetition(normalizedQuery);
  if (competition) return "soccer";
  if (
    isWorldCupQuery(normalizedQuery) ||
    /\b(soccer|fifa)\b/.test(normalizedQuery)
  ) {
    return "soccer";
  }
  if (/\b(nba|basketball|hoops)\b/.test(normalizedQuery)) return "nba";
  if (/\b(nfl|american football|super bowl|gridiron)\b/.test(normalizedQuery)) {
    return "nfl";
  }
  if (/\b(mlb|baseball|world series)\b/.test(normalizedQuery)) return "mlb";
  if (/\b(nhl|hockey|stanley cup)\b/.test(normalizedQuery)) return "hockey";

  return null;
}

function cleanupEntityText(rawText) {
  return normalizeText(rawText)
    .replace(
      /\b(whats|what is|what are|show|me|the|a|an|for|today|tonight|tomorrow|latest|last|next|live|score|scores|scored|result|results|schedule|schedules|fixtures|fixture|game|games|match|matches|table|tables|standings|standing|rankings|ranking|bracket|knockout|group|groups|stage|world|cup|fifa|nfl|nba|mlb|nhl|hockey|basketball|baseball|soccer|football|american|who|won)\b/g,
      " ",
    )
    .trim()
    .replace(/\s+/g, " ");
}

function resolveCompetition(queryText) {
  const normalized = normalizeText(queryText);
  let best = null;

  for (const competition of SOCCER_COMPETITIONS) {
    for (const alias of competition.aliases) {
      const normalizedAlias = aliasText(alias);
      const exact = normalized === normalizedAlias;
      const contains = ` ${normalized} `.includes(` ${normalizedAlias} `);
      if (!exact && !contains) continue;

      const score = (exact ? 200 : 100) + normalizedAlias.length;
      if (!best || score > best.score) {
        best = { ...competition, score };
      }
    }
  }

  return OTHER_LEAGUE_PATTERN.test(normalized) ? null : best;
}

// Every team by each of its names, so that a search looks up its own words instead of meeting a thousand names.
const entitiesByName = new Map();
let longestName = 0;
for (const entity of KNOWN_ENTITIES) {
  for (const alias of entity.aliases) {
    const name = normalizeText(alias);
    const others = entitiesByName.get(name);
    if (!others) entitiesByName.set(name, [entity]);
    else if (!others.includes(entity)) others.push(entity);
    longestName = Math.max(longestName, name.split(" ").length);
  }
}
const isClub = (entity) => entity?.sport === "soccer" && !isWorldCupEntity(entity);
// Teams that go by a part of a longer name ("golden state"). Clubs list the short names they really have.
const TEAMS_BY_PART = KNOWN_ENTITIES.filter((entity) => !isClub(entity));

function resolveEntity(queryText, preferredSport) {
  const normalized = normalizeText(queryText);
  if (!normalized) return null;

  let best = null;
  const words = normalized.split(" ");
  for (let from = 0; from < words.length; from += 1) {
    for (let to = Math.min(words.length, from + longestName); to > from; to -= 1) {
      const name = words.slice(from, to).join(" ");
      const entity = entitiesByName.get(name)?.find(({ sport }) => !preferredSport || sport === preferredSport);
      if (!entity) continue;
      const exact = name === normalized;
      const score = (exact ? 220 : 140) + name.length;
      const isFirst = score === best?.score && KNOWN_ENTITIES.indexOf(entity) < KNOWN_ENTITIES.indexOf(best.entity);
      if (!best || score > best.score || isFirst) {
        best = { entity, score, matchedAlias: name, matchType: exact ? "exact" : "contains" };
      }
    }
  }
  if (best) {
    const { entity, ...match } = best;
    return { ...entity, ...match };
  }

  const reverseMatches = new Set();
  for (const entity of TEAMS_BY_PART) {
    if (preferredSport && entity.sport !== preferredSport) continue;

    for (const alias of entity.aliases) {
      const normalizedAlias = aliasText(alias);
      if (!` ${normalizedAlias} `.includes(` ${normalized} `)) continue;
      reverseMatches.add(`${entity.sport}:${entity.canonicalName}`);
      const score = 90 + normalizedAlias.length;
      if (!best || score > best.score) {
        best = { ...entity, score, matchedAlias: normalizedAlias, matchType: "reverse" };
      }
    }
  }
  if (best) best.ambiguous = reverseMatches.size > 1;
  return best;
}

// "Everton FC" is Everton.
const CLUB_MARKS = new Set(["fc", "cf", "afc"]);

function getEntityLeftoverWords(entityText, entity) {
  const aliasWords = new Set(String(entity?.matchedAlias ?? "").split(" "));
  return normalizeText(entityText)
    .split(" ")
    .filter(
      (word) =>
        word &&
        !aliasWords.has(word) &&
        !ENTITY_FILLER_WORDS.has(word) &&
        !(isClub(entity) && CLUB_MARKS.has(word)) &&
        !/^\d+$/.test(word),
    );
}

// Whether a resolved team is a confident reading of the text it came from.
// Multi-word names ("los angeles lakers", "real madrid") keep the lenient
// rule; short codes, single-word nicknames, cities and countries are also
// everyday words ("was", "heat", "usa"), so they need clearer evidence.
function isConfidentEntityMatch(
  entity,
  entityText,
  { sportCue = false, strongCue = false, scoreCue = false, matchup = false } = {},
) {
  if (!entity) return false;
  const alias = entity.matchedAlias || "";
  if (isClub(entity) && needsMoreWords(alias)) {
    if (getEntityLeftoverWords(entityText, entity).length) return false;
    return matchup || sportCue || (scoreCue && !NEEDS_SOCCER_WORD.has(alias));
  }
  if (entity.matchType === "reverse") {
    // Partial names ("golden state") must be multi-word and unambiguous;
    // "of" or "new york" alone name no single team.
    const words = normalizeText(entityText).split(" ").filter(Boolean);
    if (words.length < 2 || entity.ambiguous) return false;
  }
  if (alias.length <= 3 && !DISTINCTIVE_SHORT_ALIASES.has(alias)) {
    return entity.matchType === "exact" && (sportCue || matchup);
  }
  const isWeakAlias =
    entity.matchType === "reverse" ||
    !alias.includes(" ") ||
    isWorldCupEntity(entity);
  if (!isWeakAlias) return true;
  if (getEntityLeftoverWords(entityText, entity).length) return false;
  return matchup || sportCue || strongCue;
}

function splitMatchup(query) {
  const match = query.match(/^(.*?)\s+(?:vs\.?|versus|v|x|against|contra|-)\s+(.*)$/i);
  if (!match) return null;

  return {
    left: match[1]?.trim() ?? "",
    right: match[2]?.trim() ?? "",
  };
}

function getWorldCupCompetition() {
  return SOCCER_COMPETITIONS.find((item) => item.code === WORLD_CUP_2026.code);
}

function isWorldCupEntity(entity) {
  return entity?.sport === "soccer" && entity?.competitionCode === WORLD_CUP_2026.code;
}

function resolveWorldCupTeamFromQuery(queryText) {
  const entityText = cleanupEntityText(queryText);
  const entity = resolveEntity(entityText, "soccer");
  // The World Cup itself is the cue, so only the leftover-word check applies.
  return isWorldCupEntity(entity) &&
    isConfidentEntityMatch(entity, entityText, { sportCue: true })
    ? entity
    : null;
}

// The card only knows the current season, so "nba finals 2016" and "who won the
// world cup in 2018" would get today's scoreboard. A season can span two years.
function asksAboutAnotherSeason(normalized, now = new Date()) {
  const years = (normalized.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number);
  if (!years.length) return false;
  if (/\bworld cup\b/.test(normalized)) return !years.includes(2026);
  const current = now.getFullYear();
  return !years.some((year) => year >= current - 1 && year <= current + 1);
}

// "when do the lakers play" and "when is the next lakers game".
const NEXT_GAME_PATTERNS = [
  /^(?:when|what\s+time|who)\s+(?:do|does)\s+(?:the\s+)?(.+?)\s+play(?:\s+(?:next|today|tonight|tomorrow))?\s*\??$/i,
  /^(?:when|what\s+time)(?:'s|\s+is)\s+(?:the\s+)?next\s+(.+?)\s+(?:game|match)\s*\??$/i,
  /^(?:when|what\s+time)(?:'s|\s+is)\s+the\s+(.+?)\s+(?:game|match)(?:\s+(?:today|tonight|tomorrow))?\s*\??$/i,
];

function plainSportsQuery(value) {
  for (const pattern of NEXT_GAME_PATTERNS) {
    const match = value.match(pattern);
    if (match) return `${match[1]} next game`;
  }
  return value;
}

function parseQuery(rawQuery) {
  const query = plainSportsQuery(String(rawQuery ?? "").trim());
  if (!query) return null;

  const normalized = normalizeText(query);
  if (asksAboutAnotherSeason(normalized)) return null;
  const worldCupMentioned = isWorldCupQuery(normalized);
  // Rugby, cricket or hockey world cups are not the FIFA tournament this card
  // covers, and "FIFA 24/25" is EA's video game: stay silent for both.
  if (/\bworld cup\b/.test(normalized) && !worldCupMentioned) return null;
  if (/\bfifa \d{2}\b/.test(normalized)) return null;
  const worldCupGroup = resolveWorldCupGroupFromQuery(normalized);
  const worldCupTeam = resolveWorldCupTeamFromQuery(query);
  const sportHint = detectSportHint(normalized);
  const fallbackFootballHint =
    /\bfootball\b/.test(normalized) && !worldCupMentioned ? "nfl" : null;
  const sportCue = Boolean(sportHint || fallbackFootballHint);
  const strongCue = STRONG_QUERY_CUE_PATTERN.test(normalized);
  const scoreCue = SCORE_WORD_PATTERN.test(normalized);
  // "matchup" only applies to the two-team kinds returned below.
  const detectedIntent = detectIntent(normalized);
  const intent = detectedIntent === "matchup" ? "score" : detectedIntent;
  const competition = resolveCompetition(normalized);
  const isBareSport = /^(soccer|football|nba|nfl|mlb|hockey|nhl|basketball|baseball)$/i.test(normalized);
  const isBareCompetition = Boolean(competition && competition.score >= 200);
  const isChampionship = CHAMPIONSHIP_QUERY_PATTERN.test(normalized);
  const cues =
    hasSportsCue(normalized) || isBareSport || isBareCompetition || isChampionship;

  const matchup = splitMatchup(query);
  if (matchup) {
    const leftText = cleanupEntityText(matchup.left);
    const rightText = cleanupEntityText(matchup.right);
    const left = resolveEntity(leftText, sportHint);
    const right = resolveEntity(rightText, left?.sport ?? sportHint);
    if (
      left &&
      right &&
      left.sport === right.sport &&
      isConfidentEntityMatch(left, leftText, { matchup: true }) &&
      isConfidentEntityMatch(right, rightText, { matchup: true })
    ) {
      if (isWorldCupEntity(left) || isWorldCupEntity(right)) {
        return {
          kind: "worldCupMatchup",
          sport: "soccer",
          intent: "matchup",
          left,
          right,
          group:
            left.groupCode && left.groupCode === right.groupCode
              ? getWorldCupGroup(left.groupCode)
              : null,
          competition: getWorldCupCompetition(),
          query,
        };
      }

      return {
        kind: "matchup",
        sport: left.sport,
        intent: "matchup",
        left,
        right,
        competition:
          left.sport === "soccer" &&
          left.competitionCode === right.competitionCode &&
          SOCCER_COMPETITIONS.find(
            (item) => item.code === left.competitionCode,
          ),
        wantsNext: detectedIntent === "schedule",
        query,
      };
    }

    // A matchup naming a team we cannot pair ("lakers vs yankees",
    // "ind vs aus", "heat vs cold") is not a question this card answers.
    if (left || right) return null;
  }

  if (worldCupMentioned || competition?.code === WORLD_CUP_2026.code) {
    return {
      kind: worldCupTeam ? "worldCupTeam" : "worldCup",
      sport: "soccer",
      intent,
      team: worldCupTeam,
      group:
        worldCupGroup ||
        (worldCupTeam?.groupCode ? getWorldCupGroup(worldCupTeam.groupCode) : null),
      competition: getWorldCupCompetition(),
      query,
    };
  }

  const entityText = cleanupEntityText(query);
  const entity = resolveEntity(entityText, sportHint);
  const namesTeamAlone =
    entity?.matchType === "exact" &&
    entity.matchedAlias === normalized &&
    !isWorldCupEntity(entity) &&
    meansOnlyTheTeam(normalized);
  const namesClubAlone =
    isClub(entity) &&
    entity.matchedAlias.length > 3 &&
    entity.matchedAlias !== normalized &&
    entity.matchedAlias === normalized.split(" ").filter((word) => !CLUB_MARKS.has(word)).join(" ");
  if (
    entity &&
    (namesTeamAlone || namesClubAlone ||
      ((cues || sportHint) &&
        isConfidentEntityMatch(entity, entityText, { sportCue, strongCue, scoreCue })))
  ) {
    if (isWorldCupEntity(entity)) {
      return {
        kind: "worldCupTeam",
        sport: "soccer",
        intent,
        team: entity,
        group: entity.groupCode ? getWorldCupGroup(entity.groupCode) : null,
        competition: getWorldCupCompetition(),
        query,
      };
    }

    return {
      kind: "team",
      sport: entity.sport,
      intent,
      team: entity,
      competition:
        entity.sport === "soccer"
          ? SOCCER_COMPETITIONS.find(
              (item) => item.code === entity.competitionCode,
            )
          : null,
      query,
    };
  }

  if (competition && (intent === "standings" || cues)) {
    return {
      kind: "competition",
      sport: "soccer",
      intent,
      competition,
      query,
    };
  }

  if ((sportHint || fallbackFootballHint) && cues) {
    const leagueSport = sportHint || fallbackFootballHint;
    return {
      kind: "league",
      sport: leagueSport,
      intent,
      competition:
        leagueSport === "soccer"
          ? competition ||
            SOCCER_COMPETITIONS.find(
              (item) => item.code === preferredSoccerCompetitions[0],
            )
          : null,
      query,
    };
  }

  return null;
}

// "lakers roster", "chiefs players", "roster of the lakers" and "who plays for
// the celtics", after the words that change nothing are gone.
const ROSTER_FILLER =
  /\b(?:the|a|current|full|active|latest|complete|official|\d\d man|national|team|football club|fc|soccer|football|basketball|baseball|hockey|nba|nfl|mlb|nhl|fifa|world cup|season|today|now|20\d\d(?: \d\d(?:\d\d)?)?)\b/g;
const ROSTER_PATTERNS = [
  /^(?:(?:show me|whats|what is|who is on|whos on|who are|list of|list) )?(?<team>.+?) (?<word>roster|squad|players)(?: (?:list|numbers))?$/,
  /^(?:(?:show me|whats|what is|who is on|whos on|who are|list of|list) )?(?<word>roster|squad|players)(?: list)?(?: of| for| on| in)? (?<team>.+)$/,
  /^who (?:plays|is playing) (?:for|on) (?<team>.+)$/,
];
// Musicians, card players, cricket and rugby sides: with "players" these names
// need the sport next to them ("nba jazz players").
const ORDINARY_PLAYERS = new Set(["jazz", "blues", "magic", "wild", "stars", "indians", "kings", "royals", "titans"]);

// Separate from parseQuery so that a team without a roster falls back to
// whatever the search showed before.
function parseRosterQuery(rawQuery, now = new Date()) {
  const normalized = normalizeText(rawQuery);
  if (!/\b(?:roster|squad|players|plays|playing)\b/.test(normalized)) return null;
  const text = normalized.replace(ROSTER_FILLER, " ").trim().replace(/\s+/g, " ");
  const match = ROSTER_PATTERNS.map((pattern) => text.match(pattern)).find(Boolean);
  if (!match) return null;

  // Only today's players are known. Seasons start in late summer, so in winter
  // last year still names the running one.
  const year = Number(normalized.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  const seasonStart = now.getFullYear() - (now.getMonth() < 7 ? 1 : 0);
  if (year && (year < seasonStart || year > now.getFullYear() + 1)) return null;

  const { team: name, word } = match.groups;
  const sportHint = detectSportHint(normalized);
  // "Football" is two sports, so it proves a team is meant but not which. "FC Porto" isn't the city either.
  const sportNamed = Boolean(sportHint) || /\b(?:football|fc)\b/.test(normalized);
  // "Squad" is the soccer word: "spurs squad" is Tottenham's.
  const team =
    (word === "squad" && !sportHint && exactTeam(name, "soccer")) || exactTeam(name, sportHint);
  if (!team) return null;

  const alias = team.matchedAlias;
  if (!sportNamed) {
    if (isClub(team) && (NEEDS_SOCCER_WORD.has(alias) || (word !== "squad" && needsMoreWords(alias)))) return null;
    if (alias.length <= 3 && !DISTINCTIVE_SHORT_ALIASES.has(alias)) return null;
    if (isWorldCupEntity(team)) return null; // countries have a squad in every sport
    if (alias === "utah") return null; // the university's teams
    if (word === "players" && ORDINARY_PLAYERS.has(alias)) return null;
    // Rugby and cricket sides share most one-word nicknames.
    if (
      word === "squad" && team.sport !== "soccer" &&
      !alias.includes(" ") && !DISTINCTIVE_TEAM_NAMES.has(alias)
    ) return null;
  }
  return { kind: "team", sport: team.sport, intent: "roster", team, query: String(rawQuery).trim() };
}

// Without the Cyrillic or Chinese in it, "NBA 商店" would read as "NBA".
const OTHER_SCRIPT_PATTERN = /[\p{Script=Cyrillic}\p{Script=Han}]/u;
const understandsSearch = (query) => !OTHER_SCRIPT_PATTERN.test(query) &&
  Boolean(parseQuery(query) || (useEspnApi && parseRosterQuery(query)));

// "bayern ergebnis" is answered as "bayern munich score". "Match" and "live" are words in several languages, so
// "prochain match real madrid" passes as an English search for the score; a reading that asks for more is better.
function readQuery(query) {
  const asked = pickSearch(query, inOtherLanguages, understandsSearch);
  if (!asked || asked.lang || /\bscores?\b/i.test(query) || parseQuery(query)?.intent !== "score") return asked;
  return inOtherLanguages(query)
    .find(({ search }) => parseQuery(search)?.intent !== "score" && understandsSearch(search)) || asked;
}

function exactTeam(name, sport) {
  const team = resolveEntity(name, sport);
  if (team?.matchType === "exact") return team;
  // "la lakers", "ny giants": the city's initials and the nickname.
  const byInitials = KNOWN_ENTITIES.find((entity) => {
    if (sport && entity.sport !== sport) return false;
    const words = aliasText(entity.canonicalName).split(" ");
    const nickname = words.pop();
    return words.length > 1 && `${words.map((word) => word[0]).join("")} ${nickname}` === name;
  });
  return byInitials ? { ...byInitials, matchedAlias: name } : null;
}

function toStatusTone(state) {
  if (state === "live") return "live";
  if (state === "final") return "final";
  if (state === "setup") return "setup";
  if (state === "warning") return "warning";
  return "scheduled";
}

function renderSetupCard(provider, message, details, sportOverride) {
  const link =
    provider === "soccer" ? SETUP_LINKS.soccer : SETUP_LINKS.balldontlie;
  const providerName =
    provider === "soccer" ? "football-data.org" : "BALLDONTLIE";

  return renderCard({
    sport: sportOverride || (provider === "soccer" ? "soccer" : "nba"),
    eyebrow: "Sports",
    badge: "Setup required",
    badgeTone: "setup",
    title: providerName,
    subtitle: message,
    facts: details
      ? [{ label: "Next step", value: details }]
      : [
          {
            label: "Next step",
            value: t(provider === "soccer" ? "addApiKeySoccer" : "addApiKeyBalldontlie"),
          },
        ],
    footer: `<a class="glance-link sports-slot__link" href="${escapeHtml(
      link,
    )}" target="_blank" rel="noreferrer">${escapeHtml(t("label_get_an_api_key"))}</a>`,
  });
}

function renderUnsupportedCard(sport, title, message) {
  return renderCard({
    sport,
    eyebrow: "Sports",
    badge: "Free-tier limit",
    badgeTone: "warning",
    title,
    subtitle: message,
  });
}

function renderProviderErrorNotice(message) {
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

function renderEmptyCard(sport, title, message, note) {
  return renderCard({
    sport,
    eyebrow: "Sports",
    title,
    subtitle: message,
    footer: note
      ? `<div class="sports-slot__footer-note">${escapeHtml(note)}</div>`
      : "",
  });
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

function getLiveBadgeLabel(game) {
  if (!game || game.state !== "live") return "";
  const status = formatMaybeTimestamp(game.status || "");
  return status && !/^live$/i.test(status) ? status : game.status || "Live";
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

function renderProviderFooter(providerLabel, providerUrl, extraText = "") {
  // The version is a troubleshooting detail, so only debug mode shows it.
  const debugSuffix = debugMode
    ? ` <span class="sports-slot__footer-debug">• v${escapeHtml(PLUGIN_VERSION)} debug</span>`
    : "";

  return `
    <div class="sports-slot__footer-meta">
      <a class="glance-link sports-slot__link" href="${escapeHtml(
        providerUrl,
      )}" target="_blank" rel="noreferrer">Data by ${escapeHtml(providerLabel)}</a>${debugSuffix}${
        extraText
          ? ` <span class="sports-slot__footer-debug">• ${escapeHtml(extraText)}</span>`
          : ""
      }
    </div>
  `;
}

function normalizeStatKey(label = "") {
  return String(label)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function renderFocusStatRow(stat) {
  let label = stat.label;
  let awayStr = String(stat.away || "").trim();
  let homeStr = String(stat.home || "").trim();

  const isPossession = label.toLowerCase() === "possession";
  const isPassingAccuracy = label.toLowerCase() === "passing accuracy";
  const isShotAccuracy = label.toLowerCase() === "shot accuracy";

  const awayHadPercent = awayStr.includes("%");
  const homeHadPercent = homeStr.includes("%");

  if (isPossession) {
    label = "Possession %";
    awayStr = awayStr.replace("%", "");
    homeStr = homeStr.replace("%", "");
  } else if (isPassingAccuracy) {
    label = "Passing accuracy %";
    awayStr = awayStr.replace("%", "");
    homeStr = homeStr.replace("%", "");
    if (!awayHadPercent) {
      const awayNum = parseFloat(awayStr);
      if (!isNaN(awayNum) && awayNum > 0 && awayNum <= 1) {
        awayStr = String(Math.round(awayNum * 100));
      }
    }
    if (!homeHadPercent) {
      const homeNum = parseFloat(homeStr);
      if (!isNaN(homeNum) && homeNum > 0 && homeNum <= 1) {
        homeStr = String(Math.round(homeNum * 100));
      }
    }
  } else if (isShotAccuracy) {
    label = "Shot accuracy %";
    awayStr = awayStr.replace("%", "");
    homeStr = homeStr.replace("%", "");
    if (!awayHadPercent) {
      const awayNum = parseFloat(awayStr);
      if (!isNaN(awayNum) && awayNum > 0 && awayNum <= 1) {
        awayStr = String(Math.round(awayNum * 100));
      }
    }
    if (!homeHadPercent) {
      const homeNum = parseFloat(homeStr);
      if (!isNaN(homeNum) && homeNum > 0 && homeNum <= 1) {
        homeStr = String(Math.round(homeNum * 100));
      }
    }
  }

  const awayVal = parseFloat(awayStr) || 0;
  const homeVal = parseFloat(homeStr) || 0;
  const total = awayVal + homeVal;
  let awayPct = 50;
  let homePct = 50;
  if (total > 0) {
    awayPct = (awayVal / total) * 100;
    homePct = (homeVal / total) * 100;
  }

  const awayDisp = awayStr;
  const homeDisp = homeStr;

  return `
    <div class="sports-slot__stat-row" data-stat-key="${escapeHtml(
      normalizeStatKey(label),
    )}">
      <span class="sports-slot__stat-val sports-slot__stat-val--home">${escapeHtml(
        homeDisp,
      )}</span>
      <div class="sports-slot__stat-bar-track">
        <div
          class="sports-slot__stat-bar sports-slot__stat-bar--home"
          style="width: ${homePct}%"
          data-stat-home-pct="${homePct}"
        ></div>
        <div
          class="sports-slot__stat-bar sports-slot__stat-bar--away"
          style="width: ${awayPct}%"
          data-stat-away-pct="${awayPct}"
        ></div>
      </div>
      <span class="sports-slot__stat-val sports-slot__stat-val--away">${escapeHtml(
        awayDisp,
      )}</span>
      <span class="sports-slot__stat-label">${escapeHtml(ui(label))}</span>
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
      data-refresh-after-ms="${remainingProviderRefreshMs() || ""}"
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

  let statusText = game.status || "";
  if (
    sport === "soccer" &&
    game.state === "final" &&
    statusText === "Final" &&
    !game.penaltyShootout
  ) {
    statusText = "Full-time";
  }
  if (game.penaltyShootout?.complete) {
    statusText = "After pens";
  }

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
      : renderGameStatusText(statusText, game);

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
  const tables = [model.standings ?? []].flat().filter((table) => table?.rows?.length);
  const wantsTable = model.intent === "standings" || !model.focusGame;
  const table = wantsTable ? tables[0] : null;
  const game = table ? null : model.focusGame;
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
      : renderGameStatusText(game.status || "", game)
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
        )}">${statusHtml || renderGameStatusText(statusText, game)}</span>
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

// Soccer tables read P/W/D/L/GD/Pts; the US leagues read record, PCT and GB.
// Columns a provider leaves empty for every row are dropped, and narrow cards
// keep only the essentials so club names stay readable.
function getStandingsColumns(sport, rows) {
  const columns = sport === "soccer"
    ? [
        { key: "played", label: t("playedAbbr"), title: t("abbrGp") },
        { key: "wins", label: t("wonAbbr"), title: t("abbrWon"), wide: true },
        { key: "ties", label: t("drawnAbbr"), title: t("abbrDrawn"), wide: true },
        { key: "losses", label: t("lostAbbr"), title: t("abbrLost"), wide: true },
        { key: "goalDiff", label: t("goalDiffAbbr"), title: t("abbrGd") },
        { key: "points", label: t("pointsAbbr"), title: t("abbrPts") },
      ]
    : [
        { key: "record", label: t("label_record"), width: "3.25rem" },
        { key: "pct", label: "PCT" },
        { key: "gb", label: "GB" },
      ];
  return columns.filter((column) =>
    rows.some((row) => String(row[column.key] ?? "").trim()),
  );
}

function renderStandingsTableRows(rows, sport) {
  const tableRows = rows.map((row) => ({
    ...row,
    record: row.record || [row.wins, row.losses, row.ties].filter(Boolean).join("-"),
  }));
  const columns = getStandingsColumns(sport, tableRows);
  // ESPN leaves the rank out for some leagues; its column goes with it.
  const ranked = tableRows.some((row) => String(row.position ?? "").trim());
  const track = (rank, list) =>
    [ranked ? rank : "", "minmax(0, 1fr)", ...list.map((column) => column.width || "2.25rem")]
      .join(" ").trim();
  const cell = (column, content) =>
    `<span${column.wide ? ' class="sports-slot__table-wide"' : ""}>${content}</span>`;
  // Narrow cards switch to ESPN's short names ("Man Utd", "Bucks").
  const teamName = (row) =>
    row.shortTeam && row.shortTeam !== row.team
      ? `<span class="sports-slot__table-wide">${escapeHtml(row.team)}</span><span class="sports-slot__table-short">${escapeHtml(row.shortTeam)}</span>`
      : `<span>${escapeHtml(row.team)}</span>`;
  return `
    <div class="sports-slot__table" style="--sports-table-cols:${track("2rem", columns)};--sports-table-cols-narrow:${track(
      "1.5rem",
      columns.filter((column) => !column.wide),
    )}">
      <div class="sports-slot__table-row sports-slot__table-row--head">
        ${ranked ? "<span>#</span>" : ""}
        <span>${escapeHtml(t("team"))}</span>
        ${columns
          .map((column) =>
            cell(column, column.title ? renderAbbr(column.label, column.title) : escapeHtml(column.label)),
          )
          .join("")}
      </div>
      ${tableRows
        .map(
          (row) => `
        <div class="sports-slot__table-row${row.highlight ? " sports-slot__table-row--highlight" : ""}">
          ${ranked ? `<span>${escapeHtml(row.position)}</span>` : ""}
          <span class="sports-slot__table-team">
            <img src="${escapeHtml(row.logoUrl)}" alt="" />
            ${teamName(row)}
          </span>
          ${columns.map((column) => cell(column, escapeHtml(row[column.key] || "—"))).join("")}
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

  const regularLimit = 5;
  const visibleShots = Math.max(
    regularLimit,
    shootout.homeShots.length,
    shootout.awayShots.length,
  );
  const suddenDeathActive = visibleShots > regularLimit;
  const statusLabel = shootout.complete
    ? `Pens ${shootout.homeTotal}-${shootout.awayTotal}`
    : shootout.active
      ? shootout.phaseLabel || `Pens ${shootout.homeTotal}-${shootout.awayTotal}`
      : `Penalty shootout ${shootout.homeTotal}-${shootout.awayTotal}`;

  return `
    <section class="sports-slot__penalties${
      shootout.active ? " sports-slot__penalties--live" : ""
    }" aria-label="${escapeHtml(t("label_penalty_shootout"))}">
      <div class="sports-slot__penalties-head">
        <div>
          <div class="sports-slot__penalties-kicker">${escapeHtml(t("label_penalty_shootout"))}</div>
          <div class="sports-slot__penalties-status">${escapeHtml(ui(statusLabel))}</div>
        </div>
        ${
          shootout.summaryText
            ? `<div class="sports-slot__penalties-summary">${escapeHtml(shootout.summaryText)}</div>`
            : ""
        }
      </div>
      ${renderPenaltyShootoutRow("home", shootout, game, visibleShots)}
      ${renderPenaltyShootoutRow("away", shootout, game, visibleShots)}
      ${
        suddenDeathActive
          ? `<div class="sports-slot__penalties-note">${escapeHtml(t("label_sd_markers_appear_after_the_first_five_kicks"))}</div>`
          : ""
      }
    </section>
  `;
}

function renderPenaltyShootoutRow(side, shootout, game, visibleShots) {
  const shots = side === "home" ? shootout.homeShots : shootout.awayShots;
  const total = side === "home" ? shootout.homeTotal : shootout.awayTotal;
  const teamName = side === "home" ? game.homeTeam : game.awayTeam;
  const teamAbbr = side === "home" ? game.homeAbbr : game.awayAbbr;
  const brand = side === "home" ? game.homeBrand : game.awayBrand;
  const shotCells = Array.from({ length: visibleShots }, (_, index) => {
    const shot = shots[index];
    const segmentClass =
      index >= 5
        ? ` sports-slot__penalty-shot--sudden-death${
            index === 5 ? " sports-slot__penalty-shot--sudden-death-start" : ""
          }`
        : "";
    const stateClass = shot
      ? shot.didScore
        ? " sports-slot__penalty-shot--scored"
        : " sports-slot__penalty-shot--missed"
      : " sports-slot__penalty-shot--pending";
    const latestClass = shootout.latestShotId && shot?.id === shootout.latestShotId
      ? " sports-slot__penalty-shot--latest"
      : "";
    const key = shot?.id || `${side}-pending-${index + 1}`;
    const label = shot
      ? phrase(shot.didScore ? "scored" : "missed", { player: shot.player || t("kick") })
      : phrase("kickPending", { number: index + 1 });
    return `<span class="sports-slot__penalty-shot${segmentClass}${stateClass}${latestClass}" data-penalty-shot-key="${escapeHtml(
      `${side}:${key}`,
    )}" title="${escapeHtml(ui(label))}" aria-label="${escapeHtml(ui(label))}">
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

function timelineEventTone(event) {
  if (event.isPeriod) return "period";
  if (event.shootout) {
    return event.penaltyMiss ? "shootout-miss" : "shootout-goal";
  }
  if (event.scoring) return "goal";
  if (event.redCard) return "red";
  if (event.yellowCard) return "yellow";
  if (event.substitution) return "sub";
  if (event.isPlay) return "play";
  return "default";
}

function timelineEventIcon(event) {
  if (event.isPeriod) return "◆";
  if (event.shootout) {
    return event.penaltyMiss ? "✕" : "◎";
  }
  if (event.scoring) {
    if (event.sport === "nba") return "🏀";
    if (event.sport === "mlb") return "⚾";
    if (event.sport === "nfl") return "🏈";
    if (event.sport === "hockey") return "🏒";
    return "⚽";
  }
  if (event.redCard) return "🟥";
  if (event.yellowCard) return "🟨";
  if (event.substitution) return "↔";
  if (event.isPlay) return "·";
  return "•";
}

function expandTimelineMatchNeedles(...labels) {
  const needles = new Set();

  for (const label of labels) {
    if (!label) continue;

    needles.add(normalizeText(label));
    needles.add(normalizeSoccerName(label));

    const entity = resolveEntity(label, "soccer");
    if (!entity) continue;

    needles.add(normalizeText(entity.canonicalName));
    needles.add(normalizeSoccerName(entity.canonicalName));

    if (entity.abbreviation) {
      needles.add(normalizeText(entity.abbreviation));
    }

    for (const alias of entity.aliases || []) {
      needles.add(aliasText(alias));
      needles.add(normalizeSoccerName(alias));
    }
  }

  return [...needles].filter(Boolean);
}

function timelineTeamLabelMatches(label, needles) {
  const normalized = normalizeSoccerName(label);
  const plain = normalizeText(label);
  if (!normalized && !plain) return false;

  return needles.some((needle) => {
    if (!needle) return false;
    if (needle === normalized || needle === plain) return true;
    if (normalized && (needle.includes(normalized) || normalized.includes(needle))) {
      return true;
    }
    if (plain && (needle.includes(plain) || plain.includes(needle))) {
      return true;
    }
    return false;
  });
}

const COMMENTARY_NON_TEAM_PARENS =
  /^(very close range|left footed|right footed|penalty area|six yard box|centre of the box|center of the box|outside the box)/i;

function stripCommentaryLeadIn(value = "") {
  const trimmed = String(value || "").trim();
  const parts = trimmed.split(/\.\s+/);
  return parts.length > 1 ? parts[parts.length - 1].trim() : trimmed;
}

function parseCommentaryAthleteTeam(text = "") {
  const source = String(text || "").trim();
  if (!source) return { athlete: "", team: "" };

  const leadingMatch = source.match(/^([^.(\n]+)\(([^)]+)\)/);
  if (leadingMatch) {
    return {
      athlete: leadingMatch[1].trim(),
      team: leadingMatch[2].trim(),
    };
  }

  const footedMatch = source.match(
    /\.\s*([A-ZÀ-ÖØ-öø-ÿ][\w\s.'-]+?)\s*\(([^)]+)\)\s+(?:left|right)\s+footed/i,
  );
  if (footedMatch && !COMMENTARY_NON_TEAM_PARENS.test(footedMatch[2])) {
    return {
      athlete: footedMatch[1].trim(),
      team: footedMatch[2].trim(),
    };
  }

  for (const match of source.matchAll(/([A-ZÀ-ÖØ-öø-ÿ][\w\s.'-]{1,48}?)\s*\(([^)]+)\)/g)) {
    const team = match[2].trim();
    if (!team || COMMENTARY_NON_TEAM_PARENS.test(team)) continue;

    const athlete = stripCommentaryLeadIn(match[1]);
    if (!athlete || athlete.length < 2) continue;

    return { athlete, team };
  }

  return { athlete: "", team: "" };
}

function parsePenaltyAttemptAthleteTeam(text = "") {
  const source = String(text || "").trim();
  if (!source) return { athlete: "", team: "" };

  const goalPenaltyMatch = source.match(
    /^Goal!\s*(?:[^.]+\.\s*)?([^(]+)\(([^)]+)\)/i,
  );
  if (goalPenaltyMatch) {
    return {
      athlete: goalPenaltyMatch[1].trim(),
      team: goalPenaltyMatch[2].trim(),
    };
  }

  const penaltyMatch = source.match(
    /^Penalty (?:saved|missed)!?\s*(?:Bad penalty by\s*)?([^(]+)\(([^)]+)\)/i,
  );
  if (penaltyMatch) {
    return {
      athlete: penaltyMatch[1].trim(),
      team: penaltyMatch[2].trim(),
    };
  }

  return parseCommentaryAthleteTeam(source);
}

const COMMENTARY_EVENT_KINDS =
  "Corner|Offside(?: call|ruling)?|Free kick|Goal kick|Throw[- ]in|Foul|VAR|Penalty(?: awarded)?|Hand ball|Handball|Save|Miss|Attempt blocked|Shot blocked|Goal ruled out";

const COMMENTARY_EVENT_TEAM_PREFIX = new RegExp(
  `^(?:${COMMENTARY_EVENT_KINDS})\\s*[,\\-–—.]?\\s*([^.]+)\\.`,
  "i",
);

const COMMENTARY_EVENT_TEAM_INLINE = new RegExp(
  `(?:${COMMENTARY_EVENT_KINDS})\\s*[,\\-–—.]?\\s*([^.]+)\\.`,
  "ig",
);

const COMMENTARY_OFFSIDE_TEAM =
  /\bOffside(?: call|ruling)?\s*[,.\-–—]?\s*([^.]+)\./i;

function sanitizeCommentaryTeamLabel(label = "") {
  return String(label || "")
    .trim()
    .replace(/^[-–—]\s*/, "")
    .trim();
}

function parseCommentaryEventTeam(text = "") {
  const source = String(text || "").trim();
  if (!source) return "";

  const { team: athleteTeam } = parseCommentaryAthleteTeam(source);
  if (athleteTeam) return sanitizeCommentaryTeamLabel(athleteTeam);

  const offsideMatch = source.match(COMMENTARY_OFFSIDE_TEAM);
  if (offsideMatch?.[1]) return sanitizeCommentaryTeamLabel(offsideMatch[1]);

  const eventTeamMatch =
    source.match(COMMENTARY_EVENT_TEAM_PREFIX) ||
    [...source.matchAll(COMMENTARY_EVENT_TEAM_INLINE)].find(
      (match) => !/^var\b/i.test(match[0]),
    );
  if (eventTeamMatch?.[1]) return sanitizeCommentaryTeamLabel(eventTeamMatch[1]);

  return "";
}

function parseCommentaryEventType(text = "") {
  const source = String(text || "").trim();
  if (/\bOffside(?: call|ruling)?\b/i.test(source)) return "Offside";
  if (/^VAR\b/i.test(source)) return "VAR";

  const match = source.match(
    new RegExp(`^(${COMMENTARY_EVENT_KINDS})`, "i"),
  );
  if (!match?.[1]) return "Play";

  const raw = match[1].trim();
  if (/^offside/i.test(raw)) return "Offside";

  return raw
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/Handball/i, "Hand ball");
}

function findFocusTeamSideInCommentary(text = "", focusGame = null) {
  const haystack = normalizeText(text);
  if (!haystack || !focusGame) return "neutral";

  const awayNeedles = expandTimelineMatchNeedles(
    focusGame.awayAbbr,
    focusGame.awayTeam,
    focusGame.awayBrand?.abbreviation,
  ).filter((needle) => needle.length >= 4);
  const homeNeedles = expandTimelineMatchNeedles(
    focusGame.homeAbbr,
    focusGame.homeTeam,
    focusGame.homeBrand?.abbreviation,
  ).filter((needle) => needle.length >= 4);

  const awayHit = awayNeedles.some((needle) => haystack.includes(needle));
  const homeHit = homeNeedles.some((needle) => haystack.includes(needle));

  if (awayHit && !homeHit) return "away";
  if (homeHit && !awayHit) return "home";
  return "neutral";
}

function resolveTimelineTeamSide(eventTeam = "", focusGame = null, event = null) {
  if (!focusGame) return "neutral";

  const teamCandidates = [];
  if (eventTeam) teamCandidates.push(eventTeam);

  if (event) {
    const teamFromText = parseCommentaryEventTeam(
      event.text || event.detail || eventTeam || "",
    );
    if (teamFromText) teamCandidates.push(teamFromText);
  }

  if (!teamCandidates.length) return "neutral";

  const awayNeedles = expandTimelineMatchNeedles(
    focusGame.awayAbbr,
    focusGame.awayTeam,
    focusGame.awayBrand?.abbreviation,
  );
  const homeNeedles = expandTimelineMatchNeedles(
    focusGame.homeAbbr,
    focusGame.homeTeam,
    focusGame.homeBrand?.abbreviation,
  );

  if (teamCandidates.some((label) => timelineTeamLabelMatches(label, awayNeedles))) {
    return "away";
  }
  if (teamCandidates.some((label) => timelineTeamLabelMatches(label, homeNeedles))) {
    return "home";
  }

  if (event) {
    const sideFromText = findFocusTeamSideInCommentary(
      `${event.text || ""} ${event.detail || ""}`,
      focusGame,
    );
    if (sideFromText !== "neutral") return sideFromText;
  }

  return "neutral";
}

function getTimelineTeamColor(side, focusGame) {
  if (!focusGame) return "var(--primary)";
  if (side === "away") {
    return focusGame.awayBrand?.color || "var(--sports-away-color, var(--primary))";
  }
  if (side === "home") {
    return focusGame.homeBrand?.color || "var(--sports-home-color, var(--primary))";
  }
  return "var(--primary)";
}

function parseShootoutScoreText(text = "", focusGame = null) {
  const scoreLine = String(text || "")
    .replace(/^Goal!\s*/i, "")
    .replace(/^Penalty Shootout (?:begins|ends),?\s*/i, "")
    .replace(/^Match ends,?\s*/i, "")
    .split(".")[0]
    .trim();
  if (!scoreLine.includes(",")) return null;

  const match = scoreLine.match(
    /^(.+?)\s+(\d+)(?:\((\d+)\))?,\s*(.+?)\s+(\d+)(?:\((\d+)\))?$/,
  );
  if (!match) return null;

  const [, firstLabel, , firstPensRaw, secondLabel, , secondPensRaw] = match;
  const firstPens = firstPensRaw == null ? 0 : Number(firstPensRaw);
  const secondPens = secondPensRaw == null ? 0 : Number(secondPensRaw);
  if (!Number.isFinite(firstPens) || !Number.isFinite(secondPens)) return null;

  let firstSide = focusGame ? resolveTimelineTeamSide(firstLabel, focusGame) : "neutral";
  let secondSide = focusGame ? resolveTimelineTeamSide(secondLabel, focusGame) : "neutral";

  if (firstSide === "neutral" && secondSide === "neutral") {
    firstSide = "home";
    secondSide = "away";
  } else if (firstSide === "neutral") {
    firstSide = secondSide === "home" ? "away" : "home";
  } else if (secondSide === "neutral") {
    secondSide = firstSide === "home" ? "away" : "home";
  }

  const scores = { home: 0, away: 0 };
  scores[firstSide] = firstPens;
  scores[secondSide] = secondPens;
  return scores;
}

function normalizeShootoutShotsEntry(entry) {
  const teamId = String(entry?.id || "");
  const team = String(entry?.team || "");
  const shots = (entry?.shots || []).map((shot, index) => ({
    id: String(shot?.id || `${teamId || team}-shot-${index + 1}`),
    player: shot?.player || "",
    playerId: shot?.playerId ? String(shot.playerId) : "",
    shotNumber: Number(shot?.shotNumber || index + 1),
    didScore: Boolean(shot?.didScore),
  }));

  return {
    teamId,
    team,
    shots,
  };
}

function buildShootoutFromCommentary(commentary, focusGame) {
  const homeShots = [];
  const awayShots = [];
  let started = false;
  let complete = false;

  for (const entry of commentary || []) {
    const text = String(entry?.text || "").trim();
    if (!text) continue;

    if (/^Penalty Shootout begins/i.test(text)) {
      started = true;
      continue;
    }

    if (!started) continue;

    if (/^Penalty Shootout ends/i.test(text)) {
      complete = true;
      break;
    }

    const isScored = /^Goal!/i.test(text) && /converts the penalty/i.test(text);
    const isMissed = /^Penalty (?:saved|missed)!?/i.test(text);
    if (!isScored && !isMissed) continue;

    const athleteMatch = parsePenaltyAttemptAthleteTeam(text);
    const player =
      athleteMatch.athlete ||
      entry?.play?.participants?.[0]?.athlete?.displayName ||
      "";
    const team =
      athleteMatch.team ||
      entry?.play?.team?.displayName ||
      parseCommentaryEventTeam(text);
    const side = resolveTimelineTeamSide(team, focusGame, {
      text,
      detail: text,
      team,
      athlete: player,
    });
    if (side === "neutral") continue;

    const bucket = side === "home" ? homeShots : awayShots;
    bucket.push({
      id: String(entry?.play?.id || `${side}-commentary-${entry?.sequence || bucket.length + 1}`),
      player,
      playerId: entry?.play?.participants?.[0]?.athlete?.id
        ? String(entry.play.participants[0].athlete.id)
        : "",
      shotNumber: bucket.length + 1,
      didScore: isScored,
    });
  }

  if (!started || (!homeShots.length && !awayShots.length)) return null;

  return {
    homeShots,
    awayShots,
    complete,
  };
}

function getShootoutPhaseLabel(homeShots, awayShots, complete) {
  const regularLimit = 5;
  const maxShots = Math.max(homeShots.length, awayShots.length);
  const minShots = Math.min(homeShots.length, awayShots.length);
  if (complete) {
    return maxShots > regularLimit ? "Won in sudden death" : "Shootout complete";
  }
  if (maxShots < regularLimit) {
    return `Round ${Math.max(1, maxShots)} of 5`;
  }
  if (maxShots === regularLimit && minShots < regularLimit) {
    return "Round 5 of 5";
  }
  if (maxShots === regularLimit && homeShots.length === awayShots.length) {
    return "Sudden death next";
  }
  return "Sudden death";
}

function getPenaltySummaryText(shootout, focusGame) {
  if (!shootout) return "";
  if (shootout.complete) {
    if (shootout.homeTotal === shootout.awayTotal) {
      return phrase("penaltiesFinished", { score: `${shootout.homeTotal}-${shootout.awayTotal}` });
    }
    const winner =
      shootout.homeTotal > shootout.awayTotal
        ? focusGame?.homeTeam || t("home")
        : focusGame?.awayTeam || t("away");
    return phrase("teamWin", { team: winner, score: `${shootout.homeTotal}-${shootout.awayTotal}` });
  }
  return phrase("currentScore", { score: `${shootout.homeTotal}-${shootout.awayTotal}` });
}

function extractPenaltyShootout(summaryData, focusGame) {
  if (!focusGame || focusGame.sport && focusGame.sport !== "soccer") return null;

  const competition =
    summaryData?.header?.competitions?.[0] ||
    summaryData?.header ||
    null;
  const competitors = competition?.competitors || [];
  const homeCompetitor = competitors.find(
    (competitor) => String(competitor?.homeAway || "").toLowerCase() === "home",
  );
  const awayCompetitor = competitors.find(
    (competitor) => String(competitor?.homeAway || "").toLowerCase() === "away",
  );
  const shootoutBlocks = (summaryData?.shootout || []).map(normalizeShootoutShotsEntry);

  const findSideBlock = (side) => {
    const teamId = side === "home" ? String(focusGame.homeTeamId || "") : String(focusGame.awayTeamId || "");
    const teamName = side === "home" ? focusGame.homeTeam : focusGame.awayTeam;
    const teamAbbr = side === "home" ? focusGame.homeAbbr : focusGame.awayAbbr;
    return (
      shootoutBlocks.find((block) => block.teamId && block.teamId === teamId) ||
      shootoutBlocks.find((block) => normalizeText(block.team) === normalizeText(teamName)) ||
      shootoutBlocks.find((block) => normalizeText(block.team) === normalizeText(teamAbbr))
    );
  };

  const homeBlock = findSideBlock("home");
  const awayBlock = findSideBlock("away");
  const commentaryShootout = !homeBlock && !awayBlock
    ? buildShootoutFromCommentary(summaryData?.commentary, focusGame)
    : null;
  const competitorHasShootout =
    homeCompetitor?.shootoutScore != null ||
    awayCompetitor?.shootoutScore != null ||
    focusGame.homeShootoutScore != null ||
    focusGame.awayShootoutScore != null;

  const homeShots = homeBlock?.shots || commentaryShootout?.homeShots || [];
  const awayShots = awayBlock?.shots || commentaryShootout?.awayShots || [];
  const homeTotalFromCompetitor = Number(
    homeCompetitor?.shootoutScore ??
      focusGame.homeShootoutScore ??
      (homeShots.filter((shot) => shot.didScore).length || 0),
  );
  const awayTotalFromCompetitor = Number(
    awayCompetitor?.shootoutScore ??
      focusGame.awayShootoutScore ??
      (awayShots.filter((shot) => shot.didScore).length || 0),
  );
  const hasShootoutData =
    homeShots.length > 0 ||
    awayShots.length > 0 ||
    competitorHasShootout;
  if (!hasShootoutData) return null;

  const statusState = String(competition?.status?.type?.state || "").toLowerCase();
  const statusDetail = String(
    competition?.status?.type?.detail ||
      competition?.status?.type?.description ||
      focusGame.statusDetail ||
      focusGame.statusDescription ||
      "",
  );
  const complete =
    commentaryShootout?.complete ||
    statusState === "post" ||
    /pens|penalties/i.test(statusDetail);
  const active =
    !complete &&
    (String(competition?.status?.type?.name || "").includes("PEN") ||
      Number(competition?.status?.period || focusGame.period || 0) >= 5 ||
      /shootout/i.test(statusDetail));
  const latestHome = homeShots[homeShots.length - 1];
  const latestAway = awayShots[awayShots.length - 1];
  const latestShot =
    !latestHome
      ? latestAway
      : !latestAway
        ? latestHome
        : latestHome.shotNumber >= latestAway.shotNumber
          ? latestHome
          : latestAway;

  const shootout = {
    active,
    complete,
    homeShots,
    awayShots,
    homeTotal: Number.isFinite(homeTotalFromCompetitor)
      ? homeTotalFromCompetitor
      : homeShots.filter((shot) => shot.didScore).length,
    awayTotal: Number.isFinite(awayTotalFromCompetitor)
      ? awayTotalFromCompetitor
      : awayShots.filter((shot) => shot.didScore).length,
    latestShotId: latestShot?.id || "",
  };
  shootout.phaseLabel = getShootoutPhaseLabel(homeShots, awayShots, complete);
  shootout.summaryText = getPenaltySummaryText(shootout, focusGame);
  return shootout;
}

function annotateTimelineScores(timeline, focusGame) {
  if (!timeline?.length || !focusGame) return timeline ?? [];

  let away = 0;
  let home = 0;
  let awayShootout = 0;
  let homeShootout = 0;

  return timeline.map((event) => {
    if (event.shootout) {
      const parsedShootoutScore = parseShootoutScoreText(
        `${event.text || ""} ${event.detail || ""}`,
        focusGame,
      );
      if (parsedShootoutScore) {
        homeShootout = parsedShootoutScore.home;
        awayShootout = parsedShootoutScore.away;
      } else if (!event.penaltyMiss) {
        const side = resolveTimelineTeamSide(event.team, focusGame, event);
        if (side === "away") awayShootout += 1;
        else if (side === "home") homeShootout += 1;
      }

      return {
        ...event,
        shootoutScoreAfter: {
          away: awayShootout,
          home: homeShootout,
          label: `${homeShootout}-${awayShootout}`,
        },
      };
    }

    if (!event.scoring) return event;

    if (event.homeScore != null && event.awayScore != null) {
      const parsedHome = parseInt(event.homeScore, 10);
      const parsedAway = parseInt(event.awayScore, 10);
      if (!Number.isNaN(parsedHome) && !Number.isNaN(parsedAway)) {
        home = parsedHome;
        away = parsedAway;
      }
      return {
        ...event,
        scoreAfter: { away, home, label: `${home}-${away}` },
      };
    }

    const side = resolveTimelineTeamSide(event.team, focusGame, event);
    if (side === "away") away += 1;
    else if (side === "home") home += 1;

    return {
      ...event,
      scoreAfter: { away, home, label: `${home}-${away}` },
    };
  });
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

function renderTimelineEventCard(event, tone) {
  const assistHtml = event.assist
    ? `<span class="sports-slot__timeline-assist">${
        event.substitution ? `↳ ${escapeHtml(t("replaces"))} ` : "↳ "
      }${escapeHtml(event.assist)}</span>`
    : "";
  const detailHtml =
    event.detail && event.detail !== event.text
      ? `<p class="sports-slot__timeline-detail">${escapeHtml(event.detail)}</p>`
      : "";
  const scoreMeta = event.shootoutScoreAfter
    ? {
        label: `Pens ${event.shootoutScoreAfter.label}`,
        title: "Penalty score after this kick",
      }
    : event.scoreAfter
      ? {
          label: event.scoreAfter.label,
          title: "Score after this event",
        }
      : null;
  const scoreHtml = scoreMeta
    ? `<span class="sports-slot__timeline-score-pill" title="${escapeHtml(
        ui(scoreMeta.title),
      )}">${escapeHtml(scoreMeta.label)}</span>`
    : "";

  return `
    <div class="sports-slot__timeline-card sports-slot__timeline-card--${tone}">
      <div class="sports-slot__timeline-card-head">
        <span class="sports-slot__timeline-minute">${escapeHtml(event.minute || "—")}</span>
        <span class="sports-slot__timeline-icon" aria-hidden="true">${timelineEventIcon(event)}</span>
        ${scoreHtml}
      </div>
      <div class="sports-slot__timeline-card-body">
        <div class="sports-slot__timeline-top">
          <strong>${escapeHtml(event.athlete || event.type)}</strong>
          ${
            event.team
              ? `<span class="sports-slot__timeline-team">${escapeHtml(event.team)}</span>`
              : ""
          }
        </div>
        <span class="sports-slot__timeline-text">${escapeHtml(
          event.isPlay && !event.athlete ? event.text : event.text,
        )}</span>
        ${assistHtml}
        ${detailHtml}
      </div>
    </div>
  `;
}

function getTimelineEventKey(event) {
  if (event.id) return String(event.id);
  const athlete = normalizeText(event.athlete || "");
  const text = normalizeText(event.text || event.type || "");
  return `${event.minute || ""}|${text}|${athlete}`;
}

function renderTimelinePanel(timeline, focusGame = null, sport = "soccer") {
  if (!timeline?.length) return "";
  const scoredTimeline = annotateTimelineScores(timeline, focusGame);
  const orderedTimeline = [...scoredTimeline].reverse();
  const scoreBarHtml = renderTimelineScoreBar(focusGame, sport);
  return `
    <div class="sports-slot__tab-panel" data-panel="timeline" style="display: none;">
      <div class="sports-slot__timeline">
        ${scoreBarHtml}
        <div class="sports-slot__timeline-body">
        <div class="sports-slot__timeline-events">
          <div class="sports-slot__timeline-spine" aria-hidden="true"></div>
          ${orderedTimeline
            .map((event) => {
              const tone = timelineEventTone(event);
              const eventKey = escapeHtml(getTimelineEventKey(event));

              if (event.isPeriod) {
                return `
                  <article
                    class="sports-slot__timeline-event sports-slot__timeline-event--period"
                    data-timeline-key="${eventKey}"
                  >
                    <div class="sports-slot__timeline-period-pill">${escapeHtml(ui(event.text || event.type))}</div>
                  </article>
                `;
              }

              const side = resolveTimelineTeamSide(event.team, focusGame, event);
              const layoutSide =
                side === "home" ? "left" : side === "away" ? "right" : "center";
              const teamColor = getTimelineTeamColor(side, focusGame);
              const cardHtml = renderTimelineEventCard(event, tone);

              if (layoutSide === "center") {
                return `
                  <article
                    class="sports-slot__timeline-event sports-slot__timeline-event--neutral sports-slot__timeline-event--${tone}"
                    data-timeline-key="${eventKey}"
                    style="--sports-timeline-color:${escapeHtml(teamColor)}"
                  >
                    ${cardHtml}
                  </article>
                `;
              }

              if (layoutSide === "left") {
                return `
                  <article
                    class="sports-slot__timeline-event sports-slot__timeline-event--left sports-slot__timeline-event--${tone}"
                    data-timeline-key="${eventKey}"
                    style="--sports-timeline-color:${escapeHtml(teamColor)}"
                  >
                    ${cardHtml}
                    <span class="sports-slot__timeline-node" aria-hidden="true"></span>
                    <span class="sports-slot__timeline-spacer" aria-hidden="true"></span>
                  </article>
                `;
              }

              return `
                <article
                  class="sports-slot__timeline-event sports-slot__timeline-event--right sports-slot__timeline-event--${tone}"
                  data-timeline-key="${eventKey}"
                  style="--sports-timeline-color:${escapeHtml(teamColor)}"
                >
                  <span class="sports-slot__timeline-spacer" aria-hidden="true"></span>
                  <span class="sports-slot__timeline-node" aria-hidden="true"></span>
                  ${cardHtml}
                </article>
              `;
            })
            .join("")}
        </div>
        </div>
      </div>
    </div>
  `;
}

function formatSurname(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

function renderLineupPlayer(player, team, coords) {
  const fillColor = player.isGoalkeeper
    ? "var(--sports-slot-gk-color, #5b8a3a)"
    : `var(--sports-slot-${team}-color)`;

  const statusClass = player.subbedOut
    ? "sports-slot__pitch-player--out"
    : player.subbedIn
      ? "sports-slot__pitch-player--in"
      : "";

  const statusClasses = [
    player.isCaptain ? "sports-slot__pitch-player--captain" : "",
    player.card ? `sports-slot__pitch-player--card-${player.card}` : "", // "yellow" | "red"
  ].filter(Boolean).join(" ");

  const playerNumber = player.number || player.jersey || "?";
  const playerImage = player.imageUrl || player.image;

  const ariaLabel = [
    player.name,
    `number ${playerNumber}`,
    player.isGoalkeeper ? "goalkeeper" : null,
    player.isCaptain ? t("captain") : null,
    player.card ? t("booked") : null,
  ].filter(Boolean).join(", ");

  const tooltipParts = [
    player.fullName || player.name,
    `No. ${playerNumber} · ${player.position || ""}`,
  ];
  if (player.isCaptain) tooltipParts.push(t("captain"));
  if (player.card === "yellow") tooltipParts.push("Yellow Card");
  if (player.card === "red") tooltipParts.push("Red Card");
  if (player.subbedOut) tooltipParts.push("Subbed Out");
  if (player.subbedIn) tooltipParts.push("Subbed In");
  const tooltipText = tooltipParts.map(ui).join("\n");

  const imageHtml = playerImage
    ? `<img class="sports-slot__pitch-player-image" src="${escapeHtml(playerImage)}" alt="" loading="lazy">`
    : `<span class="sports-slot__pitch-player-initials">${escapeHtml(playerNumber)}</span>`;

  return `
    <div
      class="sports-slot__pitch-player ${statusClass} ${statusClasses}"
      style="left:${coords.x}%;top:${coords.y}%"
      title="${escapeHtml(tooltipText)}"
      tabindex="0"
      role="img"
      aria-label="${escapeHtml(ariaLabel)}">
      <div class="sports-slot__pitch-player-avatar" style="background:${fillColor}" data-jersey="${escapeHtml(playerNumber)}">
        ${imageHtml}
      </div>
      <span class="sports-slot__pitch-player-name">${escapeHtml(formatSurname(player.name))}</span>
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

  const awayTeam = lineups.find((team) => team.homeAway === "away") || lineups[0];
  const homeTeam =
    lineups.find((team) => team.homeAway === "home") ||
    lineups.find((team) => team !== awayTeam) ||
    lineups[0];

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

  const renderTeamPitchPlayers = (team, pitchSide) => {
    if (!team) return "";
    const placedPlayers = layoutPitchPlayers(
      team.formation,
      team.starters ?? [],
      pitchSide
    );
    // Sort placedPlayers to ensure predictable tab order top-to-bottom, left-to-right:
    placedPlayers.sort((left, right) => left.y - right.y || left.x - right.x);

    return placedPlayers
      .map((player) => renderLineupPlayer(player, pitchSide, { x: player.x, y: player.y }))
      .join("");
  };

  const pitchPlayers = [
    renderTeamPitchPlayers(homeTeam, "home"),
    renderTeamPitchPlayers(awayTeam, "away"),
  ].join("");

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
      ${model.footer ? `<div class="sports-slot__footer">${model.footer}</div>` : ""}
    </div>
  `;
}

function _footballDataHeaders() {
  return { "X-Auth-Token": footballDataApiKey, Accept: "application/json" };
}



function _balldontlieHeaders() {
  return { Authorization: balldontlieApiKey, Accept: "application/json" };
}

async function fetchJson(url, options = {}) {
  const result = await providerJsonCache.get(url, options);
  const trace = providerTrace.getStore();
  if (trace && result.ttlMs > 0 && result.ttlMs <= BALLDONTLIE_FREE_REFRESH_MS) {
    trace.expiresAt = Math.min(trace.expiresAt, result.expiresAt);
  }
  return result.data;
}

// ESPN answers 403 to Bun's default User-Agent, so every provider request
// names itself. Caller headers win, compared case-insensitively.
const PROVIDER_USER_AGENT = "Mozilla/5.0 (compatible; degoog-sports)";

function withProviderHeaders(options = {}, accept = "application/json") {
  const source = options.headers;
  const headers = {};
  if (source && typeof source.forEach === "function" && !Array.isArray(source)) {
    source.forEach((value, name) => { headers[name] = value; });
  } else if (Array.isArray(source)) {
    for (const [name, value] of source) headers[name] = value;
  } else if (source && typeof source === "object") {
    Object.assign(headers, source);
  }
  const present = new Set(Object.keys(headers).map((name) => name.toLowerCase()));
  if (!present.has("user-agent")) headers["User-Agent"] = PROVIDER_USER_AGENT;
  if (!present.has("accept")) headers.Accept = accept;
  return { ...options, headers };
}

async function fetchUncachedJson(url, options = {}, fetcher = pluginFetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const response = await fetcher(url, {
      ...withProviderHeaders(options),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const data = await response.json();
    if (data?.error || (Array.isArray(data?.errors) && data.errors.length)) {
      throw new Error("Sports provider returned an error");
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = PROVIDER_TIMEOUT_MS) {
  const controller =
    typeof AbortController === "function" ? new AbortController() : null;
  const timeout = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await pluginFetch(url, {
      ...withProviderHeaders(options, "*/*"),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function getBalldontlieTeams(sport) {
  if (!balldontlieApiKey) {
    throw new Error("Missing BALLDONTLIE API key");
  }

  const data = await fetchJson(`${BALLDONTLIE_BASE[sport]}/teams`, {
    headers: _balldontlieHeaders(),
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
      headers: _balldontlieHeaders(),
    },
  );

  return Array.isArray(data?.data) ? data.data : [];
}

async function getSoccerCompetitionTeams(competitionCode) {
  if (!footballDataApiKey) {
    throw new Error("Missing football-data.org API key");
  }

  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/competitions/${competitionCode}/teams`,
    {
      headers: _footballDataHeaders(),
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
      headers: _footballDataHeaders(),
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
      headers: _footballDataHeaders(),
    },
  );

  return Array.isArray(data?.matches) ? data.matches : [];
}

async function fetchSoccerStandings(competitionCode) {
  const data = await fetchJson(
    `${FOOTBALL_DATA_BASE}/competitions/${competitionCode}/standings`,
    {
      headers: _footballDataHeaders(),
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

function pickFocusAndExtras(normalizedGames, { intent = "", now = Date.now() } = {}) {
  const sorted = [...normalizedGames].sort(
    (left, right) => left.sortDate - right.sortDate,
  );
  const live = sorted.filter((game) => game.state === "live");
  const upcoming = sorted.filter((game) => game.state === "scheduled");
  const recent = [...sorted]
    .filter((game) => game.state === "final")
    .sort((left, right) => right.sortDate - left.sortDate);
  const nextUpcoming = upcoming[0] ?? null;
  const showRecent =
    !nextUpcoming ||
    nextUpcoming.sortDate - now > UPCOMING_ONLY_WINDOW_MS;

  // Live first, then a recent final for score queries, then the next game.
  const focus = pickEspnAutoFocusGame(sorted, { intent, now });
  const extras = [];
  const extraCandidates = [
    ...live.slice(1),
    ...upcoming.slice(0, 2),
    ...(showRecent ? recent.slice(0, 2) : []),
  ];

  for (const game of extraCandidates) {
    if (
      focus &&
      game.sortDate === focus.sortDate &&
      game.homeTeam === focus.homeTeam
    ) {
      continue;
    }

    extras.push({
      label:
        game.state === "live"
          ? "Live"
          : game.state === "scheduled"
            ? "Next"
            : "Recent",
      matchup: `${game.homeTeam} vs ${game.awayTeam}`,
      awayTeam: game.awayTeam,
      homeTeam: game.homeTeam,
      awayAbbr: game.awayAbbr,
      homeAbbr: game.homeAbbr,
      awayBrand: game.awayBrand,
      homeBrand: game.homeBrand,
      score:
        game.state === "scheduled"
          ? ""
          : `${game.homeScore} - ${game.awayScore}`,
      status:
        game.state === "scheduled" ? game.status : game.competitionLabel,
      state: game.state,
      meta: game.meta,
    });
  }

  const hasLiveExtras = extras.some((game) => game.state === "live");
  const gamesTitle = showRecent
    ? "Recent + next"
    : hasLiveExtras
      ? "Live + upcoming"
      : "Upcoming";

  return { focus, extras: extras.slice(0, 4), gamesTitle };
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

const UI_LABEL_KEYS = {
  "Setup required": "label_setup_required",
  "Next step": "label_next_step",
  "Get an API key": "label_get_an_api_key",
  "Free-tier limit": "label_free_tier_limit",
  "No data": "label_no_data",
  "Latest": "label_latest",
  "Today": "label_today",
  "Full-time": "label_full_time",
  "After pens": "label_after_pens",
  "Penalty shootout": "label_penalty_shootout",
  "SD markers appear after the first five kicks.": "label_sd_markers_appear_after_the_first_five_kicks",
  "Won in sudden death": "label_won_in_sudden_death",
  "Shootout complete": "label_shootout_complete",
  "Sudden death next": "label_sudden_death_next",
  "Sudden death": "label_sudden_death",
  "Match score": "label_match_score",
  "Penalty score after this kick": "label_penalty_score_after_this_kick",
  "Score after this event": "label_score_after_this_event",
  "Yellow Card": "label_yellow_card",
  "Red Card": "label_red_card",
  "Subbed Out": "label_subbed_out",
  "Subbed In": "label_subbed_in",
  "Bench / Reserves": "label_bench_reserves",
  "Match lineup": "label_match_lineup",
  "Group stage": "label_group_stage",
  "Match stats": "label_match_stats",
  "Round of 32 path": "label_round_of_32_path",
  "Record": "label_record",
  "No matches scheduled yet": "label_no_matches_scheduled_yet",
  "Attendance": "label_attendance",
  "Referee": "label_referee",
  "Broadcast": "label_broadcast",
  "Weather": "label_weather",
  "Game": "label_game",
  "Matches": "label_matches",
  "Stats": "label_stats",
  "Groups": "label_groups",
  "Bracket": "label_bracket",
  "Quarter": "label_quarter",
  "Semi": "label_semi",
  "Matchup Results": "label_matchup_results",
  "Team Summary": "label_team_summary",
  "League Summary": "label_league_summary",
  "Schedule & Results": "label_schedule_results",
  "Tournament Matches": "label_tournament_matches",
  "Recent & Upcoming": "label_recent_upcoming",
  "First half": "label_first_half",
  "Second half": "label_second_half",
  "Full time": "label_full_time",
  "Lineups announced": "label_lineups_announced",
  "Penalty shootout complete": "label_penalty_shootout_complete",
  "Postseason": "label_postseason",
  "Regular season": "label_regular_season",
  "Possession": "label_possession",
  "Shots": "label_shots",
  "Shots on goal": "label_shots_on_goal",
  "Corner kicks": "label_corner_kicks",
  "Total passes": "label_total_passes",
  "Passing accuracy": "label_passing_accuracy",
  "Offsides": "label_offsides",
  "Fouls": "label_fouls",
  "Yellow cards": "label_yellow_cards",
  "Red cards": "label_red_cards",
  "Shot accuracy": "label_shot_accuracy",
  "Saves": "label_saves",
  "Accurate passes": "label_accurate_passes",
  "Blocked shots": "label_blocked_shots",
  "Crosses": "label_crosses",
  "Accurate crosses": "label_accurate_crosses",
  "Long balls": "label_long_balls",
  "Accurate long balls": "label_accurate_long_balls",
  "Tackles won": "label_tackles_won",
  "Total tackles": "label_total_tackles",
  "Interceptions": "label_interceptions",
  "Clearances": "label_clearances",
  "Penalty goals": "label_penalty_goals",
  "Field Goal %": "label_field_goal",
  "3-Point %": "label_3_point",
  "Free Throw %": "label_free_throw",
  "Rebounds": "label_rebounds",
  "Assists": "label_assists",
  "Steals": "label_steals",
  "Blocks": "label_blocks",
  "Turnovers": "label_turnovers",
  "Fast Break Points": "label_fast_break_points",
  "Points in Paint": "label_points_in_paint",
  "First Downs": "label_first_downs",
  "3rd Down Eff": "label_3rd_down_eff",
  "4th Down Eff": "label_4th_down_eff",
  "Total Yards": "label_total_yards",
  "Rushing Yards": "label_rushing_yards",
  "Passing Yards": "label_passing_yards",
  "Sacks-Yards Lost": "label_sacks_yards_lost",
  "Penalties-Yards": "label_penalties_yards",
  "Possession Time": "label_possession_time",
  "Runs": "label_runs",
  "Hits": "label_hits",
  "Errors": "label_errors",
  "Home Runs": "label_home_runs",
  "Strikeouts": "label_strikeouts",
  "Walks": "label_walks",
  "Left on Base": "label_left_on_base",
  "Power Play Goals": "label_power_play_goals",
  "Penalty Minutes": "label_penalty_minutes",
  "Faceoff Win %": "label_faceoff_win",
  "Giveaways": "label_giveaways",
  "Takeaways": "label_takeaways",
  "Sports": "sportsResults",
  "Standings": "standings",
  "Team": "team",
  "Starters": "starters",
  "Live": "live",
  "Final": "final",
  "Upcoming": "upcoming"
};
const UI_LABEL_FALLBACKS = Object.fromEntries(Object.entries(UI_LABEL_KEYS).map(([text, key]) => [key, text]));
function phrase(key, values) { return t(key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match); }
function ui(value) {
  if (value === "Scheduled") return t("scheduled");
  const round = /^Round (\d+) of (\d+)$/.exec(value);
  if (round) return phrase("roundOf", { round: round[1], total: round[2] });
  return UI_LABEL_KEYS[value] ? t(UI_LABEL_KEYS[value]) : value;
}

function t(key) {
  const resolved = lookupLocaleString(key);
  if (resolved) return resolved;
  return FALLBACK_STRINGS[key] || UI_LABEL_FALLBACKS[key] || key;
}

async function handleSoccerQuery(parsedQuery, _context) {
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
    return renderSetupCard(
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
        return renderEmptyCard(
          "soccer",
          parsed.competition.name,
          t("noStandings"),
        );
      }

      return renderCard({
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
        footer: renderProviderFooter(
          "football-data.org",
          "https://www.football-data.org/",
        ),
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
      return renderEmptyCard(
        "soccer",
        parsed.competition.name,
        t("noFixtures"),
      );
    }

    return renderCard({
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
      footer: renderProviderFooter(
        "football-data.org",
        "https://www.football-data.org/",
      ),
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
      return renderEmptyCard(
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
      return renderEmptyCard(
        "soccer",
        apiTeam.shortName || apiTeam.name,
        t("noRecentMatches"),
      );
    }

    return renderCard({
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
      footer: renderProviderFooter(
        "football-data.org",
        "https://www.football-data.org/",
      ),
    });
  }

  if (parsed.kind === "matchup") {
    const leftTeam = findSoccerTeam(parsed.left, teams);
    const rightTeam = findSoccerTeam(parsed.right, teams);

    if (!leftTeam || !rightTeam) {
      return renderEmptyCard(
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
      return renderEmptyCard(
        "soccer",
        `${leftTeam.shortName || leftTeam.name} vs ${
          rightTeam.shortName || rightTeam.name
        }`,
        t("noMeetingFound"),
      );
    }

    const normalized = normalizeSoccerMatch(headToHead);
    return renderCard({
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
      footer: renderProviderFooter(
        "football-data.org",
        "https://www.football-data.org/",
      ),
    });
  }

  return renderEmptyCard(
    "soccer",
    "Soccer",
    t("queryUnsupported"),
  );
}

async function handleBalldontlieTeamOrLeagueQuery(parsed, sport, _context) {
  if (!balldontlieApiKey) {
    return renderSetupCard(
      "balldontlie",
      `${getSportDisplayName(sport)} ${t("setupBalldontlie")}`,
      t("addApiKeyBalldontlie"),
      sport,
    );
  }

  if (parsed.intent === "standings") {
    return renderUnsupportedCard(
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
      return renderEmptyCard(
        sport,
        getSportDisplayName(sport),
        t("noRecentGames"),
      );
    }

    return renderCard({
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
      footer: renderProviderFooter(
        "BALLDONTLIE",
        "https://www.balldontlie.io/docs",
      ),
    });
  }

  if (parsed.kind === "team") {
    const apiTeam = findBalldontlieTeam(parsed.team, teams);
      if (!apiTeam) {
        return renderEmptyCard(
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
      return renderEmptyCard(
        sport,
        apiTeam.full_name || apiTeam.display_name || apiTeam.name,
        t("noRecentGamesInLookup"),
      );
    }

    return renderCard({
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
      footer: renderProviderFooter(
        "BALLDONTLIE",
        "https://www.balldontlie.io/docs",
      ),
    });
  }

  if (parsed.kind === "matchup") {
    const leftTeam = findBalldontlieTeam(parsed.left, teams);
    const rightTeam = findBalldontlieTeam(parsed.right, teams);

    if (!leftTeam || !rightTeam) {
      return renderEmptyCard(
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
      return renderEmptyCard(
        sport,
        `${leftTeam.full_name || leftTeam.display_name || leftTeam.name} vs ${
          rightTeam.full_name || rightTeam.display_name || rightTeam.name
        }`,
        t("noMeetingFoundShort"),
      );
    }

    return renderCard({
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
      footer: renderProviderFooter(
        "BALLDONTLIE",
        "https://www.balldontlie.io/docs",
      ),
    });
  }

  return renderEmptyCard(
    sport,
    sport === "nba" ? "Basketball" : sport === "nfl" ? "Football" : "Baseball",
    t("queryUnsupported"),
  );
}

const sharedSettingsSchema = [
  {
    key: "useEspnApi",
    label: "Use ESPN API (Recommended)",
    fieldset: "Providers",
    type: "toggle",
    default: true,
    description: "Use ESPN's zero-setup API for scores, standings, schedules, and brackets. No API keys required.",
  },
  {
    key: "footballDataApiKey",
    label: "football-data.org API key",
    fieldset: "Providers",
    type: "password",
    secret: true,
    description:
      "Used as backup for soccer clubs, fixtures, and standings. Free keys are available at football-data.org.",
  },
  {
    key: "balldontlieApiKey",
    label: "BALLDONTLIE API key",
    fieldset: "Providers",
    type: "password",
    secret: true,
    description:
      "Used as backup for NFL, NBA, and MLB results. Free accounts are available at app.balldontlie.io.",
  },
  {
    key: "soccerCompetitions",
    label: "Preferred soccer competitions",
    fieldset: "Preferences",
    type: "text",
    default: DEFAULT_SOCCER_COMPETITIONS.join(","),
    description:
      "Comma-separated football-data.org competition codes to search first for generic soccer queries (defaults: PL,PD,CL,BL1,SA,FL1).",
  },
  {
    key: "debugMode",
    label: "Debug mode",
    fieldset: "Diagnostics",
    type: "toggle",
    default: false,
    description:
      "Show the sports plugin version next to the data source footer for troubleshooting updates.",
  },
];

// degoog's settings modal saves toggles as the strings "true" / "false";
// older saves and tests may still hand over real booleans.
function parseToggleSetting(value, fallback) {
  if (value === true || value === false) return value;
  const text = String(value ?? "").trim().toLowerCase();
  if (text === "true") return true;
  if (text === "false") return false;
  return fallback;
}

function configureSharedSettings(settings = {}) {
  useEspnApi = parseToggleSetting(settings.useEspnApi, true);
  footballDataApiKey = String(settings.footballDataApiKey ?? "").trim();
  balldontlieApiKey = String(settings.balldontlieApiKey ?? "").trim();
  preferredSoccerCompetitions = parseConfiguredCompetitions(
    settings.soccerCompetitions,
  );
  debugMode = parseToggleSetting(settings.debugMode, false);
}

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
  let url = `${API_FOOTBALL_BASE.replace("v3.football.api-sports.io", "site.api.espn.com/apis/site/v2")}/sports/${sport}/${league}/scoreboard`;
  // Wait, API_FOOTBALL_BASE has api-sports.io, let's just use the direct URL:
  url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`;
  if (dates) {
    url += `?dates=${encodeURIComponent(dates)}&limit=200`;
  }
  return fetchJson(url);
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

function extractSoccerGoals(summaryData, awayTeamId, homeTeamId) {
  const goals = { away: [], home: [] };
  if (!summaryData?.keyEvents) return goals;

  const scoringEvents = summaryData.keyEvents.filter(
    (e) =>
      !e.shootout &&
      (e.scoringPlay || e.type?.type?.toLowerCase().includes("goal"))
  );

  for (const e of scoringEvents) {
    const time = e.clock?.displayValue || "";
    const athleteName = e.participants?.[0]?.athlete?.displayName;
    if (!athleteName) continue;

    const typeText = e.type?.text || "";
    let suffix = "";
    if (typeText.toLowerCase().includes("penalty")) {
      suffix = " (pen)";
    } else if (typeText.toLowerCase().includes("own goal") || typeText.toLowerCase().includes("og")) {
      suffix = " (OG)";
    }

    const goalStr = `${athleteName} ${time}${suffix}`;
    const scoringTeamId = String(e.team?.id || "");
    if (scoringTeamId === String(awayTeamId)) {
      goals.away.push(goalStr);
    } else if (scoringTeamId === String(homeTeamId)) {
      goals.home.push(goalStr);
    }
  }

  return goals;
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

function extractMatchTimeline(summaryData, sport = "soccer") {
  if (sport === "soccer" && summaryData?.commentary?.length) {
    return parseSoccerCommentaryTimeline(
      summaryData.commentary,
      summaryData.keyEvents,
    ).map(e => ({ ...e, sport }));
  }

  const skipTypes = new Set(["Kickoff", "Start Delay", "End Delay"]);
  const periodTypes = new Set([
    "Halftime",
    "Start 2nd Half",
    "End Regular Time",
    "End Extra Time",
    "Penalty Shootout",
  ]);

  let events = [];
  if (sport !== "soccer" && summaryData?.plays?.length) {
    const plays = summaryData.plays;
    const sliceCount = 25;
    const lastPlays = plays.slice(-sliceCount);

    events = lastPlays.map((play) => {
      const clockDisplay = play.clock?.displayValue || "";
      const periodNum = play.period?.number || "";
      let minute = clockDisplay;
      if (periodNum) {
        const pLabel = sport === "nba" || sport === "nfl" ? `Q${periodNum}` : `P${periodNum}`;
        minute = clockDisplay ? `${pLabel} ${clockDisplay}` : `${pLabel}`;
      }

      const scoring = Boolean(play.scoringPlay);

      return {
        id: play.id,
        minute,
        type: scoring ? "Score" : "Play",
        team: play.team?.abbreviation || "",
        athlete: play.participants?.[0]?.athlete?.displayName || "",
        text: play.text || "",
        detail: play.text || "",
        scoring,
        isPeriod: false,
        isPlay: true,
        sport,
        homeScore: play.homeScore != null ? String(play.homeScore) : null,
        awayScore: play.awayScore != null ? String(play.awayScore) : null,
        shootout: false,
        penaltyMiss: false,
      };
    });
  } else {
    events = (summaryData?.keyEvents || [])
      .filter((event) => !skipTypes.has(event.type?.text || ""))
      .map((event) => {
        const type = event.type?.text || "Event";
        const isPeriod = periodTypes.has(type);
        return {
          id: event.id,
          minute: event.clock?.displayValue || "",
          type,
          team:
            event.team?.abbreviation ||
            event.team?.displayName ||
            parseCommentaryEventTeam(event.text || event.shortText || "") ||
            "",
          athlete: event.participants?.[0]?.athlete?.displayName || "",
          assist: event.participants?.[1]?.athlete?.displayName || "",
          text: event.shortText || event.text || type,
          detail: event.text || "",
          scoring: Boolean(event.scoringPlay),
          redCard: Boolean(event.redCard) || /red card/i.test(type),
          yellowCard: /yellow card/i.test(type),
          substitution: /substitution/i.test(type),
          isPeriod,
          isPlay: false,
          sport,
          shootout: Boolean(event.shootout),
          penaltyMiss:
            Boolean(event.shootout) &&
            /missed|saved/i.test(type || event.text || ""),
        };
      });
  }

  return events;
}

const PITCH_ROW_Y = {
  home: { gk: 3, def: 20, fwd: 44 },
  away: { gk: 97, def: 80, fwd: 60 },
};

function normalizeHomeAway(value = "") {
  return String(value).trim().toLowerCase() === "away" ? "away" : "home";
}

function isDefenderPosition(position = "") {
  const pos = String(position).toUpperCase();
  return /^(LB|RB|LWB|RWB|CB|CD)/.test(pos) || /CD-[LR]|LCB|RCB/.test(pos);
}

function isMidfieldPosition(position = "") {
  const pos = String(position).toUpperCase();
  return /^(CM|CDM|DM|AM|RM|LM|CAM)/.test(pos) || /CM-[LR]|DM-[LR]|AM-[LR]/.test(pos);
}

function isForwardPosition(position = "") {
  const pos = String(position).toUpperCase();
  return /^(CF|ST|FW|LF|RF|SS)/.test(pos) || /CF-[LR]|LF|RF/.test(pos);
}

function getHorizontalBias(position = "") {
  const pos = String(position || "").toUpperCase();
  if (/(^|[^A-Z])(LWB|LB|LCB|CD-L|LM|LW|LF)([^A-Z]|$)/.test(pos) || pos.endsWith("-L")) {
    return 0;
  }
  if (/(^|[^A-Z])(RWB|RB|RCB|CD-R|RM|RW|RF)([^A-Z]|$)/.test(pos) || pos.endsWith("-R")) {
    return 1;
  }
  return 0.5;
}

function getRowBand(rowIndex = 0, rowCount = 1) {
  if (rowIndex === 0) return "gk";
  if (rowIndex === 1) return "def";
  if (rowIndex === rowCount - 1) return "fwd";
  return "mid";
}

function countMidRows(rowCount = 1) {
  return Math.max(0, rowCount - 3);
}

function getMidRowY(side, midIndex = 0, midTotal = 1) {
  const defY = PITCH_ROW_Y[side].def;
  const fwdY = PITCH_ROW_Y[side].fwd;
  if (midTotal <= 0) return (defY + fwdY) / 2;
  const step = (fwdY - defY) / (midTotal + 1);
  return defY + step * (midIndex + 1);
}

function getFormationRowY(rowIndex = 0, rowCount = 1, homeAway = "home") {
  const side = normalizeHomeAway(homeAway);
  const band = getRowBand(rowIndex, rowCount);

  if (band === "gk") return PITCH_ROW_Y[side].gk;
  if (band === "def") return PITCH_ROW_Y[side].def;
  if (band === "fwd") return PITCH_ROW_Y[side].fwd;

  return getMidRowY(side, rowIndex - 2, countMidRows(rowCount));
}





function parseFormationLines(formation = "") {
  return String(formation)
    .split("-")
    .map((part) => Number(part.trim()))
    .filter((count) => Number.isFinite(count) && count > 0);
}

function classifyPlayerBand(position = "") {
  const pos = String(position || "").toUpperCase();
  if (/^G/.test(pos) || pos === "GK") return "gk";
  if (isDefenderPosition(pos)) return "def";
  if (isForwardPosition(pos)) return "fwd";
  if (/^(RW|LW|RM|LM)\b/.test(pos)) return "mid";
  if (isMidfieldPosition(pos)) return "mid";
  return "mid";
}



function assignPlayersToFormationRows(starters = [], formation = "") {
  const lines = parseFormationLines(formation);
  if (!lines.length) return [[1]];

  const outfield = starters
    .filter((player) => Number(player.formationPlace) !== 1)
    .map((player) => ({
      place: Number(player.formationPlace),
      position: String(player.position || ""),
      band: classifyPlayerBand(player.position),
      bias: getHorizontalBias(player.position),
    }))
    .sort((left, right) => left.place - right.place);

  const lineRows = lines.map(() => []);
  let remaining = [...outfield];

  const takeMatching = (rowIndex, predicate) => {
    const capacity = lines[rowIndex];
    while (lineRows[rowIndex].length < capacity && remaining.length) {
      const matchIndex = remaining.findIndex(predicate);
      if (matchIndex === -1) break;
      lineRows[rowIndex].push(remaining.splice(matchIndex, 1)[0]);
    }
  };

  for (let rowIndex = 0; rowIndex < lines.length; rowIndex += 1) {
    if (rowIndex === 0) {
      if (lines[0] === 3) {
        takeMatching(
          rowIndex,
          (player) =>
            player.band === "def" && !/^(RB|RWB)\b/i.test(player.position),
        );
      }
      takeMatching(rowIndex, (player) => player.band === "def");
    } else if (rowIndex === lines.length - 1) {
      takeMatching(rowIndex, (player) => player.band === "fwd");
    } else if (lines[0] === 3 && lines[1] === 4 && lines[2] === 3 && rowIndex === 1) {
      takeMatching(
        rowIndex,
        (player) => /^(RB|LB|RWB|LWB)\b/i.test(player.position),
      );
      takeMatching(rowIndex, (player) => player.band === "mid");
      takeMatching(
        rowIndex,
        (player) => /^(RB|LB|RWB|LWB)\b/i.test(player.position),
      );
    } else if (lines[rowIndex] === 1) {
      takeMatching(rowIndex, (player) => /^(CDM|DM)\b/i.test(player.position));
      takeMatching(rowIndex, (player) => player.band === "mid");
    } else {
      takeMatching(rowIndex, (player) => player.band === "mid");
    }
  }

  remaining.sort((left, right) => left.place - right.place);
  for (let rowIndex = 0; rowIndex < lines.length; rowIndex += 1) {
    while (lineRows[rowIndex].length < lines[rowIndex] && remaining.length) {
      lineRows[rowIndex].push(remaining.shift());
    }
  }

  const rows = [[1]];
  for (const row of lineRows) {
    row.sort((left, right) => left.bias - right.bias || left.place - right.place);
    rows.push(row.map((player) => player.place));
  }

  return rows;
}

function scorePlayerRowFit(position = "", rowBand = "") {
  const pos = String(position || "");
  if (rowBand === "gk") return 10;
  if (rowBand === "def") {
    if (isDefenderPosition(pos)) return 10;
    if (isMidfieldPosition(pos)) return 5;
    return 0;
  }
  if (rowBand === "mid") {
    if (isMidfieldPosition(pos)) return 10;
    if (isDefenderPosition(pos)) return 4;
    if (isForwardPosition(pos)) return 5;
    return 0;
  }
  if (rowBand === "fwd") {
    if (isForwardPosition(pos)) return 10;
    if (/^(RM|LM|RW|LW)$/.test(pos)) return 10;
    if (isMidfieldPosition(pos)) return 7;
    return 0;
  }
  return 0;
}

function scoreFormationLayout(starters = [], rows = []) {
  if (!rows?.length) return -Infinity;

  const byPlace = new Map(
    starters.map((player) => [Number(player.formationPlace), player]),
  );
  let total = 0;
  const lastRow = rows.length - 1;

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const band =
      rowIndex === 0
        ? "gk"
        : rowIndex === 1
          ? "def"
          : rowIndex === lastRow
            ? "fwd"
            : "mid";

    for (const place of rows[rowIndex]) {
      const player = byPlace.get(Number(place));
      if (!player) continue;
      total += scorePlayerRowFit(player.position, band);
    }
  }

  const place4 = byPlace.get(4);
  if (
    place4 &&
    isMidfieldPosition(place4.position) &&
    !isDefenderPosition(place4.position) &&
    rows[1]?.includes(4)
  ) {
    total -= 25;
  }

  return total;
}

function isMidfieldAtPlace4(starters = []) {
  const place4 = starters.find((player) => Number(player.formationPlace) === 4);
  if (!place4) return false;
  return (
    isMidfieldPosition(place4.position) && !isDefenderPosition(place4.position)
  );
}

function inferFormationCandidates(starters = []) {
  const outfield = starters
    .filter((player) => Number(player.formationPlace) !== 1)
    .map((player) => ({
      band: classifyPlayerBand(player.position),
      position: String(player.position || "").toUpperCase(),
    }));

  if (outfield.length !== 10) return [];

  let def = 0;
  let fwd = 0;
  const mids = [];

  for (const player of outfield) {
    if (player.band === "def") def += 1;
    else if (player.band === "fwd") fwd += 1;
    else mids.push(player);
  }

  if (def < 1 || fwd < 1 || def + mids.length + fwd !== 10) return [];

  const candidates = [`${def}-${mids.length}-${fwd}`];
  const pivotCount = mids.filter((player) =>
    /^(CDM|DM)\b/.test(player.position),
  ).length;

  if (pivotCount === 1 && mids.length >= 3) {
    candidates.push(`${def}-1-${mids.length - 1}-${fwd}`);
  }

  if (def === 4 && pivotCount === 2 && fwd === 1 && mids.length === 5) {
    candidates.push("4-2-3-1");
  }

  return [...new Set(candidates)];
}

function resolveEffectiveFormation(starters = [], espnFormation = "", homeAway = "") {
  const key = String(espnFormation).replace(/\s/g, "") || "4-4-2";
  const candidateFormations = [key, ...inferFormationCandidates(starters)];

  if (key === "4-4-2" && isMidfieldAtPlace4(starters)) {
    candidateFormations.push("3-4-3");
  }

  const scored = [...new Set(candidateFormations)]
    .map((formation) => {
      const rows = assignPlayersToFormationRows(starters, formation);
      return {
        formation,
        layoutKey: formation,
        rows,
        score: scoreFormationLayout(starters, rows),
      };
    })
    .filter((candidate) => candidate.rows?.length);

  if (
    key === "4-4-2" &&
    isMidfieldAtPlace4(starters) &&
    normalizeHomeAway(homeAway) === "away"
  ) {
    const mislabeled = scored.find((candidate) => candidate.formation === "3-4-3");
    if (mislabeled) return mislabeled;
  }

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;

    if (isMidfieldAtPlace4(starters)) {
      if (left.formation === "3-4-3" && right.formation === "4-4-2") return -1;
      if (right.formation === "3-4-3" && left.formation === "4-4-2") return 1;
    }

    if (left.formation === "3-4-3" && homeAway === "away" && right.formation === "4-4-2") {
      return -1;
    }
    if (right.formation === "3-4-3" && homeAway === "away" && left.formation === "4-4-2") {
      return 1;
    }
    if (left.formation === "4-4-2" && homeAway === "home" && right.formation === "3-4-3") {
      return -1;
    }
    if (right.formation === "4-4-2" && homeAway === "home" && left.formation === "3-4-3") {
      return 1;
    }

    return 0;
  });

  return (
    scored[0] || {
      formation: key,
      layoutKey: key,
      rows: assignPlayersToFormationRows(starters, key),
    }
  );
}

function getFormationRows(formation = "", starters = null) {
  const lines = parseFormationLines(formation);
  if (!lines.length) return null;

  if (starters?.length) {
    return assignPlayersToFormationRows(starters, formation);
  }

  return [[1], ...lines.map((count) => Array.from({ length: count }, () => null))];
}

function parseFormation(formation) {
  return String(formation || "")
    .replace(/\s/g, "")
    .split("-")
    .map(Number)
    .filter((n) => !isNaN(n) && n > 0);
}

function buildOutfieldRows(outfieldPlayers, formation) {
  const rowSizes = parseFormation(formation);
  const rows = [];
  let cursor = 0;
  for (const size of rowSizes) {
    rows.push(outfieldPlayers.slice(cursor, cursor + size));
    cursor += size;
  }
  return rows;
}

function getRowXPositions(count, { maxSpan = 76, centerX = 50, playerSpacing = 22 } = {}) {
  if (count <= 1) return [centerX];
  const span = Math.min(maxSpan, (count - 1) * playerSpacing);
  const step = span / (count - 1);
  const startX = centerX - span / 2;
  return Array.from({ length: count }, (_, i) => Math.round(startX + step * i));
}

function getRowYPositions(rowCount, team) {
  const isHome = team === "home";
  const start = isHome ? 18 : 82; // just past the keeper
  const end   = isHome ? 46 : 54; // clearance before halfway
  const step  = rowCount > 1 ? (end - start) / (rowCount - 1) : 0;
  return Array.from({ length: rowCount }, (_, i) => Math.round(start + step * i));
}

function checkIsGoalkeeper(player) {
  if (player.isGoalkeeper !== undefined) return player.isGoalkeeper;
  const pos = String(player.position || "").toUpperCase();
  return /^G/.test(pos) || pos === "GK" || Number(player.formationPlace) === 1;
}

function getPlayerRank(player) {
  const pos = String(player.position || "").toUpperCase();
  if (checkIsGoalkeeper(player)) return 0;
  if (/^(LB|RB|LWB|RWB|CB|CD|LCB|RCB|DEF)\b/.test(pos) || /CD-[LR]|LCB|RCB/.test(pos)) return 1;
  if (/^(CDM|DM)\b/.test(pos) || /DM-[LR]/.test(pos)) return 2;
  if (/^(CM|LCM|RCM)\b/.test(pos) || /CM-[LR]/.test(pos)) return 3;
  if (/^(LM|RM|AM|CAM)\b/.test(pos) || /AM-[LR]/.test(pos)) return 4;
  if (/^(LW|RW|LF|RF)\b/.test(pos) || /LF|RF/.test(pos)) return 4.5;
  if (/^(CF|ST|FW|SS)\b/.test(pos) || /CF-[LR]/.test(pos)) return 5;
  return 3; // Default midfield
}

function layoutPitchPlayers(arg1, arg2, arg3, arg4) {
  let formation, players, team, options;
  if (Array.isArray(arg1)) {
    // Old signature: layoutPitchPlayers(starters, formation, homeAway, options)
    players = arg1;
    formation = arg2;
    team = arg3;
    options = arg4;
  } else {
    // New signature: layoutPitchPlayers(formation, players, team, options)
    formation = arg1;
    players = arg2;
    team = arg3;
    options = arg4;
  }

  const gk = players.find(p => checkIsGoalkeeper(p));
  const outfield = players.filter(p => !checkIsGoalkeeper(p));

  let outfieldRows;
  if (options && options.rows && options.rows.length > 0) {
    const playersMap = new Map(players.map(p => [String(p.formationPlace), p]));
    const outfieldPlaceRows = options.rows[0].includes(1) || options.rows[0].includes("1")
      ? options.rows.slice(1)
      : options.rows;
    outfieldRows = outfieldPlaceRows.map(row => 
      row.map(place => playersMap.get(String(place))).filter(Boolean)
    );
  } else {
    const sortedOutfield = [...outfield].sort((left, right) => {
      const rankL = getPlayerRank(left);
      const rankR = getPlayerRank(right);
      if (rankL !== rankR) return rankL - rankR;
      const biasL = getHorizontalBias(left.position);
      const biasR = getHorizontalBias(right.position);
      if (biasL !== biasR) return biasL - biasR;
      return Number(left.formationPlace || 0) - Number(right.formationPlace || 0);
    });
    outfieldRows = buildOutfieldRows(sortedOutfield, formation);
  }

  const rowYs = getRowYPositions(outfieldRows.length, team);
  const placed = [];
  if (gk) placed.push({ ...gk, x: 50, y: PITCH_ROW_Y[team].gk });

  outfieldRows.forEach((row, i) => {
    let xs = getRowXPositions(row.length);
    if (team === "home") {
      xs = xs.map(x => 100 - x);
    }
    row.forEach((player, j) => placed.push({ ...player, x: xs[j], y: rowYs[i] }));
  });

  if (typeof process !== "undefined" && process.env?.NODE_ENV !== "production") {
    const seen = new Set();
    for (const p of placed) {
      const key = `${p.x},${p.y}`;
      if (seen.has(key)) {
        console.warn(`sports-slot: overlapping coordinates at ${key} — formation "${formation}" not laying out correctly`);
      }
      seen.add(key);
    }
  }

  return placed;
}

function buildKeyEventLookup(keyEvents) {
  const lookup = new Map();
  for (const event of keyEvents || []) {
    const minute = event.clock?.displayValue || "";
    const athlete = event.participants?.[0]?.athlete?.displayName || "";
    const key = `${minute}|${normalizeText(athlete)}`;
    lookup.set(key, {
      assist: event.participants?.[1]?.athlete?.displayName || "",
      text: event.shortText || event.text || "",
      detail: event.text || "",
      team: event.team?.abbreviation || event.team?.displayName || "",
      type: event.type?.text || "",
      scoring: Boolean(event.scoringPlay),
      redCard: Boolean(event.redCard) || /red card/i.test(event.type?.text || ""),
      yellowCard: /yellow card/i.test(event.type?.text || ""),
      substitution: /substitution/i.test(event.type?.text || ""),
      shootout: Boolean(event.shootout),
      penaltyMiss:
        Boolean(event.shootout) &&
        /missed|saved/i.test(event.type?.text || event.text || ""),
    });
  }
  return lookup;
}

function parseSoccerCommentaryTimeline(commentary, keyEvents) {
  const lookup = buildKeyEventLookup(keyEvents);
  const events = [];
  const seenPeriodLabels = new Set();

  for (const entry of commentary || []) {
    const text = String(entry.text || "").trim();
    if (!text || /^Delay over|^They are ready to continue/i.test(text)) {
      continue;
    }

    const minute = entry.time?.displayValue || "";
    let parsed = null;

    if (/^First Half begins/i.test(text)) {
      parsed = {
        type: "Kick-off",
        isPeriod: true,
        minute: "",
        text: "First half",
        detail: text,
      };
    } else if (/^First Half ends/i.test(text)) {
      parsed = {
        type: "Halftime",
        isPeriod: true,
        minute,
        text: "Halftime",
        detail: text,
      };
    } else if (/^Second Half begins/i.test(text)) {
      parsed = {
        type: "Second half",
        isPeriod: true,
        minute,
        text: "Second half",
        detail: text,
      };
    } else if (/^Second Half ends|^Match ends/i.test(text)) {
      parsed = {
        type: "Full time",
        isPeriod: true,
        minute,
        text: "Full time",
        detail: text,
      };
    } else if (/^Lineups are announced/i.test(text)) {
      parsed = {
        type: "Lineups",
        isPeriod: true,
        minute: "",
        text: "Lineups announced",
        detail: text,
      };
    } else if (/^Penalty Shootout begins/i.test(text)) {
      parsed = {
        type: "Penalty Shootout",
        isPeriod: true,
        minute,
        text: "Penalty shootout",
        detail: text,
        shootout: true,
      };
    } else if (/^Penalty Shootout ends/i.test(text)) {
      parsed = {
        type: "Penalty Shootout",
        isPeriod: true,
        minute,
        text: "Penalty shootout complete",
        detail: text,
        shootout: true,
      };
    } else if (
      /^Goal!/i.test(text) &&
      /converts the penalty/i.test(text) &&
      entry.play?.period?.number === 5
    ) {
      const playerMatch = text.match(/Goal!\s*(?:[^.]+\.\s*)?([^(]+)\(([^)]+)\)/i);
      const athlete = playerMatch?.[1]?.trim() || "";
      const team = playerMatch?.[2]?.trim() || "";
      parsed = {
        type: "Penalty - Scored",
        minute,
        athlete,
        team,
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: "",
        scoring: true,
        yellowCard: false,
        redCard: false,
        substitution: false,
        isPeriod: false,
        isPlay: false,
        shootout: true,
        penaltyMiss: false,
      };
    } else if (/^Penalty (saved|missed)!?/i.test(text)) {
      const athleteMatch = parsePenaltyAttemptAthleteTeam(text);
      parsed = {
        type: "Penalty - Missed",
        minute,
        athlete: athleteMatch.athlete || entry.play?.participants?.[0]?.athlete?.displayName || "",
        team: athleteMatch.team || entry.play?.team?.displayName || parseCommentaryEventTeam(text) || "",
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: "",
        scoring: false,
        yellowCard: false,
        redCard: false,
        substitution: false,
        isPeriod: false,
        isPlay: false,
        shootout: true,
        penaltyMiss: true,
      };
    } else if (/^Goal!/i.test(text)) {
      const playerMatch = text.match(/Goal!\s*(?:[^.]+\.\s*)?([^(]+)\(([^)]+)\)/i);
      const athlete = playerMatch?.[1]?.trim() || "";
      const team = playerMatch?.[2]?.trim() || "";
      const enriched = lookup.get(`${minute}|${normalizeText(athlete)}`);
      const assistMatch = text.match(/Assisted by\s+([^.]+)/i);
      parsed = {
        type: enriched?.type || "Goal",
        minute,
        athlete,
        team: enriched?.team || team,
        text: enriched?.text || `${text.split(".")[0]}.`,
        detail: enriched?.detail || text,
        assist: enriched?.assist || assistMatch?.[1]?.trim() || "",
        scoring: true,
        yellowCard: false,
        redCard: false,
        substitution: false,
        isPeriod: false,
        isPlay: false,
        shootout: Boolean(enriched?.shootout),
        penaltyMiss: Boolean(enriched?.penaltyMiss),
      };
    } else if (/is shown the yellow card/i.test(text)) {
      const playerMatch = text.match(/^([^(]+)\(([^)]+)\)/);
      parsed = {
        type: "Yellow Card",
        minute,
        athlete: playerMatch?.[1]?.trim() || "",
        team: playerMatch?.[2]?.trim() || "",
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: "",
        scoring: false,
        yellowCard: true,
        redCard: false,
        substitution: false,
        isPeriod: false,
        isPlay: false,
        shootout: entry.play?.period?.number === 5,
        penaltyMiss: false,
      };
    } else if (/is shown the red card/i.test(text)) {
      const playerMatch = text.match(/^([^(]+)\(([^)]+)\)/);
      parsed = {
        type: "Red Card",
        minute,
        athlete: playerMatch?.[1]?.trim() || "",
        team: playerMatch?.[2]?.trim() || "",
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: "",
        scoring: false,
        yellowCard: false,
        redCard: true,
        substitution: false,
        isPeriod: false,
        isPlay: false,
        shootout: entry.play?.period?.number === 5,
        penaltyMiss: false,
      };
    } else if (/^Substitution,/i.test(text)) {
      const match = text.match(
        /^Substitution,\s*([^.]+)\.\s*(.+?)\s+replaces\s+(.+?)\.?$/i,
      );
      parsed = {
        type: "Substitution",
        minute,
        athlete: match?.[2]?.trim() || "",
        team: match?.[1]?.trim() || "",
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: match?.[3]?.trim() || "",
        scoring: false,
        yellowCard: false,
        redCard: false,
        substitution: true,
        isPeriod: false,
        isPlay: false,
        shootout: entry.play?.period?.number === 5,
        penaltyMiss: false,
      };
    } else if (
      /^Offside(?: call|ruling)?\b/i.test(text) ||
      /\bis caught offside\b/i.test(text)
    ) {
      const { athlete: athleteFromParens, team: teamFromParens } =
        parseCommentaryAthleteTeam(text);
      const team = teamFromParens || parseCommentaryEventTeam(text);
      let athlete = athleteFromParens;
      if (!athlete) {
        const caughtMatch = text.match(
          /(?:^|\.\s+)([A-ZÀ-ÖØ-öø-ÿ][\w\s.'-]+?)\s+is caught offside/i,
        );
        athlete = caughtMatch?.[1]?.trim() || "";
      }
      parsed = {
        type: "Offside",
        minute,
        athlete,
        team,
        text: `${text.split(".")[0]}.`,
        detail: text,
        assist: "",
        scoring: false,
        yellowCard: false,
        redCard: false,
        substitution: false,
        isPeriod: false,
        isPlay: !team && !athlete,
        shootout: entry.play?.period?.number === 5,
        penaltyMiss: false,
      };
    } else if (minute) {
      const { athlete } = parseCommentaryAthleteTeam(text);
      const team = parseCommentaryEventTeam(text);
      const eventType = parseCommentaryEventType(text);
      const enriched =
        athlete && lookup.get(`${minute}|${normalizeText(athlete)}`);
      parsed = {
        type: enriched?.type || eventType,
        minute,
        athlete,
        team: enriched?.team || team,
        text: enriched?.text || `${text.split(".")[0]}.`,
        detail: enriched?.detail || text,
        assist: enriched?.assist || "",
        scoring: Boolean(enriched?.scoring),
        yellowCard: Boolean(enriched?.yellowCard),
        redCard: Boolean(enriched?.redCard),
        substitution: Boolean(enriched?.substitution),
        isPeriod: false,
        isPlay: !team && !athlete,
        shootout: Boolean(enriched?.shootout) || entry.play?.period?.number === 5,
        penaltyMiss: Boolean(enriched?.penaltyMiss),
      };
    }

    if (parsed) {
      if (parsed.isPeriod) {
        const periodLabel = normalizeText(parsed.text || parsed.type);
        if (seenPeriodLabels.has(periodLabel)) {
          continue;
        }
        seenPeriodLabels.add(periodLabel);
      }

      events.push({
        id: `commentary-${entry.sequence}`,
        ...parsed,
      });
    }
  }

  return events;
}

function normalizeLineupPlayer(player) {
  const position = typeof player.position === "string"
    ? player.position
    : (player.position?.abbreviation || player.position?.displayName || "");
  const positionUpper = String(position).toUpperCase();
  const isGoalkeeper =
    /^G/.test(positionUpper) ||
    positionUpper === "GK" ||
    Number(player.formationPlace) === 1;

  const getSubKey = (obj, keys) => {
    if (!obj) return false;
    for (const key of keys) {
      if (obj[key] === true || obj[key] === "true") return true;
    }
    return false;
  };

  const subbedOut =
    getSubKey(player, ["subbedOut", "substitutedOut", "subOut", "substitutionOut", "substituted"]) ||
    getSubKey(player.athlete, ["subbedOut", "substitutedOut", "subOut", "substitutionOut", "substituted"]);

  const subbedIn =
    getSubKey(player, ["subbedIn", "substitutedIn", "subIn", "substitutionIn"]) ||
    getSubKey(player.athlete, ["subbedIn", "substitutedIn", "subIn", "substitutionIn"]);

  return {
    name: player.athlete?.shortName || player.athlete?.displayName || "",
    fullName: player.athlete?.displayName || "",
    jersey: String(player.jersey || ""),
    number: String(player.jersey || ""),
    position,
    formationPlace: String(player.formationPlace || ""),
    imageUrl: getJerseyImageUrl(player.athlete?.jerseyImages?.[0]?.href || ""),
    subbedOut,
    subbedIn,
    isGoalkeeper,
    isCaptain: Boolean(player.captain) || Boolean(player.athlete?.captain),
    card: player.card || null,
  };
}

function inferLineupHomeAway(block, summaryData, rosterIndex = 0, rosterCount = 1) {
  const declared = String(block?.homeAway || "")
    .trim()
    .toLowerCase();
  if (declared === "home" || declared === "away") return declared;

  const competitors = summaryData?.header?.competitions?.[0]?.competitors || [];
  const abbr = String(block?.team?.abbreviation || "")
    .trim()
    .toUpperCase();
  if (abbr) {
    const match = competitors.find(
      (competitor) =>
        String(competitor.team?.abbreviation || "")
          .trim()
          .toUpperCase() === abbr,
    );
    const inferred = String(match?.homeAway || "")
      .trim()
      .toLowerCase();
    if (inferred === "home" || inferred === "away") return inferred;
  }

  if (rosterCount === 2) {
    return rosterIndex === 0 ? "away" : "home";
  }

  return "home";
}

function stripAccents(str) {
  if (typeof str !== "string") return "";
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function matchParts(pParts, cParts) {
  if (pParts.length === 0 || cParts.length === 0) return false;

  if (cParts.length === 1) {
    const word = cParts[0];
    return pParts.includes(word);
  }

  const cLast = cParts[cParts.length - 1];
  const pLast = pParts[pParts.length - 1];

  if (cLast !== pLast) return false;

  const cFirst = cParts[0];
  const pFirst = pParts[0];

  if (cFirst.length === 1) {
    return pFirst.startsWith(cFirst);
  }

  if (pFirst.length === 1) {
    return cFirst.startsWith(pFirst);
  }

  return cFirst === pFirst || cFirst.includes(pFirst) || pFirst.includes(cFirst);
}

function namesMatch(player, commentName) {
  let pFull = String(player.fullName || "").toLowerCase();
  let pShort = String(player.name || "").toLowerCase();
  let cName = String(commentName || "").toLowerCase();

  pFull = stripAccents(pFull);
  pShort = stripAccents(pShort);
  cName = stripAccents(cName);

  if (pFull === cName || pShort === cName) return true;
  if (pFull.includes(cName) || cName.includes(pFull)) return true;
  if (pShort.includes(cName) || cName.includes(pShort)) return true;

  const getParts = (str) =>
    str.replace(/[.,]/g, " ")
       .split(/\s+/)
       .filter(Boolean);

  const cParts = getParts(cName);
  const pFullParts = getParts(pFull);
  const pShortParts = getParts(pShort);

  if (cParts.length === 0) return false;

  if (matchParts(pFullParts, cParts)) return true;
  if (matchParts(pShortParts, cParts)) return true;

  return false;
}

function applyLineupSubstitutions(starters, subs, commentary) {
  const subEvents = [];
  for (const entry of commentary || []) {
    const text = String(entry.text || "").trim();
    if (/^Substitution,/i.test(text)) {
      const match = text.match(/^Substitution,\s*([^.]+)\.\s*(.+?)\s+replaces\s+(.+?)\.?$/i);
      if (match) {
        subEvents.push({
          incoming: match[2].trim().toLowerCase(),
          outgoing: match[3].trim().toLowerCase(),
        });
      }
    }
  }

  const matchedStarters = new Set();
  const matchedSubs = new Set();

  // 1. Pair using timeline commentary matches
  for (const event of subEvents) {
    const starterIdx = starters.findIndex(
      (p) => !matchedStarters.has(p) && namesMatch(p, event.outgoing)
    );
    const subIdx = subs.findIndex(
      (p) => !matchedSubs.has(p) && namesMatch(p, event.incoming)
    );

    if (starterIdx !== -1 && subIdx !== -1) {
      const starter = starters[starterIdx];
      const sub = subs[subIdx];

      matchedStarters.add(starter);
      matchedSubs.add(sub);

      // Perform swap of layout coordinate attributes
      sub.formationPlace = starter.formationPlace;
      starter.subbedOut = true;
      sub.subbedIn = true;

      starters[starterIdx] = sub;
      subs[subIdx] = starter;
    }
  }

  // 2. Fallback: pair remaining unmatched subbedOut starters with subbedIn subs
  const remainingOutIndices = starters
    .map((p, idx) => (p.subbedOut && !matchedStarters.has(p) ? idx : -1))
    .filter((idx) => idx !== -1);
  const remainingInIndices = subs
    .map((p, idx) => (p.subbedIn && !matchedSubs.has(p) ? idx : -1))
    .filter((idx) => idx !== -1);

  const pairCount = Math.min(remainingOutIndices.length, remainingInIndices.length);
  for (let i = 0; i < pairCount; i++) {
    const starterIdx = remainingOutIndices[i];
    const subIdx = remainingInIndices[i];

    const starter = starters[starterIdx];
    const sub = subs[subIdx];

    sub.formationPlace = starter.formationPlace;
    starter.subbedOut = true;
    sub.subbedIn = true;

    starters[starterIdx] = sub;
    subs[subIdx] = starter;
  }
}

function extractLineups(summaryData, sport = "soccer") {
  const rosters = summaryData?.rosters || [];
  if (!rosters.length) return [];

  return rosters
    .map((block, rosterIndex) => {
      const players = block.roster || [];
      let starters = players.filter((player) => player.starter);
      let subs = players.filter((player) => !player.starter && player.active !== false);

      if (!starters.length && players.length > 0) {
        starters = players;
        subs = [];
      }

      if (!starters.length) return null;

      const homeAway = inferLineupHomeAway(
        block,
        summaryData,
        rosterIndex,
        rosters.length,
      );
      const espnFormation =
        typeof block.formation === "string"
          ? block.formation
          : block.formation?.text || "";
      const normalizedStarters = starters.map(normalizeLineupPlayer);
      const normalizedSubs = subs.map(normalizeLineupPlayer);

      let resolved = { formation: espnFormation, layoutKey: "", rows: null };
      if (sport === "soccer") {
        resolved = resolveEffectiveFormation(
          normalizedStarters,
          espnFormation,
          homeAway,
        );
        applyLineupSubstitutions(normalizedStarters, normalizedSubs, summaryData?.commentary);
      }

      return {
        team: block.team?.displayName || block.team?.name || "Team",
        abbreviation: block.team?.abbreviation || "",
        color: getBrandColorForTeam(sport, block.team?.abbreviation || ""),
        homeAway,
        formation: resolved.formation || espnFormation,
        formationLayoutKey: resolved.layoutKey || "",
        formationRows: resolved.rows || null,
        starters: normalizedStarters,
        subs: normalizedSubs,
      };
    })
    .filter(Boolean);
}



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

function pickEspnAutoFocusGame(events = [], { intent = "", now = Date.now() } = {}) {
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

function normalizeEspnScoreValue(score) {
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

function normalizeEspnEvent(event, sport, leagueName = "") {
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

function normalizeEspnStandings(standingsData, sport) {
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

function renderEspnCard(model) {
  const cardModel =
    model.focusGame?.state === "live"
      ? {
          ...model,
          provider: model.provider || "espn",
          refreshable: true,
          refreshMinIntervalMs:
            model.refreshMinIntervalMs || ESPN_LIVE_REFRESH_MS,
        }
      : model;

  const tabsList = cardModel.tabs || [];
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
    { refreshable: cardModel.refreshable },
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

  const short = renderShort(cardModel);
  return `
    <div
      ${renderSlotRootAttrs(cardModel, short)}
    >
      ${short}
      ${renderToolbar(cardModel)}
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
      ${model.footer ? `<div class="sports-slot__footer" data-compact-more>${model.footer}</div>` : ""}
    </div>
  `;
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
const ROSTER_FOLDED = new Set(["rosterOut", "rosterPractice"]);
const ROSTER_SHORT_ROWS = 5;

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
      <div class="sports-slot__footer" data-compact-more>${model.footer}</div>
    </div>
  `;
}

async function handleEspnRosterQuery(parsed) {
  const { sport, league } = getEspnSportAndLeague(parsed);
  const standings = normalizeEspnStandings(await fetchEspnStandings(sport, league), parsed.sport);
  const teamId = findEspnTeamId(parsed, standings);
  if (!teamId) return "";

  const rosterData = await fetchEspnTeamRoster(sport, league, teamId);
  const groups = normalizeEspnRoster(rosterData, parsed.sport);
  if (!groups.length) return "";

  const row = standings.flatMap((table) => table.rows).find((item) => item.teamId === teamId);
  return renderRosterCard({
    sport: parsed.sport,
    query: parsed.query,
    provider: "espn",
    title: parsed.team.canonicalName,
    subtitle: [t("players"), rosterData.team?.seasonSummary].filter(Boolean).join(" • "),
    brand: { ...buildTeamBrand({ sport: parsed.sport, abbreviation: row.abbreviation }), logoUrl: row.logoUrl },
    groups,
    footer: renderProviderFooter(
      "ESPN",
      `https://www.espn.com/${sport === "soccer" ? "soccer/team/squad" : `${league}/team/roster`}/_/id/${encodeURIComponent(teamId)}`,
    ),
  });
}

async function handleEspnQuery(parsed, context) {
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
      return renderEmptyCard(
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

    return renderEspnCard({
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
      footer: renderProviderFooter("ESPN", `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}`),
    });
  }

  // 2. TEAM INTENT
  if (parsed.kind === "team" || parsed.kind === "worldCupTeam") {
    const allStandings = await standingsPromise;
    const teamId = findEspnTeamId(parsed, allStandings);

    if (!teamId) {
      if (standingsError) throw standingsError;
      return renderEmptyCard(parsed.sport, parsed.team.canonicalName, t("teamNotFound"));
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

    return renderEspnCard({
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
      footer: renderProviderFooter("ESPN", `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}`),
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

  return renderEspnCard({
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
    footer: renderProviderFooter("ESPN", `https://www.espn.com/${parsed.sport}/${league === "fifa.world" ? "world-cup" : league === "eng.1" ? "premier-league" : league}`),
  });
}

function remainingProviderRefreshMs() {
  const expiresAt = providerTrace.getStore()?.expiresAt;
  return Number.isFinite(expiresAt) ? Math.max(1000, expiresAt - Date.now()) : 0;
}

function executeSportsQuery(query, context) {
  return localeContext.run(contextLocale(context), () => providerTrace.run({ expiresAt: Infinity }, async () => {
    const result = await executeSportsQueryInLocale(query, context);
    return { ...result, retryAfterMs: remainingProviderRefreshMs() };
  }));
}

async function executeSportsQueryInLocale(query, context) {
  const parsed = parseQuery(query);
  const roster = useEspnApi ? parseRosterQuery(query) : null;
  if (roster) {
    try {
      const html = await handleEspnRosterQuery(roster);
      if (html) return { title: "", html };
    } catch (error) {
      if (!parsed) throw error;
    }
  }
  if (!parsed) return { html: "" };

  if (useEspnApi) {
    try {
      const html = await handleEspnQuery(parsed, context);
      if (html) {
        return {
          title: "",
          html,
        };
      }
    } catch (err) {
      if (debugMode) {
        console.warn("ESPN API request failed, trying fallback APIs:", err);
      }
      const hasFallback = parsed.sport === "soccer"
        ? Boolean(footballDataApiKey)
        : isBalldontlieSport(parsed.sport) && Boolean(balldontlieApiKey);
      if (!hasFallback) throw err;
    }
  }

  if (parsed.sport === "soccer") {
    return {
      title: "",
      html: await handleSoccerQuery(parsed, context),
    };
  }

  if (isBalldontlieSport(parsed.sport)) {
    return {
      title: "",
      html: await handleBalldontlieTeamOrLeagueQuery(parsed, parsed.sport, context),
    };
  }

  return { html: "" };
}


function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function handleRefreshRoute(request) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("query") ?? "").trim();
  if (!query) {
    return jsonResponse({ error: "Missing query" }, 400);
  }

  const focusEventId = String(url.searchParams.get("eventId") ?? "").trim();
  const defaultEventId = String(url.searchParams.get("defaultEventId") ?? "").trim();
  const refreshContext = {
    ...(request.context || {}),
    locale: normalizeRequestLocale(url.searchParams.get("lang") || request.context?.locale || request.context?.lang || "en"),
    sportsFocusEventId: focusEventId || undefined,
    sportsDefaultEventId: defaultEventId || undefined,
  };

  const parsed = parseQuery(query);
  const minIntervalMs =
    useEspnApi || (parsed && isBalldontlieSport(parsed.sport))
      ? useEspnApi
        ? ESPN_LIVE_REFRESH_MS
        : BALLDONTLIE_FREE_REFRESH_MS
      : 0;
  try {
    const result = await executeSportsQuery(query, refreshContext);
    const html = result.html || "";
    const fetchedAt = Date.now();
    return jsonResponse({
      html,
      cached: false,
      retryAfterMs: result.retryAfterMs ? Math.min(minIntervalMs || Infinity, result.retryAfterMs) : minIntervalMs,
      fetchedAt,
    });
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof Error ? error.message : "Unknown provider error",
      },
      500,
    );
  }
}

function normalizeImageContentType(value) {
  const type = String(value ?? "").split(";")[0].trim().toLowerCase();
  return /^image\/[a-z0-9.+-]+$/.test(type) ? type : "";
}

function notFoundResponse() {
  return new Response("Not found", {
    status: 404,
    headers: { "X-Content-Type-Options": "nosniff" },
  });
}

function imageResponse(bytes, contentType) {
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  };
  if (contentType === "image/svg+xml") {
    // SVG can carry script; render it inert if it is ever opened directly.
    headers["Content-Security-Policy"] =
      "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }
  return new Response(bytes.slice(), { status: 200, headers });
}

async function proxyRemoteImage(remoteUrl, accept) {
  // The cache key is the exact allowlisted URL that is fetched, so a request
  // can never store bytes under a key another team or crest reads.
  const cacheKey = `image:${remoteUrl}`;
  const cached = decodeLogoCacheEntry(await cacheGet(logoCache, cacheKey));
  const cachedType = normalizeImageContentType(cached?.contentType);
  if (cached && cachedType) {
    return imageResponse(cached.bytes, cachedType);
  }

  try {
    const response = await fetchWithTimeout(remoteUrl, {
      headers: { Accept: accept },
      redirect: "manual",
    });
    if (!response.ok) return notFoundResponse();

    const contentType = normalizeImageContentType(
      response.headers.get("content-type"),
    );
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (!contentType || declaredLength > MAX_REMOTE_IMAGE_BYTES) {
      return notFoundResponse();
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_REMOTE_IMAGE_BYTES) {
      return notFoundResponse();
    }
    await cacheSet(
      logoCache,
      cacheKey,
      encodeLogoCacheEntry(bytes, contentType),
      LOGO_CACHE_TTL_MS,
    );

    return imageResponse(bytes, contentType);
  } catch {
    return notFoundResponse();
  }
}

async function handleLogoRoute(request) {
  const url = new URL(request.url);
  const sport = String(url.searchParams.get("sport") ?? "")
    .trim()
    .toLowerCase();
  const abbreviation = String(url.searchParams.get("abbr") ?? "")
    .trim()
    .toUpperCase();
  const crest = String(url.searchParams.get("crest") ?? "").trim();
  const jerseySrc = String(url.searchParams.get("src") ?? "").trim();

  if (sport === "jersey") {
    const remoteUrl = toAllowedImageUrl(jerseySrc, JERSEY_REMOTE_HOST_PATTERN);
    if (!remoteUrl) return notFoundResponse();
    return proxyRemoteImage(
      remoteUrl,
      "image/avif,image/webp,image/apng,image/*;q=0.8",
    );
  }

  if (
    !["nba", "nfl", "mlb", "hockey", "soccer"].includes(sport) ||
    (!abbreviation && !crest)
  ) {
    return notFoundResponse();
  }

  const remoteUrl = toAllowedImageUrl(
    sport === "soccer"
      ? resolveSoccerLogoRemoteUrl(abbreviation, crest)
      : getRemoteLogoUrlForTeam(sport, abbreviation),
  );
  if (!remoteUrl) return notFoundResponse();

  return proxyRemoteImage(
    remoteUrl,
    "image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.8",
  );
}

export const routes = [
  {
    path: "logo",
    method: "get",
    handler: handleLogoRoute,
  },
  {
    path: "refresh",
    method: "get",
    handler: handleRefreshRoute,
  },
];

// Nobody asks for a score in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const slot = {
  id: "sports-results",
  name: PLUGIN_NAME,
  description: PLUGIN_DESCRIPTION,
  isClientExposed: true,
  position: "full-width-above-results",
  settingsSchema: sharedSettingsSchema,
  init: initRuntime,
  configure: configureSharedSettings,
  trigger(query) {
    if (String(query || "").length > MAX_QUERY_LENGTH) return false;
    // Slot-only plugin: natural-language triggering IS the plugin
    // (there's no bang-command capability). A user-facing "Natural
    // language" toggle would only ever mean "disable the plugin
    // entirely", which duplicates the plugin-enable toggle degoog
    // already ships — so no toggle is declared in settingsSchema and
    // no gating runs here.
    return Boolean(readQuery(query));
  },
  async execute(query, context) {
    return localeContext.run(contextLocale(context), async () => {
    try {
      const asked = readQuery(query);
      return asked ? await executeSportsQuery(asked.search, context) : { html: "" };
    } catch (error) {
      // A failed provider is not something a searcher can act on, so the
      // slot stays out of the way unless debug mode asks for the reason.
      if (!debugMode) return { title: "", html: "" };
      const message =
        error instanceof Error ? error.message : "Unknown provider error";
      return { title: "", html: renderProviderErrorNotice(message) };
    }
    });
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
