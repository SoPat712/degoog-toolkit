import { extension } from "degoog";
import Timer from "./card.client.jsx";
import { loadPhrases, readRequest } from "./timer-request.ts";
import { listTones, loadTones, sendTone, sendToneList, usualTone } from "./tones.ts";

const addressWith = ({ routeUrl }) => (file) => routeUrl(`sounds/file?f=${encodeURIComponent(file)}`);

export default extension({
  name: "Timer / Stopwatch",
  description: "Compact timer and stopwatch with smooth circular progress, editable timer duration, and optional sound.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the timer and stopwatch card for matching queries." },
    {
      key: "stopwatchCycle",
      label: "Stopwatch ring cycle",
      type: "select",
      options: ["60", "300", "3600"],
      default: "60",
      description: "Seconds per stopwatch progress ring. A short tick plays each time a ring completes.",
    },
  ],
  init: (ctx) => Promise.all([loadPhrases(ctx), loadTones(ctx.dir)]),
  slot: {
    position: "knowledge-panel",
    slotPositions: ["knowledge-panel", "above-results"],
    supportsNojs: false,
    trigger: (query) => Boolean(readRequest(query)),
    execute(query, ctx) {
      const asked = ctx.settings.enabled && readRequest(query);
      if (!asked) return null;
      return (
        <Timer
          mode={asked.mode} seconds={asked.durationSeconds} isStarting={asked.autostart} cycleSeconds={Number(ctx.settings.stopwatchCycle)}
          tones={listTones(addressWith(ctx))} tone={usualTone()} />
      );
    },
  },
  routes: [
    { method: "get", path: "sounds/list", rateLimit: false, handler: (_request, ctx) => sendToneList(addressWith(ctx)) },
    { method: "get", path: "sounds/file", rateLimit: false, handler: sendTone },
  ],
});
