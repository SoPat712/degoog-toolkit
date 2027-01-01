import { extension } from "degoog";
import Entry from "./entry.client.jsx";
import { asksForWord, configure, findEntry, load, playAudio } from "./dictionary.ts";

export default extension({
  name: "Dictionary",
  description:
    "Shows definitions, pronunciation, synonyms, antonyms, and origin for explicit dictionary queries.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "definitionSource",
      label: "Definition source",
      type: "select",
      options: ["dictionaryapi", "wiktionary"],
      optionLabels: ["Free Dictionary API", "Wiktionary"],
      default: "dictionaryapi",
      description:
        "Choose the source of English meanings. Wiktionary provides definitions and examples; dedicated pronunciation and origin requests still use Free Dictionary API.",
    },
    {
      key: "triggerMode",
      label: "When to show",
      type: "select",
      options: ["keyword", "single-word"],
      default: "keyword",
      description:
        "Keyword only reacts to dictionary words like define, synonym, pronounce, origin, and meaning. Single-word also tries plain one-word searches.",
    },
    {
      key: "maxDefinitions",
      label: "Definitions",
      type: "select",
      options: ["2", "3", "5"],
      default: "3",
      description: "Maximum number of definitions to show.",
    },
    {
      key: "maxRelatedTerms",
      label: "Synonyms/antonyms per group",
      type: "number",
      default: "4",
      min: "1",
      max: "12",
      step: "1",
      description: "Maximum number of synonyms and antonyms to show in each group. Use 1-12.",
    },
  ],
  init: load,
  configure,
  slot: {
    position: "above-results",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksForWord,
    async execute(query, ctx) {
      const entry = await findEntry(query, ctx);
      return entry && <Entry {...entry} />;
    },
  },
  routes: [{ method: "get", path: "audio", rateLimit: true, handler: playAudio }],
});
