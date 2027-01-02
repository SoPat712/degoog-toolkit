/** @jsxImportSource degoog */
import { DESCRIPTIONS, ELEMENTS, findElement } from "./elements.client.js";

const ROOM_K = 298;
const PRESETS_K = [[0, "0 K"], [273, "0 °C"], [ROOM_K, null], [373, "100 °C"], [6000, "6k K"]];
const FILTERS = {
  "alkali-metal": "groupAlkali",
  "alkaline-earth-metal": "groupAlkaline",
  "transition-metal": "groupTransition",
  lanthanide: "groupLanthanide",
  actinide: "groupActinide",
  "post-transition-metal": "groupPostTransition",
  metalloid: "groupMetalloid",
  "reactive-nonmetal": "groupNonmetal",
  "noble-gas": "groupNoble",
};
// The two rows below the table have a cell in it that stands for them.
const ROWS_BELOW = [
  { category: "lanthanide", numbers: "57-71", symbols: "La-Lu", row: 6 },
  { category: "actinide", numbers: "89-103", symbols: "Ac-Lr", row: 7 },
];
const DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
// The full layout needs the 820px grid plus the card's padding and border.
const FULL_LAYOUT_PX = 870;

const withCelsius = (kelvin) => `${kelvin} K (${Math.round(kelvin - 273.15)} °C)`;

function stateAt({ state, melts, boils }, kelvin) {
  if (state === "synthetic") return state;
  if (kelvin < melts) return "solid";
  return kelvin < boils ? "liquid" : "gas";
}

function isFound({ symbol, number, name }, categoryName, words) {
  if (words === symbol.toLowerCase() || words === String(number)) return true;
  if (words.length >= 2 && name.toLowerCase().startsWith(words)) return true;
  return words.length >= 3 && categoryName.toLowerCase().startsWith(words);
}

// "[He] 2s² 2p¹", with the letters in color and the powers as real superscripts.
const Configuration = ({ text }) => text.split(" ").map((part) => {
  const [, shell, subshell, power] = part.match(/^(\d+)([spdf])(.+)$/) ?? [];
  if (!shell) return <span class="pt-conf-core">{part}</span>;
  return (
    <span class="pt-conf-orbital">
      <span class="pt-conf-shell">{shell}</span>
      <span class={`pt-conf-subshell subshell-${subshell}`}>{subshell}</span>
      <sup class="pt-conf-power">{[...power].map((digit) => DIGITS.indexOf(digit)).join("")}</sup>
    </span>
  );
});

const Badge = ({ label, state, children }) => (
  <span class="pt-dd-badge" data-state={state}>
    <span class="pt-dd-badge-lbl">{label}</span>
    <span class="pt-dd-badge-val">{children}</span>
  </span>
);

const Fact = ({ label, children }) => (
  <div class="pt-info-item">
    <span class="pt-info-label">{label}</span>
    <span class="pt-info-val">{children}</span>
  </div>
);

