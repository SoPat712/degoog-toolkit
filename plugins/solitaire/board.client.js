import { cardId, isRed } from "./rules.client.js";

const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const RANK_KEYS = { 1: "ace", 11: "jack", 12: "queen", 13: "king" };
const SUIT_KEYS = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
// Suit outlines drawn for this deck on a 24-unit grid.
export const SUIT_PATHS = {
  S: "M12 2.2c-2.6 4-8.6 7.4-8.6 11.9 0 2.7 2.1 4.6 4.5 4.6 1.6 0 2.9-.8 3.6-1.9-.2 1.9-1 3.4-2.4 4.9h5.8c-1.4-1.5-2.2-3-2.4-4.9.7 1.1 2 1.9 3.6 1.9 2.4 0 4.5-1.9 4.5-4.6 0-4.5-6-7.9-8.6-11.9z",
  H: "M12 21C6.3 16.7 2.5 13.2 2.5 8.9 2.5 6 4.7 3.8 7.4 3.8c1.9 0 3.6 1 4.6 2.7 1-1.7 2.7-2.7 4.6-2.7 2.7 0 4.9 2.2 4.9 5.1 0 4.3-3.8 7.8-9.5 12.1z",
  D: "M12 2.2c2 3.4 4.6 6.5 7.6 9.8-3 3.3-5.6 6.4-7.6 9.8-2-3.4-4.6-6.5-7.6-9.8 3-3.3 5.6-6.4 7.6-9.8z",
  C: "M7.6 7.4a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0M2.4 13.6a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0M12.8 13.6a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0M10.9 12h2.2c.2 3.7 1 6.5 2.7 9.6H8.2c1.7-3.1 2.5-5.9 2.7-9.6z",
};
const RECYCLE = '<svg class="sol-recycle" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// A longer run fans tighter, so a column never towers over the page.
const WIDEST_FAN = 10;

const suitSvg = (suit, className = "") => `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true"><path d="${SUIT_PATHS[suit]}"/></svg>`;

// `src` names what a press on the card picks up. `down`, `up` and `across` count the
// cards it is fanned out from.
function cardHtml(card, { src, down = 0, up = 0, across = 0 } = {}) {
  const attributes = `data-id="${cardId(card)}" style="--sol-d:${down};--sol-u:${up};--sol-x:${across}"`;
  if (!card.up) return `<div class="sol-c sol-back" ${attributes}></div>`;
  const rank = RANKS[card.rank];
  const middle = card.rank > 10
    ? `<span class="sol-court"><b>${rank}</b>${suitSvg(card.suit)}</span>`
    : suitSvg(card.suit, card.rank === 1 ? "sol-pip sol-ace" : "sol-pip");
  return `<div class="sol-c${isRed(card) ? " sol-red" : ""}" ${attributes} data-up${src ? ` data-src="${src}"` : ""}><span class="sol-ix"><b>${rank}</b>${suitSvg(card.suit)}</span>${middle}</div>`;
}

function drawColumn(element, pile, index) {
  const down = pile.filter((card) => !card.up).length;
  element.innerHTML = pile
    .map((card, at) => cardHtml(card, card.up ? { src: `t${index}:${at}`, down, up: at - down } : { down: at }))
    .join("");
  // The pile is as tall as its fan.
  const fanned = Math.max(0, pile.length - down - 1);
  element.style.setProperty("--sol-pd", down);
  element.style.setProperty("--sol-pu", fanned);
  element.style.setProperty("--sol-fan", fanned > WIDEST_FAN ? (WIDEST_FAN / fanned).toFixed(3) : 1);
}

function drawCards(piles, { stock, waste, foundations, tableau }, drawCount) {
  piles.stock.innerHTML = stock.slice(-3).map((card) => cardHtml(card)).join("") || (waste.length ? RECYCLE : "");
  // Draw 3 fans the last three waste cards; draw 1 stacks two so the next card shows
  // while the top one is dragged.
  const isFanned = drawCount === 3;
  piles.waste.innerHTML = waste.slice(isFanned ? -3 : -2)
    .map((card, at, { length }) => cardHtml(card, { src: at === length - 1 && "w", across: isFanned ? at : 0 }))
    .join("");
  foundations.forEach((pile, index) => {
    piles[`f${index}`].innerHTML = pile.slice(-2)
      .map((card, at, { length }) => cardHtml(card, { src: at === length - 1 && `f${index}` }))
      .join("");
  });
  tableau.forEach((pile, index) => drawColumn(piles[`t${index}`], pile, index));
}

function namePiles(piles, { stock, waste, foundations, tableau }, say) {
  const nameOf = ({ rank, suit }) => say("card", { rank: rank in RANK_KEYS ? say(RANK_KEYS[rank]) : rank, suit: say(SUIT_KEYS[suit]) });
  const name = (key, text) => piles[key].setAttribute("aria-label", text);
  name("stock", stock.length ? say("stock", { count: stock.length }) : say(waste.length ? "stockRecycle" : "stockEmpty"));
  name("waste", waste.length ? say("waste", { card: nameOf(waste.at(-1)) }) : say("wasteEmpty"));
  foundations.forEach((pile, index) => {
    const number = index + 1;
    name(`f${index}`, pile.length ? say("foundation", { number, card: nameOf(pile.at(-1)) }) : say("foundationEmpty", { number }));
  });
  tableau.forEach((pile, index) => {
    const number = index + 1;
    const open = pile.filter(({ up }) => up);
    const hidden = pile.length - open.length;
    const text = pile.length ? say("pile", { number, cards: open.map(nameOf).join(", ") }) : say("pileEmpty", { number });
    name(`t${index}`, hidden ? `${text}, ${say("hidden", { count: hidden })}` : text);
  });
}

function placesIn(board) {
  const cards = [...board.querySelectorAll(".sol-c")];
  return new Map(cards.map((element) => [element.dataset.id, { rect: element.getBoundingClientRect(), isUp: "up" in element.dataset }]));
}

// Each moved card starts where it was drawn before and glides to its new place. A
// card just turned face up flips in place.
function glide(board, before) {
  for (const element of board.querySelectorAll(".sol-c")) {
    const old = before.get(element.dataset.id);
    if (!old) continue;
    const { left, top } = element.getBoundingClientRect();
    const [dx, dy] = [old.rect.left - left, old.rect.top - top];
    const hasMoved = Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;
    if (!hasMoved && (old.isUp || !("up" in element.dataset))) continue;
    element.classList.add("sol-fly");
    const from = hasMoved ? `translate(${dx}px, ${dy}px)` : "scaleX(0.1)";
    const flight = element.animate([{ transform: from }, { transform: "none" }], { duration: 190, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
    flight.onfinish = flight.oncancel = () => element.classList.remove("sol-fly");
  }
}

/** Draws the cards of a game onto the board's piles. */
export function drawBoard(board, piles, { state, drawCount, isMove, say }) {
  const before = isMove && !matchMedia("(prefers-reduced-motion: reduce)").matches ? placesIn(board) : null;
  drawCards(piles, state, drawCount);
  namePiles(piles, state, say);
  if (before) glide(board, before);
}
