import { aliasText } from "./names.ts";
import { NEEDS_SCORE_WORD, NEEDS_SOCCER_WORD, SOCCER_LEAGUE_CLUBS } from "./soccer-clubs.ts";
import { t } from "./words.ts";
import { WORLD_CUP_2026, WORLD_CUP_TEAM_ENTITIES } from "./world-cup-2026.ts";

// Every team and league the card knows, with the names people use for them.

// Team nicknames that mean the team when searched on their own. Full names
// ("los angeles lakers", "real madrid") do too; every other nickname is also an
// animal, a place or an ordinary word and needs a sports word next to it.
export const DISTINCTIVE_TEAM_NAMES = new Set([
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

export const DISTINCTIVE_SHORT_ALIASES = new Set(["psg", "bvb", "lfc", "usa"]);

export const SOCCER_COMPETITIONS = [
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

export const KNOWN_ENTITIES = [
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

export const needsMoreWords = (alias) => NEEDS_SCORE_WORD.has(alias) || NEEDS_SOCCER_WORD.has(alias);

export const meansOnlyTheTeam = (alias) =>
  DISTINCTIVE_TEAM_NAMES.has(alias) || (alias.includes(" ") && !AMBIGUOUS_TEAM_NAMES.has(alias) && !needsMoreWords(alias));

// Word lists for the phrase files:
// - "club": the soccer clubs, and every other team's full name, for wording that can only be about a match
// - "nick": the nicknames that are also ordinary words ("Magic", "Jazz"), which need a score or a day next to them
// - "sure": the names that mean nothing but the team, for words like "Spielplan" or "calendario"
// - "nation": the countries.
// Two- and three-letter codes are left out: "den", "bar" and "col" are words in these languages. So are the names
// that need more words beside them; a file lists the ones that are clear enough in its language.
export function teamWords(lang) {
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

export function getSportDisplayName(sport) {
  if (sport === "nba") return "NBA";
  if (sport === "nfl") return "NFL";
  if (sport === "mlb") return "MLB";
  if (sport === "hockey") return "NHL";
  if (sport === "soccer") return t("soccerSport");
  return "Sports";
}

export function isBalldontlieSport(sport) {
  return sport === "nba" || sport === "nfl" || sport === "mlb";
}

export const isClub = (entity) => entity?.sport === "soccer" && !isWorldCupEntity(entity);

export function getWorldCupCompetition() {
  return SOCCER_COMPETITIONS.find((item) => item.code === WORLD_CUP_2026.code);
}

export function isWorldCupEntity(entity) {
  return entity?.sport === "soccer" && entity?.competitionCode === WORLD_CUP_2026.code;
}
