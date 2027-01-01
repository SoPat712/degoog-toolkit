const language = () => document.documentElement.lang || navigator.language || "en";

export const integer = value => new Intl.NumberFormat(language(), { maximumFractionDigits: 0 }).format(value);
export const decimal = value => value == null ? "—" : new Intl.NumberFormat(language(), { maximumFractionDigits: 1 }).format(value);
export const percent = value => value == null ? "—" : `${decimal(value)}%`;
export const duration = value => value == null ? "—" : value >= 1000 ? `${decimal(value / 1000)} s` : `${integer(value)} ms`;
export const percentile = value => value ? `${value.overflow ? ">" : "≤"} ${duration(value.overflow ? 600000 : value.ms)}` : "—";
export const time = value => new Date(value).toLocaleTimeString(language(), { hour: "2-digit", minute: "2-digit" });
export const date = value => new Date(value).toLocaleString(language(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

// Search types are lowercase IDs ("web", "images"); show them in sentence case.
export const typeLabel = value => value ? value.charAt(0).toLocaleUpperCase(language()) + value.slice(1) : value;

// Two engines can share a name. Where they come from tells them apart, or their ID when that is the same too.
export const kindOf = ({ id, twin, type }, origins) => (twin && id ? `${origins?.get(id) || id.replace(/-engine$/, "")} · ` : "") + typeLabel(type);
