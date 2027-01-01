import { extension, raw } from "degoog";

const MOST = ["1", "2", "4", "6", "8", "10"];

let maxSuggestions = 6;

export default extension({
  name: "Auto bang",
  description: "Type ! in the search box to get instant bang command suggestions in the autocomplete dropdown.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "maxSuggestions",
      label: "Max suggestions",
      type: "select",
      options: MOST,
      default: "6",
      description: "How many bang commands to show in the autocomplete dropdown.",
    },
  ],
  configure(settings) {
    maxSuggestions = Number(settings.maxSuggestions) || 6;
  },
  command: {
    trigger: "autobang",
    supportsNojs: false,
    execute: (_args, { t }) => ({
      title: "",
      html: (
        <div class="auto-bang-help">
          <h2 class="auto-bang-help__heading">{t("plugin-auto-bang.name")}</h2>
          <p class="result-snippet">{raw(t("plugin-auto-bang.help"))}</p>
        </div>
      ),
    }),
  },
  routes: [
    {
      method: "get",
      path: "settings",
      rateLimit: false,
      handler: () => Response.json({ maxSuggestions }, { headers: { "Cache-Control": "no-store" } }),
    },
  ],
});
