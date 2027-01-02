import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { move, newGame, turn } from "./game.client.js";
import { makeSounds } from "./sounds.client.js";
import { slot } from "./index.js";

test("the slot needs game intent, not a bare animal name", () => {
  for (const query of ["play snake", "play snake!", "snake game", "play a game of snake", "jugar serpiente"]) {
    assert.equal(slot.trigger(query), true, query);
  }
  for (const query of ["snake", "serpent", "Snake?", "snakes", "snake plant", "snake game strategy", "!snakeoil"]) {
    assert.equal(slot.trigger(query), false, query);
  }
});

async function loadGame() {
  const marker = "var observer = new MutationObserver(checkWidget);";
  const source = (await readFile(new URL("./card.js", import.meta.url), "utf8")).replace(
    marker,
    `globalThis.__game = { state, updateSnake, startGame, initFromWidget };\n${marker}`,
  );
  assert.ok(source.includes("globalThis.__game"), "test hook installed");
  const attributes = {
    "data-initial-speed": "145", "data-grid-cols": "15", "data-grid-rows": "17",
    "data-cell-px": "22", "data-board-preset": "standard",
  };
  const widget = {
    isConnected: true, querySelector: () => null, querySelectorAll: () => [],
    getAttribute: (name) => attributes[name] ?? null, setAttribute() {}, focus() {},
  };
  const clock = { now: 0 };
  const context = {
    document: { addEventListener() {}, querySelector: () => widget, body: {} },
    window: {}, console, MutationObserver: class { observe() {} },
    performance: { now: () => clock.now }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    localStorage: { getItem: () => null, setItem() {} },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const game = context.__game;
  game.initFromWidget(widget);
  game.startGame();
  return { game, clock };
}

const DIRECTIONS = { up: { x: 0, y: -1 }, left: { x: -1, y: 0 } };

// Both versions of the game: where the snake is after a move at each of these times, and whether it crashed.
const MOVES = {
  async old({ snake, way, times }) {
    const { game: { state, updateSnake }, clock } = await loadGame();
    Object.assign(state, { snake, direction: DIRECTIONS[way], directionQueue: [], apple: { x: 10, y: 10 } });
    for (const now of times) {
      clock.now = now;
      updateSnake();
    }
    return { snake: state.snake.map(({ x, y }) => ({ x, y })), hasCrashed: state.gameOver };
  },
  async new({ snake, way, times }) {
    const game = { ...newGame("Standard", 0), phase: "on", snake, direction: DIRECTIONS[way], apple: { x: 10, y: 10 } };
    for (const now of times) move(game, now, 145);
    return { snake: game.snake, hasCrashed: game.phase === "lost" };
  },
};

for (const [version, play] of Object.entries(MOVES)) {
  test(`${version} version: moving into the cell the tail is leaving is not a collision`, async () => {
    // Head (2,2) turns left into (1,2), which the tail vacates on this tick.
    const snake = [{ x: 2, y: 2 }, { x: 2, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 2 }];
    const after = await play({ snake, way: "left", times: [1000] });
    assert.equal(after.hasCrashed, false);
    assert.deepEqual(after.snake[0], { x: 1, y: 2 });
    assert.equal(after.snake.length, 4);
  });

  test(`${version} version: running into the body still ends the game`, async () => {
    // Head (2,2) turns up into (2,1), which stays occupied by the body.
    const snake = [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 1 }];
    assert.equal((await play({ snake: [...snake], way: "up", times: [1000] })).hasCrashed, false, "there is time for one more turn");
    assert.equal((await play({ snake: [...snake], way: "up", times: [1000, 1100] })).hasCrashed, true);
  });
}

test("the last apple wins the game", () => {
  const game = newGame("Small", 0);
  const cells = Array.from({ length: 90 }, (_, at) => ({ x: at % 9, y: Math.floor(at / 9) }));
  // Everywhere but in the corner, with the head next to it.
  Object.assign(game, { phase: "on", snake: cells.slice(0, -1).reverse(), apple: cells.at(-1) });
  assert.equal(move(game, 1000, 145), true);
  assert.deepEqual([game.phase, game.score, game.snake.length], ["won", 10, 90]);
});

test("three turns wait for their move, and going back is none", () => {
  const game = newGame("Standard", 0);
  const { up, down, left, right } = { ...DIRECTIONS, down: { x: 0, y: 1 }, right: { x: 1, y: 0 } };
  assert.deepEqual([left, right, up, down, left, down, right].map((way) => turn(game, way)), [false, false, true, false, true, true, false]);
});

test("a muted game is still muted on the next visit", () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) };
  const visit = (use) => {
    const sounds = makeSounds();
    use?.(sounds);
    sounds.close();
    return sounds.isOn();
  };
  assert.equal(visit(), true);
  assert.equal(visit((sounds) => sounds.toggle()), false);
  assert.equal(visit(), false);
});
