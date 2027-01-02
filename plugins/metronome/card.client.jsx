/** @jsxImportSource degoog */
import { keepBeat, tempoName } from "./beat.client.js";

const wordsOf = (t) => (key) => t(`plugin-metronome.${key}`);

const Plus = () => <line x1="12" y1="5" x2="12" y2="19" />;
const Minus = () => <line x1="5" y1="12" x2="19" y2="12" />;
const StepButton = ({ action, label, children }) => (
  <button type="button" class="metro-btn metro-adjust-btn" data-action={action} aria-label={label}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">{children}</svg>
  </button>
);

// Drawn once. beat.client.js moves the rest.
export default function Card({ bpm }, { t }) {
  const say = wordsOf(t);
  return (
    <div class="metro-card" data-compact="answer">
      <div class="metro-header">
        <div class="metro-title">{say("metronome")}</div>
        <div class="metro-tempo-text" data-metro-tempo-text aria-live="polite">{tempoName(bpm)}</div>
      </div>
      <div class="metro-display-section">
        <div class="metro-dots-container" aria-hidden="true">
          {[0, 1, 2, 3].map(() => <div class="metro-dot" />)}
        </div>
        <div class="metro-bpm-container">
          <span class="metro-bpm-val" data-metro-bpm-val aria-live="polite">{bpm}</span>
          <span class="metro-bpm-unit">{say("bpm")}</span>
        </div>
      </div>
      <div class="metro-controls">
        <div class="metro-slider-group">
          <StepButton action="decrement" label={say("decreaseTempo")}><Minus /></StepButton>
          <input type="range" class="metro-slider" min="40" max="240" value={bpm} data-metro-slider aria-label={say("tempoSlider")} />
          <StepButton action="increment" label={say("increaseTempo")}><Plus /><Minus /></StepButton>
        </div>
        <div class="metro-action-group">
          <button type="button" class="metro-play-btn" data-metro-play-btn aria-label={say("play")} aria-pressed="false">
            <svg class="metro-play-icon" width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><polygon points="8 5 19 12 8 19 8 5" /></svg>
            <svg class="metro-pause-icon metro-hidden" width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>
        </div>
      </div>
      <div class="metro-footer">
        <div class="metro-footer-item">
          <label class="metro-label">
            <span>{say("beatsPerBar")}</span>
            <select class="metro-select" data-metro-select>
              {[1, 2, 3, 4].map((count) => <option value={count} selected={count === 4}>{count}</option>)}
            </select>
          </label>
        </div>
        <button type="button" class="metro-btn metro-tap-btn" data-metro-tap-btn>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11v-1a2 2 0 0 0-4 0M14 10V9a2 2 0 0 0-4 0v1M10 9.5V4a2 2 0 0 0-4 0v10M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
          </svg>
          <span>{say("tapTempo")}</span>
        </button>
      </div>
    </div>
  );
}

export const mount = ({ bpm }, { el, t }) => keepBeat(el.querySelector(".metro-card"), bpm, wordsOf(t));
