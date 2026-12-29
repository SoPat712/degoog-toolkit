# Privacy

With degoog, your browser talks to your own server, and your server talks to everyone else. A website that a plugin asks sees your server's address, not yours, and doesn't know who in the house is searching.

The toolkit keeps to that, with the two exceptions below. It contains no trackers or statistics that report to anyone.

## Where your browser goes itself

| Plugin | Goes to | Why |
| --- | --- | --- |
| [Places](plugins/places.md#places) | `tile.openstreetmap.org`, or the map service you set | To load the pictures of the map |
| [Speedtest](plugins/facts.md#speedtest) | `speed.cloudflare.com`, public LibreSpeed servers, or M-Lab if you turned it on | To measure your own connection |

These see your IP address. The map shows them which area you look at. M-Lab also publishes every test with the IP address, which is why it is off.

degoog can stop this altogether: **Block anything that would leak visitor IPs**, under **Settings**, **Server**, **Network & privacy**. The map then stays empty and Speedtest can't measure.

Links are ordinary links. When you press one, you visit that website.

## What your server sends

| Plugin | What it sends | To |
| --- | --- | --- |
| [Weather](plugins/places.md#weather) | The place, then its position | OpenStreetMap, Open-Meteo; for US radar searches also the National Weather Service |
| [Places](plugins/places.md#places) | The search and the point it searches around | HERE, OpenStreetMap |
| [Currency](plugins/everyday.md#currency) | The two currencies | Frankfurter, CoinGecko |
| [Time](plugins/everyday.md#time) | The place, unless it is a well-known one | Open-Meteo |
| [Translate](plugins/words.md#translate) | The text to translate | Google, MyMemory or LibreTranslate |
| [Dictionary](plugins/words.md#dictionary) | The word | Free Dictionary API or Wiktionary, Power Thesaurus |
| [Spell Check](plugins/searching.md#spell-check) | Almost every search of two or more words | Yandex |
| [See results about](plugins/news.md#see-results-about) | Most searches of one to four words | Wikipedia |
| [TMDB](plugins/media.md#tmdb) | The title or name | TMDB; also OMDb, Jellyfin and Seerr if you set them up |
| [Music / Discography](plugins/media.md#music--discography) | The song, album or artist | MusicBrainz, Cover Art Archive, LRCLIB |
| [Books / ISBN](plugins/media.md#books--isbn) | The title, author or ISBN | Open Library; also Hardcover if you set it up |
| [Nutrition](plugins/facts.md#nutrition) | The food | US Department of Agriculture |
| [Stocks](plugins/news.md#stocks) | The company or its symbol | Yahoo Finance, Stooq |
| [Sports](plugins/news.md#sports) | The sport, competition or team | ESPN; also football-data.org and BALLDONTLIE if you set them up |

Spell Check and See results about are the two that look at searches which aren't meant for them, because they can't know beforehand. If that bothers you, leave them out.

[Top Stories](plugins/news.md#top-stories) and [Image & Video Strips](plugins/news.md#image--video-strips) run one more search on the engines you already use. [Search engines](engines.md) get your searches, of course. That is their job.

If you [search with a picture](engines.md#searching-with-a-picture), the picture goes to every picture engine you turned on: SerpApi and Google for Google Lens, Pinterest, or SauceNAO. They see your server's address, not yours. Only Google Lens also gets the words you type next to it.

## Plugins that send nothing

Calculator, Unit Converter, Tip Calculator, Timer / Stopwatch, Until, Color Translator, Package Tracking, Periodic Table, Undecideds, Metronome, Snake Game, Minesweeper, Tic-Tac-Toe, Solitaire, Search History, Auto Bang and Engine Quality Dashboard.

## What is kept

In your browser:

- your past searches, if you use [Search History](plugins/searching.md#search-history)
- high scores and scores of the games, and whether their sound is on
- the timer's sound, and whether the unit card is folded

On your server:

- your settings and keys, in degoog's data folder
- how fast and how reliable your engines are, and how many of their results are the same or unrelated, if you use the [Engine Quality Dashboard](plugins/searching.md#engine-quality-dashboard). No searches, results or IP addresses
- answers from the services above, for minutes up to a week, so the same question isn't asked twice

Clearing your browser's data for the search page removes the first list.

## The location buttons in Places

Both do nothing until you press them.

The round target on the map moves the map to where you are. The position stays in your browser. Your server and HERE never get it, but the map service sees which area the map shows.

**Use my location** above the list is there only if you turn on **Ask browser for precise location**. Then your browser asks whether your search page may know where you are. If you agree, your own server gets the position and asks HERE for places around it.

If you don't agree, your server asks `free.freeipapi.com` or `ipwho.is` which town your IP address belongs to.

## Themes

Both themes bring their own fonts and scripts, and load nothing from elsewhere.

## This website

These guides are plain pages without scripts, cookies or trackers. They are hosted by GitHub Pages, and GitHub [keeps visitors' IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) for security.
