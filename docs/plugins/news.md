# News, sports and stocks

None of these needs a key.

## Sports

Live scores, the next game, results and standings for American football (NFL), basketball (NBA), baseball (MLB), ice hockey (NHL) and soccer. Scores refresh while a game is on. Add "roster", "squad" or "players" to a team to see who is in it.

![A World Cup match with both teams' recent games, and the other matches beside it](../../plugins/sports-slot/screenshots/1.webp)

- `lakers`
- `when do the lakers play`
- `cowboys vs eagles`
- `arsenal score`
- `nfl scores`
- `premier league standings`
- `lakers roster`

| Setting | What it does | Default |
| --- | --- | --- |
| Use ESPN API (Recommended) | Gets everything from ESPN, without a key | On |
| football-data.org API key | A backup for soccer. See [Keys](../keys.md#backups-for-sports) | Empty |
| BALLDONTLIE API key | A backup for NFL, NBA and MLB | Empty |
| Preferred soccer competitions | Which competitions football-data.org looks in first, by its own codes | `WC,PL,PD,CL,BL1,SA,FL1` |
| Debug mode | Shows the plugin's version on the card | Off |

**Outside services:** your server asks ESPN (`espn.com`, pictures from `espncdn.com`), and football-data.org or BALLDONTLIE (`balldontlie.io`) if you gave it a key for them. Team badges come through your server.

## Stocks

The price of a share, how it moved today, and a chart for one day, five years or anything between.

![The Apple share price with a chart for the day](../../plugins/stocks/screenshots/1.png)

- `aapl stock`
- `$TSLA`
- `microsoft share price`

| Setting | What it does | Default |
| --- | --- | --- |
| Live price updates | Keeps the price fresh while the card is on screen | On |
| Update interval (seconds) | How often: 5, 10, 15, 30 or 60 | 10 |

**Outside services:** your server asks Yahoo Finance (`finance.yahoo.com`), and Stooq (`stooq.com`) if Yahoo doesn't answer.

## Top Stories

Fresh headlines for searches about something in the news. It uses the news engines you have installed, so it needs at least one, such as [SearXNG News](../engines.md#searxng). It stays away unless it finds at least three recent stories.

![A large story about election results with more headlines beside it](../../plugins/top-stories/screenshots/1.webp)

- `election results`
- `nasa`
- `stock market`
- `nasa news`

| Setting | What it does | Default |
| --- | --- | --- |
| Freshness window | How old a story may be: 12, 24, 48 or 72 hours | 48 hours |
| When to look for stories | `Newsworthy searches` tries every short search about a topic. `Only searches that mention news` waits for a word such as "news" or "headlines" | Newsworthy searches |

**Outside services:** none of its own. It runs one extra search on your news engines, after the results are on screen.

## Image & Video Strips

A row of pictures or videos above the results when that is what you are after. It needs an image engine and a video engine.

![A row of cat pictures and a row of cat videos above the results](../../plugins/media-strips/screenshots/1.webp)

- `cat pictures`
- `eiffel tower photos`
- `how to tie a tie`
- `dune trailer`

| Setting | What it does | Default |
| --- | --- | --- |
| Images strip | `When the search asks for them`, `On every web search`, or `Never` | When the search asks for them |
| Videos strip | The same for videos | When the search asks for them |

**Outside services:** none of its own. Each row runs one extra search on your own engines.

## See results about

Some words mean several things. This adds a line of small buttons to pick the one you meant: the planet, the metal, the film or the music prize.

![Buttons for the planet, the element and other meanings of mercury](../../plugins/see-results-about/screenshots/1.png)

- `mercury`
- `brave`
- `jaguar`

There is nothing to set.

**Outside services:** your server asks Wikipedia about searches of one to four words, unless they look like a question or a command. It remembers the answer for a week.
