const LEVELS = {
  easy: { rows: 8, cols: 8, mines: 10 },
  medium: { rows: 12, cols: 12, mines: 20 },
  hard: { rows: 15, cols: 15, mines: 40 },
};
const MOST_TRIES = 80;

const isNextTo = (cell, other) => cell !== other && Math.abs(cell.row - other.row) <= 1 && Math.abs(cell.col - other.col) <= 1;

export function newBoard(level) {
  const { rows, cols, mines } = LEVELS[level];
  const cells = Array.from({ length: rows * cols }, (_, at) => ({
    row: Math.floor(at / cols), col: at % cols, isMine: false, isOpen: false, isFlagged: false, minesAround: 0,
  }));
  for (const cell of cells) cell.neighbors = cells.filter((other) => isNextTo(cell, other));
  return { rows, cols, mines, cells };
}

function scatterMines({ rows, cols, mines, cells }, start) {
  for (const cell of cells) cell.isMine = false;
  let left = mines;
  while (left > 0) {
    const row = Math.floor(Math.random() * rows);
    const cell = cells[row * cols + Math.floor(Math.random() * cols)];
    if (cell.isMine || cell === start || isNextTo(cell, start)) continue;
    cell.isMine = true;
    left -= 1;
  }
  for (const cell of cells) cell.minesAround = cell.neighbors.filter(({ isMine }) => isMine).length;
}

// Whether flagging what has to be a mine and opening what can't be one is enough to clear the board.
function isSolvable({ cells }, start) {
  const open = new Set();
  const flagged = new Set();
  const openUp = (cell) => {
    if (open.has(cell) || flagged.has(cell) || cell.isMine) return;
    open.add(cell);
    if (!cell.minesAround) cell.neighbors.forEach(openUp);
  };
  openUp(start);
  let known;
  do {
    known = open.size + flagged.size;
    for (const cell of open) {
      const hidden = cell.neighbors.filter((other) => !open.has(other) && !flagged.has(other));
      const minesLeft = cell.minesAround - cell.neighbors.filter((other) => flagged.has(other)).length;
      if (minesLeft === hidden.length) hidden.forEach((other) => flagged.add(other));
      else if (minesLeft === 0) hidden.forEach(openUp);
    }
  } while (open.size + flagged.size > known);
  return cells.every((cell) => cell.isMine || open.has(cell));
}

/** Lays the mines after the first press, so that it opens an area and nobody has to guess later. */
export function layMines(board, start) {
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    scatterMines(board, start);
    if (isSolvable(board, start)) return;
  }
  scatterMines(board, start);
}
