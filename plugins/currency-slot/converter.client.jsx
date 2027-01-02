/** @jsxImportSource degoog */
import { Chart, Stats, StatsToCome } from "./chart.client.jsx";
import { actionsOf, currenciesLike, shownNow } from "./converter.client.js";
import { CODES, formatAmount, formatRate, formatTyped, shortSign } from "./currencies.client.js";
import { fetchNeighbours } from "./history.client.js";

const PERIODS = [1, 5, 30, 365, 1825, "max"];
const PERIOD_NAMES = { max: "daysMax" };
const QUICK_AMOUNTS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
let charts = 0;

const Flag = ({ code }) => {
  const sign = shortSign(code);
  return (
    <svg viewBox="0 0 20 20" width="20" height="20">
      <rect width="20" height="20" rx="5" fill="currentColor" fill-opacity="0.16" />
      <text x="10" y="14" font-size={{ 1: 11, 2: 9 }[sign.length] ?? 8} font-weight="600" fill="currentColor" text-anchor="middle" font-family="inherit">{sign}</text>
    </svg>
  );
};

const SwapIcon = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 4.5h9M8 2l3 2.5L8 7M11 8.5H2M5 6l-3 2.5L5 11" />
  </svg>
);

const CopyIcon = () => (
  <svg class="cxs-copy-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const DoneIcon = () => (
  <svg class="cxs-copy-done" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

const pressWithKeys = (event) => {
  if (!["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  event.currentTarget.click();
};

function Picker({ picker, texts = {}, say, onFilter, onPick, onClose }) {
  const found = picker ? currenciesLike(CODES, picker.filter, texts) : [];
  const isChosen = ({ code }) => code === picker.chosen;
  return (
    <div class={`cxs-picker${picker?.isOpen && picker.isShown ? " active" : ""}`} style={`display: ${picker ? "block" : "none"}`}>
      <div class="cxs-picker-top">
        <input class="cxs-picker-search" placeholder={say("searchCurrency")} aria-label={say("searchCurrency")} autocomplete="off" value={picker?.filter ?? ""}
          onInput={({ target }) => onFilter(target.value)} />
        <button type="button" class="cxs-picker-close" aria-label={say("closePicker")} onClick={onClose}>✕</button>
      </div>
      <div class="cxs-picker-list">
        {[...found.filter(isChosen), ...found.filter((currency) => !isChosen(currency))].map(({ code, name }) => (
          <div class={`cxs-picker-item${code === picker.chosen ? " cxs-picker-item--selected" : ""}`} role="button" tabindex="0" onClick={() => onPick(code)} onKeydown={pressWithKeys}>
            <span class="cxs-picker-flag"><Flag code={code} /></span>
            <div class="cxs-picker-info">
              <span class="cxs-picker-name">{name}</span>
              <span class="cxs-picker-code">{code}</span>
            </div>
            {code === picker.chosen && <span class="cxs-picker-checkmark">✓</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Converter(props, ctx) {
  const { state, t } = ctx;
  const { from, to, text, names, flags, quoted, days, picker, chart, pointed, width, gradient, searchTexts } = shownNow(props, state);
  const act = actionsOf(props, ctx);
  const say = (key) => t(`plugin-currency-slot.${key}`);
  const result = formatAmount(props.amount * props.rate, props.to);

  const CurrencyFlag = ({ side }) => <div class={`cxs-flag${state.areFlagsGone ? " changing" : ""}`}><Flag code={flags[side]} /></div>;
  const CurrencyButton = ({ side }) => (
    <button type="button" class="cxs-cur-btn" aria-label={names[side]} onClick={() => act.openPicker(side)}>
      <div class="cxs-cur-display">
        <div class="cxs-cur-name" style={state.areNamesGone ? "opacity: 0" : "opacity: 1; transition: opacity 0.2s"}>{names[side]}</div>
      </div>
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
        <path d="M2 3.5l3 3 3-3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  );
  const Period = ({ length }) => {
    const ahead = () => act.loadAhead(length);
    return (
      <button type="button" class={`cxs-period${days === length ? " cxs-period--active" : ""}`} onPointerenter={ahead} onPointerdown={ahead} onFocus={ahead}
        onClick={() => act.loadChart(length)}>{say(PERIOD_NAMES[length] ?? `days${length}`)}</button>
    );
  };

  return (
    <div class="cxs-wrap" data-compact-label={say("compactMore")}>
      <div class="cxs-layout">
        <div class="cxs-main">
          <div class="cxs-row">
            <CurrencyFlag side="from" />
            <div class="cxs-input-wrap cxs-input-wrap--editable">
              <div class="cxs-label">{say("amount")}</div>
              <input class="cxs-amount" style={`--cxs-len: ${text.length}`} type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value={text}
                aria-label={say("amount")} onInput={({ target }) => act.type(target.value)} onBlur={act.tidy} />
            </div>
            <CurrencyButton side="from" />
          </div>

          <div class="cxs-divider">
            <button type="button" class={`cxs-swap${state.isSpinning ? " spinning" : ""}`} aria-label={say("swapCurrencies")} onClick={act.swap}>
              <span class="cxs-swap-inner"><SwapIcon /></span>
            </button>
          </div>

          <div class="cxs-row">
            <CurrencyFlag side="to" />
            <div class="cxs-input-wrap cxs-input-wrap--result">
              <div class="cxs-label">{say("result")}</div>
              <div class="cxs-result-line">
                <div static class="cxs-result" style={`--cxs-len: ${result.length}`}>{result}</div>
                <button class={`cxs-copy${state.isCopied ? " copied" : ""}`} type="button" aria-label={say("copyResult")} title={say("copyResult")} onClick={act.copy}>
                  <CopyIcon />
                  <DoneIcon />
                </button>
              </div>
            </div>
            <CurrencyButton side="to" />
          </div>

          {/* A theme puts its "more" row in here. Anywhere else it would go each time the card draws itself again. */}
          <div key="row" data-compact-row static style="display: contents" />
          <div class="cxs-rate-bar" data-compact-more>
            {!quoted.rate && <span>{say("fetchError")}</span>}
            {quoted.rate && <span>1 <span>{quoted.from}</span> = <span class="cxs-rate-val">{`${formatRate(quoted.rate)} ${quoted.to}`}</span></span>}
            {quoted.rate && (
              <span class="cxs-updated">
                <span class="cxs-pulse" />
                {` ${say("liveRate")}`}
              </span>
            )}
          </div>
        </div>

        <div class="cxs-chart-panel" data-compact-more>
          <div class="cxs-chart-header">
            <div class="cxs-chart-title">{`${from} / ${to}`}</div>
            <div class="cxs-chart-periods">{PERIODS.map((length) => <Period length={length} />)}</div>
          </div>
          <div class="cxs-chart-body">
            {!chart && <div class="cxs-chart-loading">{say("loadingChart")}</div>}
            {chart && (chart.history
              ? <Chart chart={chart} width={width || 400} pointed={pointed} gradient={gradient} onPoint={act.point} onLeave={act.leaveChart} />
              : <div style="padding: 1rem; text-align: center; color: var(--text-secondary); font-size: 0.85rem">{say("noData")}</div>)}
          </div>
          <div class="cxs-chart-stats">
            {chart === null && <StatsToCome say={say} />}
            {chart?.history && <Stats history={chart.history} say={say} />}
          </div>
        </div>
      </div>

      <div class="cxs-quick" data-compact-more>
        {QUICK_AMOUNTS.map((amount) => (
          <button type="button" class="cxs-q" onClick={({ currentTarget }) => act.chooseAmount(amount, currentTarget)}>{formatTyped(amount)}</button>
        ))}
      </div>

      <div class="cxs-pairs-label" data-compact-more>{say("popularPairs")}</div>
      <div class="cxs-pairs" data-compact-more>
        {props.pairs.map((pair) => (
          <div class="cxs-pair" role="button" tabindex="0" onClick={({ currentTarget }) => act.choosePair(pair, currentTarget)} onKeydown={pressWithKeys}>
            <div class="cxs-pair-name">{`${pair.from} / ${pair.to}`}</div>
            <div class="cxs-pair-rate">{formatRate(pair.rate, 0)}</div>
          </div>
        ))}
      </div>

      <Picker picker={picker} texts={searchTexts} say={say} onFilter={act.filterPicker} onPick={act.pick} onClose={act.closePicker} />
    </div>
  );
}

export function mount(props, ctx) {
  const { el, state, signal } = ctx;
  const { closePicker, loadAhead, loadChart } = actionsOf(props, ctx);
  const body = el.querySelector(".cxs-chart-body");
  Object.assign(state, { gradient: `cxs-chart-fill-${++charts}`, width: body.clientWidth });
  loadChart(shownNow(props, state).days);

  const resized = new ResizeObserver(() => requestAnimationFrame(() => {
    if (body.clientWidth !== state.width) Object.assign(state, { width: body.clientWidth, pointed: null });
  }));
  resized.observe(body);

  document.addEventListener("click", ({ target }) => {
    if (!target.closest(".cxs-picker, .cxs-cur-btn")) closePicker();
  }, { signal });

  const neighbours = () => {
    const at = PERIODS.indexOf(shownNow(props, state).days);
    return [PERIODS[at + 1], PERIODS[at + 2], PERIODS[at - 1]].filter(Boolean);
  };
  fetchNeighbours(el.querySelector(".cxs-period"), neighbours, loadAhead, signal);
  return () => resized.disconnect();
}
