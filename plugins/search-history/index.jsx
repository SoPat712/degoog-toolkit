import { extension } from "degoog";
import History from "./history.client.jsx";

let maxEntries = 1000;

export default extension({
  name: "Search history",
  description: "Stores search history in this browser with timestamps; !history shows a deletable list.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "maxEntries",
      label: "Max entries",
      type: "number",
      default: "1000",
      min: "1",
      max: "100000",
      step: "1",
      description:
        "Maximum number of history entries to keep per browser/device (oldest removed when exceeded).",
    },
  ],
  configure(settings) {
    const most = Number.parseInt(settings.maxEntries, 10);
    maxEntries = most > 0 ? Math.min(100000, most) : 1000;
  },
  command: {
    trigger: "history",
    supportsNojs: false,
    execute: () => ({ title: "", totalPages: 1, html: <History maxEntries={maxEntries} /> }),
  },
  routes: [
    {
      method: "get",
      path: "config",
      rateLimit: false,
      handler: () => Response.json({ maxEntries }, { headers: { "Cache-Control": "no-store" } }),
    },
  ],
});
