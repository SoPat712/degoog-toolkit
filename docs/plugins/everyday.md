# Everyday tools

Sums, conversions, money, clocks and countdowns. None of them needs a key.

## Calculator

A scientific calculator that also draws graphs. Type a sum, or say it in words.

![The calculator card with a graph of y = x² and its keypad](../../plugins/calculator/screenshots/1.png)

- `12x12`
- `20% off 120`
- `a third of 90`
- `4 to the 3rd power`
- `sqrt(144)`
- `plot sin(x)` draws the curve
- `calculator` opens it empty

The only setting is **Enabled**, which turns the card on and off.

**Outside services:** none.

## Unit Converter

Length, weight, volume, temperature, storage, data rates and much more. Press one of the small tiles to switch to that unit, or press the card's header to fold it down to one line. Your browser remembers which you prefer.

![12 feet converted to 144 inches](../../plugins/unit-slot/screenshots/1.webp)

- `25.4 oz to ml`
- `how many feet in a mile`
- `15 GiB to MiB`
- `100 Mbps to MB/s`
- `unit converter` opens it empty

Storage units come in two kinds. GB and MB count in thousands, GiB and MiB count in steps of 1024. Small letters such as `gb` mean bytes; `Gb` and `Mb` mean bits.

There is nothing to set.

**Outside services:** none.

## Currency

Converts money, Bitcoin and Ether, with a chart of the rate over time.

![12 euros in Japanese yen, with a chart of the rate](../../plugins/currency-slot/screenshots/1.webp)

- `100 usd to eur`
- `how much is 50 euros in dollars`
- `how many yen is 20 dollars`
- `bitcoin price`
- `btc to usd`

| Setting | What it does | Default |
| --- | --- | --- |
| Default target currency | Used when you name only one currency, as in `50 euros` | USD |

**Outside services:** your server gets rates from Frankfurter (`api.frankfurter.dev`) and crypto prices from CoinGecko (`api.coingecko.com`).

## Tip Calculator

Works out the tip and splits the bill. Move the sliders to change the percentage or the number of people. Type a currency, such as `€85`, and the card shows that one instead of dollars.

![A tip of 15% on a 50 dollar bill, 57.50 dollars in total](../../plugins/tip-calculator/screenshots/1.png)

- `tip 20% on $85`
- `18% tip on 64 split by 3`
- `tip calculator`

| Setting | What it does | Default |
| --- | --- | --- |
| Enabled | Shows the card | On |
| Default Tip Percentage | Used when you don't name one: 10, 15, 18, 20 or 25 | 15 |

**Outside services:** none.

## Time

The current time in a city or country. A country with several time zones shows only one of them, so name a city there.

- `time in tokyo`
- `sydney time`
- `what time is it in paris`
- `time in france`
- `timezone in tokyo`

| Setting | What it does | Default |
| --- | --- | --- |
| Clock format | 12-hour, 24-hour, or whatever your browser's language uses | auto |
| Default place | Shown when you search for only `time` or `what time is it` | Empty |

**Outside services:** large places are built in. For the others your server asks Open-Meteo (`geocoding-api.open-meteo.com`) where the place is.

## Timer / Stopwatch

A countdown and a stopwatch on one card. Press the time to change it, and pick a sound for the end.

![A timer counting down from 5 minutes, with 4:57 left](../../plugins/stopwatch/screenshots/1.png)

- `timer 5 minutes`
- `10 minute timer`
- `stopwatch`

Keep the page open while it runs. If you close the tab, the timer is gone.

| Setting | What it does | Default |
| --- | --- | --- |
| Enabled | Shows the card | On |
| Stopwatch ring cycle | How many seconds one turn of the ring takes: 60, 300 or 3600 | 60 |

**Outside services:** none. The sound you pick is remembered in your browser.

## Until

Counts the days to a date or a holiday, or since one. It knows public holidays and festivals for more than 200 countries, without looking anything up online.

![The time since Christmas 2024, counted in days, weeks and months](../../plugins/until/screenshots/1.webp)

- `when is easter`
- `days until june 3`
- `how long until christmas`
- `days until summer`
- `how long ago was easter`
- `thanksgiving in canada`
- `until 5pm`

| Setting | What it does | Default |
| --- | --- | --- |
| Main answer units | How exact the big answer is. With 2 you get months and days, for example | 2 |
| Holiday calendar | Whose holidays to use when you don't name a country: `US`, `GB`, `IN`, or a region such as `US.NE` | US |

**Outside services:** none.
