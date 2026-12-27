# Help with your language

The cards understand searches in English, German, Spanish, French, Italian, Portuguese, Russian, Ukrainian and Chinese. If a normal question in your language doesn't open a card, you can teach it that wording. You don't need to know how to program.

## Add a wording

1. Open the plugin's folder in [`plugins/`](https://github.com/SoPat712/degoog-toolkit/tree/develop/plugins), then `phrases`, then the file for your language, such as `plugins/time/phrases/de.json`.
2. Find the English search your question means. Under it are the ways people ask it in your language.
3. Add your wording as a new line, in quotes and with a comma between the lines.
4. Send it as a pull request to the `develop` branch. On GitHub, the pencil button above the file does this for you.

```json
"time in {place}": [
  "wie spät ist es in {place}",
  "uhrzeit {place}"
]
```

Capitals, accents and punctuation don't matter: write it the normal way, once. One wrong letter in a longer word is forgiven too. Only list a misspelling when the word is shorter than seven letters.

## The signs in a phrase

| In a phrase | Matches |
| --- | --- |
| `{place}`, `{text}` and other names | Any words. `{text:3}` allows at most three (three characters in Chinese). The same name has to be in the English search |
| `{x}` | Any words that don't matter for the answer |
| `{number}` | A number, also written `1,5` or `1.234,50` |
| `{number1}`, `{number2}` | Two different ones in the same phrase |
| `(a\|b)` | Either word. `(a\|b)?` may be left out. A group fits in here too: `({now}\|today)` |
| `{name}`, listed under `groups` | Any wording of that group. `{name?}` may be left out |
| `{name}`, listed under `words` | A word of that list, turned into its English one: `"miles": ["meile", "meilen"]` |

Words under `not` show that a search is about something else, such as "film". With one of them in it, no card opens. Put `*` at the end for any ending: `film*` also means "filme" and "filmen".

Words under `extra` add nothing to a question, such as "please", "online" or "for free". They may stand anywhere, so list them once instead of writing a phrase for every place they can be in. They are not skipped in phrases with a gap for any words, such as `{place}`.

A phrase needs at least one word that is always there. Keep it narrow: a missed question is better than a card on a search that has nothing to do with it.

## Try it

With [Node](https://nodejs.org) and a copy of the toolkit, this shows which cards a search opens:

```
npm install
npm run try -- "wie spät ist es in rom"
```

To make sure it keeps working, add your search to the plugin's `languages.test.mjs`. `npm test` runs all the checks, and GitHub runs them on every pull request. A mistake in a file only switches off that language in that plugin.

## Translate, and new languages

Translate has its own, more detailed files, described in [Plugin translations](plugin-translations.md#phrase-files).

A language that isn't in the list above also needs translated cards and a few changes to the code. [Open an issue](https://github.com/SoPat712/degoog-toolkit/issues) first, so we can plan it.
