# Add a new language

The toolkit speaks English, German, Spanish, French, Italian, Portuguese, Russian, Ukrainian and Chinese. If yours is missing, you can add it on GitHub, one card at a time, without programming. Whatever isn't translated yet stays in English.

## What there is to translate

| Part | What it is | On your own? |
| --- | --- | --- |
| [Cards](#translate-a-card) | Their buttons, labels and messages | Yes, one plugin at a time |
| [Themes](#translate-a-theme) | The words around the results | Yes, one file per theme |
| [Searches](#teach-it-your-searches) | The questions that open a card | Together with us, it needs some code first |
| degoog itself | Its settings and home page | Yes, in [degoog's own project](https://degoog-org.github.io/docs/developer-translations.html) |

## Translate a card

1. **Pick a plugin** in [`plugins/`](https://github.com/SoPat712/degoog-toolkit/tree/develop/plugins). Good ones to start with:
   - [Top Stories](https://github.com/SoPat712/degoog-toolkit/tree/develop/plugins/top-stories/locales), 8 lines
   - [Time](https://github.com/SoPat712/degoog-toolkit/tree/develop/plugins/time/locales), 12 lines
   - [Undecideds](https://github.com/SoPat712/degoog-toolkit/tree/develop/plugins/undecideds/locales), the coin and the die, about 50 lines
2. **Copy the English.** In the plugin's `locales` folder, open `en.json` and copy all of it.
3. **Make your file.** Go back to the `locales` folder and choose **Add file**, then **Create new file**. Name it after the [two-letter code](https://en.wikipedia.org/wiki/List_of_ISO_639_language_codes) of your language, such as `nl.json` for Dutch, and paste the English into it.
4. **Translate the right side** of each line. The left side is a name the plugin looks for, so leave it in English.
5. **Send it** as a pull request to the `develop` branch. GitHub offers that when you save the file.

This is the start of a Dutch file for Undecideds:

```json
{
  "plugin-undecideds": {
    "coinFlip": "Munt opgooien",
    "heads": "Kop",
    "tails": "Munt"
  }
}
```

> **Not sure about a line?** Leave it out. It shows in English until someone adds it.

### What to leave as it is

| In the text | What to do |
| --- | --- |
| `{count}`, `{place}` and other words in braces | Keep them exactly. The plugin puts a number or a name there. They can move to where your language needs them |
| `<code>` and `&lt;` | Keep the signs, translate the words around them |
| `one` and `other` | The wording for one thing and for several. Add `few` or `many` if your language has them, as the Ukrainian files do |
| Names, such as TMDB or OpenStreetMap | Keep them |
| Searches to try, such as `time in France` | Keep them in English until the plugin understands your language |

Keep buttons short. Many people read these cards on a phone.

### Cards that stay partly English

A few plugins also have a list of languages in their code: Engine Quality Dashboard, Places, Sports, Time, TMDB, Until and Weather. Send your file all the same, and we'll add your language to the list.

## Translate a theme

Both themes only have English, Spanish and French so far, so there is a lot to win here. The steps are the same as for a card:

- [LiterallyGoogle](https://github.com/SoPat712/degoog-toolkit/tree/develop/themes/literallygoogle/locales), about 60 lines
- [LiterallyApple](https://github.com/SoPat712/degoog-toolkit/tree/develop/themes/literallyapple/locales), about 45 lines

## Teach it your searches

Translating a card doesn't change which searches open it. `time in rome` shows the Dutch card, but `hoe laat is het in rome` doesn't open it yet.

1. **[Open an issue](https://github.com/SoPat712/degoog-toolkit/issues)** and tell us:
   - the words people put around a question, such as "please" and "hello"
   - letters that people also type another way, such as `ue` for `ü`
   - whether words are written without spaces between them
2. **We add your language to the code.** That is quick for the Latin and Cyrillic alphabets and for Chinese characters. Another alphabet takes more work.
3. **You write the phrases**, one file for each plugin with a `phrases` folder. Start from a language close to yours. [Help with your language](help-with-your-language.md) explains how a phrase works.

The searches go live once all of those plugins have a file for your language. Several people can share the work.

## See it in your own degoog

1. Copy your file into the plugin's `locales` folder, inside degoog's `data/plugins/`. A plugin from the Store has a longer folder name there: `sopat712-degoog-toolkit-` and then its own name.
2. Restart degoog.
3. Put your language first in your browser's settings, then search for something that opens the card.

> **Keep a copy of your file.** Updating the plugin in the Store replaces its whole folder.

Nothing changed? The server may have a fixed language, set with `DEGOOG_I18N`.

## After you send it

- GitHub checks the file for a missing comma, a changed name on the left and a lost `{count}`.
- We look at it, and may ask about a word.
- It goes to the beta first, and to everyone with the next release.
