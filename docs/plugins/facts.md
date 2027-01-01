# Facts and lookups

## Nutrition

The nutrition label of plain foods, for any serving size. Name a vitamin or mineral and it is picked out for you.

![The nutrition label of a banana](../../plugins/nutrition/screenshots/1.png)

- `calories in a banana`
- `protein in eggs`
- `calories in 100g of rice`
- `magnesium in eggs`

It knows foods, not brands: "yogurt" works, a certain maker's yogurt doesn't.

| Setting | What it does | Default |
| --- | --- | --- |
| USDA API key | Without one, everybody shares a small daily allowance. See [Keys](../keys.md#usda-for-nutrition) | Empty |

**Outside services:** your server asks the food database of the US Department of Agriculture (`api.nal.usda.gov`).

## Periodic Table

All the elements. Press one to read about it, look for one by name, or slide the temperature to see what melts.

![The periodic table with hydrogen opened](../../plugins/periodic-table/screenshots/1.webp)

- `periodic table`
- `element gold`
- `symbol for iron`

The only setting is **Enabled**, which turns the card on and off.

**Outside services:** none.

## Package Tracking

Paste a tracking number. The card tells you whose it is and links to the page that follows it. It knows UPS, USPS, FedEx, DHL Express, Amazon and international mail.

![A UPS tracking number with buttons to follow it](../../plugins/package-tracking/screenshots/1.png)

- `1Z5R89390357567127`
- `track 9400 1112 0620 6406 2607 87`
- `fedex 986578788855`
- `dhl 3318810025`

Put the carrier's name or the word `track` in front when a number alone isn't recognized. Short numbers look too much like phone numbers.

There is nothing to set.

**Outside services:** none. The number leaves your page only when you press one of the links.

## Color Translator

Turns a color into every other way of writing it, for web pages and apps, with buttons to copy.

![The color #1e90ff with its other notations](../../plugins/color-translator/screenshots/1.png)

- `#1e90ff`
- `rgb(30, 144, 255)`
- `dodgerblue`
- `tomato color`
- `color picker`

A name that is also an ordinary word needs "color" beside it, as in `tomato color`.

There is nothing to set.

**Outside services:** none.

## Speedtest

Measures how fast your internet connection is, with a choice of servers around the world.

![The speed test gauge with the download speed, upload speed and latency](../../plugins/speedtest/screenshots/1.webp)

- `speed test`
- `how fast is my internet`
- `!speed` starts right away

After an ordinary search, the test waits until you press **Start test**, because it downloads and uploads a lot of data.

| Setting | What it does | Default |
| --- | --- | --- |
| Offer M-Lab servers | Adds a server from M-Lab, a research project. M-Lab publishes every test, including your IP address | Off |
| Use M-Lab for Automatic | Lets the automatic choice use it too | Off |
| Debug mode | Shows technical details | Off |

**Outside services:** your browser connects straight to the test server, because it is your own connection that is measured. That is Cloudflare (`speed.cloudflare.com`) or one of about twenty public LibreSpeed servers; the automatic choice tries several to find the quickest. They see your IP address, as any website does.
