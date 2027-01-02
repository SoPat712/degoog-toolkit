/** @jsxImportSource degoog */
import { play } from "./tools.client.js";

const wordsOf = (t) => (key) => t(`plugin-undecideds.${key}`);

export default function Card({ mode, dieType, min, max, result }, { t }) {
  const say = wordsOf(t);
  return (
    <div class="undecideds-slot" data-undecideds-slot data-compact="answer" data-active-tab={mode} data-die-type={dieType}>
      <div class="undecideds-slot__card">
        <div class="undecideds-slot__tabs-carousel" data-undecideds-tabs-carousel>
          <button
            class="undecideds-slot__tab-nav undecideds-slot__tab-nav--prev" type="button" data-undecideds-tab-scroll="left"
            aria-label={say("previousModes")}>
            <span aria-hidden="true">‹</span>
          </button>
          <div class="undecideds-slot__tabs" role="tablist" data-undecideds-tabs>
            <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="coin" aria-selected="false">
              <svg class="undecideds-slot__tab-icon" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none" />
                <path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="2" />
              </svg>
              <span class="undecideds-slot__tab-label">{say("coinFlip")}</span>
              <span class="undecideds-slot__tab-label undecideds-slot__tab-label--short">{say("coinShort")}</span>
            </button>
            <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="dice" aria-selected="false">
              <svg class="undecideds-slot__tab-icon" viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2" fill="none" />
                <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                <circle cx="16" cy="16" r="1.5" fill="currentColor" />
                <circle cx="12" cy="12" r="1.5" fill="currentColor" />
              </svg>
              <span class="undecideds-slot__tab-label">{say("rollDie")}</span>
              <span class="undecideds-slot__tab-label undecideds-slot__tab-label--short">{say("dieShort")}</span>
            </button>
            <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="number" aria-selected="false">
              <svg class="undecideds-slot__tab-icon" viewBox="0 0 24 24">
                <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2" fill="none" />
                <path d="M9 7h6M9 12h6M9 17h6" stroke="currentColor" stroke-width="2" />
              </svg>
              <span class="undecideds-slot__tab-label">{say("pickNumber")}</span>
              <span class="undecideds-slot__tab-label undecideds-slot__tab-label--short">{say("numberShort")}</span>
            </button>
            <button type="button" class="undecideds-slot__tab-btn" role="tab" data-tab="yesno" aria-selected="false">
              <svg class="undecideds-slot__tab-icon" viewBox="0 0 24 24">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 16h-2v-2h2v2zm0-4.22h-2V7h2v6.78z" fill="currentColor" />
              </svg>
              <span class="undecideds-slot__tab-label">{say("yesNo")}</span>
              <span class="undecideds-slot__tab-label undecideds-slot__tab-label--short">{say("yesNoShort")}</span>
            </button>
          </div>
          <button
            class="undecideds-slot__tab-nav undecideds-slot__tab-nav--next" type="button" data-undecideds-tab-scroll="right"
            aria-label={say("nextModes")}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
        <div class="undecideds-slot__content-wrapper">
          <div class="undecideds-slot__panel" data-panel="coin" hidden>
            <div class="undecideds-slot__panel-layout">
              <div class="undecideds-slot__info">
                <div class="undecideds-slot__title" data-coin-result-text aria-live="polite">{say("readyFlip")}</div>
                <button class="undecideds-slot__btn" type="button" data-coin-flip-btn>{say("flipCoin")}</button>
              </div>
              <div class="undecideds-slot__visual">
                <div class="undecideds-slot__coin-scene">
                  <div class="undecideds-slot__coin-entity" data-coin-element data-side="heads">
                    <div class="undecideds-slot__coin-face undecideds-slot__coin-face--heads">
                      <div class="undecideds-slot__coin-design">
                        <span class="undecideds-slot__coin-border-outer" />
                        <span class="undecideds-slot__coin-border-inner" />
                        <span class="undecideds-slot__coin-symbol">H</span>
                        <span class="undecideds-slot__coin-text">{say("heads")}</span>
                      </div>
                    </div>
                    <div class="undecideds-slot__coin-face undecideds-slot__coin-face--tails">
                      <div class="undecideds-slot__coin-design">
                        <span class="undecideds-slot__coin-border-outer" />
                        <span class="undecideds-slot__coin-border-inner" />
                        <span class="undecideds-slot__coin-symbol">T</span>
                        <span class="undecideds-slot__coin-text">{say("tails")}</span>
                      </div>
                    </div>
                  </div>
                  <div class="undecideds-slot__coin-drop-shadow" />
                </div>
                <div class="undecideds-slot__ticker" data-coin-ticker>{say("waiting")}</div>
              </div>
            </div>
          </div>
          <div class="undecideds-slot__panel" data-panel="dice" hidden>
            <div class="undecideds-slot__panel-layout">
              <div class="undecideds-slot__info">
                <div class="undecideds-slot__selector">
                  <button class="undecideds-slot__toggle-btn" type="button" data-select-dice="d6">D6</button>
                  <button class="undecideds-slot__toggle-btn" type="button" data-select-dice="d20">D20</button>
                </div>
                <div class="undecideds-slot__title" data-dice-result-text aria-live="polite">{say("readyRoll")}</div>
                <button class="undecideds-slot__btn" type="button" data-dice-roll-btn>{say("roll")}</button>
              </div>
              <div class="undecideds-slot__visual">
                <div class="undecideds-slot__dice-scene">
                  <div class="undecideds-slot__die-d6" data-die-d6-element data-face="1">
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--1"><span class="undecideds-slot__die-dot" /></div>
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--2">
                      <span class="undecideds-slot__die-dot" />
                      <span class="undecideds-slot__die-dot" />
                    </div>
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--3">
                      <span class="undecideds-slot__die-dot" />
                      <span class="undecideds-slot__die-dot" />
                      <span class="undecideds-slot__die-dot" />
                    </div>
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--4">
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                    </div>
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--5">
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                      <div class="undecideds-slot__dot-row"><span class="undecideds-slot__die-dot" /></div>
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                    </div>
                    <div class="undecideds-slot__die-d6-face undecideds-slot__die-d6-face--6">
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                      <div class="undecideds-slot__dot-row">
                        <span class="undecideds-slot__die-dot" />
                        <span class="undecideds-slot__die-dot" />
                      </div>
                    </div>
                  </div>
                  <div class="undecideds-slot__die-d20" data-die-d20-element>
                    <canvas class="undecideds-slot__d20-canvas" data-d20-canvas width="200" height="200" data-initial-val="?" />
                  </div>
                  <div class="undecideds-slot__dice-drop-shadow" />
                </div>
                <div class="undecideds-slot__ticker" data-dice-ticker>{say("waiting")}</div>
              </div>
            </div>
          </div>
          <div class="undecideds-slot__panel" data-panel="number" hidden>
            <div class="undecideds-slot__panel-layout">
              <div class="undecideds-slot__info">
                <div class="undecideds-slot__inputs">
                  <div class="undecideds-slot__input-field">
                    <label for="undecideds-num-min">{say("min")}</label>
                    <input id="undecideds-num-min" type="number" min="-1000000000" max="1000000000" step="1" data-num-min-val value={min} />
                  </div>
                  <div class="undecideds-slot__input-field">
                    <label for="undecideds-num-max">{say("max")}</label>
                    <input id="undecideds-num-max" type="number" min="-1000000000" max="1000000000" step="1" data-num-max-val value={max} />
                  </div>
                </div>
                <div class="undecideds-slot__title" data-num-result-text aria-live="polite">{say("pickPrompt")}</div>
                <button class="undecideds-slot__btn" type="button" data-num-pick-btn>{say("generate")}</button>
              </div>
              <div class="undecideds-slot__visual">
                <div class="undecideds-slot__number-roller" data-number-roller-container data-initial-val="?" />
                <div class="undecideds-slot__ticker" data-num-ticker>{say("rangeText").replace("{min}", min).replace("{max}", max)}</div>
              </div>
            </div>
          </div>
          <div class="undecideds-slot__panel" data-panel="yesno" hidden>
            <div class="undecideds-slot__panel-layout">
              <div class="undecideds-slot__info">
                <div class="undecideds-slot__title" data-yesno-result-text aria-live="polite">{say("askYesNo")}</div>
                <button class="undecideds-slot__btn" type="button" data-yesno-decide-btn>{say("decide")}</button>
              </div>
              <div class="undecideds-slot__visual">
                <div class="undecideds-slot__wheel-container">
                  <div class="undecideds-slot__wheel-pointer-icon" />
                  <div class="undecideds-slot__wheel-spinner" data-wheel-spinner-element>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--0"><span>{say("yes")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--1"><span>{say("no")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--2"><span>{say("yes")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--3"><span>{say("no")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--4"><span>{say("yes")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--5"><span>{say("no")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--6"><span>{say("yes")}</span></div>
                    <div class="undecideds-slot__wheel-slice undecideds-slot__wheel-slice--7"><span>{say("no")}</span></div>
                  </div>
                </div>
                <div class="undecideds-slot__ticker" data-yesno-ticker>{say("waiting")}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const mount = (first, { el, t }) => play(el.querySelector(".undecideds-slot"), first, wordsOf(t));
