import { searchFor } from "./search.client.js";

// Longer than the fade, which is skipped for people who want less motion.
const CLOSING_MS = 300;

export const Term = ({ word, search, rating, partsOfSpeech, tags, say }) => (
  <span class="dslot-term">
    <span class="dslot-term-main">
      {search
        ? <button class="dslot-term-word dslot-tag-button" type="button" aria-label={`${say("lookUp")} ${word}`} onClick={() => searchFor(search)}>{word}</button>
        : <span class="dslot-term-word">{word}</span>}
      {rating !== 0 && <span class="dslot-rating" title={say("powerRating")}>{rating}</span>}
    </span>
    {(partsOfSpeech.length > 0 || tags.length > 0) && (
      <span class="dslot-term-detail">
        {partsOfSpeech.length > 0 && <span class="dslot-term-meta">{partsOfSpeech.join(", ")}</span>}
        {tags.length > 0 && <span class="dslot-term-tags">{tags.map((tag) => <span>{`#${tag}`}</span>)}</span>}
      </span>
    )}
  </span>
);

// In the window even a phrase can be looked up, without its spaces.
const searchInWindow = (word) => {
  const plain = word.toLowerCase().replace(/[^a-z0-9'-]/g, "");
  return plain && `define ${plain}`;
};

function close({ el, state }) {
  if (state.isClosing) return;
  state.isClosing = true;
  setTimeout(() => el.remove(), CLOSING_MS);
  state.opener?.focus();
}

/** All the words of one kind, in a window over the page. */
export default function Words({ kind, word, terms }, ctx) {
  const { el, state, t } = ctx;
  const say = (key) => t(`plugin-define-slot.${key}`);
  const title = `${say(`${kind}s`)} ${say("for")}`;
  return (
    <div class={`dslot-modal-overlay${state.isClosing ? " dslot-modal-closing" : ""}`}
      onClick={({ target, currentTarget }) => target === currentTarget && close(ctx)}
      onAnimationend={() => state.isClosing && el.remove()}>
      <div class="dslot-modal-container" role="dialog" aria-modal="true" aria-label={`${title} ${word}`}>
        <div class="dslot-modal-header">
          <div class="dslot-modal-title">{`${title} `}<span class="dslot-modal-word">{word}</span></div>
          <button class="dslot-modal-close" type="button" aria-label={say("close")} onClick={() => close(ctx)}>×</button>
        </div>
        <div class="dslot-modal-body">
          <div class="dslot-tags-flex">{terms.map((term) => <Term {...term} search={searchInWindow(term.word)} say={say} />)}</div>
        </div>
      </div>
    </div>
  );
}

export function mount(props, ctx) {
  ctx.state.opener = document.activeElement;
  document.addEventListener("keydown", ({ key }) => key === "Escape" && close(ctx), { signal: ctx.signal });
  ctx.el.querySelector(".dslot-modal-close").focus();
}
