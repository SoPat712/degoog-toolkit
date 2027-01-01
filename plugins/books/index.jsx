import { extension } from "degoog";
import { Author, Book } from "./card.jsx";
import { asksForBook, configure, findBook, load } from "./find-book.ts";

export default extension({
  name: "Books / ISBN",
  description: "Shows book details, ratings, synopses, author collections, and library links.",
  isClientExposed: false,
  settingsSchema: [{
    key: "hardcoverToken", label: "Hardcover API token", type: "password", secret: true,
    description: "Optional. Add your token from Hardcover account settings → Hardcover API. Books uses Hardcover first and falls back to Open Library. The token stays on the server. Only read:catalog:search is needed; read:catalog also includes it. Paste the complete hc_pat_ token.",
  }],
  init: load,
  configure,
  slot: {
    position: "knowledge-panel",
    slotPositions: ["knowledge-panel", "full-width-above-results"],
    waitForResults: true,
    supportsNojs: false,
    trigger: asksForBook,
    async execute(query, ctx) {
      const found = await findBook(query, ctx);
      if (!found) return null;
      const say = (word) => ctx.t(`plugin-books.${word}`);
      return {
        title: "Books / ISBN",
        html: (
          <article class="books-card" data-theme-panel-title={say("name")} data-compact-label={say(found.author ? "compactAuthor" : "compactMore")} aria-label={say("information")}>
            {found.author ? <Author author={found.author} say={say} /> : <Book book={found.book} say={say} />}
            {found.note && <p class="books-card__note">{say(found.note)}</p>}
          </article>
        ),
      };
    },
  },
});
