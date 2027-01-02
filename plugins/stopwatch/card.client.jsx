/** @jsxImportSource degoog */
import { makeAlarm } from "./alarm.client.js";
import { formatTime, parseTime } from "./duration.client.js";

const TONE_KEY = "degoog-stopwatch-alarm-tone";
// Animation frames stand still in a tab nobody looks at. The alarm still has to go off there.
const LOOK_EVERY_MS = 250;
const ROUND = 2 * Math.PI * 54;

function storedTone() {
  try {
    return localStorage.getItem(TONE_KEY);
  } catch {
    return null;
  }
}

function keepTone(tone) {
  try {
    localStorage.setItem(TONE_KEY, tone);
  } catch {
    // The tone is right until the page is loaded again.
  }
}

const Icon = ({ size, width = 2, children }) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const Tab = ({ mode, isChosen, label, children }) => (
  <button class="timer-tab" type="button" data-timer-mode={mode} role="tab" aria-selected={String(isChosen)}>
    <Icon size="14">
      <circle cx="12" cy="13" r="8" />
      <path d="M9 2h6" />
      {children}
    </Icon>
    <span>{label}</span>
  </button>
);

const Action = ({ action, label, isPressed, ...props }) => (
  <button type="button" data-timer-action={action} aria-label={label} aria-pressed={isPressed?.toString()} {...props} />
);

const startsAs = ({ mode, seconds, tone }) => ({
  mode, tone, durationMs: seconds * 1000, ms: mode === "timer" ? seconds * 1000 : 0,
  isRunning: false, isRinging: false, isEditing: false, isSoundOn: true,
});

