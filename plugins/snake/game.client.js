export const BOARDS = {
  Small: { cols: 9, rows: 10 },
  Standard: { cols: 15, rows: 17 },
  Large: { cols: 21, rows: 24 },
};

export const DIRECTIONS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const isSame = (one, other) => one.x === other.x && one.y === other.y;

export const cellSize = ({ cols, rows }) => Math.max(12, Math.min(22, Math.floor(360 / cols), Math.floor(400 / rows)));

function freeCell({ cols, rows, snake }) {
  const free = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!snake.some((part) => isSame(part, { x, y }))) free.push({ x, y });
    }
  }
  return free[Math.floor(Math.random() * free.length)];
}

// `phase` is "ready", "on", "lost" or "won".
export function newGame(board, now) {
  const { cols, rows } = BOARDS[board];
  const y = Math.floor(rows / 2);
  const snake = [0, 1, 2].map((behind) => ({ x: Math.floor(cols / 2) - behind, y }));
  return {
    cols, rows, cell: cellSize(BOARDS[board]), phase: "ready", score: 0, apple: freeCell({ cols, rows, snake }),
    snake, snakeBefore: snake, movedAt: now, direction: DIRECTIONS.right, turns: [], mercyUntil: 0, crumbs: [],
  };
}

// Up to three turns wait for their move. Returns whether this one counts.
export function turn(game, direction) {
  const from = game.turns.at(-1) ?? game.direction;
  const isTurn = from.x !== direction.x && from.y !== direction.y;
  if (game.turns.length >= 3 || !isTurn) return false;
  game.turns.push(direction);
  return true;
}

function crumbsAt({ x, y }, cell) {
  return Array.from({ length: 12 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 3.5;
    return {
      x: x * cell + cell / 2, y: y * cell + cell / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      alpha: 1, fade: 0.02 + Math.random() * 0.03, size: 2 + Math.random() * 3,
    };
  });
}

// One cell further. Returns whether the snake ate the apple.
export function move(game, now, speedMs) {
  const { snake, apple, cols, rows } = game;
  game.snakeBefore = [...snake];
  game.movedAt = now;
  game.direction = game.turns.shift() ?? game.direction;
  const head = { x: snake[0].x + game.direction.x, y: snake[0].y + game.direction.y };
  const isEating = isSame(head, apple);
  // The tail moves out of its cell on this move unless the snake is about to grow.
  const inTheWay = isEating ? snake : snake.slice(0, -1);
  if (head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows || inTheWay.some((part) => isSame(part, head))) {
    // The snake waits a move before it crashes, so a turn at the last moment still saves it.
    if (!game.mercyUntil) game.mercyUntil = now + Math.max(14, speedMs * 0.28);
    else if (now >= game.mercyUntil) game.phase = "lost";
    return false;
  }
  game.mercyUntil = 0;
  snake.unshift(head);
  if (!isEating) {
    snake.pop();
    return false;
  }
  game.score += 10;
  game.crumbs.push(...crumbsAt(apple, game.cell));
  if (snake.length === cols * rows) game.phase = "won";
  else game.apple = freeCell(game);
  return true;
}

export function scatterCrumbs(game) {
  game.crumbs = game.crumbs
    .map((crumb) => ({ ...crumb, x: crumb.x + crumb.vx, y: crumb.y + crumb.vy, alpha: crumb.alpha - crumb.fade }))
    .filter(({ alpha }) => alpha > 0);
}
