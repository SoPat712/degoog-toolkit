// Keeps the card of a game up to date while it's on.
import { watchArrivals } from "./arrivals.client.js";
import { writeClock } from "./times.client.js";

const LIMIT_MS = 12_000;

const inTime = (answer) => Promise.race([
  answer,
  new Promise((_, reject) => setTimeout(reject, LIMIT_MS, new Error("The answer took too long"))),
]);

/** Shows another game of the card. Without a `gameId` the server picks it. Only the newest question may answer. */
export async function showGame({ el, state, api }, card, gameId) {
  if (!card.query || (state.asked && state.asked.gameId === gameId)) return;
  const asked = { gameId };
  state.asked = asked;
  let waitMs = card.refreshMs;
  try {
    const { query, lang, defaultGameId } = card;
    const answer = await inTime(api("refresh", { query, lang, ...(gameId && { eventId: gameId }), ...(defaultGameId && { defaultEventId: defaultGameId }) }));
    if (state.asked !== asked) return;
    waitMs = Number(answer.retryAfterMs) || waitMs;
    if (answer.card) {
      const show = watchArrivals(el, card, answer.card);
      Object.assign(state, { card: answer.card, turn: (state.turn ?? 0) + 1 });
      queueMicrotask(show);
    }
  } catch {
    // The card stays as it is. The next try comes after the usual wait.
  }
  if (state.asked === asked) Object.assign(state, { asked: null, nextAt: Date.now() + waitMs });
}

/** Asks for the card again, unless an answer is on its way. */
export const refresh = (ctx, card) => ctx.state.asked || showGame(ctx, card, card.gameId);

/** Counts the clocks of a live game down and asks again when its answer is old. */
export function keepLive(ctx, cardNow) {
  const { el, state } = ctx;
  let counted = 0;
  let turn = state.turn;
  const timer = setInterval(() => {
    const card = cardNow();
    if (turn !== state.turn) [counted, turn] = [0, state.turn];
    if (!card.isLive) return;
    counted += 1;
    for (const status of el.querySelectorAll("[data-live-seconds]")) {
      const { livePrefix, liveSeconds } = status.dataset;
      const clock = writeClock(Math.max(0, liveSeconds - counted));
      // The text node is kept, so that the next answer still finds it.
      status.querySelector(".sports-slot__live-status-text").firstChild.nodeValue = livePrefix ? `${livePrefix} • ${clock}` : clock;
    }
    if (card.isRefreshable && card.refreshMs && Date.now() >= state.nextAt) refresh(ctx, card);
  }, 1000);
  return () => clearInterval(timer);
}
