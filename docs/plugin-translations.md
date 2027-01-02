# Plugin translations

The rules for people who change a plugin's code. To help with a language without programming, read one of these instead:

- [Help with your language](help-with-your-language.md): teach the cards another way to ask.
- [Add a new language](add-a-language.md): translate the cards into a language that isn't there yet.

## The two kinds of files

| File | What it holds |
| --- | --- |
| `locales/<lang>.json` | What a card says: its labels, messages and settings |
| `phrases/<lang>.json` | How people ask, which decides whether the card opens |

They don't affect each other. Every plugin in the Store has the first kind in all nine languages: `en`, `de`, `es`, `fr`, `it`, `pt`, `ru`, `uk` and `zh` (simplified Chinese).

## What a card says

- Each file has one group, named `plugin-<folder>`.
- English decides which keys and which `{placeholders}` there are.
- A new key goes into all nine files at once.

| Translate | Leave as it is |
| --- | --- |
| Labels, buttons and messages | Names of services |
| Settings and their descriptions | IDs, and the values that settings save |
| Errors, and text that shows up later in the browser | What someone typed, and what a service answered |
| Text for screen readers | Scientific symbols |

A search shown as an example has to be one the plugin understands.

### In the code

- **The new version** of a card asks for its words with `t("plugin-name.key")`, on the server and in the browser.
- **The old version's first HTML** uses degoog's tokens: `{{ t:plugin-name.key }}`.
- **Routes that answer with JSON** translate their own text, and use English for a key that is missing.
- **The old version's `script.js`** takes its words from the finished card or from degoog's `scopedT()`. It never writes English over a translated label.
- **The language** is `context.locale`. Older versions of degoog call it `context.lang`. Hand it on to routes that refresh the card.

### In the settings

- The keys are the ones in `settingsSchema`: `settings.<key>.label` and `settings.<key>.description`.
- Some versions of degoog don't translate a slot's settings or the options in a menu. Fill them in anyway, for the versions that do.

### TMDB

- Film and series details follow the language of the page, unless a language is chosen in TMDB's settings.
- A description or biography that is missing in that language is shown in English.

## Checks

- **Translations:** keys, placeholders and settings in all nine languages, and in files for a new one.
- **One plugin:** whether it still does what it should.
- **Everything:** run this before you send a change.

```bash
node --test plugins/localization.test.mjs
node --test plugins/time/*.test.mjs
npm test
```

`node scripts/check-tmdb-browser.mjs` tries TMDB's keyboard control, history and phone layout with made-up answers. It needs Playwright, or its address in `PLAYWRIGHT_MODULE`.

`scripts/plugin-languages.json` lists the languages and the plugins that have to be complete.

## How a search is read

1. `init()` calls `readSearchPhrases(ctx)`, which reads the eight files in `phrases/`. Its `words` option adds lists made in code, such as country names.
2. `trigger()` and `execute()` both call `pickSearch(query, readings, understands)`. It tries the search as typed first, so English searches keep working as they are.
3. A phrase that fits is turned into the English search that stands above it in the file.
4. The plugin's own parser reads that English search and decides, as always.

All eight files count for every search, whatever the page's language is. Phrases are only compared when a search shares a word with them.

[Help with your language](help-with-your-language.md) explains the format of the files.

### Shared files

Store plugins install one by one, so each has its own copy of these. Change all copies together; the tests compare them.

| File | What it does | Used by |
| --- | --- | --- |
| `search-phrases.ts` | Reads the phrases | Every plugin with a `phrases` folder except Translate |
| `search-wording.ts`, `typed-numbers.ts` | Sums and amounts | Calculator, Currency, Tip Calculator, Unit Converter |
| `place-names.ts` | Names of cities | Places, Time, Weather |
| `nominative.ts` | Russian and Ukrainian names | Books, Music, TMDB |

### Plugins with their own rules

| Plugin | What is different |
| --- | --- |
| Until, Nutrition | They read a search in two steps. The first phrases leave a gap, such as `{date}`, `{event}` or `{what}`, and the same file then reads what is in it |
| Nutrition | A new food goes under `words.food`, with a name that the USDA database finds |
| Timer / Stopwatch | It finds the length of time itself, so a phrase only says where it stands: `"{alarm} {in} TIME"`. The words for hours, numbers and halves are under `words`: `unit`, `count`, `length`, `and` and `rest` |
| Tip Calculator | The bill, the percentage and the guests can come in any order, so each phrase describes one of them and the code joins them |
| Tip Calculator, Unit Converter and other number plugins | Some English searches only name a part, such as "how much", "the bill", "split" or "how many {unit}". Keep those names |

