/** @jsxImportSource degoog */
import { actionsOf, shownNow, tilesOf, wasCollapsed } from "./converter.client.js";
import { formatNumber, unitSymbol } from "./units.client.js";

const MEASURE_GROUPS = {
  everyday: ["length", "area", "mass", "volume", "temperature", "each"],
  timeMotion: ["time", "speed", "pace", "angle"],
  computing: ["digital", "dataRate"],
  electricityEnergy: ["current", "voltage", "power", "reactivePower", "apparentPower", "energy", "reactiveEnergy"],
  scienceEngineering: ["pressure", "volumeFlowRate", "illuminance", "frequency", "partsPer"],
};

const Chevron = () => (
  <svg class="accordion-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9" /></svg>
);

const CopyIcon = () => (
  <svg class="uxs-copy-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const DoneIcon = () => (
  <svg class="uxs-copy-done" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

const SwapIcon = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 4.5h9M8 2l3 2.5L8 7M11 8.5H2M5 6l-3 2.5L5 11" />
  </svg>
);

/** `amount` decides between "Meter" and "Meters". */
function unitName(t, units, code, amount) {
  const form = new Intl.PluralRules(document.documentElement.lang || "en").select(amount);
  const id = `plugin-unit-slot.units.${[...code].map((letter) => letter.codePointAt(0).toString(16)).join("_")}`;
  // A browser whose plural data names a form this language doesn't list gets the general one.
  const name = [form, "other"].map((key) => `${id}.${key}`).map((key) => [key, t(key)]).find(([key, text]) => text !== key)?.[1];
  // Some units have only their code as a name, and the menu shows that already; the English name says more.
  return name && name !== code ? name : units[code][form === "one" ? 1 : 2];
}

export default function Converter(props, ctx) {
  const { state, t } = ctx;
  const now = shownNow(props, state);
  const { measure, units, from, to, text, amount, result } = now;
  const { convert, chooseMeasure, chooseTile, swap, tidy, toggle, copy } = actionsOf(props, ctx);
  const say = (key) => t(`plugin-unit-slot.${key}`);
  const isCollapsed = Boolean(state.isCollapsed);
  const equation = result === null ? "" : `${formatNumber(amount)} ${unitSymbol(from)} = ${formatNumber(result)} ${unitSymbol(to)}`;
  const toggleLabel = say(isCollapsed ? "expandConverter" : "collapseConverter");

  // The full lists come with the browser; until then there is nobody to pick from them.
  const UnitSelect = ({ id, label, chosen, onPick }) => (
    <div class="degoog-select-wrap uxs-select-wrap">
      <select class="degoog-input uxs-unit-select" id={id} aria-label={say(label)} value={chosen} onChange={({ target }) => onPick(target.value)}>
        {state.isReady
          ? Object.keys(units).map((code) => <option value={code}>{`${unitName(t, units, code, 2)} (${unitSymbol(code)})`}</option>)
          : <option value={chosen}>{unitSymbol(chosen)}</option>}
      </select>
    </div>
  );
  const Measure = ({ id }) => <option value={id}>{say(`categories.${id}`)}</option>;

  return (
    <div class="uxs-wrap" data-collapsed={String(isCollapsed)} data-compact-label={say("compactMore")}>
      <div class="uxs-main">
        <div class="uxs-top-bar uxs-pane sidebar-panel degoog-panel degoog-panel--accordion">
          <button type="button" class="degoog-accordion-toggle uxs-toggle" aria-expanded={String(!isCollapsed)} aria-controls="uxs-body" aria-label={toggleLabel}
            title={toggleLabel} onClick={toggle}>
            <span class="uxs-summary" aria-live="polite" aria-hidden={String(!isCollapsed)} title={equation || null}>{equation || "—"}</span>
            <Chevron />
          </button>
          <div class="degoog-select-wrap uxs-category-wrap" hidden={isCollapsed}>
            <span class="uxs-category-size" aria-hidden="true">{say(`categories.${measure}`)}</span>
            <select class="degoog-input uxs-category-select" aria-label={say("category")} value={measure} onChange={({ target }) => chooseMeasure(target.value)}>
              {state.isReady
                ? Object.entries(MEASURE_GROUPS).map(([group, ids]) => (
                  <optgroup label={say(`categoryGroups.${group}`)}>{ids.map((id) => <Measure id={id} />)}</optgroup>
                ))
                : <Measure id={measure} />}
            </select>
            <Chevron />
          </div>
        </div>

        <div class="uxs-body uxs-pane sidebar-panel degoog-panel degoog-panel--accordion" id="uxs-body" hidden={isCollapsed}>
          <div class="uxs-row">
            <div class="uxs-input-wrap uxs-input-wrap--editable">
              <div class="uxs-label">{say("amount")}</div>
              {/* A decimal keypad has no minus sign on some phones; temperatures need one. */}
              <input class="degoog-input uxs-amount" type="text" inputmode={measure === "temperature" ? "text" : "decimal"} autocomplete="off" spellcheck="false"
                value={text} style={`--uxs-amount-chars: ${Math.max(text.length, 1)}`} aria-label={say("amount")}
                onInput={({ target }) => convert({ text: target.value })} onBlur={tidy} />
            </div>
            <UnitSelect id="uxs-from-select" label="fromUnit" chosen={from} onPick={(code) => convert({ from: code })} />
          </div>

          <div class="uxs-divider">
            <button type="button" class={`uxs-swap${state.isSpinning ? " spinning" : ""}`} aria-label={say("swapUnits")} onClick={swap}>
              <span class="uxs-swap-inner"><SwapIcon /></span>
            </button>
          </div>

          <div class="uxs-row">
            <div class="uxs-input-wrap uxs-input-wrap--result">
              <div class="uxs-label">{say("result")}</div>
              <div class="uxs-result-line">
                <output static class="uxs-result" aria-live="polite" aria-atomic="true" style={`--uxs-result-chars: ${formatNumber(props.result).length}`}>
                  {formatNumber(props.result)}
                </output>
                <button class={`uxs-copy${state.isCopied ? " copied" : ""}`} type="button" aria-label={say("copyResult")} title={say("copyResult")} disabled={result === null}
                  onClick={copy}>
                  <CopyIcon />
                  <DoneIcon />
                </button>
              </div>
            </div>
            <UnitSelect id="uxs-to-select" label="toUnit" chosen={to} onPick={(code) => convert({ to: code })} />
          </div>

          {/* A theme puts its "more" row in here. Anywhere else it would go each time the card draws itself again. */}
          <div key="row" data-compact-row static style="display: contents" />
          <div class="uxs-formula-bar" data-compact-more>{equation}</div>
          <div class="uxs-quick" data-compact-more role="group" aria-label={say("quickConversions")}>
            {state.isReady && tilesOf(now).map(({ code, value }) => (
              <button type="button" class="uxs-quick-tile" aria-pressed={String(code === to)} aria-label={t("plugin-unit-slot.useUnit", { unit: unitName(t, units, code, 2) })}
                title={unitName(t, units, code, value)} onClick={() => chooseTile(code)}>
                <span class="uxs-quick-value">{formatNumber(value)}</span>
                <span class="uxs-quick-unit">{unitSymbol(code)}</span>
              </button>
            ))}
          </div>
          <p class="uxs-storage-hint" data-compact-more hidden={!state.isReady || measure !== "digital"}>{say("storageHint")}</p>
        </div>
      </div>
    </div>
  );
}

export const mount = (props, { state }) => {
  Object.assign(state, { isReady: true, isCollapsed: wasCollapsed() });
};
