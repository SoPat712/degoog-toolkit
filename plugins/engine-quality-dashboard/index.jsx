import { extension } from "degoog";
import { basePath } from "./auth.ts";
import { compare, configure, ID, isComparable, periodFor, record, recorderHelp, routes, settingsSchema, startRecorder, switchRecorder } from "./recorder.ts";
import Dashboard from "./dashboard.client.jsx";

export default extension({
  id: ID,
  name: "Engine quality dashboard",
  description: "Records how each search engine performs and shows it when you search !eq. Turn it off to stop recording; saved history stays.",
  isClientExposed: false,
  settingsSchema: [...settingsSchema, recorderHelp],
  init: startRecorder,
  configure(settings) {
    configure(settings);
    switchRecorder(settings);
  },
  interceptor: {
    priority: -100,
    intercept: async query => ({ query }),
    observe: record,
  },
  // degoog hands the finished results to cards only, so this is a card that never
  // shows anything. Images are left out because degoog has no cards there.
  slot: {
    position: "below-results",
    searchTypes: ["web", "news", "videos"],
    waitForResults: true,
    supportsNojs: false,
    trigger: isComparable,
    async execute(query, { results }) {
      compare(query, results);
      return null;
    },
  },
  command: {
    description: "Admin-only engine reliability, response times and result counts, with shared server-side history.",
    trigger: "eq",
    supportsNojs: false,
    execute: args => ({ title: "", html: <Dashboard period={periodFor(args)} adminPath={`${basePath()}/admin`} /> }),
  },
  routes,
});
