import { layMines, newBoard } from "./board.client.js";
import { makeSounds } from "./sounds.client.js";

const LONGEST_S = 999;
const threeDigits = (number) => String(Math.max(0, Math.min(LONGEST_S, number))).padStart(3, "0");

/** Starts the game in the card. Returns what stops it. */
export function startGame(card, say) {
  const find = (selector) => card.querySelector(selector);
  const grid = find("[data-ms-grid]");
  const face = find("[data-ms-face]");
  const flagButton = find("[data-ms-action=toggle-flag]");
  const soundButton = find("[data-ms-action=toggle-sound]");
  const levelButtons = [...card.querySelectorAll(".ms-diff-btn")];
  const sounds = makeSounds();

  let level = "easy";
  let board;
  let cellOf;
  let outcome; // "won" or "lost"
  let isStarted;
  let isFlagging;
  let seconds;
  let clock = null;

  const nameOf = ({ row, col }) => say("cellPosition", { row: row + 1, column: col + 1 });
  const showFace = () => { face.textContent = { won: "😎", lost: "😵" }[outcome] ?? "🙂"; };

  function showCounters() {
    const flags = board.cells.filter(({ isFlagged }) => isFlagged).length;
    find("[data-ms-mines-display]").textContent = threeDigits(board.mines - flags);
    find("[data-ms-timer-display]").textContent = threeDigits(seconds);
    showFace();
  }

  function showFlagging() {
    flagButton.setAttribute("aria-pressed", String(isFlagging));
    flagButton.classList.toggle("ms-flagging", isFlagging);
    find(".ms-flag-mode-text").textContent = say(isFlagging ? "flagModeOn" : "flagModeOff");
  }

  function showSound() {
    soundButton.setAttribute("aria-pressed", String(sounds.isOn()));
    soundButton.classList.toggle("ms-muted", !sounds.isOn());
    find(".ms-sound-text").textContent = say(sounds.isOn() ? "soundOn" : "soundOff");
  }

  const stopClock = () => clearInterval(clock);

  function startClock() {
    const start = Date.now();
    clock = setInterval(() => {
      seconds = Math.min(LONGEST_S, Math.floor((Date.now() - start) / 1000));
      showCounters();
      if (seconds === LONGEST_S) stopClock();
    }, 250);
  }

  function drawCell(cell) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ms-cell ms-unrevealed";
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", nameOf(cell));
    cell.el = button;
    cellOf.set(button, cell);
    return button;
  }

  function startOver() {
    stopClock();
    board = newBoard(level);
    cellOf = new Map();
    outcome = null;
    isStarted = false;
    isFlagging = false;
    seconds = 0;
    grid.style.setProperty("--ms-cols", board.cols);
    grid.style.setProperty("--ms-rows", board.rows);
    grid.replaceChildren(...board.cells.map(drawCell));
    showFlagging();
    showSound();
    showCounters();
  }

  // A cell without mines around it opens its whole area.
  function uncover(cell) {
    if (cell.isOpen || cell.isFlagged) return;
    cell.isOpen = true;
    const { el, minesAround } = cell;
    el.className = "ms-cell ms-revealed";
    el.disabled = true;
    el.setAttribute("aria-label", `${nameOf(cell)}: ${minesAround || say("empty")}`);
    if (minesAround) {
      el.textContent = minesAround;
      el.classList.add(`ms-num-${minesAround}`);
    } else {
      cell.neighbors.forEach(uncover);
    }
  }

  function open(cell) {
    if (outcome || cell.isOpen || cell.isFlagged) return;
    if (!isStarted) {
      isStarted = true;
      layMines(board, cell);
      startClock();
    }
    if (cell.isMine) return lose(cell);
    uncover(cell);
    if (board.cells.every(({ isMine, isOpen }) => isMine || isOpen)) win();
  }

  function flag(cell) {
    if (outcome || cell.isOpen) return;
    cell.isFlagged = !cell.isFlagged;
    if (cell.isFlagged) sounds.flag();
    else sounds.unflag();
    cell.el.classList.toggle("ms-flagged", cell.isFlagged);
    cell.el.setAttribute("aria-label", cell.isFlagged ? `${nameOf(cell)}: ${say("flagged")}` : nameOf(cell));
    showCounters();
  }

  function lose(exploded) {
    outcome = "lost";
    stopClock();
    sounds.explode();
    sounds.lose();
    for (const { el, isMine, isFlagged } of board.cells) {
      el.disabled = true;
      if (isMine) el.className = "ms-cell ms-mine";
      else if (isFlagged) el.textContent = "❌";
    }
    exploded.el.className = "ms-cell ms-exploded";
    showCounters();
  }

  function win() {
    outcome = "won";
    stopClock();
    sounds.win();
    for (const cell of board.cells) {
      if (!cell.isMine) continue;
      cell.isFlagged = true;
      cell.el.classList.add("ms-flagged");
    }
    showCounters();
  }

  function press(cell) {
    if (isFlagging) return flag(cell);
    if (!cell.isOpen && !cell.isFlagged && !cell.isMine) sounds.reveal();
    open(cell);
  }

  function pickLevel(button) {
    level = button.dataset.difficulty;
    for (const other of levelButtons) {
      other.classList.toggle("ms-active", other === button);
      other.setAttribute("aria-pressed", String(other === button));
    }
    startOver();
  }

  const actions = {
    "toggle-flag"() {
      isFlagging = !isFlagging;
      showFlagging();
    },
    "toggle-sound"() {
      sounds.toggle();
      showSound();
      if (sounds.isOn()) sounds.reveal();
    },
    reset: startOver,
  };

  card.addEventListener("click", ({ target }) => {
    const button = target.closest("button");
    if (!button) return;
    sounds.wake();
    if (cellOf.has(button)) press(cellOf.get(button));
    else if (button === face) startOver();
    else if (button.dataset.difficulty) pickLevel(button);
    else actions[button.dataset.msAction]();
  });
  grid.addEventListener("contextmenu", (event) => {
    const cell = cellOf.get(event.target);
    if (!cell) return;
    event.preventDefault();
    sounds.wake();
    flag(cell);
  });
  grid.addEventListener("mousedown", ({ target }) => {
    const cell = cellOf.get(target);
    if (cell && !outcome && !cell.isOpen && !cell.isFlagged) face.textContent = "😮";
  });
  // The button may be let go anywhere.
  document.addEventListener("mouseup", showFace);
  startOver();

  return () => {
    stopClock();
    sounds.close();
    document.removeEventListener("mouseup", showFace);
  };
}
