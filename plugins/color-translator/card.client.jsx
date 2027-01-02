/** @jsxImportSource degoog */
import { copyText } from "./copy.client.js";
import { CODE_FORMATS, CSS_FORMATS, hslToRgb, namesFrom, rgbToHsl } from "./formats.client.js";

const READ_AFTER_MS = 120;
const SAYS_COPIED_MS = 1500;
// A typed color is read again when its field is left.
const readBefore = new Map();
let nameOf = null;

const CopyButton = ({ spot, text, label, copied }) => (
  <button
    type="button" class={`clrtr-copy-btn${copied.includes(spot) ? " clrtr-copied" : ""}`} data-copy={text} data-spot={spot} aria-label={label}>
    <svg class="clrtr-copy-icon" viewBox="0 0 24 24">
      <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
    </svg>
    <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>
  </button>
);

const LineField = (props) => <input type="text" class="clrtr-value" {...props} />;
const CodeField = (props) => <textarea class="clrtr-value clrtr-value--code" rows="1" spellcheck="false" {...props} />;

const Slider = ({ part, label, ...props }) => (
  <div class="clrtr-slider-row">
    <span class="clrtr-slider-label">{label}</span>
    <input type="range" data-part={part} aria-label={label} {...props} />
  </div>
);

export default function Card({ color: asked, name }, { state, t }) {
  const say = (key) => t(`plugin-color-translator.${key}`);
  const { color = asked, hsl = rgbToHsl(asked), typed, isOpen = false, copied = [], nameOf: named } = state;
  const [h, s, l] = hsl;
  const angle = (h * Math.PI) / 180;
  const swatch = `background-color: ${CSS_FORMATS.cssRgb(color)}`;
  const shownName = named ? named(color) : name;

  const row = ([format, write]) => {
    const label = say(format);
    const text = typed?.format === format ? typed.text : write(color);
    const Field = format in CODE_FORMATS ? CodeField : LineField;
    return (
      <div class="clrtr-row">
        <span class="clrtr-label">{label}</span>
        <div class="clrtr-value-container">
          <Field data-format={format} aria-label={label} value={text} />
          <CopyButton spot={format} text={write(color)} label={`${say("copy")} ${label}`} copied={copied} />
        </div>
      </div>
    );
  };

  return (
    <div class={`clrtr-card${isOpen ? " clrtr-show-more" : ""}`} data-compact-label={say("compactMore")}>
      <div class="clrtr-short" data-compact-only hidden>
        <div class="clrtr-short-swatch" style={swatch} />
        <div class="clrtr-short-copy">
          <strong>{shownName}</strong>
          {["cssHex", "cssRgb", "cssHsl"].map((format) => (
            <div class="clrtr-short-row">
              <span>{CSS_FORMATS[format](color)}</span>
              <CopyButton spot={`short-${format}`} text={CSS_FORMATS[format](color)} label={`${say("copy")} ${say(format)}`} copied={copied} />
            </div>
          ))}
        </div>
      </div>
      {/* A theme that folds the card on a phone puts its button in here, where redrawing leaves it alone. */}
      <div data-compact-row static />
      <div class="clrtr-panel" data-compact-more>
        <div class="clrtr-preview-container">
          <div class="clrtr-preview-box" style={swatch}>
            <div class="clrtr-preview-badge">{CSS_FORMATS.cssHex(color)}</div>
          </div>
          <div class="clrtr-color-name">{`${say("name")}: `}<span>{shownName}</span></div>
          <div class="clrtr-picker-section">
            <div class="clrtr-wheel" aria-hidden="true">
              <div class="clrtr-wheel-marker" style={`left: ${50 + (s / 2) * Math.sin(angle)}%; top: ${50 - (s / 2) * Math.cos(angle)}%`} />
            </div>
            <div class="clrtr-sliders">
              <Slider part="h" label={say("hue")} class="clrtr-slider clrtr-hue-slider" min="0" max="360" value={h} />
              <Slider
                part="l" label={say("lightness")} class="clrtr-slider clrtr-lightness-slider" min="0" max="100" value={l}
                style={`background: linear-gradient(to right, #000 0%, hsl(${h}, ${s}%, 50%) 50%, #fff 100%)`} />
              <Slider
                part="a" label={say("alpha")} class="clrtr-slider clrtr-opacity-slider" min="0" max="1" step="0.01" value={color.a}
                style={`background-image: linear-gradient(to right, transparent, hsl(${h}, ${s}%, ${l}%)), repeating-conic-gradient(#ccc 0 25%, #fff 0 50%)`} />
            </div>
          </div>
        </div>

        <div class="clrtr-translations">
          {Object.entries(CSS_FORMATS).map(row)}
          <div class="clrtr-more-rows">{Object.entries(CODE_FORMATS).map(row)}</div>
          <button type="button" class="clrtr-more-btn" aria-expanded={String(isOpen)}>{say(isOpen ? "fewerFormats" : "moreFormats")}</button>
        </div>
      </div>
    </div>
  );
}