export default function Table({ asked }, { state, t }) {
  const say = (key, values) => t(`plugin-periodic-table.${key}`, values);
  const {
    shown = findElement(asked) ?? ELEMENTS[0], opened, isOpen = false, kelvin = ROOM_K, search = "", category = null,
    found = "", dimmedBy = null,
  } = state;
  const categoryName = (name) => say(FILTERS[name] ?? "groupUnknown");
  const inDialog = opened ?? shown;

  const searchFor = (text) => {
    const words = text.trim().toLowerCase();
    Object.assign(state, { search: text, found: words, dimmedBy: words ? "search" : null, category: words ? null : category });
  };
  const filterBy = (name) => {
    const next = name === category ? null : name;
    Object.assign(state, { category: next, dimmedBy: next && "category" });
  };
  const classOf = (name, isMatch) => {
    const isDimmed = dimmedBy === "search" ? !isMatch : dimmedBy === "category" && name !== category;
    return `pt-element pt-cat-${name}${isDimmed ? " pt-dimmed" : ""}${isMatch ? " pt-highlighted" : ""}`;
  };
  const describe = ({ name, symbol, number, mass, category: group, discoverer }) =>
    (document.documentElement.lang || "en").startsWith("en") && DESCRIPTIONS[number]
    || say("elementDescription", { name, symbol, number, mass, category: categoryName(group), discoverer });

  return (
    <div class="pt-card" data-default-element={asked} data-compact-label={say(asked ? "compactElement" : "compactMore")}>
      <div class="pt-header">
        <div class="pt-title-row">
          <div class="pt-title">{say("periodicTable")}</div>
          <div class="pt-search-wrap" data-compact-more>
            <span class="pt-search-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text" class="pt-search-input" placeholder={say("searchPlaceholder")} aria-label={say("searchPlaceholder")} value={search}
              onInput={({ target }) => searchFor(target.value)} />
            <button
              type="button" class="pt-clear-btn" style={`display: ${found ? "block" : "none"}`} aria-label={say("clearSearch")}
              onClick={() => searchFor("")}>
              ×
            </button>
          </div>
        </div>
        <div class="pt-controls" data-compact-more>
          <div class="pt-filters">
            {Object.keys(FILTERS).map((name) => (
              <button
                type="button" class={`pt-filter-btn${name === category ? " pt-filter-active" : ""}`} title={categoryName(name)}
                aria-pressed={String(name === category)} onClick={() => filterBy(name)}>
                {categoryName(name)}
              </button>
            ))}
          </div>
          <div class="pt-temp-simulator">
            <div class="pt-temp-label">
              <span>{`${say("tempSlider")}:`}</span>
              <span class="pt-temp-value">{withCelsius(kelvin)}</span>
            </div>
            <div class="pt-temp-input-wrap">
              <input
                type="range" class="pt-temp-slider" min="0" max="6000" value={kelvin} aria-label={say("tempSlider")}
                onInput={({ target }) => { state.kelvin = Number(target.value); }} />
              <div class="pt-temp-presets">
                {PRESETS_K.map(([preset, label]) => (
                  <button
                    type="button" class={`pt-preset-btn${preset === kelvin ? " pt-preset-active" : ""}`}
                    onClick={() => { state.kelvin = preset; }}>
                    {label ?? say("roomTemperature")}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="pt-table-frame">
        <div class="pt-detail-display" data-cat={shown.category} style={`border-left: 4px solid var(--pt-${shown.category}); --pt-tallest: ${state.tallest ?? 0}px`}>
          <div class="pt-dd-content">
            <div class="pt-dd-left">
              <span class="pt-dd-num">{shown.number}</span>
              <span class="pt-dd-sym">{shown.symbol}</span>
              <span class="pt-dd-mass">{shown.mass}</span>
            </div>
            <div class="pt-dd-right">
              <div class="pt-dd-name">{shown.name}</div>
              <div class="pt-dd-cat">{categoryName(shown.category)}</div>
              <div class="pt-dd-stats">
                <Badge label={say("state")} state={stateAt(shown, kelvin)}>{say(stateAt(shown, kelvin))}</Badge>
                <Badge label={say("infoMelting")}>{shown.melts ? `${shown.melts} K` : say("na")}</Badge>
                <Badge label={say("infoBoiling")}>{shown.boils ? `${shown.boils} K` : say("na")}</Badge>
              </div>
              <div class="pt-dd-conf"><Configuration text={shown.configuration} /></div>
            </div>
          </div>
        </div>
        {/* Only the grid scrolls; the panel above it stays where it is. */}
        <div class="pt-table-container">
          <div class="pt-grid">
            {ROWS_BELOW.map(({ category: name, numbers, symbols, row }) => (
              <div class={`${classOf(name, false)} pt-placeholder-cell`} style={`grid-column: 3; grid-row: ${row}`}>
                <span class="pt-element-num">{numbers}</span>
                <span class="pt-element-sym">{symbols}</span>
              </div>
            ))}
            {ELEMENTS.map((element) => (
              <button
                type="button" class={classOf(element.category, Boolean(found) && isFound(element, categoryName(element.category), found))}
                style={`grid-column: ${element.column}; grid-row: ${element.row}`} data-num={element.number}
                aria-label={say("elementLabel", { name: element.name, symbol: element.symbol, number: element.number })}>
                <span class="pt-element-num">{element.number}</span>
                <span class="pt-element-sym">{element.symbol}</span>
                <span class="pt-element-name">{element.name}</span>
                <div class={`pt-state-indicator pt-state-${stateAt(element, kelvin)}`} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* A theme that folds the card on a phone puts its button in here, where redrawing leaves it alone. */}
      <div class="pt-compact-row" data-compact-row static />

      <div
        class="pt-modal" style={`display: ${isOpen ? "flex" : "none"}`} role="dialog" aria-modal="true" aria-hidden={String(!isOpen)}
        aria-labelledby="pt-modal-title">
        <div class="pt-modal-backdrop" data-pt-close />
        <div class="pt-modal-content" tabindex="-1">
          <button type="button" class="pt-modal-close" data-pt-close aria-label={say("closeDetails")}>×</button>
          <div class="pt-modal-header">
            <div class="pt-modal-badge" style={`border-color: var(--pt-${inDialog.category})`}>
              <span class="pt-modal-num">{inDialog.number}</span>
              <span class="pt-modal-sym">{inDialog.symbol}</span>
            </div>
            <div>
              <h2 class="pt-modal-name" id="pt-modal-title">{inDialog.name}</h2>
              <div class="pt-modal-cat">{categoryName(inDialog.category)}</div>
            </div>
          </div>
          <div class="pt-modal-body">
            <div class="pt-info-grid">
              <Fact label={say("infoAtomicMass")}>{inDialog.mass}</Fact>
              <Fact label={say("infoState")}>{say(inDialog.state)}</Fact>
              <Fact label={say("infoMelting")}>{inDialog.melts ? withCelsius(inDialog.melts) : say("na")}</Fact>
              <Fact label={say("infoBoiling")}>{inDialog.boils ? withCelsius(inDialog.boils) : say("na")}</Fact>
              <Fact label={say("infoConfig")}><Configuration text={inDialog.configuration} /></Fact>
              <Fact label={say("infoDiscoverer")}>{inDialog.discoverer}</Fact>
            </div>
            <div class="pt-modal-desc-wrap"><p class="pt-modal-desc">{opened && describe(opened)}</p></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function mount(_props, { el, state, signal }) {
  const card = el.querySelector(".pt-card");
  const scroller = card.querySelector(".pt-table-container");
  const elementAt = ({ target }) => ELEMENTS[target.closest("[data-num]")?.dataset.num - 1];
  let cameFrom = null;

  function open(element) {
    cameFrom = document.activeElement;
    Object.assign(state, { opened: element, isOpen: true });
    // It can take the focus once it shows.
    queueMicrotask(() => card.querySelector(".pt-modal-content").focus());
  }

  function close() {
    if (!state.isOpen) return;
    state.isOpen = false;
    queueMicrotask(() => cameFrom?.isConnected && cameFrom.focus());
  }

  function showScrollHint() {
    const { scrollLeft, scrollWidth, clientWidth } = scroller;
    scroller.classList.toggle("pt-more-left", scrollWidth - clientWidth > 1 && scrollLeft > 1);
    scroller.classList.toggle("pt-more-right", scrollLeft < scrollWidth - clientWidth - 1);
  }

  function fit() {
    state.tallest = 0;
    card.classList.toggle("pt-compact", card.getBoundingClientRect().width < FULL_LAYOUT_PX);
    showScrollHint();
  }

  card.addEventListener("mouseover", (event) => {
    const element = elementAt(event);
    if (!element) return;
    state.shown = element;
    // A panel that shrinks again would pull the table away from under the mouse, show the next element and grow back.
    queueMicrotask(() => {
      const { height } = card.querySelector(".pt-detail-display").getBoundingClientRect();
      if (height > (state.tallest ?? 0)) state.tallest = height;
    });
  });
  card.addEventListener("click", (event) => {
    const element = elementAt(event);
    if (element) open(element);
    else if (event.target.closest("[data-pt-close]")) close();
  });
  document.addEventListener("keydown", ({ key }) => key === "Escape" && close(), { signal });
  scroller.addEventListener("scroll", showScrollHint, { passive: true });
  window.addEventListener("resize", fit, { signal });
  const watcher = new ResizeObserver(showScrollHint);
  watcher.observe(scroller);
  fit();
  return () => watcher.disconnect();
}
