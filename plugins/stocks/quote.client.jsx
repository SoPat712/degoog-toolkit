/** @jsxImportSource degoog */
import { Chart, Stats } from "./chart.client.jsx";
import { movesOf, pointsOf } from "./layout.client.js";
import { formatChange, formatPrice } from "./prices.client.js";
import { fetchChart, followPrice, keepChart, whenSeen, withNewest } from "./quotes.client.js";

const PERIODS = ["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"];
let charts = 0;

const trendOf = (change) => (change > 0 ? "up" : change < 0 ? "down" : "flat");
const isDrawable = (chart) => pointsOf(chart).length > 1;

/** What the card shows now: what it opened with, and what was changed since. */
const shownNow = (props, state) => ({ period: "1d", chart: props.day, ...props, ...state });

function actionsOf(props, { el, state, api }) {
  const { symbol } = props;
  const load = async (period, { isQuiet = false } = {}) => {
    const asked = { period };
    Object.assign(state, isQuiet ? { asked } : { asked, period, isLoading: true, pointed: null });
    const chart = await fetchChart(api, symbol, period);
    if (state.asked !== asked || (isQuiet && !chart)) return;
    Object.assign(state, { isLoading: false, isEmpty: !isDrawable(chart), pointed: null });
    if (isDrawable(chart)) state.chart = chart;
  };

  return {
    load,
    loadAhead: (period) => fetchChart(api, symbol, period),
    point: (at) => {
      state.pointed = { at, left: state.pointed?.left ?? 0 };
      // The box is as wide as its words, so its place is known once they are in it.
      queueMicrotask(() => {
        const [body, line] = [".stocks-chart-body", ".stocks-chart-hl-line"].map((part) => el.querySelector(part).getBoundingClientRect());
        const { offsetWidth } = el.querySelector(".stocks-chart-tooltip");
        state.pointed = { at, left: Math.max(0, Math.min(line.x - body.x - offsetWidth / 2, body.width - offsetWidth)) };
      });
    },
    leave: () => { state.pointed = null; },
    showQuote: (quote) => {
      const { lastPrice, period, chart, flash } = shownNow(props, state);
      const moved = trendOf(quote.price - lastPrice);
      Object.assign(state, {
        lastPrice: quote.price,
        price: formatPrice(quote.price, quote.priceHint),
        change: formatChange(quote.change, quote.changePercent, quote.priceHint),
        trend: quote.trend,
      });
      if (moved !== "flat") state.flash = { moved, turn: (flash?.turn ?? 0) + 1 };
      if (period === "1d" && chart.period === "1d" && quote.marketOpen !== false) state.chart = withNewest(chart, quote);
    },
  };
}

// The day's line on its own, for the short version.
function MiniLine({ points }) {
  const prices = points.map(({ price }) => price);
  const low = Math.min(...prices);
  const range = Math.max(...prices) - low || 1;
  const line = prices.map((price, at) => `${at ? "L" : "M"}${((at / (prices.length - 1)) * 100).toFixed(2)} ${(38 - ((price - low) / range) * 36).toFixed(2)}`).join("");
  return <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d={line} /></svg>;
}

