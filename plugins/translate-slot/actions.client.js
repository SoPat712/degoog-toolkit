const AFTER_TYPING_MS = 450;
const SAYS_COPIED_MS = 1400;
const MOST_SPOKEN = 300;
const NO_ANSWER = { output: "", textRomanized: "", outputRomanized: "" };

/** What the card shows now: what the server found, and what changed since. */
export const shownNow = (props, state) => ({ ...props, ...state });

export function actionsOf(props, { state, routeUrl, t }) {
  const now = () => shownNow(props, state);
  const say = (key) => t(`plugin-translate-slot.${key}`);

  // The short version follows the two text boxes, but not while somebody types.
  const finish = (changes) => {
    Object.assign(state, changes, { request: null });
    const { text, output, outputRomanized } = now();
    state.short = { text: text.trim(), output: output.trim(), romanized: outputRomanized };
  };

  const translate = async () => {
    clearTimeout(state.timer);
    state.request?.abort();
    const { text, source, target, provider } = now();
    if (!text.trim()) return finish({ ...NO_ANSWER, status: "available", note: "" });
    const request = new AbortController();
    Object.assign(state, { request, status: "available", note: say("translating") });
    const answer = await fetch(routeUrl("translate"), {
      method: "POST",
      signal: request.signal,
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.trim(), source, target, provider }),
    }).then((response) => response.json()).catch(() => null);
    if (state.request !== request) return;
    if (!answer?.ok) return finish({ ...NO_ANSWER, status: "failed", note: say("translationUnavailable") });
    finish({
      output: answer.translatedText || "",
      textRomanized: answer.sourceRomanization || "",
      outputRomanized: answer.targetRomanization || "",
      detected: answer.detectedSource || "",
      status: answer.provider.status,
      note: answer.provider.name,
    });
  };

  const translateIn = (ms) => {
    clearTimeout(state.timer);
    state.timer = setTimeout(translate, ms);
  };

  return {
    translate,
    start: () => { if (props.text.trim() && !props.output.trim()) translateIn(0); },
    stop: () => {
      clearTimeout(state.timer);
      state.request?.abort();
    },
    type: (text) => {
      state.text = text;
      translateIn(AFTER_TYPING_MS);
    },
    choose: (changes) => {
      Object.assign(state, changes);
      translateIn(0);
    },
    swap: () => {
      const { text, output, source, target } = now();
      Object.assign(state, { source: target, target: source, text: output || text, output: text });
      translateIn(0);
    },
    copy: async (place) => {
      const { output } = now();
      if (!output || !navigator.clipboard) return;
      await navigator.clipboard.writeText(output);
      clearTimeout(state.copyTimer);
      state.copied = place;
      state.copyTimer = setTimeout(() => { state.copied = null; }, SAYS_COPIED_MS);
    },
    /** `place` is the button that was pressed. A second press stops. */
    speak: (place) => {
      const { text, output, source, target, detected, playing } = now();
      const isSource = place === "source";
      const words = (isSource ? text : output).trim();
      const chosen = isSource ? source : target;
      const lang = chosen === "auto" ? detected : chosen;
      if (!words || !lang || lang === "auto") return;
      playing?.audio.pause();
      state.playing = null;
      if (playing?.place === place) return;
      const audio = new Audio(routeUrl(`tts?${new URLSearchParams({ lang, text: words.slice(0, MOST_SPOKEN) })}`));
      const stop = () => { if (state.playing?.audio === audio) state.playing = null; };
      audio.addEventListener("ended", stop);
      audio.addEventListener("error", () => {
        stop();
        Object.assign(state, { status: "failed", note: say("speechUnavailable") });
      });
      audio.play().catch(stop);
      state.playing = { place, audio };
    },
  };
}
