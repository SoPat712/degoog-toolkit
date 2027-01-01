import { extension } from "degoog";
import Card from "./card.client.jsx";
import { parseColor, parseColorForTrigger } from "./color-parse.ts";
import { namesFrom } from "./formats.client.js";
import { HEX_TO_NAME } from "./named-colors.js";

const nameOf = namesFrom(HEX_TO_NAME);
// The card keeps the opacity as it is in the hex code, which knows 256 steps.
const inHexSteps = (alpha) => Number((Math.round(alpha * 255) / 255).toFixed(3));
const json = (data, keep) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": keep } });

export default extension({
  name: "Color Translator",
  description: "Translates hex, RGB/RGBA, HSL/HSLA, HSB/HSV, UIColor, and NSColor formats.",
  isClientExposed: false,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: (query) => Boolean(parseColorForTrigger(query)),
    execute(query) {
      const color = parseColorForTrigger(query);
      return color && <Card color={{ ...color, a: inHexSteps(color.a) }} name={nameOf(color)} />;
    },
  },
  routes: [
    { method: "get", path: "parse", rateLimit: false, handler: (_request, { query }) => json(parseColor(query.q ?? ""), "no-store") },
    { method: "get", path: "color-names", rateLimit: false, handler: () => json(HEX_TO_NAME, "public, max-age=86400") },
  ],
});
