import { pickSearch, readSearchPhrases } from "./search-phrases.ts";
import { readTypedTimes } from "./typed-times.ts";

// What both versions of the card share: reading the search.

// Nobody asks for a timer in this many characters, and matching a page of pasted text
// is slow.
const MAX_QUERY_LENGTH = 400;

const DEFAULT_TIMER_SECONDS = 5 * 60;
const MAX_DURATION_SECONDS = 24 * 60 * 60;

let inOtherLanguages = () => [];
let typedTimes = () => [];

const COMMAND_PREFIX_RX = /^!(?<command>timer|stopwatch|countdown|minuteur|compte\s+à\s+rebours|temporizador|chronomètre|cronómetro)\b\s*/i;
const TIMER_KEYWORD_RX = /\b(?:timer|countdown|count\s+down|minuteur|compte\s+à\s+rebours|temporizador)\b/i;
const SIMPLE_STOPWATCH_RX =
  /^(?:please\s+|por\s+favor\s+|s'il\s+vous\s+plaît\s+|s'il\s+te\s+plaît\s+)?(?:(?:start|run|open|show|iniciar|lancer|ouvrir|afficher)\s+)?(?:a\s+|un\s+|une\s+)?(?:stop\s*watch|chronomètre|cronómetro)(?:\s+(?:please|por\s+favor|s'il\s+vous\s+plaît|s'il\s+te\s+plaît))?[.!?]*$/i;
const SIMPLE_TIMER_RX =
  /^(?:please\s+|por\s+favor\s+|s'il\s+vous\s+plaît\s+|s'il\s+te\s+plaît\s+)?(?:(?:start|set|run|open|show|iniciar|lancer|ouvrir|configurer|régler|regler|establecer)\s+)?(?:a\s+|un\s+|une\s+)?(?:timer|countdown|count\s+down|minuteur|compte\s+à\s+rebours|temporizador)(?:\s+(?:please|por\s+favor|s'il\s+vous\s+plaît|s'il\s+te\s+plaît))?[.!?]*$/i;

const UNIT_SECONDS = {
  h: 3600,
  hr: 3600,
  hrs: 3600,
  hour: 3600,
  hours: 3600,
  hora: 3600,
  horas: 3600,
  heure: 3600,
  heures: 3600,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  minuto: 60,
  minutos: 60,
  s: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  seg: 1,
  segundo: 1,
  segundos: 1,
  seconde: 1,
  secondes: 1,
};

const UNIT_TOKEN_RX =
  /(\d+(?:\.\d+)?)\s*(hours?|horas?|heures?|hrs?|hr|h|minutes?|minutos?|mins?|min|m|seconds?|segundos?|secondes?|secs?|seg|sec|s)\b/gi;
const CLOCK_RX = /\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/;
const BARE_NUMBER_RX = /\b(\d{1,4})\b/;
// A unitless number counts as minutes only in a bare "timer 5", "5 timer" or
// "countdown 10"; "555 timer pinout" and "the final countdown 1986" are not timers.
// Nor are the bare names of the 555 chip and a film: "555 timer", "countdown 2019".
const BARE_TIMER_RX =
  /^(?:(?:start|set|run|iniciar|lancer|régler|regler|establecer)\s+)?(?:(?:a|un|une)\s+)?(?:timer|countdown|count\s+down|minuteur|compte\s+à\s+rebours|temporizador)\s+(?:(?:for|de|pour)\s+)?(?!(?:19|20)\d\d\b)\d{1,4}[.!?]*$|^(?!55[56]\s)\d{1,4}\s+(?:timer|countdown|minuteur|temporizador)[.!?]*$/i;

// The number right behind the last unit counts the next smaller one: "1 hour 30", "5 min 30".
const REST_RX = /^\s*(?:(?:and|y|e|et)\s+)?([0-5]?\d)(?![\d.,:/])/;

function clampDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(Math.round(seconds), MAX_DURATION_SECONDS);
}

function normalizeQuery(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ");
}

function stripCommandPrefix(value) {
  return normalizeQuery(value).replace(COMMAND_PREFIX_RX, "");
}

function parseDuration(value, options = {}) {
  // "1,5 horas" is one and a half, not five.
  const q = normalizeQuery(value).toLowerCase().replace(/(\d),(?=\d{1,2}(?!\d))/g, "$1.");
  if (!q) return null;

  const clock = CLOCK_RX.exec(q);
  if (clock) {
    const hours = clock[1] ? Number(clock[1]) : 0;
    const minutes = Number(clock[2]);
    const seconds = Number(clock[3]);
    return clampDuration(hours * 3600 + minutes * 60 + seconds);
  }

  let total = 0;
  let matched = false;
  let lastUnit = 0;
  let rest = "";
  for (const match of q.matchAll(UNIT_TOKEN_RX)) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(amount) || !UNIT_SECONDS[unit]) continue;
    total += amount * UNIT_SECONDS[unit];
    matched = true;
    lastUnit = Number.isInteger(amount) ? UNIT_SECONDS[unit] : 0;
    rest = q.slice(match.index + match[0].length);
  }
  const uncounted = lastUnit >= 60 && REST_RX.exec(rest);
  if (uncounted) total += Number(uncounted[1]) * (lastUnit / 60);
  if (matched) return clampDuration(total);

  if (options.allowBareNumber) {
    const bare = BARE_NUMBER_RX.exec(q);
    if (bare) return clampDuration(Number(bare[1]) * 60);
  }

  return null;
}

