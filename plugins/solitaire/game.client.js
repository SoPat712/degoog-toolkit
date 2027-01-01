import { drawBoard } from "./board.client.js";
import * as rules from "./rules.client.js";

const DOUBLE_TAP_MS = 350;
const AUTO_FINISH_MS = 120;
// The top row's piles, and the column of the board each one sits in.
const TOP_ROW = { stock: 0, waste: 1, f0: 3, f1: 4, f2: 5, f3: 6 };

// The game goes on where it was after another search, until the page is loaded again.
let saved = null;

// Piles go by "stock", "waste", "f0" to "f3" and "t0" to "t6", a run of cards by its
// pile and the place it starts at: "t3:2".
function sourceOf(name) {
  if (name === "waste" || name === "w") return { type: "waste" };
  const [index, card] = name.slice(1).split(":").map(Number);
  return { type: name[0] === "f" ? "foundation" : "tableau", index, card };
}
const pileOf = ({ type, index }) => (type === "waste" ? type : type[0] + index);

function asTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const pad = (number) => String(number).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
}

// The pile an arrow key goes to, if there is one.
function neighbor(name, key) {
  const top = Object.keys(TOP_ROW);
  const at = top.indexOf(name);
  if (at >= 0) return { ArrowLeft: top[at - 1], ArrowRight: top[at + 1], ArrowDown: `t${TOP_ROW[name]}` }[key];
  const column = Number(name[1]);
  // Up is the pile above this column, or the nearest one to its left.
  const above = top.findLast((pile) => TOP_ROW[pile] <= column);
  return { ArrowLeft: column > 0 && `t${column - 1}`, ArrowRight: column < 6 && `t${column + 1}`, ArrowUp: above }[key];
}

