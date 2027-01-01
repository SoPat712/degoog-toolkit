// The rules of Klondike, over plain data.
//
// A state is { stock, waste, foundations: 4 piles, tableau: 7 piles, moves }. Piles
// list cards bottom to top. Cards are { suit, rank, up } and are never changed, so a
// move copies only the piles it touches and earlier states stay valid for undo.
//
// Sources are { type: "waste" }, { type: "foundation", index } or { type: "tableau",
// index, card }, where card is the position the run starts at. Targets are
// { type: "foundation" | "tableau", index }.

export const SUITS = ["S", "H", "D", "C"];

export const cardId = ({ suit, rank }) => suit + rank;
export const isRed = ({ suit }) => suit === "H" || suit === "D";
const turned = (card, up) => ({ ...card, up });

function shuffled(cards, random) {
  const mixed = [...cards];
  for (let at = mixed.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1));
    [mixed[at], mixed[other]] = [mixed[other], mixed[at]];
  }
  return mixed;
}

// Pile n gets n cards with only the last face up; the other 24 are the stock.
export function deal(random = Math.random) {
  const deck = SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, at) => ({ suit, rank: at + 1, up: false })));
  const stock = shuffled(deck, random);
  const tableau = Array.from({ length: 7 }, (_, index) => {
    const pile = stock.splice(0, index + 1);
    return pile.with(-1, turned(pile.at(-1), true));
  });
  return { stock, waste: [], foundations: [[], [], [], []], tableau, moves: 0 };
}

const fits = (card, under) => isRed(under) !== isRed(card) && under.rank === card.rank + 1;

function canPlaceOnTableau(card, pile) {
  const top = pile.at(-1);
  return top ? top.up && fits(card, top) : card.rank === 13;
}

function canPlaceOnFoundation(card, pile) {
  const top = pile.at(-1);
  return top ? top.suit === card.suit && card.rank === top.rank + 1 : card.rank === 1;
}

function movableCards(state, from) {
  if (from.type === "waste") return state.waste.slice(-1);
  if (from.type === "foundation") return state.foundations[from.index].slice(-1);
  const run = state.tableau[from.index].slice(from.card);
  return run.every((card, at) => card.up && (!at || fits(card, run[at - 1]))) ? run : [];
}

/** The next state, or null when the move breaks the rules. */
export function applyMove(state, from, to) {
  const cards = movableCards(state, from);
  if (!cards.length) return null;
  const isUp = to.type === "foundation";
  if (isUp && (cards.length > 1 || from.type === "foundation" || !canPlaceOnFoundation(cards[0], state.foundations[to.index]))) return null;
  if (!isUp && !canPlaceOnTableau(cards[0], state.tableau[to.index])) return null;

  const next = { ...state, foundations: [...state.foundations], tableau: [...state.tableau], moves: state.moves + 1 };
  if (from.type === "waste") next.waste = state.waste.slice(0, -1);
  else if (from.type === "foundation") next.foundations[from.index] = state.foundations[from.index].slice(0, -1);
  else {
    const rest = state.tableau[from.index].slice(0, from.card);
    // Uncovering a face-down card turns it over as part of the same move.
    next.tableau[from.index] = rest.length ? rest.with(-1, turned(rest.at(-1), true)) : rest;
  }
  const piles = isUp ? next.foundations : next.tableau;
  piles[to.index] = [...piles[to.index], ...cards];
  return next;
}

// Turns 1 or 3 cards from the stock onto the waste, or turns an empty stock's waste
// back over. Three cards flip as a packet, so the third becomes the top.
export function draw(state, drawCount) {
  const { stock, waste, moves } = state;
  if (stock.length) {
    const packet = stock.slice(-drawCount).reverse().map((card) => turned(card, true));
    return { ...state, stock: stock.slice(0, -drawCount), waste: [...waste, ...packet], moves: moves + 1 };
  }
  if (!waste.length) return null;
  return { ...state, stock: waste.toReversed().map((card) => turned(card, false)), waste: [], moves: moves + 1 };
}

const foundationFor = (state, card) => state.foundations.findIndex((pile) => canPlaceOnFoundation(card, pile));

// Where a tap sends cards: a lone card goes up to a foundation when it can, otherwise
// onto the next tableau pile to the right that takes it. An empty pile is the last
// resort, and never for a king that already starts its pile.
export function bestMove(state, from) {
  const cards = movableCards(state, from);
  if (!cards.length) return null;
  if (cards.length === 1 && from.type !== "foundation") {
    const index = foundationFor(state, cards[0]);
    if (index >= 0) return { type: "foundation", index };
  }
  const isTableau = from.type === "tableau";
  const first = isTableau ? from.index + 1 : 0;
  const open = Array.from({ length: 7 }, (_, step) => (first + step) % 7)
    .filter((index) => canPlaceOnTableau(cards[0], state.tableau[index]));
  const index = open.find((at) => state.tableau[at].length) ?? (isTableau && from.card === 0 ? undefined : open[0]);
  return index === undefined ? null : { type: "tableau", index };
}

export function foundationMove(state, from) {
  const cards = movableCards(state, from);
  const index = cards.length === 1 ? foundationFor(state, cards[0]) : -1;
  return index < 0 ? null : applyMove(state, from, { type: "foundation", index });
}

// Enter on a pile: its top card up to a foundation, else the longest run that fits
// somewhere, so moving it uncovers as much as possible.
export function bestMoveForPile(state, pile) {
  if (pile.type !== "tableau") {
    const to = bestMove(state, pile);
    return to && { from: pile, to };
  }
  const cards = state.tableau[pile.index];
  if (!cards.length) return null;
  const starts = [cards.length - 1, ...cards.keys()].map((card) => ({ ...pile, card }));
  const index = foundationFor(state, cards.at(-1));
  if (index >= 0) return { from: starts[0], to: { type: "foundation", index } };
  for (const from of starts.slice(1)) {
    const to = bestMove(state, from);
    if (to) return { from, to };
  }
  return null;
}

export const isWon = ({ foundations }) => foundations.every(({ length }) => length === 13);

// One auto-finish step: any card that can go up to a foundation, else a draw.
export function autoFinishMove(state, drawCount) {
  const ends = state.tableau.map((pile, index) => ({ type: "tableau", index, card: pile.length - 1 }));
  for (const from of [{ type: "waste" }, ...ends.filter(({ card }) => card >= 0)]) {
    const next = foundationMove(state, from);
    if (next) return next;
  }
  return draw(state, drawCount);
}

// Offered once nothing is face down and a dry run shows that foundation moves and
// draws alone clear the board. Draw 3 can stall, so the run gives up after two
// passes through the stock without progress.
export function canAutoFinish(state, drawCount) {
  if (isWon(state) || state.tableau.flat().some(({ up }) => !up)) return false;
  let current = state;
  let idle = 0;
  while (!isWon(current)) {
    const next = autoFinishMove(current, drawCount);
    if (!next) return false;
    idle = next.foundations.flat().length > current.foundations.flat().length ? 0 : idle + 1;
    if (idle > 2 * (next.stock.length + next.waste.length) + 2) return false;
    current = next;
  }
  return true;
}

// A game keeps every earlier state, so undo steps back through them.
export const newGame = (random) => ({ state: deal(random), history: [] });
export const play = (game, state) => (state ? { state, history: [...game.history, game.state] } : game);
export const undo = (game) => (game.history.length ? { state: game.history.at(-1), history: game.history.slice(0, -1) } : game);
