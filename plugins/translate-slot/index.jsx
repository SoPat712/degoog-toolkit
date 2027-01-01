import { extension } from "degoog";
import Translator from "./translator.client.jsx";
import { SETTINGS_SCHEMA, answerSpeech, answerTranslate, asksToTranslate, configure, load, translateSearch } from "./translator.ts";

export default extension({
  name: "Translate",
  description: "Translate text with no-key server-side providers and natural language query matching.",
  isClientExposed: false,
  settingsSchema: SETTINGS_SCHEMA,
  init: load,
  configure,
  slot: {
    position: "above-results",
    supportsNojs: false,
    trigger: asksToTranslate,
    execute: async (query, ctx) => <Translator {...await translateSearch(query, ctx)} />,
  },
  routes: [
    { method: "post", path: "translate", rateLimit: true, handler: answerTranslate },
    { method: "get", path: "tts", rateLimit: true, handler: answerSpeech },
  ],
});