export default function Quote(props, ctx) {
  const { state, t } = ctx;
  const { symbol, sourceUrl, trend, period, chart, isLoading, flash, pointed, size, gradient } = shownNow(props, state);
  const { load, loadAhead, point, leave } = actionsOf(props, ctx);
  const say = (key) => t(`plugin-stocks.${key}`);
  const flashing = (part) => (flash ? ` stocks-${part}-flash-${flash.moved}` : "");
  const isEmpty = state.isEmpty ?? !isDrawable(chart);

  return (
    <div class={`stocks-card stocks-card-${trend}`} data-compact-label={say("compactMore")}>
      <div class="stocks-summary">
        <div class="stocks-header-row">
          <div class="stocks-identity">
            <div class="stocks-symbol-row">
              <a class="stocks-symbol" href={sourceUrl} target="_blank" rel="noopener">{symbol}</a>
              <span class="stocks-exchange">{props.exchange}</span>
            </div>
            <div class="stocks-company">{props.name}</div>
          </div>

          <div class="stocks-price-block">
            <div class="stocks-price">
              <span key={`price-${flash?.turn}`} class={`stocks-price-value${flashing("price")}`}>{state.price ?? props.price}</span>
              <span class="stocks-currency">{props.currency}</span>
            </div>
            <div key={`change-${flash?.turn}`} class={`stocks-change${flashing("change")}`}>{state.change ?? props.change}</div>
          </div>

          <div class="stocks-mini" data-compact-only hidden>{isDrawable(props.day) && <MiniLine points={props.day.points} />}</div>
        </div>

        {/* A theme puts its "more" row in here. Anywhere else it would go with every new price. */}
        <div key="row" data-compact-row static style="display: contents" />
        <div class={`stocks-chart stocks-chart-${isDrawable(chart) ? trendOf(movesOf(chart).change) : trend}`} data-compact-more>
          <div class="stocks-chart-header">
            <div class="stocks-chart-title">{`${symbol} ${say("priceTitle")}`}</div>
            <div class="stocks-chart-periods" role="group" aria-label={say("chartRange")}>
              {PERIODS.map((name) => {
                const ahead = () => loadAhead(name);
                return (
                  <button type="button" class={`stocks-period${name === period ? " stocks-period--active" : ""}`} aria-pressed={String(name === period)}
                    onPointerenter={ahead} onPointerdown={ahead} onFocus={ahead} onClick={() => load(name)}>{say(`period${name}`)}</button>
                );
              })}
            </div>
          </div>
          <div class="stocks-chart-body" onMouseleave={leave}>
            {isLoading && <div class="stocks-chart-loading">{`${say("loading")} ${say(`period${period}`)}`}</div>}
            {!isLoading && isEmpty && <div class="stocks-sparkline-empty">{say("noChartData")}</div>}
            {!isLoading && !isEmpty && (
              <Chart chart={chart} size={size} pointed={pointed} gradient={gradient} onPoint={point} onLeave={leave}
                label={size ? `${say("sparkline")}, ${say(`period${chart.period}`)}` : say("sparkline")} />
            )}
          </div>
          <div class="stocks-chart-stats" aria-live="polite">{!isLoading && !isEmpty && <Stats chart={chart} say={say} />}</div>
        </div>

        <div class="stocks-details" data-compact-more>
          {props.details.map(({ name, value, isWord }) => (
            <div class="stocks-detail">
              <span class="stocks-detail-label">{say(name)}</span>
              <span class="stocks-detail-value">{isWord ? say(value) : value}</span>
            </div>
          ))}
        </div>
      </div>

      <div class="stocks-source" data-compact-more>
        {`${say("source")}: `}
        <a class="stocks-detail-link" href={sourceUrl} target="_blank" rel="noopener">{props.source || say("sourceLabel")}</a>
      </div>
    </div>
  );
}

export function mount(props, ctx) {
  const { el, state, api, signal } = ctx;
  const { symbol, day, updateEveryMs, isMarketOpen } = props;
  const { load, loadAhead, showQuote } = actionsOf(props, ctx);
  const body = el.querySelector(".stocks-chart-body");
  const measure = () => {
    const { clientWidth: width, clientHeight: height } = body;
    if (width && (width !== state.size?.width || height !== state.size?.height)) Object.assign(state, { size: { width, height }, pointed: null });
  };
  state.gradient = `stocks-grad-${++charts}`;
  measure();
  const resized = new ResizeObserver(() => requestAnimationFrame(measure));
  resized.observe(body);

  if (isDrawable(day)) keepChart(symbol, "1d", Promise.resolve(day));
  else load("1d", { isQuiet: true });

  whenSeen(el.querySelector(".stocks-period"), () => {
    const at = PERIODS.indexOf(shownNow(props, state).period);
    [PERIODS[at + 1], PERIODS[at + 2], PERIODS[at - 1]].filter(Boolean).forEach(loadAhead);
  }, signal);
  // Nothing trades while the market is closed, so the price of a closed one stays.
  if (updateEveryMs && isMarketOpen !== false) {
    followPrice({ api, signal, symbol, card: el.querySelector(".stocks-card"), everyMs: updateEveryMs, onQuote: showQuote });
  }
  return () => resized.disconnect();
}
