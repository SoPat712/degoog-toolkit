// Who won, and what the computer plays.

const LINES = {
  "row-0": [0, 1, 2], "row-1": [3, 4, 5], "row-2": [6, 7, 8],
  "col-0": [0, 3, 6], "col-1": [1, 4, 7], "col-2": [2, 5, 8],
  "diag-0": [0, 4, 8], "diag-1": [2, 4, 6],
};
const CORNERS_AND_MIDDLE = [0, 2, 4, 6, 8];
// How often the computer plays just anything.
const SLIPS = { medium: 0.5, hard: 0.15 };

export const otherThan = (symbol) => (symbol === "X" ? "O" : "X");

/** The winner and the line that won, "ties" on a full board, or null while the game goes on. */
export function resultOf(board) {
  for (const [line, [a, b, c]] of Object.entries(LINES)) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a], line };
  }
  return board.every(Boolean) ? { winner: "ties" } : null;
}

const freeCells = (board) => [...board.keys()].filter((at) => !board[at]);
const anyOf = (list) => list[Math.floor(Math.random() * list.length)];

// What the board is worth when both play their best from here. Winning soon beats winning late.
function worth(board, symbol, isMyTurn, moves = 0) {
  const result = resultOf(board);
  if (result?.winner === "ties") return 0;
  if (result) return result.winner === symbol ? 10 - moves : moves - 10;
  const mover = isMyTurn ? symbol : otherThan(symbol);
  const worths = freeCells(board).map((at) => worth(board.with(at, mover), symbol, !isMyTurn, moves + 1));
  return isMyTurn ? Math.max(...worths) : Math.min(...worths);
}

export function computerMove(board, symbol, difficulty) {
  const free = freeCells(board);
  if (difficulty === "easy" || (SLIPS[difficulty] && Math.random() < SLIPS[difficulty])) return anyOf(free);
  if (free.length === board.length) return anyOf(CORNERS_AND_MIDDLE);
  const worths = free.map((at) => worth(board.with(at, symbol), symbol, false));
  return free[worths.indexOf(Math.max(...worths))];
}
