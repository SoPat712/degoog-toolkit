// The sounds of the card: the alarm of the timer, and a short tick for every full round of the stopwatch.

const TONE_AGAIN_MS = 500;
const BEEPS_AGAIN_MS = 1400;

// Sound that was turned off stays off until the page is loaded again.
let isOn = true;

/** `toneUrl` gives the address of the chosen tone, or nothing when there are only beeps. */
export function makeAlarm(toneUrl) {
  let audio = null;
  let isRinging = false;
  let again = null;
  let playing = null;
  // The player that a tap has started before, which Safari then lets the alarm use.
  let ready = null;

  const newAudio = () => new (window.AudioContext || window.webkitAudioContext)();
  const isReadyFor = (url) => ready?.getAttribute("src") === url;

  function wake() {
    try {
      audio ??= newAudio();
      // An iPhone calls it "interrupted" after a call or a locked screen.
      if (audio.state !== "running") audio.resume().catch(() => {});
    } catch {
      // Without sound the card still counts.
    }
  }

  function beep({ pitch, volume, lasts, after = 0 }) {
    wake();
    if (!audio) return;
    const start = audio.currentTime + after;
    const wave = audio.createOscillator();
    const loudness = audio.createGain();
    wave.frequency.value = pitch;
    loudness.gain.setValueAtTime(volume, start);
    loudness.gain.exponentialRampToValueAtTime(0.001, start + lasts);
    wave.connect(loudness);
    loudness.connect(audio.destination);
    wave.start(start);
    wave.stop(start + lasts);
  }

  function ringIn(ms) {
    clearTimeout(again);
    again = setTimeout(ring, ms);
  }

  function beepThrice() {
    for (const after of [0, 0.18, 0.36]) beep({ pitch: 920, volume: 0.65, lasts: 0.14, after });
    ringIn(BEEPS_AGAIN_MS);
  }

  function ring() {
    if (!isOn || !isRinging) return;
    silence();
    const url = toneUrl();
    if (!url) return beepThrice();
    if (!isReadyFor(url)) ready = new Audio(url);
    playing = ready;
    playing.muted = false;
    playing.onended = () => isRinging && ringIn(TONE_AGAIN_MS);
    playing.play().catch(() => {
      if (!playing) return;
      silence();
      ready = null;
      beepThrice();
    });
  }

  function silence() {
    clearTimeout(again);
    if (!playing) return;
    playing.pause();
    playing.currentTime = 0;
    playing = null;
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
      // Without sound the card still counts.
    }
  }), 1500);

  return {
    isOn: () => isOn,
    tick: () => isOn && beep({ pitch: 1240, volume: 0.45, lasts: 0.09 }),
    start() {
      isRinging = true;
      ring();
    },
    stop() {
      isRinging = false;
      silence();
    },
    toggle() {
      isOn = !isOn;
      if (isOn) ring();
      else silence();
    },
    // Safari only plays sound that a tap started, and an alarm starts by itself.
    // So a tap anywhere while the timer runs plays the tone without sound, and
    // the alarm later uses that same player.
    unlock() {
      if (!isOn) return;
      wake();
      const url = toneUrl();
      if (!url || isReadyFor(url)) return;
      const player = new Audio(url);
      player.muted = true;
      ready = player;
      player.play().then(() => {
        if (player !== playing) player.pause();
        player.currentTime = 0;
        player.muted = false;
      }).catch(() => {
        if (ready === player) ready = null;
      });
    },
    close() {
      isGone = true;
      isRinging = false;
      clearTimeout(quietly);
      silence();
      audio?.close();
    },
  };
}
