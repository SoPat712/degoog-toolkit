/** @jsxImportSource degoog */
import { computerMove, otherThan, resultOf } from "./rules.client.js";
import { NO_SCORES, loadScores, saveScores } from "./scores.client.js";

const DIFFICULTIES = ["easy", "medium", "hard", "impossible", "pvp"];
const THINKING_MS = 450;
const NEW_BOARD = { board: Array(9).fill(null), turn: "X", isThinking: false, result: null };

function startOver(state, changes) {
  clearTimeout(state.timer);
  Object.assign(state, NEW_BOARD, changes);
  letComputerPlay(state);
}

function play(state, at) {
  if (state.result || state.isThinking || state.board[at]) return;
  const board = state.board.with(at, state.turn);
  const result = resultOf(board);
  if (!result) {
    Object.assign(state, { board, turn: otherThan(state.turn) });
    letComputerPlay(state);
    return;
  }
  const scores = { ...state.scores, [result.winner]: state.scores[result.winner] + 1 };
  saveScores(state.difficulty, scores);
  Object.assign(state, { board, result, scores });
}

function letComputerPlay(state) {
  if (state.difficulty === "pvp" || state.turn === state.symbol) return;
  state.isThinking = true;
  state.timer = setTimeout(() => {
    state.isThinking = false;
    play(state, computerMove(state.board, state.turn, state.difficulty));
  }, THINKING_MS);
}

function newsOf({ difficulty, symbol, turn, isThinking, result }) {
  const isPvp = difficulty === "pvp";
  if (result?.winner === "ties") return "drawResult";
  if (result && isPvp) return result.winner === "X" ? "player1Wins" : "player2Wins";
  if (result) return result.winner === symbol ? "youWin" : "aiWins";
  if (isPvp) return turn === "X" ? "player1Turn" : "player2Turn";
  return isThinking ? "aiThinking" : "yourTurn";
}

const Mark = ({ symbol }) => (
  <svg class={`ttt-symbol ttt-symbol-${symbol.toLowerCase()}`} viewBox="0 0 100 100">
    {symbol === "X" ? (
      <>
        <line x1="20" y1="20" x2="80" y2="80" stroke="currentColor" stroke-width="12" stroke-linecap="round" />
        <line x1="80" y1="20" x2="20" y2="80" stroke="currentColor" stroke-width="12" stroke-linecap="round" />
      </>
    ) : <circle cx="50" cy="50" r="30" stroke="currentColor" stroke-width="12" fill="none" stroke-linecap="round" />}
  </svg>
);

const Score = ({ label, value }) => (
  <div class="ttt-score-box">
    <span class="ttt-score-label">{label}</span>
    <span class="ttt-score-val">{value}</span>
  </div>
);

export default function Game(props, { state, t }) {
  const say = (key) => t(`plugin-tic-tac-toe.${key}`);
  const game = { ...NEW_BOARD, ...props, scores: NO_SCORES, ...state };
  const { board, difficulty, symbol, result, scores } = game;
  const isPvp = difficulty === "pvp";

  const Cell = ({ at }) => (
    <button
      type="button" class={`ttt-cell${board[at] ? ` ttt-cell-${board[at].toLowerCase()}` : ""}`} role="gridcell"
      aria-label={`${say("cell")} ${at + 1}${board[at] ? `, ${board[at]}` : ""}`}
      disabled={Boolean(board[at] || result)} onClick={() => play(state, at)}>
      {board[at] && <Mark symbol={board[at]} />}
    </button>
  );
  const PlayAs = ({ mark }) => (
    <button
      type="button" class={`ttt-btn ttt-btn-secondary${symbol === mark ? " ttt-btn-active" : ""}`} style={isPvp && "display: none"}
      aria-pressed={String(symbol === mark)} onClick={() => symbol !== mark && startOver(state, { symbol: mark })}>
      {say(`playAs${mark}`)}
    </button>
  );
  const clearScores = () => {
    saveScores(difficulty, NO_SCORES);
    state.scores = NO_SCORES;
  };

  return (
    <div class="ttt-card" data-compact="answer">
      <div class="ttt-header">
        <div class="ttt-title">{say("ticTacToe")}</div>
        <div class="ttt-settings">
          <select
            class="ttt-select" aria-label={say("difficulty")} value={difficulty}
            onChange={({ target: { value } }) => startOver(state, { difficulty: value, scores: loadScores(value) })}>
            {DIFFICULTIES.map((level) => <option value={level}>{say(level)}</option>)}
          </select>
        </div>
      </div>
      <div class="ttt-turn-indicator" role="status" aria-live="polite">{say(newsOf(game))}</div>
      <div class="ttt-score-container">
        <Score label={say(isPvp ? "player1X" : symbol === "X" ? "xYou" : "xAi")} value={scores.X} />
        <Score label={say("draws")} value={scores.ties} />
        <Score label={say(isPvp ? "player2O" : symbol === "O" ? "oYou" : "oAi")} value={scores.O} />
      </div>
      <div class="ttt-game-area">
        <div class="ttt-grid-wrapper">
          <div class="ttt-grid" role="grid" aria-label={say("ticTacToe")}>
            {[...board.keys()].map((at) => <Cell at={at} />)}
            <div class={`ttt-win-line${result?.line ? ` ttt-win-${result.line}` : ""}`} />
          </div>
        </div>
      </div>
      <div class="ttt-footer-actions">
        <PlayAs mark="X" />
        <PlayAs mark="O" />
        <button type="button" class="ttt-btn ttt-btn-primary" onClick={() => startOver(state)}>{say("restartGame")}</button>
        <button type="button" class="ttt-btn ttt-btn-text" onClick={clearScores}>
          <svg
            width="16" height="16" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
            <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
            <path d="M3 21v-5h5" />
          </svg>
          <span>{say("resetScores")}</span>
        </button>
      </div>
    </div>
  );
}

export function mount({ difficulty, symbol }, { state }) {
  startOver(state, { difficulty, symbol, scores: loadScores(difficulty) });
  return () => clearTimeout(state.timer);
}
