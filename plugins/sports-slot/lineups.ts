import { getBrandColorForTeam, getJerseyImageUrl } from "./logos.ts";

// Who plays, and where on the pitch.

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

export function getFormationRowY(rowIndex = 0, rowCount = 1, homeAway = "home") {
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

export function assignPlayersToFormationRows(starters = [], formation = "") {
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

export function resolveEffectiveFormation(starters = [], espnFormation = "", homeAway = "") {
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

export function getFormationRows(formation = "", starters = null) {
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

export function layoutPitchPlayers(arg1, arg2, arg3, arg4) {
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

export function namesMatch(player, commentName) {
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

export function applyLineupSubstitutions(starters, subs, commentary) {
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

export function extractLineups(summaryData, sport = "soccer") {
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
