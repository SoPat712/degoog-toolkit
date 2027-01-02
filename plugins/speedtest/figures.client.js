export const tenths = (value) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : 0);

export const inMs = (value) => (Number.isFinite(value) && value > 0 ? `${Math.round(value)} ms` : "--");

export const inMbps = (value) => (value > 0 ? `${value.toFixed(1)} Mbps` : "--");

/** A speed as the card shows it, the same in every language. */
export const inFigures = (mbps) => (mbps > 0 ? mbps : 0).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
