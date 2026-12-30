# The search box and upkeep

Plugins that help you search, and one that watches your engines.

## Search History

Suggests your past searches when you click into the search box. `!history` lists them all, and lets you delete one or everything.

![Past searches suggested under the search box](../../plugins/search-history/screenshots/1.png)

- `!history`

| Setting | What it does | Default |
| --- | --- | --- |
| Max entries | How many searches to keep. The oldest go first | 1000 |

**Outside services:** none. The list is kept in this browser only. Your server doesn't have it, and your phone and computer each have their own.

## Auto Bang

Type `!` in the search box and pick a command from the list, instead of remembering them all.

![The commands offered after typing an exclamation mark](../../plugins/auto-bang/screenshots/1.png)

| Setting | What it does | Default |
| --- | --- | --- |
| Max suggestions | How long the list is: 1, 2, 4, 6, 8 or 10 | 6 |

**Outside services:** none.

## Spell Check

Offers "Did you mean" when a search has a typo. Your results never wait for it.

If you would rather have typos fixed for you, switch on **Fix clear typos automatically**. A word that is one letter off is then corrected before the search, and a link takes you back to what you typed. It can change the name of an app or a band. Press **Search instead for** once and it leaves that word alone.

![I lke nodles, with the suggestion I like noodles](../../plugins/spell-check/screenshots/1.png)

| Setting | What it does | Default |
| --- | --- | --- |
| Language | `en` for English, `ru` for Russian or `uk` for Ukrainian | en |
| Fix clear typos automatically | Searches the corrected words, with a link back | Off |
| Time budget (ms) | How long the suggestion may take, in thousandths of a second. With automatic fixes on, also how long a search waits at most | 300 |

**Outside services:** your server sends almost every search of two or more words to Yandex (`speller.yandex.net`). Searches with commands, quotation marks or web addresses stay home. If you don't like that, leave this plugin out.

## Engine Quality Dashboard

Shows how your search engines are doing: which ones answer, how fast, how many results they bring and why they fail. Use it to decide which to keep.

![The dashboard on a phone, with example numbers](../../plugins/engine-quality-dashboard/screenshots/1.png)

- `!eq`
- `!eq 6h` shows the last six hours. `1h`, `24h`, `48h` and `7d` work too

You have to be signed in to degoog's settings to see it. **Clear history** starts from zero, and **Download JSON** saves a copy.

**Suggestions** names the engines to turn off or look at, and says why: one that mostly fails, answers with nothing, is much slower than the others, finds the same as another engine, or brings results that share no word with your search. Failures and speed are checked once an engine has had 20 requests, and results are compared after 20 searches. Everything that is kept counts, whatever period you picked. Picture searches are only checked for failures and speed. An engine called `SearXNG:` and a name is turned off in your SearXNG, not in degoog.

To pause the counting, switch it off under **Settings**, **Plugins**. The numbers so far are kept, and `!eq` works again once you switch it back on. degoog 1.3 and older shows it there twice, and either switch pauses the counting.

| Setting | What it does | Default |
| --- | --- | --- |
| History retention (hours) | How long to keep the numbers, from 1 to 336 hours | 48 |
| Default period | What you see first | 24h |
| Open without an admin password | Only for a degoog that has no password at all. Anyone who can open your search page can then see and clear the numbers | Off |

**Outside services:** none. Your server looks at each search's results to compare the engines, and keeps only counts and times. It never records what was searched, which results came back, or who asked.
