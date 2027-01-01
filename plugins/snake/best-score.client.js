const KEY = "degoog-snake-highscore";

export function loadBest() {
  try {
    return Math.max(0, parseInt(localStorage.getItem(KEY), 10) || 0);
  } catch {
    return 0;
  }
}

export function saveBest(score) {
  try {
    localStorage.setItem(KEY, score);
  } catch {
    // It counts until the page closes.
  }
}
