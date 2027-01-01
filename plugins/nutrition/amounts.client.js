// How amounts are written, on the server and in the browser.
export function roundAmount(value) {
  if (!Number.isFinite(value)) return "";
  if (value >= 100) return String(Math.round(value));
  if (value >= 10) return String(Math.round(value * 10) / 10).replace(/\.0$/, "");
  return String(Math.round(value * 100) / 100).replace(/(\.\d)0$/, "$1").replace(/\.0$/, "");
}

export const amountText = (value, unit) => (unit ? `${roundAmount(value)} ${unit}` : String(Math.round(value)));
export const dvText = (value, dv) => `${Math.round((value / dv) * 100)}%`;
