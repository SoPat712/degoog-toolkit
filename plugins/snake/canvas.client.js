function dot(pen, { x, y }, radius, color) {
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fillStyle = color;
  pen.fill();
}

function line(pen, points, width, color) {
  pen.beginPath();
  points.forEach(({ x, y }, at) => (at ? pen.lineTo(x, y) : pen.moveTo(x, y)));
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke();
}

function glowing(pen, blur, color, draw) {
  pen.shadowBlur = blur;
  pen.shadowColor = color;
  draw();
  pen.shadowBlur = 0;
}

function paintGround(pen, { cols, rows, cell }) {
  const [width, height] = [cols * cell, rows * cell];
  pen.clearRect(0, 0, width, height);
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      pen.fillStyle = (x + y) % 2 ? "rgba(0, 0, 0, 0.15)" : "rgba(255, 255, 255, 0.02)";
      pen.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const gridLine = (...points) => line(pen, points, 1, "rgba(255, 255, 255, 0.05)");
  for (let x = 0; x <= width; x += cell) gridLine({ x, y: 0 }, { x, y: height });
  for (let y = 0; y <= height; y += cell) gridLine({ x: 0, y }, { x: width, y });
}

function paintSnake(pen, { cell, snake, snakeBefore, turns, direction }, share) {
  const between = (from, to) => (from + (to - from) * share) * cell + cell / 2;
  const parts = snake.map((part, at) => {
    const before = snakeBefore[at] ?? part;
    return { x: between(before.x, part.x), y: between(before.y, part.y) };
  });
  const radius = cell * 0.42;
  pen.lineCap = "round";
  pen.lineJoin = "round";
  glowing(pen, 8, "rgba(5, 150, 105, 0.45)", () => line(pen, parts, radius * 2, "#047857"));
  line(pen, parts, radius * 0.9, "rgba(110, 231, 183, 0.22)");
  const [head] = parts;
  glowing(pen, 8, "rgba(52, 211, 153, 0.6)", () => dot(pen, head, radius + 1, "#34d399"));

  const facing = turns[0] ?? direction;
  const eye = 3;
  pen.fillStyle = "#0f172a";
  for (const side of [radius * 0.42, radius * -0.42]) {
    const x = head.x + facing.x * radius * 0.45 + facing.y * side;
    const y = head.y + facing.y * radius * 0.45 - facing.x * side;
    pen.fillRect(x - eye / 2, y - eye / 2, eye, eye);
  }
}

// `share` is how much of the last move is done, from 0 to 1.
export function paint(canvas, game, share) {
  const pen = canvas.getContext("2d");
  const { apple, cell, crumbs, phase } = game;
  paintGround(pen, game);
  if (phase !== "ready") {
    const middle = { x: apple.x * cell + cell / 2, y: apple.y * cell + cell / 2 };
    glowing(pen, 10, "rgba(248, 113, 113, 0.8)", () => dot(pen, middle, cell / 2 - 2, "#f87171"));
  }
  paintSnake(pen, game, share);
  for (const crumb of crumbs) dot(pen, crumb, crumb.size, `rgba(248, 113, 113, ${crumb.alpha})`);
}