### Limits of a phrase

- A group can't be called `number`, because `{number}` already means a typed one.
- A group's name can end in one digit at most.
- Brackets can't stand inside brackets.
- Two numbers with a sign between them, such as "1-100", need a gap for it: `{number1} {text:1} {number2}`.
- A word may be in a group and under `extra`. It is only skipped when the whole search fits no phrase.

## Translate's phrase files

Translate has to find the exact words to translate, so its files are more detailed. `phrases.ts` reads all nine files in `plugins/translate-slot/phrases/`, English included.

They list whole phrases instead of separate verbs, because word order differs between languages:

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

That one phrase covers both of these:

- `comment dit-on parapluie en espagnol`
- `comment tu dis parapluie en espagnol`

Capitals, accents and punctuation don't matter, so write the phrases normally.

### The signs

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

### The five lists

A phrase goes into one of these. They are tried in this order:

1. `beforeColon` only counts in front of a colon, as in "en espagnol : où est la gare".
2. `translator` opens an empty card, with the languages filled in when they are named.
3. `clear` can only be a request to translate.
4. `meaning` asks what something means. If the words turn out to be in the language asked for, the card explains them in the reader's language.
5. `unsure` also fits other searches ("films en espagnol"), so it gives way to `searchWords`.

### The other keys

| Key | What it holds |
| --- | --- |
| `searchWords` | Words that show someone is looking for content, a course or a job. Every file's words count for all languages. `*` stands for any letters and `…` for any words in between |
| `otherMeanings` | Searches where "translate" means something else, such as gear ratios or bank transfers. No card opens for these |
| `polite`, `before`, `behind` | Words dropped from the start of a search, and from the start or end of the text |
| `groups.nottext` | Words that are never the text by themselves ("this sentence") |
| `commonWords`, `foreignWords`, `closeTo` | How `{foreign}` tells languages apart. `closeTo` names languages too similar to compare |
| `names`, `nameEndings` | Language names beyond the standard ones, and their other forms ("anglais", "anglaise") |
| `spellings` | Other ways to type a letter (`ü` as `ue`) |
| `spaces` | `false` for languages written without spaces |

### After a change

Add the search to `plugins/translate-slot/phrases.test.mjs`:

- under `OPENS`, with the text and the language it should find
- under `STAYS`, if no card should open

Add both kinds: a missed search is better than a card on an unrelated one. A file with a mistake in it is skipped with a warning in the server's log, and the other languages keep working.

## Adding a whole language

[Add a new language](add-a-language.md) is for the people who translate. This is the code that goes with it.

**For the cards**

| Where | What to add |
| --- | --- |
| `deprecated/index.ts` of Engine Quality Dashboard, Places, Sports, Time, TMDB, Until and Weather | The code in the list of languages |
| `scripts/plugin-languages.json` and `plugins/localization.test.mjs` | The code, once every plugin has a complete file |

**For the searches**

| Where | What to add |
| --- | --- |
| `search-phrases.ts`, every copy | One line under `LANGUAGES`: the alphabet, the polite words, other spellings, and `spaces: false` if it has none |
| `plugins/search-phrases.test.mjs` | The code. From then on every plugin needs a file |
| `search-wording.ts`, every copy | The code, and English words the new language also has under `SHARED` |
| `typed-numbers.ts`, every copy | Numbers written as words |
| `typed-times.ts` in Timer / Stopwatch | The code |
| `place-names.ts`, every copy | The code, a column with the names of the cities, and its articles and endings |
| `phrases.ts` in Translate | The code under `PHRASE_LANGUAGES` |
| `other-languages.ts` in Music and TMDB, `local-searches.ts` in Until, `wiktionary.ts` in Dictionary, `deprecated/index.ts` in See results about | What each knows about a language, such as its countries |

A new alphabet also needs a line under `SCRIPTS` in `search-phrases.ts` and in `phrases.ts`.
