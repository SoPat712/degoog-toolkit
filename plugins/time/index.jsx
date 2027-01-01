import { extension, raw } from "degoog";
import Clock from "./clock.client.jsx";
import { asksForTime, configure, load, tellTime } from "./world-clock.ts";

const Note = ({ children }) => <p class="time-card__usage">{children}</p>;

export default extension({
  name: "Time",
  description: "Google-style world clock for cities and countries. Supports natural phrases like \"time in France\" and trailing queries like \"Tokyo time\".",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "timeFormat",
      label: "Clock format",
      type: "select",
      options: ["auto", "12h", "24h"],
      default: "auto",
      description: "12-hour, 24-hour, or follow locale when set to auto.",
    },
    {
      key: "defaultPlace",
      label: "Default place",
      type: "text",
      default: "",
      placeholder: "France",
      description: "Optional place for searches that name none, such as “what time is it”.",
    },
  ],
  init: load,
  configure,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel", "at-a-glance"],
    supportsNojs: false,
    trigger: asksForTime,
    async execute(query, ctx) {
      const clock = await tellTime(query, ctx);
      if (!clock) return null;
      if (clock.place) return <Clock {...clock} />;
      return (
        <div class="time-result">
          {clock.unknown
            ? <Note>{ctx.t("plugin-time.unknownPlace", { place: clock.unknown })}</Note>
            : ["usageLine1", "usageLine2"].map((line) => <Note>{raw(ctx.t(`plugin-time.${line}`))}</Note>)}
        </div>
      );
    },
  },
});
