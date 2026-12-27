# Words and languages

A dictionary and a translator. Neither needs a key.

## Dictionary

Meanings of English words, how to say them, words that mean the same or the opposite, and where a word comes from.

![The meaning of "fragile" with its pronunciation and similar words](../../plugins/define-slot/screenshots/1.png)

- `define serendipity`
- `serendipity meaning`
- `synonyms for happy`
- `antonyms of brave`
- `how to pronounce quinoa`
- `origin of the word salary`

| Setting | What it does | Default |
| --- | --- | --- |
| Definition source | Free Dictionary API or Wiktionary | Free Dictionary API |
| When to show | `keyword` waits for a word such as "define" or "meaning". `single-word` also looks up every search of one word | keyword |
| Definitions | How many meanings to show: 2, 3 or 5 | 3 |
| Synonyms/antonyms per group | How many similar and opposite words to list, from 1 to 12 | 4 |

**Outside services:** your server looks words up at the Free Dictionary API (`api.dictionaryapi.dev`) or Wiktionary (`en.wiktionary.org`), and finds similar words at Power Thesaurus (`api.powerthesaurus.org`).

## Translate

Translates words and whole sentences, shows how to pronounce other scripts, and reads short texts aloud. Change either language on the card.

![The word hello translated into Spanish as Hola](../../plugins/translate-slot/screenshots/1.png)

- `hello in spanish`
- `translate good morning to french`
- `how do you say thank you in japanese`
- `translate bonjour` goes to your default language
- `comment dit-on merci en japonais` or `wie sagt man danke auf spanisch`: you can ask in English, German, Spanish, French, Italian, Portuguese, Russian, Ukrainian or Chinese

| Setting | What it does | Default |
| --- | --- | --- |
| Default target language | Used when you don't name a language | en |
| Preferred provider | Which service to try first: Google without a key, MyMemory or LibreTranslate. If it fails, the others are tried | google-unofficial |
| LibreTranslate endpoint | The LibreTranslate server to use. Enter your own if you run one, or leave it blank to never use LibreTranslate | `https://libretranslate.de` |

**Outside services:** your server sends the text to the provider: Google (`translate.googleapis.com`, and `translate.google.com` for reading aloud), MyMemory (`api.mymemory.translated.net`) or your LibreTranslate server. Don't translate anything you wouldn't want them to see.
