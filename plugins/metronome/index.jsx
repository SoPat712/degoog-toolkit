import { extension } from "degoog";
import Card from "./card.client.jsx";
import { loadPhrases, readTempo } from "./tempo.ts";

export default extension({
  name: "Metronome",
  description: "Metronome widget with tempo controls, tap tempo, and beat signatures.",
  isClientExposed: false,
  settingsSchema: [
    { key: "enabled", label: "Enabled", type: "toggle", default: true, description: "Show the metronome card for matching queries." },
    {
      key: "defaultBpm",
      label: "Default BPM",
      type: "range",
      default: "120",
      min: "40",
      max: "240",
      step: "1",
      description: "The default Beats Per Minute (40-240) when no BPM is specified in the query.",
    },
  ],
  init: loadPhrases,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: (query) => Boolean(readTempo(query)),
    execute(query, { settings }) {
      const asked = settings.enabled && readTempo(query);
      return asked ? <Card bpm={asked.bpm ?? settings.defaultBpm} /> : null;
    },
  },
});
