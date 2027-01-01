import { UPDATE_SECONDS, live, MARKET_STATES, findStock, asksForStock, load, configure, trendOf, keyNumbers, isMarketOpen, round } from "../quotes.ts";
import { formatChange, formatPercent, formatPrice } from "../prices.client.js";

export { routes } from "../quotes.ts";

let templateHtml = "";
let sparklineSequence = 0;

function t(key) {
  return `{{ t:plugin-stocks.${key} }}`;
}

const PLUGIN_NAME = "Stocks";
export const slot = {
  id: "stocks",
  name: PLUGIN_NAME,
  description:
    "Shows no-key stock quotes for explicit ticker and company-share queries using server-side Yahoo Finance data with Stooq fallback.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  waitForResults: true,
  settingsSchema: [
    {
      key: "liveUpdates",
      label: "Live price updates",
      type: "toggle",
      default: "true",
      description:
        "Refresh the quote while the card is visible (uses extra Yahoo Finance requests).",
    },
    {
      key: "liveUpdateIntervalSeconds",
      label: "Update interval (seconds)",
      type: "select",
      options: UPDATE_SECONDS.map(String),
      default: "10",
      description: "How often to poll for a fresh price when live updates are on.",
    },
  ],

  configure,

  async init(ctx) {
    templateHtml = ctx?.template || "";
    if (!templateHtml && typeof ctx?.readFile === "function") {
      templateHtml = await ctx.readFile("template.html");
    }
    await load(ctx);
  },

  trigger: asksForStock,

  async execute(query, context) {
    const quote = await findStock(query, context);
    return quote ? { title: "", html: renderQuote(quote) } : { html: "" };
  },
};

export default slot;

function renderQuote(quote) {
  const trend = trendOf(quote.change);
  const replacements = {
    trend,
    symbol: escapeHtml(quote.symbol),
    symbol_attr: escapeAttr(quote.symbol),
    company: escapeHtml(quote.name),
    price: escapeHtml(formatPrice(quote.price, quote.priceHint)),
    currency: escapeHtml(quote.currency || "Quote"),
    price_hint: Number.isFinite(quote.priceHint)
      ? escapeAttr(String(quote.priceHint))
      : "",
    change: escapeHtml(formatChange(quote.change, quote.changePercent)),
    exchange: escapeHtml(quote.exchange || "Exchange unavailable"),
    source_label: escapeHtml(quote.sourceLabel || t("sourceLabel")),
    source_url: escapeHtml(quote.sourceUrl),
    sparkline: renderSparkline(quote.chartPoints, trend, quote.chartLabel),
    mini: renderMiniLine(quote.chartPoints),
    stats: renderStats(quote, trend),
    details: renderDetails(quote),
    live_updates: live.isOn ? "true" : "false",
    market_open: String(isMarketOpen(quote.marketStateCode) ?? ""),
    live_interval_ms: String(live.everyMs),
    initial_price: escapeAttr(String(quote.price)),
    initial_chart: escapeAttr(JSON.stringify({
      ok: true,
      symbol: quote.symbol,
      period: "1d",
      label: "1D",
      currency: quote.currency || "",
      priceHint: quote.priceHint,
      previousClose: quote.previousClose,
      asOf: quote.asOf,
      points: quote.chartPoints || [],
    })),
  };

  if (!templateHtml) {
    return `<div class="stocks-card"><strong>${replacements.symbol}</strong> ${replacements.price}</div>`;
  }

  let html = templateHtml;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.replaceAll(`{{${key}}}`, value);
  }
  return html;
}

