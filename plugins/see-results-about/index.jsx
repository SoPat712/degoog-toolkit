import { extension } from "degoog";
import Chips from "./chips.client.jsx";
import { isAmbiguous, load, otherMeanings } from "./meanings.ts";

export default extension({
  name: "See results about",
  description:
    "Shows Google-style chips for the other meanings of short, ambiguous searches, from Wikipedia disambiguation pages.",
  isClientExposed: false,
  init: load,
  slot: {
    // A borderless row at the top of the results, on the main results rail.
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "above-results", "above-sidebar", "below-results"],
    supportsNojs: false,
    trigger: isAmbiguous,
    async execute(query, ctx) {
      const chips = await otherMeanings(query, ctx);
      return chips.length ? <Chips chips={chips} /> : null;
    },
  },
});
