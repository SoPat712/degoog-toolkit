const keyOf = (difficulty) => `degoog-ttt-scores-${difficulty}`;

const count = (saved) => {
  const wins = Number(saved);
  return Number.isFinite(wins) && wins > 0 ? Math.min(Number.MAX_SAFE_INTEGER, Math.floor(wins)) : 0;
};

export const NO_SCORES = { X: 0, O: 0, ties: 0 };

export function loadScores(difficulty) {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(difficulty)));
    return { X: count(saved?.X), O: count(saved?.O), ties: count(saved?.ties) };
  } catch {
    return NO_SCORES;
  }
}

export function saveScores(difficulty, scores) {
  try {
    localStorage.setItem(keyOf(difficulty), JSON.stringify(scores));
  } catch {
    // A browser that keeps nothing still counts until the page closes.
  }
}
