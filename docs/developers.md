# Changing the toolkit

This page is for people who want to fix or add something. The contract between degoog and an extension is in the [degoog developer docs](https://degoog-org.github.io/docs/developer.html). The house rules, such as versions, privacy and commits, are in [AGENTS.md](../AGENTS.md).

## Get it running

You need a current Node (24 is what the tests use) or Bun.

```bash
git clone https://github.com/SoPat712/degoog-toolkit.git
cd degoog-toolkit
npm ci --ignore-scripts
npm test
```

There is no build step for extensions: degoog loads the folders as they are. To try a change, copy the folder to `data/plugins/`, `data/engines/` or `data/themes/` of a degoog on your own computer.

| Folder | What is in it |
| --- | --- |
| [plugins](../plugins) | One folder per plugin, with its tests |
| [engines](../engines) | One folder per search engine |
| [themes](../themes) | The two themes |
| [scripts](../scripts) | The test runner, browser checks and the website's builder |
| [docs](../docs) | These guides |
| [package.json](../package.json) | What the Store lists. A version has to go up before anyone sees a change |

## Tests

- **Everything:** `npm test` checks the syntax of every script and runs every test. `npm run test:bun` does the same with Bun, which degoog itself uses.
- **One plugin:** `node --test plugins/weather-slot/*.test.mjs`
- **In a browser:** `npm run test:browser` opens cards and layouts at phone, tablet and computer sizes. It needs Playwright and a checkout of degoog in `source/degoog`. `PLAYWRIGHT_BROWSER` chooses `chromium`, `webkit` or `firefox`.

GitHub runs all of this for every pull request.

## A new plugin

1. Make `plugins/<folder>/`. It holds the plugin twice for now, because degoog 1.4.0 has a new way to write them and most people aren't on it yet:
   - The new version is `index.jsx` and `index.css`, plus `*.client.jsx` for what runs in the browser. Those start with `/** @jsxImportSource degoog */`, or the card breaks on a server with Bun 1.4.
   - The old version is `index.js`, plus `template.html`, `style.css` and `script.js` if it needs them.
   - Code that both use goes in `.ts` files next to them, so you only write it once. [Undecideds](../plugins/undecideds) is a small one to copy from.
   - `locales/` has the translations. `author.json` and `screenshots/1.webp` are for the Store.
2. Add it to `package.json` with a short description and, if it needs one, the oldest degoog it works with.
3. Write tests beside it: what triggers it, what doesn't, and what happens when its service is down.
4. Translate it into the nine languages. The rules are in [Plugin translations](plugin-translations.md).
5. Describe it in the guides, as below. The tests fail until you do.

Keep triggers careful. A card that is missing now and then bothers nobody; a card on the wrong search bothers everybody.

## Cards on phones

In LiterallyGoogle's phone layout, any card can have a short version. The plugin only marks its parts:

| Mark | Meaning |
| --- | --- |
| `data-compact-label` on the card | The card has a short version. The value names the row that opens the rest |
| `data-compact-more` | This part is folded away until the row is tapped |
| `data-compact-only hidden` | This part exists only in the short version |
| `data-compact-row` | An empty element that says where the row goes. Optional |
| `data-compact-state` | Set by the theme to `closed` or `open`, for your styles |

Other themes ignore the marks. The whole contract is in the theme's [design notes](../themes/literallygoogle/design.md#phone-layout-768px).

## Writing a guide

The guides are the Markdown files in `docs/`, and the website is made from them. There is no second copy.

- **A new search for a plugin** is one more line in the list under its picture. The tests check that the plugin really answers it.
- **A new setting** is one more row in its table, with the same label as in the code.
- **A new plugin** is a section with the plugin's Store name as its heading, a row in [All plugins](plugins/README.md) and, if it asks someone something, a row in [Privacy](privacy.md).
- **A new page** is a file, plus a line in [the front page](README.md). The website's menu is made from that list.
- **A picture** needs words that say what is on it, for people who can't see it.

Link to other files the way GitHub does, such as `[Keys](keys.md)`. The website turns that into the right address.

```bash
node scripts/build-site.mjs _site
```

This builds the website into `_site`. It stops at a broken link, a missing picture, or Markdown it doesn't know. Any local web server can show the folder.

The website is published from `main` by [this workflow](../.github/workflows/pages.yml). On `develop` and in pull requests it is only built, to see that it still can be.
