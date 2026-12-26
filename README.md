# degoog Toolkit

Plugins, search engines and themes for [degoog](https://github.com/degoog-org/degoog), the search page you host yourself.

Search the way you always do. When a plugin knows the answer, a card shows it: the weather, a sum, an exchange rate, tonight's score, a word's meaning, the way to a cafe, or a game of solitaire.

![The weather in London with an hourly temperature chart and the week ahead](plugins/weather-slot/screenshots/1.png)

![Results in the LiterallyGoogle theme](themes/literallygoogle/screenshots/c.png)

## Install

1. In degoog, open **Settings**, **Store**, **Repositories**.
2. Under **Add a repository**, paste this address and press **Add repository**:

   ```
   https://github.com/SoPat712/degoog-toolkit.git
   ```

3. Open **Browse** and install what you like.

Most of it works right away, without a key. The larger cards need degoog 0.24 or newer; the Store tells you when something needs a newer one.

## Guides

Read them on [the website](https://projects.joshpatra.me/degoog-toolkit/) or here:

- [Start here](docs/start.md): install, update, the beta channel, uninstall
- [All plugins](docs/plugins/README.md): what each one does and what to type
- [Themes](docs/themes.md): LiterallyGoogle and LiterallyApple
- [Search engines](docs/engines.md): which to choose, SearXNG, and engines that are blocked
- [Keys](docs/keys.md): which plugins need one and where to get it
- [Privacy](docs/privacy.md): what is sent, and to whom
- [Problems and answers](docs/problems.md)
- [Changing the toolkit](docs/developers.md): tests, new plugins, translations

The plugins speak English, German, Spanish, French, Italian, Portuguese, Russian, Ukrainian and Chinese.

## Thanks

This repository is forked from and based on the work by [SiaoZeng](https://github.com/SiaoZeng) (from [degoog-searxng-extensions](https://github.com/SiaoZeng/degoog-searxng-extensions)).

We are incredibly grateful to the original authors and contributors in the `degoog` community whose tools, plugins, themes, and examples laid the foundation for this repository, including:

- **[Arkmind](https://github.com/Arkmind)** (creator of the Trankil plugin suite under the author name *arky*, including `calculator`, `stopwatch`, `tmdb`, etc.)
- **[Georgvwt](https://github.com/Georgvwt)** (creator of various slots and plugins like `osm-slot`, `define-slot`, etc.)
- **[TheAnnoying](https://github.com/TheAnnoying)** (creator of the original `LiterallyGoogle` theme)
- **[Federico Dossena](https://github.com/adolfintel)** (creator of the underlying Speedtest)
- **Ben Ng** (creator of the unit/convert-units code)
- **[fccview](https://github.com/fccview)** (creator of degoog and various extensions)

Ideas for the book card came from [degoog-bao-home](https://codeberg.org/caiocdcs/degoog-bao-home). The holiday calendars come from [date-holidays](plugins/until/vendor/date-holidays/README.md).

## AI Usage Awareness

Before I started this repository, I forked it from https://github.com/SiaoZeng/degoog-searxng-extensions, which was coded alongside Claude, and as such, Claude is a contributor on this repo. I myself don't "vibe code", but AI was used in the making of these extensions, with a combination of Github Copilot used for autocompletions, and a local llm running on my own machine for longer completions.
