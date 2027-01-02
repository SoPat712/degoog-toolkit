const KEY = "degoog-snake-sound";

const isSavedOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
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

  function play({ type = "sine", from, to, slide = "exponentialRampToValueAtTime", volume, lasts }) {
    wake();
    if (!isOn || !audio) return;
    const start = audio.currentTime;
    const wave = audio.createOscillator();
    const loudness = audio.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(from, start);
    wave.frequency[slide](to, start + lasts);
    loudness.gain.setValueAtTime(volume, start);
    loudness.gain.exponentialRampToValueAtTime(0.001, start + lasts);
    wave.connect(loudness);
    loudness.connect(audio.destination);
    wave.start(start);
    wave.stop(start + lasts);
  }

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
      wake();
      try {
        localStorage.setItem(KEY, isOn ? "on" : "off");
      } catch {
        // It counts until the page closes.
      }
    },
    turn: () => play({ type: "square", from: 560, to: 420, volume: 0.035, lasts: 0.014 }),
    eat: () => play({ from: 440, to: 880, volume: 0.08, lasts: 0.1 }),
    crash: () => play({ type: "triangle", from: 260, to: 80, slide: "linearRampToValueAtTime", volume: 0.15, lasts: 0.35 }),
    close() {
      isGone = true;
      clearTimeout(quietly);
      audio?.close();
    },
  };
}
