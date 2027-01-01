import { extension } from "degoog";
import { MusicCard } from "./card.jsx";
import { answerLyrics, asksForMusic, findMusic, load } from "./find-music.ts";

export default extension({
  name: "Music / Discography",
  description: "Shows song, artist, and album information from MusicBrainz.",
  isClientExposed: false,
  init: load,
  slot: {
    position: "full-width-above-results",
    slotPositions: ["full-width-above-results", "knowledge-panel"],
    waitForResults: true,
    supportsNojs: false,
    trigger: asksForMusic,
    async execute(query, ctx) {
      const card = await findMusic(query, ctx);
      return card && <MusicCard card={card} say={(key) => ctx.t(`plugin-music.${key}`)} />;
    },
  },
  routes: [{ method: "get", path: "lyrics", rateLimit: true, handler: answerLyrics }],
});
