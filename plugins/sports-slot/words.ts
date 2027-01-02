import { AsyncLocalStorage } from "node:async_hooks";

// The card's words in the language of the search.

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

let localeBanks = { en: FALLBACK_STRINGS };
const localeContext = new AsyncLocalStorage();

export const currentLocale = () => localeContext.getStore() || "en";

export function normalizeRequestLocale(value = "en") {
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

const LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];

export async function loadWords(ctx) {
  const loaded = await Promise.all(
    LANGUAGES.map(async (lang) => {
      try {
        const parsed = JSON.parse(await ctx.readFile(`locales/${lang}.json`));
        return [lang, parsed?.["plugin-sports-slot"] || {}];
      } catch {
        return [lang, {}];
      }
    }),
  );
  localeBanks = Object.fromEntries(loaded);
  localeBanks.en = { ...FALLBACK_STRINGS, ...(localeBanks.en || {}) };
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

export function phrase(key, values) { return t(key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match); }

export function ui(value) {
  if (value === "Scheduled") return t("scheduled");
  const round = /^Round (\d+) of (\d+)$/.exec(value);
  if (round) return phrase("roundOf", { round: round[1], total: round[2] });
  return UI_LABEL_KEYS[value] ? t(UI_LABEL_KEYS[value]) : value;
}

export function t(key) {
  const resolved = lookupLocaleString(key);
  if (resolved) return resolved;
  return FALLBACK_STRINGS[key] || UI_LABEL_FALLBACKS[key] || key;
}

export const inLanguage = (context, work) => localeContext.run(contextLocale(context), work);
