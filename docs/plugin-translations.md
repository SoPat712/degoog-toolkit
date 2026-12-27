# Plugin translations

Every Store-listed plugin supports English (`en`), German (`de`), Spanish (`es`), French (`fr`), Italian (`it`), Portuguese (`pt`), Russian (`ru`), Ukrainian (`uk`), and simplified Chinese (`zh`). The required set and completion checks live in `scripts/plugin-languages.json`.

Keep one dictionary per language in each plugin's `locales/` folder, under `plugin-<folder>`. English defines the key and interpolation-placeholder contract. Add a key to all nine dictionaries together. Translate interface labels, settings, errors, accessibility text, and client-side updates. Preserve service names, identifiers, user input, provider content, and scientific symbols. Parser examples must remain valid queries; translating the interface does not add new query syntax. Searches in other languages come from the phrase files, which don't change what a card says.

Initial plugin HTML uses degoog's `{{ t:plugin-name.key }}` tokens. JSON routes must resolve their own translations, including English fallback for individual missing keys. Client updates must use the rendered translations or core's scoped translator; never replace localized labels with hardcoded English. Use core's `context.locale`, with `context.lang` compatibility where applicable, and propagate the page language to refresh routes.

Settings dictionaries use the actual schema field keys. Core controls which settings properties are translated; keep stored enum values and API identifiers stable. Some core versions do not localize slot configuration schemas or select-option labels; the dictionaries must remain complete for hosts that support them.

TMDB defaults to following the interface language for API content. Explicit saved TMDB language selections remain overrides. Missing descriptions and biographies fall back to English. This is separate from translation of the plugin's interface labels.

Run `node --test plugins/localization.test.mjs` for catalog, placeholder, settings, and literal template-token coverage. Run the affected plugin's behavior tests and `npm test` before release. The manifest's completed list makes each finished batch enforceable while remaining plugins are migrated; it must cover every Store plugin when the migration is complete.

The optional `scripts/check-tmdb-browser.mjs` regression uses Playwright with mocked providers to check keyboard navigation, history, retry, rapid clicks, and mobile width. Run it with `node scripts/check-tmdb-browser.mjs` when Playwright is installed, or set `PLAYWRIGHT_MODULE` to the absolute path of an available Playwright module. It does not call production providers.

## Searches in other languages

`plugins/<folder>/phrases/<lang>.json` holds the ways people ask in that language. [Help with your language](help-with-your-language.md) explains the format. `search-phrases.js` turns a match into the English search the plugin already understands, so the plugin's own parser and guards still decide:

- `init()` calls `readSearchPhrases(ctx)`. Its `words` option adds lists made in code, such as country names.
- `trigger()` and `execute()` both call `pickSearch(query, readings, understands)`, which tries the search as typed first. English searches keep working as they are.
- Store plugins install one by one, so each has its own identical copy of `search-phrases.js`. Change them all together; `plugins/search-phrases.test.mjs` compares them.
- Some plugins read a search in two steps. The first phrases leave a gap open, such as `{date}` or `{event}` in Until and `{what}` in Nutrition, and the same file then reads what stands in it. A new food goes under `words.food`, with a name the USDA database finds.
- Other shared helpers are copied the same way: `typed-numbers.js` and `search-wording.js` for sums and amounts, `place-names.js` for cities, `nominative.mjs` for Russian and Ukrainian names.
- Timer / Stopwatch finds the length of time itself, so its phrases only say where it stands, with the word `TIME`: `"{alarm} {in} TIME"`. The words for hours, numbers and halves are its lists under `words`: `unit`, `count`, `length`, `and` and `rest`.
- Tip Calculator reads a bill, a percentage and the guests in any order, so each of its phrases only describes one part. The code joins them.
- Some English searches in the number plugins only tell the code which part it is looking at, such as "how much", "the bill", "split" or "how many {unit}". Keep those names as they are.
- A word may stand both in a group and under `extra`. It is only skipped when the whole search fits no phrase.
- A group can't be called `number`, because `{number}` already means a typed one. A group's name can end in a single digit at most, and brackets can't stand inside brackets.
- Two numbers with a sign between them, such as "1-100", need a gap for it: `{number1} {text:1} {number2}`.
- All eight files are read for every search, whatever the page language is. Phrases are only compared when a search shares a word with them.

## Phrase files

Translate has to find the exact words to translate, so it has its own, more detailed format. `plugins/translate-slot/phrases/<lang>.json` holds the ways people ask for a translation in that language, and `phrases.js` reads all nine files.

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
