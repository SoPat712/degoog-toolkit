/** @jsxImportSource degoog */
import { paint } from "./canvas.client.js";
import { BOARDS, DIRECTIONS, cellSize, move, newGame, scatterCrumbs, turn } from "./game.client.js";
import { loadBest, saveBest } from "./best-score.client.js";
import { makeSounds } from "./sounds.client.js";

const KEYS = { ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right" };

const Path = ({ d }) => <path d={d} fill="currentColor" />;

const Score = ({ label, value }) => (
  <div class="snake-score-box">
    <span class="snake-score-label">{label}</span>
    <span class="snake-score-val">{value}</span>
  </div>
);

const Points = ({ label, value }) => (
  <p class="snake-overlay-scoreline">
    <span class="snake-overlay-score">{value}</span>
    <span class="snake-overlay-score-label">{label}</span>
  </p>
);

// What to press reads differently where the arrows are on the screen.
const Hint = ({ keys, touch }) => (
  <p class="snake-overlay-meta">
    <span class="snake-hint-keys">{keys}</span>
    <span class="snake-hint-touch">{touch}</span>
  </p>
);

const Overlay = ({ look, isShown, icon, iconSize = 24, title, press, label, children }) => (
  <div class={`snake-overlay${isShown ? "" : " snake-hidden"}`}>
    <div class={`snake-overlay-panel snake-overlay-panel--${look}`}>
      <div class={`snake-overlay-icon snake-overlay-icon--${look}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none">{icon}</svg>
      </div>
      <h2 class="snake-overlay-title">{title}</h2>
      {children}
      <button type="button" class="snake-btn snake-btn-play" data-press={press}>{label}</button>
    </div>
  </div>
);

const Arrow = ({ way, label, d }) => (
  <button type="button" class="snake-dpad-btn" data-turn={way} aria-label={label}>
    <svg viewBox="0 0 24 24" width="24" height="24"><Path d={d} /></svg>
  </button>
);

export default function Snake(props, { state, t }) {
  const say = (key, values) => t(`plugin-snake.${key}`, values);
  const {
    board = props.board, overlay = "start", phase = "ready", isPaused = false, score = 0, finalScore, best = 0,
    isSoundOn = true, isFullScreen,
  } = state;
  const isOn = phase === "on";
  const { cols, rows } = BOARDS[board];
  const [width, height] = [cols, rows].map((cells) => cells * cellSize(BOARDS[board]));
  const isNewBest = finalScore > 0 && finalScore === best;
  const comparedToBest = finalScore === undefined ? `${say("best")}: 0` : say(isNewBest ? "newBest" : "bestTip", { highScore: best });

  return (
    <div class="snake-card" data-compact="answer" tabindex="-1">
      <div class="snake-shell">
        <header class="snake-toolbar">
          <div class="snake-toolbar__brand"><span class="snake-title">{say("snake")}</span></div>
          <div class="snake-toolbar__scores snake-scoreboard">
            <Score label={say("score")} value={score} />
            <Score label={say("high")} value={best} />
          </div>
          <div class="snake-toolbar__size snake-board-size" role="group" aria-label={say("boardSize")}>
            <span class="snake-board-size-label">{say("boardSize")}</span>
            <div class="snake-board-size-options">
              {Object.entries(BOARDS).map(([name, size]) => (
                <button
                  type="button" class={`snake-board-size-btn${name === board ? " snake-board-size-btn--active" : ""}`}
                  data-press="board" data-board={name} aria-pressed={String(name === board)} disabled={isOn}>
                  {`${size.cols}×${size.rows}`}
                </button>
              ))}
            </div>
          </div>
          <div class="snake-toolbar__actions snake-header-actions">
            <button type="button" class="snake-btn snake-btn-secondary" data-press="fullScreen" title={say("toggleFullScreen")}>
              {say(isFullScreen === undefined ? "fullScreen" : isFullScreen ? "exitFs" : "enterFs")}
            </button>
            <button type="button" class="snake-btn snake-btn-secondary" data-press={isPaused ? "resume" : "pause"} disabled={!isOn}>
              {say(isPaused ? "resume" : "pause")}
            </button>
            <button
              type="button" class="snake-btn snake-btn-icon" data-press="sound" title={say("toggleSound")} aria-label={say("toggleSound")}
              aria-pressed={String(isSoundOn)}>
              <svg viewBox="0 0 24 24" width="24" height="24">
                <Path
                  d={isSoundOn
                    ? "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"
                    : "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.21.05-.42.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"} />
              </svg>
            </button>
          </div>
        </header>
        <div class="snake-playfield">
          <div class="snake-game-wrap">
            <div
              class="snake-game-container"
              style={`--snake-cols: ${cols}; --snake-rows: ${rows}; --snake-board-w: ${width}px; --snake-board-h: ${height}px;`}>
              <canvas id="snake-canvas" width={width} height={height} role="img" aria-label={say("snake")} />
              <Overlay
                look="start" isShown={overlay === "start"} title={say("snake")} press="start" label={say("startGame")} iconSize="28"
                icon={(
                  <>
                    <path d="M4 19h11.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H18" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
                    <circle class="snake-overlay-eye" cx="17.75" cy="4.5" r="0.95" />
                  </>
                )}>
                <Hint keys={say("pressStart")} touch={say("pressStartTouch")} />
              </Overlay>
              <Overlay
                look="lose" isShown={overlay === "lost"} title={say("gameOver")} press="start" label={say("playAgain")}
                icon={<path d="M8 8l8 8M16 8l-8 8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />}>
                <Points label={say("points")} value={finalScore ?? 0} />
                <p class="snake-overlay-meta">{comparedToBest}</p>
              </Overlay>
              <Overlay
                look="win" isShown={overlay === "won"} title={say("youWin")} press="start" label={say("playAgain")}
                icon={<Path d="M12 3.5 14.6 9l5.9.5-4.5 3.8 1.4 5.7L12 16.8 6.6 19l1.4-5.7L3.5 9.5 9.4 9 12 3.5Z" />}>
                <p class="snake-overlay-meta">{say("boardCleared")}</p>
                <Points label={say("points")} value={finalScore ?? 0} />
                <p class="snake-overlay-meta">{comparedToBest}</p>
              </Overlay>
              <Overlay
                look="pause" isShown={isPaused} title={say("paused")} press="resume" label={say("resume")}
                icon={["7", "13.5"].map((x) => <rect x={x} y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />)}>
                <Hint keys={say("pressResume")} touch={say("pressResumeTouch")} />
              </Overlay>
            </div>
          </div>
          <div class="snake-dpad" aria-label={say("directions")}>
            <div class="snake-dpad-row"><Arrow way="up" label={say("up")} d="M7 14l5-5 5 5H7z" /></div>
            <div class="snake-dpad-row">
              <Arrow way="left" label={say("left")} d="M14 17l-5-5 5-5v10z" />
              <div class="snake-dpad-center" />
              <Arrow way="right" label={say("right")} d="M10 17l5-5-5-5v10z" />
            </div>
            <div class="snake-dpad-row"><Arrow way="down" label={say("down")} d="M7 10l5 5 5-5H7z" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const isTypedInto = (element) => element.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(element.tagName);

export function mount({ board: firstBoard, speedMs }, { el, state, signal }) {
  const card = el.querySelector(".snake-card");
  const canvas = card.querySelector("canvas");
  const sounds = makeSounds();
  let board = firstBoard;
  let game = newGame(board, performance.now());
  let frame = 0;
  let waitsSince = 0;
  Object.assign(state, { board, best: loadBest(), isSoundOn: sounds.isOn() });

  const shareOfMove = () => (game.phase === "on" ? Math.min(1, (performance.now() - game.movedAt) / speedMs) : 1);
  const showScore = () => Object.assign(state, { phase: game.phase, score: game.score });

  function finish() {
    if (game.phase === "lost") sounds.crash();
    if (game.score > state.best) {
      state.best = game.score;
      saveBest(game.score);
    }
    Object.assign(state, { overlay: game.phase, finalScore: game.score });
  }

  function animate(time) {
    const waited = time - waitsSince;
    if (waited >= speedMs) {
      waitsSince = time - (waited % speedMs);
      if (move(game, performance.now(), speedMs)) sounds.eat();
      if (game.phase !== "on") finish();
      showScore();
    }
    scatterCrumbs(game);
    paint(canvas, game, shareOfMove());
    frame = game.phase === "on" ? requestAnimationFrame(animate) : 0;
  }

  function goOn() {
    waitsSince = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(animate);
  }

  function steer(way) {
    if (game.phase !== "on" || state.isPaused || !turn(game, DIRECTIONS[way])) return;
    sounds.turn();
  }

  const presses = {
    start() {
      game = newGame(board, performance.now());
      game.phase = "on";
      Object.assign(state, { overlay: null, isPaused: false });
      showScore();
      goOn();
    },
    pause() {
      cancelAnimationFrame(frame);
      state.isPaused = true;
    },
    resume() {
      state.isPaused = false;
      goOn();
    },
    board({ dataset }) {
      if (dataset.board === board) return;
      board = dataset.board;
      game = newGame(board, performance.now());
      Object.assign(state, { board, overlay: "start" });
      showScore();
      // The canvas gets its new size first.
      frame = requestAnimationFrame(() => paint(canvas, game, 1));
    },
    sound() {
      sounds.toggle();
      state.isSoundOn = sounds.isOn();
    },
    fullScreen() {
      (document.fullscreenElement ? document.exitFullscreen() : card.requestFullscreen?.())?.catch(() => {});
    },
  };

  // The keys work from the whole page, and without the page scrolling along.
  const readyForKeys = () => {
    card.focus({ preventScroll: true });
    sounds.wake();
  };

  card.addEventListener("click", ({ target }) => {
    const button = target.closest("[data-press]");
    if (target.closest(".snake-game-wrap, .snake-dpad, [data-press=pause], [data-press=resume]")) readyForKeys();
    if (button) presses[button.dataset.press](button);
  });

  card.addEventListener("pointerdown", (event) => {
    const way = event.target.closest("[data-turn]")?.dataset.turn;
    if (!way) return;
    event.preventDefault();
    readyForKeys();
    steer(way);
  });

  document.addEventListener("keydown", (event) => {
    const { key, target } = event;
    if (isTypedInto(target) || (game.phase !== "on" && !card.contains(target))) return;
    sounds.wake();
    if (game.phase !== "on") return;
    const way = KEYS[key] ?? KEYS[key.toLowerCase()];
    if (key === " ") presses[state.isPaused ? "resume" : "pause"]();
    else if (way && !state.isPaused) steer(way);
    else return;
    event.preventDefault();
  }, { capture: true, signal });

  document.addEventListener("fullscreenchange", () => { state.isFullScreen = Boolean(document.fullscreenElement); }, { signal });

  return () => {
    cancelAnimationFrame(frame);
    sounds.close();
  };
}
