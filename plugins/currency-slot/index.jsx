import { extension } from "degoog";
import Converter from "./converter.client.jsx";
import { TARGETS, asksToConvert, configure, findConversion, load, routes } from "./currency.ts";

export default extension({
  name: "Currency",
  description: "Currency converter with live rates. Understands searches like '100 usd to eur'.",
  isClientExposed: false,
  settingsSchema: [
    {
      key: "defaultTo",
      label: "Default target currency",
      type: "select",
      options: TARGETS,
      default: "USD",
      description: "Currency to convert to when not specified in the query.",
    },
  ],
  init: load,
  configure,
  slot: {
    position: "full-width-above-results",
    supportsNojs: false,
    trigger: asksToConvert,
    execute: async (query, ctx) => {
      const found = await findConversion(query, ctx);
      return found && <Converter {...found} />;
    },
  },
  routes,
});
