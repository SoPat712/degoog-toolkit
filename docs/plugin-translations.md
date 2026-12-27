# Plugin translations

Every Store-listed plugin supports English (`en`), German (`de`), Spanish (`es`), French (`fr`), Italian (`it`), Portuguese (`pt`), Russian (`ru`), Ukrainian (`uk`), and simplified Chinese (`zh`). The required set and completion checks live in `scripts/plugin-languages.json`.

Keep one dictionary per language in each plugin's `locales/` folder, under `plugin-<folder>`. English defines the key and interpolation-placeholder contract. Add a key to all nine dictionaries together. Translate interface labels, settings, errors, accessibility text, and client-side updates. Preserve service names, identifiers, user input, provider content, and scientific symbols. Parser examples must remain valid queries; translating the interface does not add new query syntax. Translate is the exception: it also understands searches typed in all nine languages, from the files described under [Phrase files](#phrase-files).

Initial plugin HTML uses degoog's `{{ t:plugin-name.key }}` tokens. JSON routes must resolve their own translations, including English fallback for individual missing keys. Client updates must use the rendered translations or core's scoped translator; never replace localized labels with hardcoded English. Use core's `context.locale`, with `context.lang` compatibility where applicable, and propagate the page language to refresh routes.

Settings dictionaries use the actual schema field keys. Core controls which settings properties are translated; keep stored enum values and API identifiers stable. Some core versions do not localize slot configuration schemas or select-option labels; the dictionaries must remain complete for hosts that support them.

TMDB defaults to following the interface language for API content. Explicit saved TMDB language selections remain overrides. Missing descriptions and biographies fall back to English. This is separate from translation of the plugin's interface labels.

Run `node --test plugins/localization.test.mjs` for catalog, placeholder, settings, and literal template-token coverage. Run the affected plugin's behavior tests and `npm test` before release. The manifest's completed list makes each finished batch enforceable while remaining plugins are migrated; it must cover every Store plugin when the migration is complete.

The optional `scripts/check-tmdb-browser.mjs` regression uses Playwright with mocked providers to check keyboard navigation, history, retry, rapid clicks, and mobile width. Run it with `node scripts/check-tmdb-browser.mjs` when Playwright is installed, or set `PLAYWRIGHT_MODULE` to the absolute path of an available Playwright module. It does not call production providers.

## Phrase files

`plugins/translate-slot/phrases/<lang>.json` holds the ways people ask for a translation in that language. `phrases.js` reads all nine files, so a German speaker on an English page is understood too. The files don't change what the card says; that stays in `locales/`.

Each file lists whole phrases, not separate verbs and prepositions, because word order differs between languages:

```json
{
  "groups": {
    "who": ["on", "tu", "vous"],
    "says": ["dit", "dis", "dites"],
    "say": ["comment {says} {who}", "comment {who} {says}"],
    "to": ["en", "vers le"]
  },
  "clear": ["{say} {text} {to} {language}"]
}
```

That one phrase covers "comment dit-on parapluie en espagnol" and "comment tu dis parapluie en espagnol". Capitals, accents and punctuation don't matter, so write the phrases normally.

| In a phrase | Matches |
| --- | --- |
| `{text}` | The words to translate. `{text:4}` allows at most four words (four characters in Chinese) |
| `{language}`, `{from}` | The language to translate into, and from. `{language:ом}` only takes names with that ending |
| `{short}`, `{shortfrom}` | The same for the short names in `shortNames`, such as "ang" |
| `{foreign}` | Words that are clearly not in the file's own language |
| `{said}` | Words that start the way people talk, listed in `saying` ("je suis", "où est") |
| `{any}` | One word that is skipped; `{any:3}` skips up to three |
| `{group}` | Any entry of that group. `{group?}` may be left out, `{group*}` may repeat |
| `(a\|b)` | Either word. `(a\|b)?` may be left out |

Phrases go into one of five lists, tried in this order:

1. `beforeColon`: only counts in front of a colon, as in "en espagnol : où est la gare".
2. `translator`: opens an empty card, with the languages filled in when they are named.
3. `clear`: can only be a request to translate.
4. `meaning`: asks what something means. If the words turn out to be in the language asked for, the card explains them in the reader's language.
5. `unsure`: also fits other searches ("films en espagnol"), so it gives way to `searchWords`.

The other keys:

- `searchWords`: words that show someone is looking for content, a course or a job. All files' words count for every language. `*` stands for any letters and `…` for any words in between.
- `otherMeanings`: searches where "translate" means something else, such as gear ratios or bank transfers. No card opens for these.
- `polite`, `before`, `behind`: words dropped from the start of a search, and from the start or end of the text.
- `groups.nottext`: words that are never the text by themselves ("this sentence").
- `commonWords`, `foreignWords`, `closeTo`: how `{foreign}` tells languages apart. `closeTo` names languages too similar to compare.
- `names`, `nameEndings`: language names beyond the standard ones, and their other forms ("anglais", "anglaise").
- `spellings`: other ways to type a letter (`ü` as `ue`). `"spaces": false` is for languages written without spaces.

After a change, add the search to `plugins/translate-slot/phrases.test.mjs`: under `OPENS` with the text and language it should find, or under `STAYS` if no card should open. A missed search is better than a card on an unrelated one, so add both kinds. A file with a mistake in it is skipped with a warning in the server log; the other languages keep working.
