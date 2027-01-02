/** @jsxImportSource degoog */
import { startGame } from "./game.client.js";

const LEVELS = ["easy", "medium", "hard"];
const wordsOf = (t) => (key, values) => t(`plugin-minesweeper.${key}`, values);

const Icon = (props) => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" {...props} />
);

// Drawn once. The board and everything that changes is up to game.client.js.
export default function Card(_props, { t }) {
  const say = wordsOf(t);
  return (
    <div class="ms-card" data-compact="answer">
      <div class="ms-header">
        <div class="ms-title">{say("minesweeper")}</div>
        <div class="ms-difficulty-selector">
          {LEVELS.map((level) => (
            <button
              type="button" class={`ms-diff-btn${level === "easy" ? " ms-active" : ""}`} data-difficulty={level}
              aria-pressed={String(level === "easy")} title={say(`${level}Title`)}>
              {say(level)}
            </button>
          ))}
        </div>
      </div>
      <div class="ms-dashboard">
        <div class="ms-counter" data-ms-mines-display title={say("minesRemaining")}>010</div>
        <button type="button" class="ms-face-btn" data-ms-face title={say("restartGame")}>🙂</button>
        <div class="ms-timer" data-ms-timer-display title={say("timeElapsed")}>000</div>
      </div>
      <div class="ms-grid-container">
        <div class="ms-grid" data-ms-grid role="grid" aria-label={say("minesweeper")} />
      </div>
      <div class="ms-controls">
        <button type="button" class="ms-control-btn" data-ms-action="toggle-flag" aria-pressed="false" title={say("flagModeTitle")}>
          <Icon class="ms-flag-mode-icon"><path d="M6 3v18M6 4h12l-3 4.5L18 13H6" /></Icon>
          <span class="ms-flag-mode-text">{say("flagModeOff")}</span>
        </button>
        <button type="button" class="ms-control-btn" data-ms-action="toggle-sound" aria-pressed="true" title={say("soundTitle")}>
          <Icon class="ms-sound-icon">
            <path d="M11 5 6 9H2v6h4l5 4z" />
            <path class="ms-sound-waves" d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
            <path class="ms-sound-cross" d="m16 9 6 6m0-6-6 6" />
          </Icon>
          <span class="ms-sound-text">{say("soundOn")}</span>
        </button>
        <button type="button" class="ms-control-btn" data-ms-action="reset" title={say("resetBoardTitle")}>{say("reset")}</button>
      </div>
    </div>
  );
}

export const mount = (_props, { el, t }) => startGame(el.querySelector(".ms-card"), wordsOf(t));