function renderStats(quote, _trend) {
  if (!quote.price || !quote.chartPoints || quote.chartPoints.length < 2) return "";
  const priceHint = quote.priceHint;
  const change = quote.change;
  const changePercent = quote.changePercent;
  const sign = change >= 0 ? "+" : "";
  const trendClass = change >= 0 ? "stocks-chart-stat-value--up" : "stocks-chart-stat-value--down";
  
  const prices = quote.chartPoints.map((p) => Number(p.price)).filter(Number.isFinite);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const last = prices[prices.length - 1];
  // No previous close (an IPO's first day, Stooq "N/D") means no change figure;
  // render the rest of the stats rather than throwing and dropping the card.
  const changeHtml = Number.isFinite(changePercent)
    ? `
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("change"))}</span>
      <span class="stocks-chart-stat-value ${trendClass}">${sign}${formatPercent(changePercent)}</span>
    </div>`
    : "";

  return `
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("low"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(low, priceHint))}</span>
    </div>
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("high"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(high, priceHint))}</span>
    </div>
    <div class="stocks-chart-stat">
      <span class="stocks-chart-stat-label">${escapeHtml(t("last"))}</span>
      <span class="stocks-chart-stat-value">${escapeHtml(formatPrice(last, priceHint))}</span>
    </div>${changeHtml}
  `;
}

function renderDetails(quote) {
  return keyNumbers(quote)
    .map(({ name, value }) => renderDetail(t(name), MARKET_STATES.has(value) ? t(value) : value))
    .join("");
}

function renderDetail(label, value) {
  const safeValue = escapeHtml(value);
  return `
    <div class="stocks-detail">
      <span class="stocks-detail-label">${escapeHtml(label)}</span>
      <span class="stocks-detail-value">${safeValue}</span>
    </div>
  `;
}

function renderSparkline(points, trend, _label) {
  const prices = (Array.isArray(points) ? points : [])
    .map((point) => Number(point.price))
    .filter(Number.isFinite);
  if (prices.length < 2) {
    return `<div class="stocks-sparkline-empty">${escapeHtml(t("noChartData"))}</div>`;
  }

  const width = 320;
  const height = 190;
  const padL = 52, padR = 10, padT = 15, padB = 20;
  const chartH = height - padT - padB;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || Math.max(Math.abs(max), 1) * 0.01;
  const step = prices.length > 1 ? (width - padL - padR) / (prices.length - 1) : 0;
  const coords = prices.map((price, index) => {
    const x = padL + index * step;
    const y = padT + chartH - ((price - min) / span) * chartH;
    return [round(x), round(y)];
  });
  const path = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x} ${y}`)
    .join(" ");
  const area = `${path} L ${coords[coords.length - 1][0]} ${padT + chartH} L ${coords[0][0]} ${padT + chartH} Z`;
  const last = coords[coords.length - 1];
  const gradientId = `stocks-grad-${++sparklineSequence}`;

  const gridLinesHtml = [0, 1, 2, 3].map((gi) => {
    const frac = gi / 3;
    const yVal = min + frac * span;
    const yPx = padT + chartH - frac * chartH;
    const labelText = escapeHtml(formatPrice(yVal));
    return `<line x1="${padL}" y1="${yPx.toFixed(2)}" x2="${width - padR}" y2="${yPx.toFixed(2)}" class="stocks-chart-grid-line"></line>` +
           `<text x="${(padL - 8).toFixed(2)}" y="${(yPx + 4).toFixed(2)}" class="stocks-chart-y-label" text-anchor="end">${labelText}</text>`;
  }).join("");

  return `
    <svg class="stocks-sparkline stocks-sparkline-${trend}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" aria-label="${t("sparkline")}">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--stocks-line)" stop-opacity="0.3"></stop>
          <stop offset="100%" stop-color="var(--stocks-line)" stop-opacity="0"></stop>
        </linearGradient>
      </defs>
      ${gridLinesHtml}
      <path class="stocks-sparkline-area" d="${area}" fill="url(#${gradientId})"></path>
      <path class="stocks-sparkline-line" d="${path}"></path>
      <circle class="stocks-sparkline-dot" cx="${last[0]}" cy="${last[1]}" r="3"></circle>
    </svg>
  `;
}

// The day's line on its own, for the short version.
function renderMiniLine(points) {
  const prices = (Array.isArray(points) ? points : [])
    .map((point) => Number(point.price))
    .filter(Number.isFinite);
  if (prices.length < 2) return "";
  const min = Math.min(...prices);
  const span = Math.max(...prices) - min || 1;
  const path = prices
    .map((price, index) => `${index ? "L" : "M"}${round((index / (prices.length - 1)) * 100)} ${round(38 - ((price - min) / span) * 36)}`)
    .join("");
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"></path></svg>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#039;").replace(/`/g, "&#096;");
}