export default function Timer(props, { state, t }) {
  const say = (key) => t(`plugin-stopwatch.${key}`);
  const { tones, cycleSeconds } = props;
  const { mode, tone, durationMs, ms, isRunning, isRinging, isEditing, isSoundOn } = { ...startsAs(props), ...state };
  const isTimer = mode === "timer";
  const isActive = isRunning || isRinging;
  const filled = isTimer ? ms / durationMs : (ms / 1000 / cycleSeconds) % 1;
  const time = formatTime(ms);
  const sound = say(isSoundOn ? "soundOn" : "soundOff");
  const play = say(isActive ? "pause" : "start");

  function finishEditing(typed) {
    // Taking the field away makes it lose the focus, which ends up here again.
    if (!state.isEditing) return;
    state.isEditing = false;
    const typedMs = parseTime(typed);
    if (typedMs) Object.assign(state, { durationMs: typedMs, ms: typedMs });
  }

  function pressInField(event) {
    if (!["Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    const circle = event.target.parentElement;
    finishEditing(event.key === "Enter" ? event.target.value : "");
    queueMicrotask(() => circle.querySelector(".timer-display").focus());
  }

  function pressOnTime(event) {
    if (!["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    event.target.click();
  }

  function pickTone({ target }) {
    state.tone = target.value;
    keepTone(target.value);
  }

  return (
    <div class="timer-widget" data-compact="answer" data-mode={mode} data-alarming={String(isRinging)}>
      <div class="timer-header">
        <div class="timer-tabs" role="tablist" aria-label={say("timerMode")}>
          <Tab mode="timer" isChosen={isTimer} label={say("timer")}><path d="M12 9v4l3 2" /></Tab>
          <Tab mode="stopwatch" isChosen={!isTimer} label={say("stopwatch")}><path d="M12 13V8" /><path d="M15 5l2-2" /></Tab>
        </div>
        <Action class="timer-icon-btn" action="toggle-sound" label={sound} title={sound} isPressed={isSoundOn}>
          <Icon size="17" width="1.8">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d={isSoundOn ? "M15.5 8.5a5 5 0 0 1 0 7" : "M22 9l-6 6"} />
            <path d={isSoundOn ? "M19 5a10 10 0 0 1 0 14" : "M16 9l6 6"} />
          </Icon>
        </Action>
      </div>

      <div class="timer-body">
        {/* A "timer" is read when somebody asks for it, and not at every change. */}
        <div class="timer-circle" role="timer">
          <svg class="timer-svg" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="timer-track" cx="60" cy="60" r="54" fill="none" stroke-width="5" />
            <circle
              class="timer-progress" cx="60" cy="60" r="54" fill="none" stroke-width="5" stroke-linecap="round"
              style={`stroke-dashoffset: ${(ROUND * (1 - filled)).toFixed(3)}`} />
          </svg>
          {isEditing ? (
            // Not the number pad: an iPhone's has no colon, and "1:30" and "90s" both work here.
            <input
              class="timer-display-input" type="text" inputmode="text" autocomplete="off" autocapitalize="none" value={time.replace(/\.\d+$/, "")}
              aria-label={say("timerDuration")} onBlur={({ target }) => finishEditing(target.value)} onKeyDown={pressInField} />
          ) : (
            <span
              class="timer-display" data-timer-action="edit" style={`--timer-chars: ${time.length}`}
              title={say(isTimer ? "editTimerDuration" : "stopwatch")}
              {...(isTimer && !isActive && { role: "button", tabindex: "0", onKeyDown: pressOnTime })}>
              {time}
            </span>
          )}
        </div>
      </div>

      <div class="timer-actions">
        <Action class="timer-action-btn" action="toggle-play" label={play} title={play} isPressed={isActive}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {isActive ? (
              <>
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </>
            ) : <polygon points="7 5 19 12 7 19 7 5" />}
          </svg>
        </Action>
        <Action class="timer-action-btn" action="reset" label={say("reset")}>
          <Icon size="21">
            <path d="M3 12a9 9 0 1 0 3-6.7" />
            <path d="M3 4v6h6" />
          </Icon>
        </Action>
      </div>

      {tones.length > 0 && (
        <div class="timer-tone-bar">
          <label class="timer-tone-label" for="timer-alarm-tone-select">{say("alarmTone")}</label>
          <select id="timer-alarm-tone-select" class="timer-tone-select" aria-label={say("alarmTone")} value={tone} onChange={pickTone}>
            {tones.map(({ id, label }) => <option value={id}>{label}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

export function mount(props, { el, state, signal }) {
  const { tones, cycleSeconds, isStarting } = props;
  const alarm = makeAlarm(() => tones.find(({ id }) => id === state.tone)?.url);
  // Counted from a moment on the clock, because timers come late.
  let countsFrom = 0;
  let frame = null;
  let timer = null;

  const rounds = (ms) => Math.floor(ms / 1000 / cycleSeconds);

  function look() {
    if (state.mode === "stopwatch") {
      const ms = Math.max(0, Date.now() - countsFrom);
      if (rounds(ms) > rounds(state.ms)) alarm.tick();
      state.ms = ms;
      return;
    }
    state.ms = Math.max(0, countsFrom - Date.now());
    if (state.ms) return;
    stopCounting();
    state.isRinging = true;
    alarm.start();
  }

  function keepLooking() {
    look();
    if (state.isRunning) frame = requestAnimationFrame(keepLooking);
  }

  function stopCounting() {
    state.isRunning = false;
    cancelAnimationFrame(frame);
    clearInterval(timer);
  }

  function stopAlarm() {
    state.isRinging = false;
    alarm.stop();
  }

  function start() {
    if (state.mode === "timer" && !state.ms) state.ms = state.durationMs;
    countsFrom = state.mode === "timer" ? Date.now() + state.ms : Date.now() - state.ms;
    state.isRunning = true;
    timer = setInterval(look, LOOK_EVERY_MS);
    keepLooking();
  }

  function pause() {
    look();
    if (state.isRunning) stopCounting();
  }

  function startOver(mode = state.mode) {
    if (state.isRunning) stopCounting();
    stopAlarm();
    state.mode = mode;
    state.ms = mode === "timer" ? state.durationMs : 0;
  }

  function edit() {
    if (state.mode !== "timer" || state.isRunning || state.isRinging) return;
    state.isEditing = true;
    queueMicrotask(() => {
      const field = el.querySelector(".timer-display-input");
      field.selectionStart = field.value.length; // The end shows when the time is longer than the field.
      field.focus();
      field.select();
    });
  }

  const actions = {
    edit,
    reset: () => startOver(),
    "toggle-play"() {
      if (state.isRinging) stopAlarm();
      else if (state.isRunning) pause();
      else start();
    },
    "toggle-sound"() {
      alarm.toggle();
      state.isSoundOn = alarm.isOn();
    },
  };

  el.addEventListener("click", ({ target }) => {
    const { timerAction, timerMode } = target.closest("[data-timer-action], [data-timer-mode]")?.dataset ?? {};
    if (timerMode && timerMode !== state.mode) startOver(timerMode);
    actions[timerAction]?.();
  });
  for (const tap of ["click", "touchend"]) {
    document.addEventListener(tap, () => state.isRunning && state.mode === "timer" && alarm.unlock(), { signal, passive: true });
  }

  Object.assign(state, startsAs(props), { isSoundOn: alarm.isOn() });
  const stored = storedTone();
  if (tones.some(({ id }) => id === stored)) state.tone = stored;
  if (isStarting) start();

  return () => {
    stopCounting();
    alarm.close();
  };
}
