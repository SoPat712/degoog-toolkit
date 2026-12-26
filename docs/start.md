# Start here

You need a running [degoog](https://github.com/degoog-org/degoog) and the password for its settings. Nothing here changes degoog itself: everything goes in through its Store, and comes out the same way.

## Add the toolkit

1. In degoog, open **Settings**, then **Store**, then **Repositories**.
2. Under **Add a repository**, paste this address and press **Add repository**:

   ```
   https://github.com/SoPat712/degoog-toolkit.git
   ```

3. Open **Browse**. Everything in the toolkit is listed there. Press **Install** on the ones you want.
4. If a plugin has something to set, you'll find it under **Settings**, **Plugins**, **Configure**.

A new degoog has no search engine at all, so it finds nothing until you install one. If yours is new, read [Search engines](engines.md) next.

## Good ones to begin with

None of these needs a key or any setup:

- [Weather](plugins/places.md#weather)
- [Calculator](plugins/everyday.md#calculator)
- [Currency](plugins/everyday.md#currency)
- [Dictionary](plugins/words.md#dictionary)
- [Time](plugins/everyday.md#time)
- [LiterallyGoogle](themes.md#literallygoogle), a theme

Then go to your search page and type `weather in rome`. You don't need a command or a special sign, only the words.

## Which degoog version

Most of the larger cards need degoog 0.24 or newer, and the [Engine Quality Dashboard](plugins/searching.md#engine-quality-dashboard) needs 0.26. The Store tells you when your degoog is too old for something. If it says so, update degoog first.

## Keep it up to date

1. Open **Settings**, **Store**, **Repositories** and press **Refresh** next to the toolkit.
2. Open **Installed**. Press **Update** on one item, or **Update all**.

If a page still looks old afterwards, reload it once while holding Shift.

## Stable or beta

The toolkit has two channels. The stable one is what you get. The beta one has new things a few days or weeks earlier, and now and then something in it is broken.

To get the beta, open **Settings**, **Store**, **Repositories** and turn on **Use the develop branch** for the toolkit. Turn it off to go back. Refresh and update after either change.

Starting degoog with `DEGOOG_BETA_STORE=1` does the same for every repository you have added, not only this one.

## Take it off again

Press **Uninstall** on the item under **Settings**, **Store**, **Installed**.

This also erases the item's settings, keys included. Copy your keys first if you may come back. To hide a plugin for a while, turn it off under **Settings**, **Plugins** instead; that keeps its settings.

Once nothing from the toolkit is installed, you can remove its address under **Repositories**.
