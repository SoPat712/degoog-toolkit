import { parseColor, parseColorForTrigger } from "../color-parse.ts";
import { CODE_FORMATS, CSS_FORMATS, namesFrom } from "../formats.client.js";
import { HEX_TO_NAME } from "../named-colors.js";

let template = "";

const FALLBACK_TEMPLATE = `<div class="clrtr-card" data-color-translator-card data-source-cmyk="{{source_cmyk}}">
  <div class="clrtr-panel">
    <div class="clrtr-preview-container">
      <div class="clrtr-preview-box" style="background-color: {{color_css}}">
        <div class="clrtr-preview-badge">
          {{color_hex}}
        </div>
      </div>
      <div class="clrtr-color-name">
        {{ t:plugin-color-translator.name }}: <span>{{color_name}}</span>
      </div>

      <!-- Color Picker section -->
      <div class="clrtr-picker-section">
        <div class="clrtr-wheel" data-clrtr-wheel>
          <div class="clrtr-wheel-marker" data-clrtr-wheel-marker></div>
        </div>
        
        <div class="clrtr-sliders">
          <div class="clrtr-slider-row">
            <span class="clrtr-slider-label">{{ t:plugin-color-translator.hue }}</span>
            <input type="range" min="0" max="360" value="0" class="clrtr-slider clrtr-hue-slider" data-clrtr-slider="hue">
          </div>
          <div class="clrtr-slider-row">
            <span class="clrtr-slider-label">{{ t:plugin-color-translator.lightness }}</span>
            <input type="range" min="0" max="100" value="50" class="clrtr-slider clrtr-lightness-slider" data-clrtr-slider="lightness">
          </div>
          <div class="clrtr-slider-row">
            <span class="clrtr-slider-label">{{ t:plugin-color-translator.alpha }}</span>
            <input type="range" min="0" max="1" step="0.01" value="1" class="clrtr-slider clrtr-opacity-slider" data-clrtr-slider="opacity">
          </div>
        </div>
      </div>
    </div>
    
    <div class="clrtr-translations">
      <!-- CSS Hexadecimal -->
      <div class="clrtr-row">
        <span class="clrtr-label">CSS Hex</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_hex}}" data-clrtr-input="hex">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_hex}}" aria-label="{{ t:plugin-color-translator.copy }} CSS Hex">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- CSS RGB -->
      <div class="clrtr-row">
        <span class="clrtr-label">CSS RGB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_rgb}}" data-clrtr-input="rgb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_rgb}}" aria-label="{{ t:plugin-color-translator.copy }} CSS RGB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- CSS RGB Percent -->
      <div class="clrtr-row">
        <span class="clrtr-label">CSS RGB %</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_rgb_percent}}" data-clrtr-input="rgb_percent">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_rgb_percent}}" aria-label="{{ t:plugin-color-translator.copy }} CSS RGB Percent">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- CSS HSL -->
      <div class="clrtr-row">
        <span class="clrtr-label">CSS HSL</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_hsl}}" data-clrtr-input="hsl">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_hsl}}" aria-label="{{ t:plugin-color-translator.copy }} CSS HSL">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- CSS HSV -->
      <div class="clrtr-row">
        <span class="clrtr-label">CSS HSB/HSV</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_hsv}}" data-clrtr-input="hsv">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_hsv}}" aria-label="{{ t:plugin-color-translator.copy }} CSS HSB/HSV">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- CMYK -->
      <div class="clrtr-row">
        <span class="clrtr-label">CMYK</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_cmyk}}" data-clrtr-input="cmyk">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_cmyk}}" aria-label="{{ t:plugin-color-translator.copy }} CMYK">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- NSColor Calibrated RGB -->
      <div class="clrtr-row">
        <span class="clrtr-label">NSColor Calibrated RGB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ns_calibrated_rgb}}" data-clrtr-input="ns_calibrated_rgb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ns_calibrated_rgb}}" aria-label="{{ t:plugin-color-translator.copy }} NSColor Calibrated RGB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- NSColor Calibrated HSB -->
      <div class="clrtr-row">
        <span class="clrtr-label">NSColor Calibrated HSB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ns_calibrated_hsb}}" data-clrtr-input="ns_calibrated_hsb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ns_calibrated_hsb}}" aria-label="{{ t:plugin-color-translator.copy }} NSColor Calibrated HSB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- NSColor Device RGB -->
      <div class="clrtr-row">
        <span class="clrtr-label">NSColor Device RGB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ns_device_rgb}}" data-clrtr-input="ns_device_rgb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ns_device_rgb}}" aria-label="{{ t:plugin-color-translator.copy }} NSColor Device RGB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- NSColor Device HSB -->
      <div class="clrtr-row">
        <span class="clrtr-label">NSColor Device HSB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ns_device_hsb}}" data-clrtr-input="ns_device_hsb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ns_device_hsb}}" aria-label="{{ t:plugin-color-translator.copy }} NSColor Device HSB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- UIColor RGB -->
      <div class="clrtr-row">
        <span class="clrtr-label">UIColor RGB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ui_rgb}}" data-clrtr-input="ui_rgb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ui_rgb}}" aria-label="{{ t:plugin-color-translator.copy }} UIColor RGB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>

      <!-- UIColor HSB -->
      <div class="clrtr-row">
        <span class="clrtr-label">UIColor HSB</span>
        <div class="clrtr-value-container">
          <input type="text" class="clrtr-value" value="{{color_ui_hsb}}" data-clrtr-input="ui_hsb">
          <button type="button" class="clrtr-copy-btn" data-copy="{{color_ui_hsb}}" aria-label="{{ t:plugin-color-translator.copy }} UIColor HSB">
            <svg class="clrtr-copy-icon" viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
            <svg class="clrtr-check-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          </button>
        </div>
      </div>
      
    </div>
  </div>
</div>`;

