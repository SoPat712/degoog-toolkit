import { extension } from "degoog";
import { asksToConvert, findConversion, load } from "./conversion.ts";
import Converter from "./converter.client.jsx";

export default extension({
  name: "Unit Converter",
  description: "Unit converter for length, mass, volume, temperature, and more. Supports fuzzy natural queries like '25.4oz toml'.",
  isClientExposed: false,
  init: load,
  slot: {
    position: "knowledge-panel",
    slotPositions: ["above-results", "knowledge-panel"],
    supportsNojs: false,
    trigger: asksToConvert,
    execute: (query, ctx) => {
      const found = findConversion(query, ctx);
      // The card has a header of its own. Our themes leave theirs out where the title is empty.
      return found && { title: "", html: <Converter {...found} /> };
    },
  },
});
