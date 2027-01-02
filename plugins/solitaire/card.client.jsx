/** @jsxImportSource degoog */
import { SUIT_PATHS } from "./board.client.js";
import { startSolitaire } from "./game.client.js";
import { SUITS, isRed } from "./rules.client.js";

const wordsOf = (t) => (key, values) => t(`plugin-solitaire.${key}`, values);

const Pile = ({ name, kind, tabindex = "-1", style }) => (
  <div class={`sol-pile sol-${kind}`} data-sol-pile={name} role="button" tabindex={tabindex} style={style} />
);

// Drawn once. The cards and everything that changes is up to game.client.js.
export default function Card(_props, { t }) {
  const say = wordsOf(t);
  return (
    <div class="sol-card" data-compact="answer">
      <div class="sol-bar">
        <span class="sol-title">{say("solitaire")}</span>
        <div class="sol-stats">
          <span class="sol-stat">{`${say("moves")} `}<b data-sol-moves>0</b></span>
          <span class="sol-stat">{`${say("time")} `}<b data-sol-time>0:00</b></span>
        </div>
        <div class="sol-controls">
          <div class="sol-draw" role="group" aria-label={say("drawMode")}>
            <button type="button" class="sol-pill" data-sol-draw="1" aria-pressed="true">{say("drawOne")}</button>
            <button type="button" class="sol-pill" data-sol-draw="3" aria-pressed="false">{say("drawThree")}</button>
          </div>
          <button type="button" class="sol-btn" data-sol-action="auto" hidden>{say("autoFinish")}</button>
          <button type="button" class="sol-btn" data-sol-action="undo" disabled>{say("undo")}</button>
          <button type="button" class="sol-btn sol-btn--primary" data-sol-action="new">{say("newGame")}</button>
        </div>
      </div>
      <div class="sol-play">
        <div class="sol-board" data-sol-board role="group" aria-label={say("board")}>
          <Pile name="stock" kind="stock" tabindex="0" />
          <Pile name="waste" kind="waste" />
          {SUITS.map((_, at) => <Pile name={`f${at}`} kind="found" style={`--sol-i: ${at}`} />)}
          {[0, 1, 2, 3, 4, 5, 6].map((at) => <Pile name={`t${at}`} kind="tab" />)}
        </div>
        <div class="sol-win" data-sol-win hidden>
          <div class="sol-win-panel">
            <div class="sol-win-suits" aria-hidden="true">
              {SUITS.map((suit, at) => (
                <span class={isRed({ suit }) && "sol-red"} style={`--sol-i: ${at}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SUIT_PATHS[suit]} /></svg>
                </span>
              ))}
            </div>
            <p class="sol-win-title">{say("won")}</p>
            <p class="sol-win-meta" data-sol-win-meta />
            <button type="button" class="sol-btn sol-btn--primary" data-sol-action="new">{say("playAgain")}</button>
          </div>
        </div>
        <p class="sol-help">{say("help")}</p>
      </div>
      <span class="sol-sr" data-sol-live aria-live="polite" />
    </div>
  );
}

export const mount = ({ drawCount }, { el, t }) => startSolitaire(el.querySelector(".sol-card"), drawCount, wordsOf(t));