export function mount({ color }, { el, state, signal, api }) {
  const card = el.querySelector(".clrtr-card");
  const wheel = card.querySelector(".clrtr-wheel");
  const codeFields = card.querySelectorAll("textarea");
  const growsAlone = CSS.supports("field-sizing", "content");
  let latestRead = 0;
  let waiting = null;

  function fitCode() {
    if (growsAlone) return;
    for (const field of codeFields) {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    }
  }

  function show(changes) {
    Object.assign(state, changes);
    queueMicrotask(fitCode); // once the card is drawn
  }

  function mix({ h = state.hsl[0], s = state.hsl[1], l = state.hsl[2], a = state.color.a }) {
    const [r, g, b] = hslToRgb(h, s, l);
    show({ color: { r, g, b, a }, hsl: [h, s, l], typed: null });
  }

  async function readColor(text) {
    const key = text.trim();
    if (!key) return null;
    const found = readBefore.get(key) ?? await api("parse", { q: key }).catch(() => null);
    if (found) readBefore.set(key, found);
    return found;
  }

  async function take(text, isLeft) {
    const read = ++latestRead;
    const found = await readColor(text);
    if (read !== latestRead || signal.aborted) return;
    show({ ...(found && { color: found, hsl: rgbToHsl(found) }), ...(isLeft && { typed: null }) });
  }

  function pickAt({ clientX, clientY }) {
    const { left, top, width, height } = wheel.getBoundingClientRect();
    const [x, y] = [clientX - left - width / 2, clientY - top - height / 2];
    const degrees = (Math.atan2(x, -y) * 180) / Math.PI;
    mix({ h: (degrees + 360) % 360, s: Math.min(100, (Math.hypot(x, y) / (width / 2)) * 100) });
  }

  async function copy({ dataset }) {
    await copyText(dataset.copy);
    const { spot } = dataset;
    state.copied = [...state.copied, spot];
    setTimeout(() => { state.copied = state.copied.filter((other) => other !== spot); }, SAYS_COPIED_MS);
  }

  wheel.addEventListener("pointerdown", (event) => {
    wheel.setPointerCapture(event.pointerId);
    pickAt(event);
  });
  wheel.addEventListener("pointermove", (event) => wheel.hasPointerCapture(event.pointerId) && pickAt(event));
  // A field that is being typed in keeps the focus.
  wheel.addEventListener("mousedown", (event) => event.preventDefault());

  card.addEventListener("input", ({ target }) => {
    const { part, format } = target.dataset;
    if (part) return mix({ [part]: Number(target.value) });
    clearTimeout(waiting);
    latestRead += 1;
    show({ typed: { format, text: target.value } });
    waiting = setTimeout(take, READ_AFTER_MS, target.value);
  });
  card.addEventListener("focusout", ({ target }) => {
    // Some formats round the color, so a field nobody typed in isn't read.
    if (!target.dataset.format || state.typed?.format !== target.dataset.format) return;
    clearTimeout(waiting);
    take(target.value, true);
  });
  // Code wraps, but it is one line.
  card.addEventListener("keydown", (event) => event.key === "Enter" && event.target.matches("textarea") && event.preventDefault());
  card.addEventListener("click", ({ target }) => {
    const button = target.closest("button");
    if (button?.dataset.copy) copy(button).catch(() => {});
    else if (button?.matches(".clrtr-more-btn")) show({ isOpen: !state.isOpen });
  });

  Object.assign(state, { color, hsl: rgbToHsl(color), typed: null, isOpen: false, copied: [], nameOf });
  const watcher = new ResizeObserver(fitCode);
  watcher.observe(card);
  // Until the list of names is there, the card says the name it came with.
  if (!nameOf) api("color-names").then((names) => { state.nameOf = nameOf = namesFrom(names); }, () => {});

  return () => {
    clearTimeout(waiting);
    watcher.disconnect();
  };
}
