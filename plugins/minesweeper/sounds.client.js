const KEY = "ms-sound-enabled";

const isSavedOn = () => {
  try {
    return (localStorage.getItem(KEY) ?? "true") === "true";
  } catch {
    return true;
  }
};

export function makeSounds() {
  let isOn = isSavedOn();
  let audio = null;
  const newAudio = () => new (window.AudioContext || window.webkitAudioContext)();

  // Browsers only start sound from a press, and starting it takes a moment: not
  // worth it for a muted game.
  function wake() {
    if (!isOn) return;
    try {
      audio ??= newAudio();
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch {
      // A game without sound still plays.
    }
  }

  function tone({ type = "sine", from, to, ramp = "exponentialRampToValueAtTime", volume, after = 0, lasts }) {
    const start = audio.currentTime + after;
    const end = start + lasts;
    const wave = audio.createOscillator();
    const loudness = audio.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(from, start);
    if (to) wave.frequency[ramp](to, end);
    loudness.gain.setValueAtTime(volume, start);
    loudness.gain.exponentialRampToValueAtTime(0.001, end);
    wave.connect(loudness);
    loudness.connect(audio.destination);
    wave.start(start);
    wave.stop(end);
  }

  const play = (...tones) => {
    wake();
    if (isOn && audio) tones.forEach(tone);
  };

  // Chrome and Firefox stand still for about 0.3 seconds the first time a page
  // asks for sound. That happens here, once the results are in and the page is
  // quiet, and not at a press. Nothing plays until something is pressed.
  let isGone = false;
  const quietly = setTimeout(() => window.requestIdleCallback?.(() => {
    if (!isOn || audio || isGone) return;
    try {
      audio = newAudio();
      audio.suspend().catch(() => {});
    } catch {
      // A game without sound still plays.
    }
  }), 1500);

  return {
    wake,
    isOn: () => isOn,
    toggle() {
      isOn = !isOn;
      try {
        localStorage.setItem(KEY, isOn);
      } catch {
        // It stays this way until the page closes.
      }
    },
    reveal: () => play({ from: 600, to: 300, volume: 0.04, lasts: 0.06 }),
    flag: () => play({ from: 380, to: 480, volume: 0.05, lasts: 0.08 }),
    unflag: () => play({ from: 280, to: 200, volume: 0.05, lasts: 0.08 }),
    explode: () => play(
      { type: "sawtooth", from: 100, to: 10, ramp: "linearRampToValueAtTime", volume: 0.2, lasts: 0.5 },
      { type: "triangle", from: 70, to: 5, ramp: "linearRampToValueAtTime", volume: 0.2, lasts: 0.5 },
    ),
    win: () => play(...[523.25, 659.25, 783.99, 1046.5].map((from, at) => ({ from, volume: 0.06, after: at * 0.1, lasts: 0.25 }))),
    lose: () => play(...[392, 311.13, 261.63].map((from, at) => ({ type: "triangle", from, volume: 0.08, after: 0.15 + at * 0.15, lasts: 0.3 }))),
    close() {
      isGone = true;
      clearTimeout(quietly);
      audio?.close();
    },
  };
}