function overlap(one, other) {
  const width = Math.min(one.right, other.right) - Math.max(one.left, other.left);
  const height = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/** Starts the game in the card, or goes on with it. Returns what stops it. */
export function startSolitaire(card, drawCountInSettings, say) {
  const find = (selector) => card.querySelector(selector);
  const board = find("[data-sol-board]");
  const piles = Object.fromEntries([...board.children].map((pile) => [pile.dataset.solPile, pile]));
  const winPanel = find("[data-sol-win]");
  saved ??= { game: rules.newGame(), drawCount: drawCountInSettings, playedMs: 0 };

  let startedAt = 0;
  let clock = null;
  let autoTimer = null;
  let gesture = null;
  let lastTap = null;

  /* The clock starts on the first move and stops on a win. */

  const playedMs = () => saved.playedMs + (startedAt && Date.now() - startedAt);
  const showTime = () => { find("[data-sol-time]").textContent = asTime(playedMs()); };

  function startClock() {
    if (startedAt) return;
    startedAt = Date.now();
    clock = setInterval(showTime, 500);
  }

  function stopClock() {
    saved.playedMs = playedMs();
    startedAt = 0;
    clearInterval(clock);
  }

  /* What the card shows */

  const announce = (text) => { find("[data-sol-live]").textContent = text; };

  function showWin(isWon) {
    if (winPanel.hidden !== isWon) return;
    winPanel.hidden = !isWon;
    board.classList.toggle("sol-won", isWon);
    if (!isWon) return;
    const summary = say("wonSummary", { moves: saved.game.state.moves, time: asTime(playedMs()) });
    find("[data-sol-win-meta]").textContent = summary;
    announce(`${say("won")} ${summary}`);
    if (card.contains(document.activeElement)) winPanel.querySelector("button").focus();
  }

  function show({ isMove = false } = {}) {
    const { game: { state, history }, drawCount } = saved;
    drawBoard(board, piles, { state, drawCount, isMove, say });
    find("[data-sol-moves]").textContent = state.moves;
    find("[data-sol-action=undo]").disabled = !history.length;
    find("[data-sol-action=auto]").hidden = Boolean(autoTimer) || !rules.canAutoFinish(state, drawCount);
    for (const button of card.querySelectorAll("[data-sol-draw]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.solDraw) === drawCount));
    }
    showWin(rules.isWon(state));
  }

  function refuse(element) {
    announce(say("noMove"));
    element.classList.remove("sol-nope");
    void element.offsetWidth; // Restarts the shake when the same card is tried twice.
    element.classList.add("sol-nope");
    setTimeout(() => element.classList.remove("sol-nope"), 320);
  }

  function focusPile(name) {
    for (const [other, pile] of Object.entries(piles)) pile.tabIndex = other === name ? 0 : -1;
    piles[name].focus();
  }

  /* Moves */

  // Takes the next state, or null for a move the rules don't allow.
  function go(next) {
    if (!next) return false;
    saved.game = rules.play(saved.game, next);
    if (rules.isWon(next)) stopClock();
    else startClock();
    show({ isMove: true });
    showTime();
    return true;
  }

  const stopAuto = () => {
    clearTimeout(autoTimer);
    autoTimer = null;
  };

  function drawCard() {
    stopAuto();
    const hasDrawn = go(rules.draw(saved.game.state, saved.drawCount));
    if (!hasDrawn) refuse(piles.stock);
    return hasDrawn;
  }

  function undo() {
    stopAuto();
    if (!saved.game.history.length) return;
    saved.game = rules.undo(saved.game);
    if (!rules.isWon(saved.game.state)) startClock();
    show({ isMove: true });
  }

  function startOver() {
    stopAuto();
    const hasFocus = card.contains(document.activeElement);
    stopClock();
    Object.assign(saved, { game: rules.newGame(), playedMs: 0 });
    lastTap = null;
    show();
    showTime();
    if (hasFocus) focusPile("stock");
  }

  function finishAlone() {
    if (autoTimer) return;
    const step = () => {
      const next = rules.autoFinishMove(saved.game.state, saved.drawCount);
      // The next step is planned first, so the button stays hidden while this one shows.
      autoTimer = next && !rules.isWon(next) ? setTimeout(step, AUTO_FINISH_MS) : null;
      if (!go(next)) show();
    };
    autoTimer = setTimeout(step, 0);
  }

  // A tap moves the card to its best pile. A second tap at the same spot soon after is
  // the double tap: the first one has already tried the foundations, so it only acts
  // when that one moved nothing. It goes by spot rather than by card, or it would catch
  // whatever card is there now.
  function tap({ from, element, x, y }) {
    const now = Date.now();
    const first = lastTap;
    if (first && now - first.at < DOUBLE_TAP_MS && Math.hypot(x - first.x, y - first.y) < 24) {
      lastTap = null;
      if (!first.hasMoved && !go(rules.foundationMove(saved.game.state, from))) refuse(element);
      return;
    }
    const to = rules.bestMove(saved.game.state, from);
    const hasMoved = Boolean(to) && go(rules.applyMove(saved.game.state, from, to));
    if (!hasMoved) refuse(element);
    lastTap = { at: now, x, y, hasMoved };
  }

  function playWithKeys(name) {
    stopAuto();
    if (name === "stock") {
      if (drawCard()) announce(piles.waste.getAttribute("aria-label"));
      return;
    }
    const move = rules.bestMoveForPile(saved.game.state, sourceOf(name));
    if (move && go(rules.applyMove(saved.game.state, move.from, move.to))) announce(piles[pileOf(move.to)].getAttribute("aria-label"));
    else refuse(piles[name]);
  }

  /* Mouse, pen and touch */

  // The legal pile the dragged card covers most. Columns reach to the bottom of the
  // board, so a short pile still catches a drop below it.
  function dropTarget({ from, cards }) {
    const held = cards[0].getBoundingClientRect();
    const { bottom } = board.getBoundingClientRect();
    return Object.entries(piles)
      .filter(([name]) => name !== "stock" && name !== "waste")
      .map(([name, pile]) => {
        const { left, right, top, bottom: end } = pile.getBoundingClientRect();
        return { to: sourceOf(name), area: overlap(held, { left, right, top, bottom: name[0] === "t" ? Math.max(end, bottom) : end }) };
      })
      .filter(({ area }) => area > 0)
      .sort((one, other) => other.area - one.area)
      .find(({ to }) => rules.applyMove(saved.game.state, from, to))?.to;
  }

  function pickedUp(from) {
    const cards = [...piles[pileOf(from)].children];
    return cards.slice(from.type === "tableau" ? from.card : -1);
  }

  board.addEventListener("pointerdown", (event) => {
    const { target, pointerId, pointerType, button, clientX: x, clientY: y } = event;
    if (gesture || (pointerType === "mouse" && button !== 0)) return;
    const element = target.closest("[data-src]") ?? target.closest("[data-sol-pile=stock]");
    if (!element) return;
    stopAuto();
    const from = element.dataset.src ? sourceOf(element.dataset.src) : null;
    gesture = { pointerId, x, y, element, from, cards: null, slack: pointerType === "mouse" ? 4 : 8 };
    try {
      board.setPointerCapture(pointerId);
    } catch {
      // The pointer is gone already.
    }
  });

  board.addEventListener("pointermove", (event) => {
    if (event.pointerId !== gesture?.pointerId || !gesture.from) return;
    const [dx, dy] = [event.clientX - gesture.x, event.clientY - gesture.y];
    if (!gesture.cards) {
      if (Math.hypot(dx, dy) < gesture.slack) return;
      gesture.cards = pickedUp(gesture.from);
      for (const element of gesture.cards) element.classList.add("sol-lift");
    }
    event.preventDefault();
    for (const element of gesture.cards) element.style.transform = `translate(${dx}px, ${dy}px)`;
  });

  board.addEventListener("pointerup", ({ pointerId }) => {
    if (pointerId !== gesture?.pointerId) return;
    const done = gesture;
    gesture = null;
    if (!done.from) drawCard();
    else if (!done.cards) tap(done);
    else {
      const to = dropTarget(done);
      // Showing the same game again makes the cards glide back home.
      if (!to || !go(rules.applyMove(saved.game.state, done.from, to))) show({ isMove: true });
    }
  });

  board.addEventListener("pointercancel", ({ pointerId }) => {
    if (pointerId !== gesture?.pointerId) return;
    const wasDragging = gesture.cards;
    gesture = null;
    if (wasDragging) show({ isMove: true });
  });

  /* Keyboard: one tab stop for the board, arrow keys between piles, Enter to move. */

  card.addEventListener("keydown", (event) => {
    const { key, ctrlKey, metaKey, shiftKey, target } = event;
    const name = target.closest("[data-sol-pile]")?.dataset.solPile;
    const next = name && neighbor(name, key);
    if ((ctrlKey || metaKey) && !shiftKey && key.toLowerCase() === "z") undo();
    else if (name && (key === "Enter" || key === " ")) playWithKeys(name);
    else if (next) focusPile(next);
    else return;
    event.preventDefault();
  });

  const actions = { new: startOver, undo, auto: finishAlone };
  card.addEventListener("click", ({ target }) => {
    const { solAction, solDraw } = target.closest("[data-sol-action], [data-sol-draw]")?.dataset ?? {};
    if (solAction) actions[solAction]();
    if (!solDraw) return;
    saved.drawCount = Number(solDraw);
    show();
  });

  show();
  showTime();
  if (saved.game.state.moves && !rules.isWon(saved.game.state)) startClock();
  return () => {
    stopAuto();
    stopClock();
  };
}
