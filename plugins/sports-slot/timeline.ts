import { aliasText, normalizeSoccerName, normalizeText } from "./names.ts";
import { resolveEntity } from "./searches.ts";
import { phrase, t } from "./words.ts";

// What happened in a match, read from ESPN's events and its commentary.

export function timelineEventTone(event) {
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

export function timelineEventIcon(event) {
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

export function parseCommentaryAthleteTeam(text = "") {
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

export function parseCommentaryEventTeam(text = "") {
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

export function resolveTimelineTeamSide(eventTeam = "", focusGame = null, event = null) {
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

export function getTimelineTeamColor(side, focusGame) {
  if (!focusGame) return "var(--primary)";
  if (side === "away") {
    return focusGame.awayBrand?.color || "var(--sports-away-color, var(--primary))";
  }
  if (side === "home") {
    return focusGame.homeBrand?.color || "var(--sports-home-color, var(--primary))";
  }
  return "var(--primary)";
}

export function parseShootoutScoreText(text = "", focusGame = null) {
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

export function extractPenaltyShootout(summaryData, focusGame) {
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

export function annotateTimelineScores(timeline, focusGame) {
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

export function getTimelineEventKey(event) {
  if (event.id) return String(event.id);
  const athlete = normalizeText(event.athlete || "");
  const text = normalizeText(event.text || event.type || "");
  return `${event.minute || ""}|${text}|${athlete}`;
}

export function extractSoccerGoals(summaryData, awayTeamId, homeTeamId) {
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

export function extractMatchTimeline(summaryData, sport = "soccer") {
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

export function parseSoccerCommentaryTimeline(commentary, keyEvents) {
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
