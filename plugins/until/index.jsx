import { extension } from "degoog";
import { Unknown, Usage } from "./card.jsx";
import Countdown from "./countdown.client.jsx";
import { TOP_UNITS_SETTING, asksForCountdown, configureSettings, findCountdown, load } from "./countdown.ts";

export default extension({
  name: "Until",
  description:
    "Shows countdowns and elapsed time for dates and worldwide holidays, including when is Christmas, when was Ganesh Chaturthi, days since Easter, and hours until 5pm.",
  isClientExposed: false,
  settingsSchema: [
    TOP_UNITS_SETTING,
    {
      key: "holidayCalendar",
      label: "Holiday calendar",
      type: "text",
      default: "US",
      description: "Preferred country/region (US, IN, GB, CA, US.NE, etc.). You can also search 'Thanksgiving in Canada'. The chosen calendar is shown on the card. Some regional festivals have limited year coverage.",
    },
  ],
  init: load,
  configure: configureSettings,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksForCountdown,
    execute: (query, ctx) => {
      const found = findCountdown(query, ctx);
      if (!found) return null;
      if (found.isUsage) return <Usage />;
      return found.unknown ? <Unknown holiday={found.unknown} /> : <Countdown {...found} />;
    },
  },
});
