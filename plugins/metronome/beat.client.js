// The metronome itself: tempo, sound and the lights that follow it.

const MIN_BPM = 40;
const MAX_BPM = 240;
// The sound is planned a little ahead on the audio clock, because timers come late.
const LOOK_EVERY_MS = 25;
const PLAN_AHEAD_S = 0.1;
const TAPS_FORGOTTEN_AFTER_MS = 2000;
const MOST_TAPS = 5;

const TEMPO_NAMES = [[60, "Largo"], [76, "Adagio"], [108, "Andante"], [120, "Moderato"], [156, "Allegro"], [176, "Vivace"], [Infinity, "Presto"]];
export const tempoName = (bpm) => TEMPO_NAMES.find(([below]) => bpm < below)[1];

/** Brings the card to life. Returns what stops it again. */
export function keepBeat(card, startBpm, say) {
  const find = (selector) => card.querySelector(selector);
  const playButton = find("[data-metro-play-btn]");
  const slider = find("[data-metro-slider]");
  const dots = [...card.querySelectorAll(".metro-dot")];

  let bpm = startBpm;
  let beatsPerBar = 4;
  let beat = 0;
  let isPlaying = false;
  let audio = null;
  let nextNoteAt = 0;
  let lookTimer = null;
  let taps = [];

  function setBpm(wanted) {
    bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(wanted)));
    find("[data-metro-bpm-val]").textContent = bpm;
    find("[data-metro-tempo-text]").textContent = tempoName(bpm);
    slider.value = bpm;
  }

  function setBeatsPerBar(count) {
    beatsPerBar = count;
    beat = 0;
    dots.forEach((dot, at) => dot.classList.toggle("metro-hidden", at >= count));
    lightsOut();
  }

  const lightsOut = () => dots.forEach((dot) => dot.classList.remove("is-lit", "is-first"));

  function light(number) {
    playButton.classList.remove("pulse");
    void playButton.offsetWidth; // the animation only starts again after a new layout
    playButton.classList.add("pulse");
    lightsOut();
    dots[number].classList.add("is-lit");
    dots[number].classList.toggle("is-first", number === 0);
  }

  function showPlaying() {
    find(".metro-play-icon").classList.toggle("metro-hidden", isPlaying);
    find(".metro-pause-icon").classList.toggle("metro-hidden", !isPlaying);
    playButton.setAttribute("aria-pressed", String(isPlaying));
    playButton.setAttribute("aria-label", say(isPlaying ? "pause" : "play"));
  }

  const newAudio = () => new (window.AudioContext || window.webkitAudioContext)();

  function wakeAudio() {
    try {
      audio ??= newAudio();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      return true;
    } catch {
      playButton.disabled = true;
      playButton.setAttribute("aria-label", say("audioUnavailable"));
      return false;
    }
  }

  function click(number, at) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.connect(volume).connect(audio.destination);
    tone.frequency.setValueAtTime(number === 0 ? 1000 : 800, at);
    // Rising and falling instead of switching on and off, which would crackle.
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(1, at + 0.002);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    tone.start(at);
    tone.stop(at + 0.06);
    setTimeout(() => isPlaying && light(number), Math.max(0, (at - audio.currentTime) * 1000));
  }

  function planNotes() {
    while (nextNoteAt < audio.currentTime + PLAN_AHEAD_S) {
      click(beat, nextNoteAt);
      nextNoteAt += 60 / bpm;
      beat = (beat + 1) % beatsPerBar;
    }
    lookTimer = setTimeout(planNotes, LOOK_EVERY_MS);
  }

  function start() {
    if (!wakeAudio()) return;
    isPlaying = true;
    beat = 0;
    nextNoteAt = audio.currentTime + 0.05;
    showPlaying();
    planNotes();
  }

  function stop() {
    isPlaying = false;
    clearTimeout(lookTimer);
    showPlaying();
    playButton.classList.remove("pulse");
    lightsOut();
  }

  function tap() {
    const now = performance.now();
    if (now - taps.at(-1) > TAPS_FORGOTTEN_AFTER_MS) taps = [];
    taps.push(now);
    if (taps.length >= 2) setBpm(60_000 / ((now - taps[0]) / (taps.length - 1)));
    if (taps.length > MOST_TAPS) taps.shift();
  }

  find("[data-action=decrement]").addEventListener("click", () => setBpm(bpm - 1));
  find("[data-action=increment]").addEventListener("click", () => setBpm(bpm + 1));
  slider.addEventListener("input", () => setBpm(Number(slider.value)));
  find("[data-metro-select]").addEventListener("change", ({ target }) => setBeatsPerBar(Number(target.value)));
  find("[data-metro-tap-btn]").addEventListener("click", tap);
  playButton.addEventListener("click", () => (isPlaying ? stop() : start()));
  setBpm(startBpm);

  // Chrome and Firefox stand still for about 0.3 seconds the first time a page
  // asks for sound. That happens here, once the results are in and the page is
  // quiet, and not at a press. Nothing plays until something is pressed.
  const quietly = setTimeout(() => window.requestIdleCallback?.(() => {
    if (audio || !card.isConnected) return;
    try {
      audio = newAudio();
      audio.suspend().catch(() => {});
    } catch {
      // The press itself reports missing sound.
    }
  }), 1500);

  return () => {
    clearTimeout(quietly);
    stop();
    audio?.close();
  };
}
