# All plugins

Type a search the way you normally would. If a plugin can answer it, its card shows up; if not, you get your usual results.

| Plugin | A search to try | Needs a key |
| --- | --- | --- |
| [Auto Bang](searching.md#auto-bang) | type `!` in the search box | No |
| [Books / ISBN](media.md#books--isbn) | `books by ursula le guin` | Optional |
| [Calculator](everyday.md#calculator) | `20% off 120` | No |
| [Color Translator](facts.md#color-translator) | `#1e90ff` | No |
| [Currency](everyday.md#currency) | `100 usd to eur` | No |
| [Dictionary](words.md#dictionary) | `define serendipity` | No |
| [Engine Quality Dashboard](searching.md#engine-quality-dashboard) | `!eq` | No |
| [Image & Video Strips](news.md#image--video-strips) | `cat pictures` | No |
| [Metronome](games.md#metronome) | `metronome 90 bpm` | No |
| [Minesweeper](games.md#minesweeper) | `minesweeper` | No |
| [Music / Discography](media.md#music--discography) | `radiohead discography` | No |
| [Nutrition](facts.md#nutrition) | `calories in a banana` | Optional |
| [Package Tracking](facts.md#package-tracking) | a tracking number | No |
| [Periodic Table](facts.md#periodic-table) | `periodic table` | No |
| [Places](places.md#places) | `coffee near me` | Yes |
| [Search History](searching.md#search-history) | `!history` | No |
| [See results about](news.md#see-results-about) | `mercury` | No |
| [Snake Game](games.md#snake-game) | `play snake` | No |
| [Solitaire](games.md#solitaire) | `solitaire` | No |
| [Speedtest](facts.md#speedtest) | `speed test` | No |
| [Spell Check](searching.md#spell-check) | any search with a typo | No |
| [Sports](news.md#sports) | `cowboys vs eagles` | Optional |
| [Stocks](news.md#stocks) | `aapl stock` | No |
| [Tic-Tac-Toe](games.md#tic-tac-toe) | `tic tac toe` | No |
| [Time](everyday.md#time) | `time in tokyo` | No |
| [Timer / Stopwatch](everyday.md#timer--stopwatch) | `timer 5 minutes` | No |
| [Tip Calculator](everyday.md#tip-calculator) | `tip 20% on $85` | No |
| [TMDB](media.md#tmdb) | `dune movie` | Yes |
| [Top Stories](news.md#top-stories) | `election results` | No |
| [Translate](words.md#translate) | `hello in spanish` | No |
| [Undecideds](games.md#undecideds) | `coin flip` | No |
| [Unit Converter](everyday.md#unit-converter) | `25.4 oz to ml` | No |
| [Until](everyday.md#until) | `when is easter` | No |
| [Weather](places.md#weather) | `weather in rome` | No |

[Keys](../keys.md) explains where to get each one.

## Searches in other languages

These cards understand a normal question in English, German, Spanish, French, Italian, Portuguese, Russian, Ukrainian and Chinese, whatever language degoog itself is in. One example each:

| Plugin | A search to try | Language |
| --- | --- | --- |
| [Books / ISBN](media.md#books--isbn) | `libros de isabel allende` | Spanish |
| [Calculator](everyday.md#calculator) | `wurzel aus 144` | German |
| [Currency](everyday.md#currency) | `100 dollar in euro umrechnen` | German |
| [Dictionary](words.md#dictionary) | `définition éphémère` | French |
| [Metronome](games.md#metronome) | `metronomo 90 bpm` | Italian |
| [Minesweeper](games.md#minesweeper) | `扫雷` | Chinese |
| [Music / Discography](media.md#music--discography) | `дискография radiohead` | Russian |
| [Nutrition](facts.md#nutrition) | `calorías de un plátano` | Spanish |
| [Periodic Table](facts.md#periodic-table) | `tabela periódica` | Portuguese |
| [Places](places.md#places) | `аптека поруч` | Ukrainian |
| [Snake Game](games.md#snake-game) | `jouer à snake` | French |
| [Solitaire](games.md#solitaire) | `jogar paciência` | Portuguese |
| [Speedtest](facts.md#speedtest) | `тест скорости интернета` | Russian |
| [Sports](news.md#sports) | `classifica serie a` | Italian |
| [Stocks](news.md#stocks) | `苹果股价` | Chinese |
| [Tic-Tac-Toe](games.md#tic-tac-toe) | `крестики-нолики` | Russian |
| [Time](everyday.md#time) | `wie spät ist es in tokio` | German |
| [Timer / Stopwatch](everyday.md#timer--stopwatch) | `minuteur 5 minutes` | French |
| [Tip Calculator](everyday.md#tip-calculator) | `15% trinkgeld auf 48 euro` | German |
| [TMDB](media.md#tmdb) | `reparto de oppenheimer` | Spanish |
| [Top Stories](news.md#top-stories) | `notizie di oggi` | Italian |
| [Translate](words.md#translate) | `comment dit-on parapluie en espagnol` | French |
| [Undecideds](games.md#undecideds) | `підкинути монетку` | Ukrainian |
| [Unit Converter](everyday.md#unit-converter) | `5 miglia in km` | Italian |
| [Until](everyday.md#until) | `wie viele tage bis weihnachten` | German |
| [Weather](places.md#weather) | `погода в киеве завтра` | Russian |

A card can only know what its source knows. The food database, for example, is American, so it has bananas but not every local dish.

Did a normal question not open a card? You can [add it yourself](../help-with-your-language.md).

## Words or an exclamation mark

Nearly everything works with plain words. These few also have a command that starts with `!`:

- `!weather rome` opens [Weather](places.md#weather).
- `!speed` opens the [Speedtest](facts.md#speedtest) and starts it.
- `!snake` opens the [Snake Game](games.md#snake-game).
- `!history` lists your [past searches](searching.md#search-history).
- `!eq` opens the [Engine Quality Dashboard](searching.md#engine-quality-dashboard).

[Search engines](../engines.md) have short commands too, such as `!marg` for Marginalia. Anything else after a `!` gives "Unknown command", because degoog only accepts commands it knows.

## Settings every plugin has

Go to **Settings**, **Plugins** and press **Configure** on a plugin. Besides its own settings, described on these pages, degoog adds a few:

| Setting | What it does |
| --- | --- |
| Position | Where the card goes. Only for plugins that fit in more than one place, such as above the results or in the side column. |
| Search types | Which tabs may show the card. The Web tab is on by default. |

The switch beside a plugin turns it off without losing its settings.
