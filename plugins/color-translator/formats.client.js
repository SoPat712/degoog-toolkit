// The same color in every way of writing it. Red, green and blue go to 255, alpha to 1.

const short = (number) => parseFloat(number.toFixed(3));
const share = (value, whole) => short(value / whole);
const twoDigits = (number) => number.toString(16).padStart(2, "0").toUpperCase();

function measure({ r, g, b }) {
  const [red, green, blue] = [r, g, b].map((value) => value / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const range = max - min;
  let hue = 0;
  if (!range) return { max, min, range, hue };
  if (max === red) hue = (green - blue) / range + (green < blue ? 6 : 0);
  else if (max === green) hue = (blue - red) / range + 2;
  else hue = (red - green) / range + 4;
  return { max, min, range, hue: Math.round((hue / 6) * 360) };
}

export function rgbToHsl(color) {
  const { max, min, range, hue } = measure(color);
  const l = (max + min) / 2;
  const s = range && range / (l > 0.5 ? 2 - max - min : max + min);
  return [hue, Math.round(s * 100), Math.round(l * 100)];
}

function rgbToHsv(color) {
  const { max, range, hue } = measure(color);
  return [hue, Math.round((range && range / max) * 100), Math.round(max * 100)];
}

export function hslToRgb(h, s, l) {
  h /= 360;
  s /= 100;
  l /= 100;
  let r, g, b;

  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function rgbToCmyk({ r, g, b }) {
  const inks = [r, g, b].map((value) => 1 - value / 255);
  const black = Math.min(...inks);
  return [...inks.map((ink) => (black === 1 ? 0 : (ink - black) / (1 - black))), black].map((ink) => Math.round(ink * 100));
}

const css = (name, parts, a) => (a >= 1 ? `${name}(${parts.join(", ")})` : `${name}a(${[...parts, short(a)].join(", ")})`);

const inRgb = (start) => ({ r, g, b, a }) =>
  `[${start}Red:${share(r, 255)} green:${share(g, 255)} blue:${share(b, 255)} alpha:${short(a)}]`;

const inHsb = (start) => (color) => {
  const [h, s, v] = rgbToHsv(color);
  return `[${start}Hue:${share(h, 360)} saturation:${share(s, 100)} brightness:${share(v, 100)} alpha:${short(color.a)}]`;
};

// Each goes by the name of its label.
export const CSS_FORMATS = {
  cssHex: ({ r, g, b, a }) => `#${[r, g, b].map(twoDigits).join("")}${a >= 1 ? "" : twoDigits(Math.round(a * 255))}`,
  cssRgb: ({ r, g, b, a }) => css("rgb", [r, g, b], a),
  cssRgbPercent: ({ r, g, b, a }) => css("rgb", [r, g, b].map((value) => `${Math.round((value / 255) * 100)}%`), a),
  cssHsl(color) {
    const [h, s, l] = rgbToHsl(color);
    return css("hsl", [h, `${s}%`, `${l}%`], color.a);
  },
  cssHsv(color) {
    const [h, s, v] = rgbToHsv(color);
    return css("hsv", [h, `${s}%`, `${v}%`], color.a);
  },
  // What was typed as CMYK stays as it was typed: several mixes print the same red, green and blue.
  cmyk: (color) => `cmyk(${(color.sourceCmyk ?? rgbToCmyk(color)).map((ink) => `${ink}%`).join(", ")})`,
};

export const CODE_FORMATS = {
  nsCalibratedRgb: inRgb("NSColor colorWithCalibrated"),
  nsCalibratedHsb: inHsb("NSColor colorWithCalibrated"),
  nsDeviceRgb: inRgb("NSColor colorWithDevice"),
  nsDeviceHsb: inHsb("NSColor colorWithDevice"),
  uiRgb: inRgb("UIColor colorWith"),
  uiHsb: inHsb("UIColor colorWith"),
};

/** Turns a list of names by hex code into a function that names any color, if only by the closest one: "≈ teal". */
export function namesFrom(names) {
  // Numbered variants like "gray80" tell nobody anything.
  const plain = Object.entries(names).filter(([, name]) => !/\d/.test(name));
  const known = plain.map(([hex, name]) => [...hex.match(/[0-9a-f]{2}/g).map((part) => parseInt(part, 16)), name]);

  return ({ r, g, b, a }) => {
    const exact = names[CSS_FORMATS.cssHex({ r, g, b, a: 1 }).toLowerCase()];
    if (a >= 1 && exact) return exact;
    let closest = "";
    let smallest = Infinity;
    for (const [red, green, blue, name] of known) {
      // "Redmean", a cheap stand-in for how different two colors look.
      const mean = (r + red) / 2;
      const distance = (2 + mean / 256) * (r - red) ** 2 + 4 * (g - green) ** 2 + (2 + (255 - mean) / 256) * (b - blue) ** 2;
      if (distance < smallest) [smallest, closest] = [distance, name];
    }
    return `≈ ${closest}`;
  };
}
