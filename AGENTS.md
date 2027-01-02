# Working on degoog-toolkit

Guidance for anyone, human or coding assistant, changing this repository. `README.md` lists what the collection
ships. The official degoog developer docs (https://degoog-org.github.io/docs/developer.html) define the extension
contract and win wherever this file disagrees with them.

## Local notes first

If `docs/notes/AGENTS.md` exists on your machine, read it before anything else: it holds the maintainer's local
working notes and takes precedence over this file. The folder isn't part of the repository.

## What this repository is

A degoog Store repository, not a degoog app. An instance adds this repository's Git URL in Settings → Store, reads
the root `package.json` and offers only the items listed there. Item folders ship exactly as they are. The one build
step is for the themes' compact files, which are committed (see "Build and test").

- `main` is the stable channel and `develop` the beta channel (instances run with `DEGOOG_BETA_STORE=1`). A push
  to `develop` reaches beta users the next time they update, so treat every push as a release.
- degoog keeps a shallow clone and refreshes it with a forced fetch and hard reset. Never rewrite or force-push
  `main` or `develop`.

## Build and test

- A current Node (the suite runs on Node 24) or Bun. Run `npm install` once; it brings cheerio, for HTML
  assertions in tests, and esbuild, for the themes' compact files.
- `npm test` runs `scripts/verify-repository.mjs`: it syntax-checks every engine, plugin and theme script, then
  runs every `*.test.mjs`. `npm run test:bun` runs the tests under Bun, which degoog itself uses.
- One item: `node --test plugins/<folder>/*.test.mjs`. Run the smallest set that proves a change, then the full
  suite once.
- `npm run test:browser` runs the browser checks (`scripts/check-*-browser.mjs`), which render cards and layouts at
  phone, tablet and desktop sizes with Playwright. `PLAYWRIGHT_BROWSER` picks the engine: `chromium` (the default),
  `webkit` (Safari's) or `firefox`. They import `playwright`, or the module path in `PLAYWRIGHT_MODULE`, and read
  degoog's own styles from a checkout of https://github.com/degoog-org/degoog at `source/degoog`. `DEGOOG_CORE_CSS`
  can point them at a stylesheet saved from a running instance instead.
- `npm run test:degoog` installs everything into a real degoog and opens it: every example search of the guides, and each
  plugin in degoog's own look and both themes. It needs Bun, and `DEGOOG_DIR` pointing at a checkout of degoog with
  `bun install` and `bun run build` done (`source/degoog` if unset). Nothing it does reaches the internet. With a degoog
  that has the new extension system it also uses both versions of every card the same way, in all three looks, and fails
  when they say, look or do something different. `npm run test:degoog -- --part cards --look LiterallyGoogle --only music`
  is the quick way while you work; the script's header lists the options.
- A new card that needs no outside service belongs in the list in `scripts/check-cards-devices-browser.mjs`.
- GitHub runs `npm test`, the browser checks in all three engines and the real degoog check on every push to `main` or `develop` and on
  every pull request (`.github/workflows/test.yml`).
- `npm run build:themes` rebuilds the files the themes ship to browsers (`style.min.css`, `phone.min.css` and
  `scripts/page.min.js`) from the readable ones. Run it after changing a theme's styles or scripts and commit both;
  `npm test` fails while they differ. Never edit the compact files.
- `scripts/build-holiday-vendor.mjs` rebuilds Until's vendored holiday data; its header lists the exact steps.

## Layout

- `package.json`: Store metadata. Every item has `path`, `name`, a short card-style `description` and `version`;
  plugins also have `type`, and `minDegoogVersion` where an item needs a newer degoog.
- `plugins/<folder>/`: two versions of the same plugin, `author.json`, `locales/<lang>.json` and `screenshots/` (the first
  image is the Store card). Tests sit beside the code as `*.test.mjs`; checks that span plugins live in
  `plugins/*.test.mjs`.
  - The new version, for degoog 1.4.0 and up: `index.jsx` (the entry), `index.css`, `*.client.jsx` or `*.client.js` for what
    runs in the browser, and `page.css` or `page.client.jsx` for the few that touch the rest of the page. Every
    `*.client.jsx` starts with `/** @jsxImportSource degoog */`: Bun before 1.5 picks the wrong JSX helper without it.
  - The old version, for older degoogs and for themes that aren't marked as new: `index.js`, `deprecated/index.ts`, and
    `template.html`, `style.css`, `script.js` and `card.js` where a plugin has them. degoog plans to drop it in March 2027.
  - What both need (reading the search, asking a service, working something out) is in `.ts` files beside them, so a fix
    there reaches both. A fix in a card's look or its browser code goes into both versions.
- `plugins/<folder>/phrases/<lang>.json`: how people ask for that card in another language, described in
  `docs/help-with-your-language.md`. `npm run try -- "<search>"` lists the cards a search opens. The code that reads
  them is copied into every plugin that uses it, because Store plugins install one by one; change all copies together.
- In the old version a heavy card keeps its browser code in `card.js`; a small `script.js` loads that once such a card is
  on the page. The loaders share one watcher, copied into every plugin the same way
  (`plugins/client-performance.test.mjs` compares them). degoog does this by itself for the new version.
- `engines/<folder>/`: search engines (`executeSearch`, `type`, optional settings). `export const description` is what
  degoog shows on Settings → Engines; it repeats the Store text, and `engines/descriptions.test.mjs` compares them.
- `themes/literallygoogle/`, `themes/literallyapple/`: themes, each with a readme.
  `themes/literallygoogle/design.md` holds the results-layout contract.
- `scripts/`: the verifier, browser checks and vendor builders.
- `docs/`: the guides, and the website built from them by `scripts/build-site.mjs`. `npm test` fails when a plugin's
  settings or example searches differ from its guide. A new guide is listed in `.gitignore`, which ignores the rest
  of `docs/`, and in `docs/README.md`. `docs/plugin-translations.md` has the translation rules.
- `examples/` and `source/` are local reference checkouts, ignored by git. Read them; don't edit them.

## Code conventions

- Bump the item's `version` in the root `package.json` with every change: patch for fixes, minor for features.
  Instances only see an update when the version changes.
- Each item's `author.json` is `{ "name": "SoPat712", "url": "https://github.com/SoPat712" }`.
- New versions follow degoog's guide: https://degoog-org.github.io/docs/developer.html. Before a push, `degoog-cli doctor .`
  has to pass.
- Declare `isClientExposed` on every exported capability. Send external images through `signProxyUrl()` and
  favicons through `signFaviconUrl()`, so the browser only ever talks to the instance.
- One Configure form per plugin: put `settingsSchema` on one capability and let the others share its `configure`.
- Never hard-code the installed folder name, because Store installs use generated IDs: use `ctx.apiBase` or
  `ctx.routeUrl()` on the server and `__PLUGIN_ID__` in `script.js`.
- Keep triggers conservative: a missed niche query is better than a card on an unrelated search. Without a
  confident match, or when an upstream API fails, return `{ html: "" }` or a short error card.
- Give every outside request a limit that also covers reading the answer (`signal: AbortSignal.timeout(ms)`), and log
  one line when it fails, without the address when a key is in it. degoog drops a card after 10 seconds, so a card
  with a second source has to give up on the first one well before that (`plugins/outside-services.test.mjs`).
- A trigger looks at the length of the search before any pattern does (`plugins/oversized-searches.test.mjs`).
- Plugin routes are public. Put `rateLimit: true` on routes that call upstream services and `rateLimit: false` on the
  others (the new system asks for one or the other), and check degoog's own
  settings session before serving admin data (see `plugins/engine-quality-dashboard/auth.js`).
- Scope CSS under the plugin's own class or `[data-slot="<id>"]`, and use degoog's CSS variables rather than fixed
  colors. A `full-width-above-results` slot gets only width and padding from degoog and draws its own card.
- Give a tall card a short version for phones: `data-compact-label` on its root, `data-compact-more` on the details,
  `data-compact-only hidden` on parts only the short version has. `themes/literallygoogle/design.md` ("Phone layout")
  has the contract. Themes without a compact layout ignore it.
- Every Store plugin ships all nine languages (en, de, es, fr, it, pt, ru, uk, zh); `plugins/localization.test.mjs`
  checks the keys match.
- `plugins/speedtest` keeps `speed` as its trigger and `speedtest` as an alias, because degoog's built-in
  `!speedtest` claims that trigger first.
- Comments explain why the code is the way it is. Keep them about the code: no names, conversation dates or chat
  references.

## Machine-specific settings

Nothing tied to one machine or person lives in the repository. API keys and server addresses are plugin settings
that each instance enters in Settings; never give them defaults in code. The browser checks read
`PLAYWRIGHT_BROWSER`, `PLAYWRIGHT_MODULE`, `DEGOOG_CORE_CSS`, `UNIT_THEME` and `UNIT_SCREENSHOT_DIR` from the
environment; the real degoog check also reads `DEGOOG_DIR`, `BUN`, `DEGOOG_CHECK_ANSWERS` and `DEGOOG_CHECK_LIVE`.

## Commits and privacy

- Every commit's subject follows Conventional Commits: `type(scope): summary`, such as `fix(music): …` or
  `feat(tmdb): …`. The scope is optional. The type is one of `feat`, `fix`, `perf`, `refactor`, `docs`, `test`,
  `build`, `ci`, `chore` and `revert`. A breaking change gets `!` after the type or scope.
- One concern per commit, with a body saying what changed for users and why. Never amend a pushed commit.
- Work lands on `develop`. `main` only moves by merging `develop` when the maintainer releases.
- Before pushing, run `git fetch` and `git merge-base --is-ancestor origin/<branch> HEAD`; stop if it fails.
- `Fixes #N` only closes an issue once the commit reaches `main`; use `Refs: #N` on `develop`.
- No assistant attribution or co-author trailers.
- Never commit personal information: API keys or tokens (not even as defaults), server hostnames, home-network
  addresses, device names, account IDs, or paths that contain a username. Use `example.com`, `example.test` and
  obviously fake keys in tests.
