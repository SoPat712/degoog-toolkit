import { aliasText, normalizeText } from "./names.ts";
import { pickSearch, readSearchPhrases } from "./search-phrases.ts";
import { preferredSoccerCompetitions, useEspnApi } from "./settings.ts";
import { NEEDS_SOCCER_WORD } from "./soccer-clubs.ts";
import {
  DISTINCTIVE_SHORT_ALIASES,
  DISTINCTIVE_TEAM_NAMES,
  getWorldCupCompetition,
  isClub,
  isWorldCupEntity,
  KNOWN_ENTITIES,
  meansOnlyTheTeam,
  needsMoreWords,
  SOCCER_COMPETITIONS,
  teamWords,
} from "./teams.ts";
import { getWorldCupGroup, isWorldCupQuery, resolveWorldCupGroupFromQuery, WORLD_CUP_2026 } from "./world-cup-2026.ts";

// What a search asks about: which team, league or match, and what about it.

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

// Leagues that share a name with a covered one and that the card has no tables for.
const OTHER_LEAGUE_PATTERN = new RegExp([
  "(?:3|dritte|frauen|womens?|handball|basketball|eishockey|austrian) bundesliga",
  "(?:indian|scottish|ukrainian|egyptian|saudi|welsh|bangladesh|caribbean|lanka|womens?|darts) premier league",
  "premier league (?:2|darts|cricket)", "(?:la ?liga|ligue) ?2", "serie [bcd]",
  "(?:womens?|handball|asian|african|afc|caf) champions league",
].map((names) => `\\b${names}\\b`).join("|"));

const SCORE_WORD_PATTERN = /\b(?:scores?|fixtures?|standings?|(?:next|last) (?:game|match)|who won)\b|\bdid\b.+\b(?:win|lose)\b/;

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

let inOtherLanguages = () => [];

export async function loadPhrases(ctx) {
  inOtherLanguages = await readSearchPhrases(ctx, { words: teamWords });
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

// Teams that go by a part of a longer name ("golden state"). Clubs list the short names they really have.
const TEAMS_BY_PART = KNOWN_ENTITIES.filter((entity) => !isClub(entity));

export function resolveEntity(queryText, preferredSport) {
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

export function parseQuery(rawQuery) {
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
export function parseRosterQuery(rawQuery, now = new Date()) {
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
export function readQuery(query) {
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

// Nobody asks for a score in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

export const asksForSports = (query) => String(query || "").length <= MAX_QUERY_LENGTH && Boolean(readQuery(query));
