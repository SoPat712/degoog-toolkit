# Search engines

degoog has no search results of its own. It asks search engines for you and puts their answers on one page. A new degoog has no engine installed, so this is the first thing to choose.

## Which ones to install

| Engine | Good for | Command |
| --- | --- | --- |
| [SearXNG](#searxng) | Everything, if you run a SearXNG server. It asks many engines at once | `!sx` |
| SearXNG Images | The Images tab, through your SearXNG | `!sxi` |
| SearXNG Videos | The Videos tab, through your SearXNG | `!sxv` |
| SearXNG News | The News tab, through your SearXNG | `!sxn` |
| SearXNG File | The File tab, through your SearXNG | `!sxf` |
| [Mwmbl](#mwmbl) | Web pages, from an index built by volunteers | `!mw` |
| [Marginalia](#marginalia) | Small, old-fashioned and personal websites. A key is optional | `!marg` |
| [Purili](#purili) | Web pages, from its own index | `!puri` |
| [Staan](#staan) | Web pages, from a European index. Needs a free key | `!staan` |
| [NeoSearch](#neosearch) | A different view now and then. It allows about 100 searches a day | `!neo` |
| [OpenAlex](#openalex) | Scientific papers, on a tab of their own. A key is optional | `!openalex` |
| selfh.st Icons | Logos of self-hosted programs, on the Images tab | `!si` |

Start with two or three. Every engine you add is asked for every search, and the slowest one keeps the page busy. degoog's [official extensions](https://github.com/degoog-org/official-extensions) have more.

Put a command in front of a search to ask one engine only: `!marg sourdough`. If you turn an engine off under **Settings**, **Engines** but leave its command on, it stays out of normal searches and answers when you call it. That suits NeoSearch and OpenAlex well.

### Searching with a picture

These three take a picture instead of words. As soon as one is on, a camera button appears in the search box; you can also paste a picture or drop one there. The results are on the Images tab.

| Engine | Good for | Key |
| --- | --- | --- |
| [Google Lens](#google-lens) | Nearly everything: products, places, plants, artworks | Needs a free one |
| [Pinterest Visual Search](#pinterest-visual-search) | Clothes, furniture, crafts and art that look alike | None |
| [SauceNAO](#saucenao) | Who drew it, or where it's from: art, anime and manga | Recommended |

All three stay off after you install them. Fill in the settings first, then switch the engine on. Whoever runs the engine gets your picture, so choose which ones you trust with it.

## Setting up an engine

Go to **Settings**, **Engines** and press **Configure**.

### SearXNG

You need your own [SearXNG](https://docs.searxng.org/) server. If you don't have one, this starts it with Docker:

```bash
docker run -d --name searxng -p 8888:8080 \
  -e SEARXNG_SECRET=your-secret \
  searxng/searxng:latest
```

SearXNG refuses to talk to other programs until you allow it. Add `json` to `formats` in its `settings.yml`, then restart it:

```yaml
search:
  formats:
    - html
    - json
```

Then fill in these settings for each of the five engines you use:

| Setting | What it does | Default |
| --- | --- | --- |
| SearXNG URL | The address of your SearXNG | `http://127.0.0.1:8888` |
| Categories | Which SearXNG category to ask | The one that fits the tab |
| Engines | Ask only these SearXNG engines, separated by commas: `google,bing` | All of them |
| Safe Search | 0 is off, 1 is moderate, 2 is strict | 0 |

If degoog runs in Docker too, `127.0.0.1` means its own container. Use the SearXNG container's name or your server's address instead.

There are optional files for your SearXNG server that make its Vimeo, YouTube and Brave video searches lighter: [how to add them](../engines/searxng-videos/searxng/INSTALL.txt).

### Mwmbl

| Setting | What it does | Default |
| --- | --- | --- |
| Search mode | `api` also adds Wikipedia, which can be slow. `native` skips that and may find less | api |
| Mwmbl API URL | Only for people who run their own Mwmbl | `https://api.mwmbl.org/api/v1` |

### Marginalia

| Setting | What it does | Default |
| --- | --- | --- |
| API key | Blank uses the key everybody shares, which is often busy. See [Keys](keys.md#marginalia) | Empty |
| Results per page | 10, 20, 30, 50 or 100 | 30 |

### Purili

| Setting | What it does | Default |
| --- | --- | --- |
| Disable spelling correction | Searches for exactly what you typed | Off |

### Staan

| Setting | What it does | Default |
| --- | --- | --- |
| API key | Nothing is searched until you enter one. See [Keys](keys.md#staan) | Empty |
| Market | Language and country of the results | en-us |
| Safe Search | off or strict | off |

### NeoSearch

| Setting | What it does | Default |
| --- | --- | --- |
| Results format | Leave this on auto. `browser` only works with an add-on that opens pages in a real browser | auto |
| Search region | A two-letter country, such as `gb` | Empty |

### OpenAlex

Paste a paper's DOI after the command to find exactly that paper: `!openalex 10.1038/nature12373`.

| Setting | What it does | Default |
| --- | --- | --- |
| API key (optional) | Allows more searches a day. See [Keys](keys.md#openalex) | Empty |
| Results per page | 20, 40 or 100 | 20 |
| Sort | By relevance, newest or most cited | relevance |
| Open-access results only | Hides papers you would have to pay for | Off |
| Prefer open-access links | Links to a free copy when there is one | On |

### selfh.st Icons

There is nothing to set.

### Google Lens

Google offers no way in for programs, so this engine asks a paid service, SerpApi, to look the picture up. Its free plan has 250 searches a month.

| Setting | What it does | Default |
| --- | --- | --- |
| SerpApi key | Nothing is searched until you enter one. See [Keys](keys.md#serpapi-for-google-lens) | Empty |
| Results | Similar pictures, pages with the same picture, or both. Both uses two searches each time | Similar pictures |

### Pinterest Visual Search

Pinterest's terms don't allow automated use without its permission. It can block your server or change this at any time, so you have to say yes to that first.

| Setting | What it does | Default |
| --- | --- | --- |
| Use it anyway? | The engine stays off until you choose yes | No, keep it off |
| Results open | The website a picture came from, or its pin on Pinterest | The website |

### SauceNAO

| Setting | What it does | Default |
| --- | --- | --- |
| How to ask SauceNAO | With a key, or through its search page. SauceNAO asks programs to stay off that page, so it can block your server if you go without a key | Not chosen, keep it off |
| API key | See [Keys](keys.md#saucenao) | Empty |
| Adult pictures | Which ones to hide | Hide known and suspected ones |

## When an engine is blocked or empty

Open **Engine Performance** beside the results. It names every engine, with its time and the reason when it failed.

| It says | What happened | What to do |
| --- | --- | --- |
| Timed out | The engine was too slow | Raise **Timeout (ms)** in its settings. Blank means 10 seconds |
| Rate limited | Too many searches in a short time | Wait. Add a key if the engine takes one |
| Blocked by the engine, CAPTCHA challenge | The engine thinks you are a robot | Try another connection method, below |
| Blocked by an interstitial page | A page such as "checking your browser" came first | The same |
| Could not read the response | The engine changed its pages, or sent something unexpected | Update the engine in the Store. If that doesn't help, report it |
| Network error | Your server couldn't reach the engine | Check the address, and that your server is online |

An engine that answers with nothing isn't broken. The small ones simply don't know everything.

The [Engine Quality Dashboard](plugins/searching.md#engine-quality-dashboard) shows the same over hours or days, so you can see which engine isn't worth keeping.

## Choosing a connection method

Some websites refuse programs. The setting **Outgoing HTTP client**, in an engine's settings, changes how degoog introduces itself.

| Choice | When to use it |
| --- | --- |
| Fetch | First. It is the fastest, and right for every engine in this toolkit |
| Curl Fallback | When an engine is refused now and then. It tries Fetch first, then a second way |
| Curl | When Fetch is always refused |
| Curl Impersonate | When Curl is refused too. It looks like Firefox to the website |

The last resort is an add-on that opens the page in a real browser, such as FlareSolverr from the [official extensions](https://github.com/degoog-org/official-extensions). It takes many seconds, so use it for one engine at most, and give that engine a longer **Timeout (ms)** than the add-on's own.

If nothing helps, use another engine. A website that doesn't want visitors from servers will find a way to keep them out.

## Engines that are gone

Qwant and Yahoo were part of this toolkit once. They blocked nearly every search, so the Store no longer offers them. If you still have one, the Store says "Its repo no longer lists it". Uninstall it.