// Words that can surround a duration in a timer request. Anything else makes it
// a search about timers ("javascript timer 5 seconds").
const TIMER_FILLER_WORDS = new Set([
  "a", "an", "and", "the", "my", "me", "for", "of", "on", "to", "with", "please", "set", "start",
  "run", "create", "make", "begin", "new", "online", "google", "long", "hey",
  "de", "y", "e", "et", "un", "una", "une", "para", "pour", "por", "iniciar", "poner", "establecer",
  "lancer", "régler", "regler", "mettre",
]);

function isTimerSentence(value) {
  const rest = normalizeQuery(value)
    .toLowerCase()
    .replace(CLOCK_RX, " ")
    .replace(UNIT_TOKEN_RX, " ")
    .replace(TIMER_KEYWORD_RX, " ");
  return (rest.match(/\p{L}+/gu) || []).every((word) => TIMER_FILLER_WORDS.has(word));
}

// Named kinds of timer that are the same tool: a pomodoro runs 25 minutes.
function plainTimerName(value) {
  return value
    .replace(/^(?:(?:online|google|free|digital)\s+)?(?:egg|kitchen|countdown|cooking|study)\s+timer(?:\s+online)?$/i, "timer")
    .replace(/^(?:online|google|free|digital)\s+(timer|stop\s*watch)$/i, "$1")
    .replace(/^(timer|stop\s*watch)\s+online$/i, "$1")
    .replace(/^set\s+(?:an?\s+)?alarm\s+for\s+(?=\d+\s*(?:h|m|s))/i, "set a timer for ")
    .replace(/^(?:online\s+)?pomodoro\s+timer(?:\s+online)?$/i, "25 minute timer");
}

function parseRequest(input) {
  // "1h30" and "5min30" are typed as one word.
  const original = plainTimerName(normalizeQuery(input)).replace(/(\d)(h|min)(?=\d)/gi, "$1$2 ");
  if (!original || original.length > 160) return null;

  const commandMatch = COMMAND_PREFIX_RX.exec(original);
  const command = commandMatch?.groups?.command?.toLowerCase() || "";
  const q = stripCommandPrefix(original);
  const haystack = q || original.replace(COMMAND_PREFIX_RX, command);

  if (
    command === "stopwatch" ||
    command === "chronomètre" ||
    command === "cronómetro" ||
    (!command && SIMPLE_STOPWATCH_RX.test(original))
  ) {
    return {
      mode: "stopwatch",
      durationSeconds: DEFAULT_TIMER_SECONDS,
      autostart: /\b(?:start|run|lancer|iniciar)\b/i.test(original),
    };
  }

  const isTimerCommand =
    command === "timer" ||
    command === "countdown" ||
    command === "minuteur" ||
    command === "compte à rebours" ||
    command === "temporizador";
  const hasTimerKeyword = TIMER_KEYWORD_RX.test(original);
  const timerDuration = parseDuration(haystack, {
    allowBareNumber: isTimerCommand || BARE_TIMER_RX.test(original),
  });

  if (
    isTimerCommand ||
    SIMPLE_TIMER_RX.test(original) ||
    (hasTimerKeyword && timerDuration !== null && isTimerSentence(original))
  ) {
    return {
      mode: "timer",
      durationSeconds: timerDuration || DEFAULT_TIMER_SECONDS,
      autostart:
        timerDuration !== null ||
        /\b(?:start|run|countdown|count\s+down|lancer|iniciar|minuteur|compte\s+à\s+rebours|temporizador)\b/i.test(
          original,
        ),
    };
  }

  return null;
}

// Words that English spells the same: "workout timer 10 min" is an English search, which the parser above has turned down.
const ALSO_ENGLISH_RX = new RegExp(`^(?:ch?rono|(?:(?:\\d+|${[
  "timers?|countdown|alarm|start|in|an?|the|me|do|as|hours?|minutes?|mins?|seconds?|secs?|online|google|app|pro|ai|os",
  "workout|training|fitness|gym|sport|yoga|pilates|plank|hiit|tabata|sprint|jogging|running|bike|stretching|meditation|sauna",
  "pasta|pizza|steak|pan|pour|four|cuisine|pause|course|lecture|presentation|revision|concentration|active|programmer|define",
].join("|")})(?:\\s+|$))+)$`, "i");

// An alarm "auf 7:30" or "7 h" is a time of day, one "in 20 Minuten" or "20 Minuten" a timer.
const isTimeOfDay = (search, { seconds, isClock }) => search.startsWith("alarm") && (isClock || seconds >= 3600);

// "eieruhr 7 minuten" is answered as "timer 420 seconds".
export function readRequest(query) {
  if (String(query || "").length > MAX_QUERY_LENGTH) return null;
  const readings = (typed) => {
    if (ALSO_ENGLISH_RX.test(typed.trim())) return [];
    const times = typedTimes(typed);
    // The Ukrainian "засікти час" has the Russian word for an hour in it, so words come before a time without digits.
    const untimed = times.length && /\d/.test(typed) ? [] : inOtherLanguages(typed).filter(({ search }) => !search.includes("TIME"));
    if (untimed.length) return untimed;
    return times.flatMap((time) => inOtherLanguages(time.text)
      .filter(({ lang, search }) => time.langs.includes(lang) && search.includes("TIME") && !isTimeOfDay(search, time))
      .map((reading) => ({ ...reading, search: `timer ${time.seconds} seconds` })));
  };
  return parseRequest(pickSearch(query, readings, parseRequest)?.search);
}

export async function loadPhrases(ctx) {
  [inOtherLanguages, typedTimes] = await Promise.all([readSearchPhrases(ctx), readTypedTimes(ctx)]);
}
