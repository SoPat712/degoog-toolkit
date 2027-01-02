/** @jsxImportSource degoog */
import Words, { Term } from "./words.client.jsx";

const Out = ({ href, children }) => <a href={href} target="_blank" rel="noopener">{children}</a>;

const Listen = ({ isPlaying, word, onClick, say }) => (
  <button class={`dslot-audio${isPlaying ? " dslot-audio-playing" : ""}`} type="button" aria-label={`${say("playPronunciationFor")} ${word}`}
    aria-pressed={String(isPlaying)} title={say("playPronunciation")} onClick={onClick}>
    <svg class="dslot-audio-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 8v4h3l4 3V5L6 8H3z" />
      <path d="M13 7.2a4 4 0 0 1 0 5.6" />
      <path d="M15.2 5a7 7 0 0 1 0 10" />
    </svg>
  </button>
);

const Definitions = ({ definitions, isMore }) => (
  <ol class="dslot-definitions" data-compact-more={isMore}>
    {definitions.map(({ partOfSpeech, definition, example }, at) => (
      <li class="dslot-def">
        <span class="dslot-def-num">{at + 1}</span>
        <div class="dslot-def-copy">
          <div class="dslot-def-line">
            {partOfSpeech && <span class="dslot-pos">{partOfSpeech}</span>}
            <span class="dslot-def-text">{definition}</span>
          </div>
          {example && <div class="dslot-example">{example}</div>}
        </div>
      </li>
    ))}
  </ol>
);

const Related = ({ kind, shown, more, terms, onMore, say }) => (
  <div class="dslot-related-group">
    <div class="dslot-label">{say(`${kind}s`)}</div>
    <div class="dslot-tags">
      {terms.slice(0, shown).map((term) => <Term {...term} say={say} />)}
      {more > 0 && <button class="dslot-more" type="button" onClick={onMore}>{`+${more} ${say("moreFromPower")}`}</button>}
    </div>
  </div>
);

const Source = ({ wiktionaryUrl, hasThesaurus }) => (
  <div class="dslot-source" data-compact-more>
    {"Data: "}
    {wiktionaryUrl
      ? <><Out href={wiktionaryUrl}>Wiktionary</Out>{" ("}<Out href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</Out>{"; text adapted)"}</>
      : <Out href="https://dictionaryapi.dev/">dictionaryapi.dev</Out>}
    {hasThesaurus && <>{" · Related: "}<Out href="https://www.powerthesaurus.org/">Power Thesaurus</Out></>}
  </div>
);

function playOrStop(state, address) {
  if (state.playing) {
    state.playing.pause();
    state.playing = null;
    return;
  }
  const audio = new Audio(address);
  const stop = () => { if (state.playing === audio) state.playing = null; };
  audio.addEventListener("ended", stop);
  audio.addEventListener("error", stop);
  audio.play().catch(stop);
  state.playing = audio;
}

/** `asked` is the part the search is about. A phone shows that one and folds the rest. */
export default function Entry(props, { state, show, routeUrl, t }) {
  const { word, language, phonetic, audio, asked, definitions, notice, related, origin, wiktionaryUrl, hasThesaurus } = props;
  const say = (key) => t(`plugin-define-slot.${key}`);
  return (
    <div class="dslot-card" data-compact-label={say("compactMore")}>
      <div class="dslot-head">
        <div class="dslot-kicker">{[say("dictionary"), language].filter(Boolean).join(" · ")}</div>
        <div class="dslot-word-line">
          <h2 class="dslot-word">{word}</h2>
          {phonetic && <span class="dslot-phonetic">{phonetic}</span>}
          {audio && <Listen isPlaying={Boolean(state.playing)} word={word} say={say} onClick={() => playOrStop(state, routeUrl(`audio?src=${encodeURIComponent(audio)}`))} />}
        </div>
      </div>
      {definitions.length > 0 && <Definitions definitions={definitions} isMore={asked !== "definitions"} />}
      {notice && <div class="dslot-empty" role="status">{say(notice)}</div>}
      {related.length > 0 && (
        <div class="dslot-related" data-compact-more={asked !== "related"}>
          {related.map((group) => <Related {...group} say={say} onMore={() => show(<Words kind={group.kind} word={word} terms={group.terms} />)} />)}
        </div>
      )}
      {origin && (
        <div class="dslot-origin" data-compact-more={asked !== "origin"}>
          <div class="dslot-label">{say("origin")}</div>
          <p>{origin}</p>
        </div>
      )}
      <Source wiktionaryUrl={wiktionaryUrl} hasThesaurus={hasThesaurus} />
    </div>
  );
}