const nameOf = namesFrom(HEX_TO_NAME);

function replacePlaceholders(templateStr, data) {
  let result = templateStr;
  for (const [key, value] of Object.entries(data)) {
    result = result.split(`{{${key}}}`).join(_esc(value));
  }
  return result;
}

function _esc(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;")
    .split("'").join("&#039;");
}

function renderColorCard(color, _context) {
  const placeholders = {
    color_css: CSS_FORMATS.cssRgb(color),
    color_hex: CSS_FORMATS.cssHex(color),
    color_rgb: CSS_FORMATS.cssRgb(color),
    color_rgb_percent: CSS_FORMATS.cssRgbPercent(color),
    color_hsl: CSS_FORMATS.cssHsl(color),
    color_hsv: CSS_FORMATS.cssHsv(color),
    color_cmyk: CSS_FORMATS.cmyk(color),
    source_cmyk: color.sourceCmyk ? color.sourceCmyk.join(",") : "",
    color_name: nameOf(color),
    color_ns_calibrated_rgb: CODE_FORMATS.nsCalibratedRgb(color),
    color_ns_calibrated_hsb: CODE_FORMATS.nsCalibratedHsb(color),
    color_ns_device_rgb: CODE_FORMATS.nsDeviceRgb(color),
    color_ns_device_hsb: CODE_FORMATS.nsDeviceHsb(color),
    color_ui_rgb: CODE_FORMATS.uiRgb(color),
    color_ui_hsb: CODE_FORMATS.uiHsb(color),
  };

  const html = replacePlaceholders(template || FALLBACK_TEMPLATE, placeholders);
  return { title: "", html };
}

export const slot = {
  id: "color-translator",
  name: "Color Translator",
  description: "Translates hex, RGB/RGBA, HSL/HSLA, HSB/HSV, UIColor, and NSColor formats.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  
  init(ctx) {
    template = ctx.template || FALLBACK_TEMPLATE;
  },

  trigger(query) {
    return Boolean(parseColorForTrigger(query));
  },

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { title: "", html: "" };
    const color = parseColorForTrigger(query);
    if (!color) return { title: "", html: "" };
    return renderColorCard(color, context);
  }
};

export const slotPlugin = slot;

export const routes = [
  {
    method: "get",
    path: "parse",
    handler: (request) => {
      const url = new URL(request.url);
      const q = url.searchParams.get("q") ?? "";
      const color = parseColor(q);
      return new Response(JSON.stringify(color), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      });
    }
  },
  {
    method: "get",
    path: "color-names",
    handler: () => new Response(JSON.stringify(HEX_TO_NAME), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=86400"
      }
    })
  }
];

export default slot;
