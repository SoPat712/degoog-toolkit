# Problems and answers

## No card shows up

Go through these in order:

1. **Is the plugin installed and on?** Look under **Settings**, **Plugins**.
2. **Does it need a key?** [Places](plugins/places.md#places) and [TMDB](plugins/media.md#tmdb) show nothing without one. See [Keys](keys.md).
3. **Is it the right search?** Try an example from the plugin's page, word for word. Cards stay away when they aren't sure, so that ordinary searches keep their ordinary results.
4. **Are you on the Web tab?** That is the only tab with cards until you change **Search types** in the plugin's settings.
5. **Is your degoog new enough?** The Store says so when it isn't.

Weather needs a **Default city** before `weather` or `do i need an umbrella` works without a place.

## "Unknown command"

The search started with `!`, and degoog has no such command. Only [a few plugins](plugins/README.md#words-or-an-exclamation-mark) have one. Type the search without the `!`: `100 usd to eur` works, `!currency` doesn't.

## The card is for the wrong thing

- Add a word that settles it: `lyrics to hello by adele`, `weather in paris texas`, `mercury planet`.
- If a plugin keeps getting in the way, turn it off under **Settings**, **Plugins**.
- If you think it should have known better, [tell us](https://github.com/SoPat712/degoog-toolkit/issues) the exact search.

## Two cards answer the same search

That is normal: `mercury` is a planet, an element and a film. In [LiterallyGoogle](themes.md#literallygoogle), phones show one card and fold the others. On a computer, use **Position** in a plugin's settings to move one to the side column.

## The map in Places stays empty

- degoog may be told to block it. Look at **Block anything that would leak visitor IPs** under **Settings**, **Server**, **Network & privacy**. The map can't load while that is on.
- If you use your own map service, check **Custom map tile URL**. It must contain `{z}`, `{x}` and `{y}`, and the service's key if it needs one.

## "Near me" is somewhere else

Places searches around **Default latitude** and **Default longitude**. A common mistake is a missing minus sign: west of London and south of the equator, the numbers are below zero.

## Speedtest doesn't start

After an ordinary search you have to press **Start test**. If it fails right after that, the same **Block anything that would leak visitor IPs** setting is probably on.

## Nutrition worked, and then it stopped

Without a key it can do about 10 searches an hour. Wait an hour, or get a [free key](keys.md#usda-for-nutrition).

## Books says Hardcover refused the token

Make a new token with `read:catalog:search` and save the settings again. Until then the card uses Open Library. See [Keys](keys.md#hardcover-for-books).

## No top stories, pictures or videos

[Top Stories](plugins/news.md#top-stories) needs a news engine, and the [strips](plugins/news.md#image--video-strips) need an image engine and a video engine. Open the News, Images and Videos tabs: if a tab is empty, install an engine for it. Top Stories also wants at least three stories from the last two days.

## An engine finds nothing or is blocked

See [When an engine is blocked or empty](engines.md#when-an-engine-is-blocked-or-empty).

## An update doesn't show

1. Press **Refresh** under **Settings**, **Store**, **Repositories**, then update the item under **Installed**.
2. Reload the search page while holding Shift.
3. If the Store asks for a restart, restart degoog.

## "Its repo no longer lists it, so it can't be updated"

That item isn't part of the toolkit anymore. It keeps working for now, but gets no more fixes. Uninstall it when you no longer need it.

## Still stuck?

[Open an issue](https://github.com/SoPat712/degoog-toolkit/issues) with the exact search, what you expected, what you saw, and your degoog version. Leave out keys and your server's address.
