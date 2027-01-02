/** @jsxImportSource degoog */
import { actionsOf, shownNow } from "./actions.client.js";

const STATUS_WORDS = { disabled: "providerDisabled", failed: "translationUnavailable", available: "ready" };

const CopyIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M7 7V5.5A1.5 1.5 0 0 1 8.5 4h6A1.5 1.5 0 0 1 16 5.5v6A1.5 1.5 0 0 1 14.5 13H13M5.5 7h6A1.5 1.5 0 0 1 13 8.5v6a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 4 14.5v-6A1.5 1.5 0 0 1 5.5 7Z"
      fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
  </svg>
);

const SpeakerIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
  </svg>
);

const SwapIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M5 6h10m0 0-3-3m3 3-3 3M15 14H5m0 0 3-3m-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

const Choice = ({ kind, label, field = "trc-field", options, value, isBusy, onPick }) => (
  <label class={field}>
    <span class="trc-label">{label}</span>
    <select class={`trc-${kind}-select`} aria-label={label} value={value} disabled={isBusy} onChange={({ target }) => onPick(target.value)}>
      {options.map(([id, name]) => <option value={id}>{name}</option>)}
    </select>
  </label>
);

export default function Translator(props, ctx) {
  const { state, t } = ctx;
  const now = shownNow(props, state);
  const say = (key) => t(`plugin-translate-slot.${key}`);
  const { translate, type, choose, swap, copy, speak } = actionsOf(props, ctx);
  const short = now.short ?? { text: props.text, output: props.output, romanized: props.outputRomanized };
  const isBusy = Boolean(now.request);
  const note = now.note ?? (STATUS_WORDS[now.status] ? say(STATUS_WORDS[now.status]) : props.providers.find(({ id }) => id === props.provider).name);
  const languages = (list) => list.map(({ code, name }) => [code, name || say("autoDetect")]);

  const Copy = ({ place }) => {
    const label = say(now.copied === place ? "copied" : "copy");
    return <button class="trc-icon-button trc-copy-button" type="button" data-copied={now.copied === place ? "1" : null} title={label} aria-label={label} onClick={() => copy(place)}><CopyIcon /></button>;
  };
  const Speak = ({ place }) => {
    const isPlaying = now.playing?.place === place;
    const label = say(place === "source" ? "audioSource" : "audioTarget");
    return (
      <button class={`trc-icon-button trc-audio-button${isPlaying ? " trc-audio-playing" : ""}`} type="button" title={label} aria-label={label}
        aria-pressed={String(isPlaying)} onClick={() => speak(place)}>
        <SpeakerIcon />
      </button>
    );
  };

  // With an answer there is a short version; an empty translator shows whole.
  return (
    <div class="trc-card" data-compact={props.output ? null : "answer"} data-compact-label={props.output ? say("compactMore") : null}>
      <div class="trc-short" data-compact-only hidden>
        <div class="trc-short-copy">
          <span class="trc-short-source">{short.text}</span>
          <strong class="trc-short-output">{short.output}</strong>
          <span class="trc-romanization trc-short-romanization">{short.romanized}</span>
        </div>
        <Copy place="short" />
        <Speak place="short" />
      </div>
      {/* A theme puts its "more" row in here. Anywhere else, drawing the card again would move the field being typed in. */}
      <div key="row" data-compact-row static style="display: contents" />
      <div class="trc-toolbar" data-compact-more>
        <div class="trc-title">{say("translate")}</div>
        <Choice kind="provider" field="trc-provider-field" label={say("provider")} options={props.providers.map(({ id, name }) => [id, name])}
          value={now.provider} isBusy={isBusy} onPick={(provider) => choose({ provider })} />
      </div>
      <div class="trc-status" aria-live="polite">{note}</div>
      <div class="trc-language-row" data-compact-more>
        <Choice kind="source" label={say("from")} options={languages(props.sources)} value={now.source} isBusy={isBusy} onPick={(source) => choose({ source })} />
        <button class="trc-icon-button trc-swap-button" type="button" title={say("swapLanguages")} aria-label={say("swapLanguages")}
          disabled={now.source === "auto"} onClick={swap}>
          <SwapIcon />
        </button>
        <Choice kind="target" label={say("to")} options={languages(props.targets)} value={now.target} isBusy={isBusy} onPick={(target) => choose({ target })} />
      </div>
      <div class="trc-text-grid" data-compact-more>
        <div class="trc-pane">
          <span class="trc-label">{say("source")}</span>
          <textarea class="trc-source-input" spellcheck="true" aria-label={say("source")} value={now.text} onInput={({ target }) => type(target.value)}
            onKeydown={(event) => {
              if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
              event.preventDefault();
              translate();
            }} />
          <span class="trc-romanization trc-source-romanization">{now.textRomanized}</span>
          <span class="trc-pane-actions"><Speak place="source" /></span>
        </div>
        <div class="trc-pane">
          <span class="trc-label">{say("translation")}</span>
          <textarea class="trc-output" readonly aria-label={say("translation")} value={now.output} />
          <span class="trc-romanization trc-target-romanization">{now.outputRomanized}</span>
          <span class="trc-pane-actions">
            <Copy place="target" />
            <Speak place="target" />
          </span>
        </div>
      </div>
    </div>
  );
}

export function mount(props, ctx) {
  const { start, stop } = actionsOf(props, ctx);
  start();
  return stop;
}
