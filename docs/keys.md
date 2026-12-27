# Keys

A key is a long password that a service gives you, so it knows who is asking. Most plugins and engines need none. All the ones below are free for ordinary use at home.

| For | Key from | Needed? |
| --- | --- | --- |
| [Places](plugins/places.md#places) | [HERE](#here-for-places) | Yes |
| [TMDB](plugins/media.md#tmdb) | [TMDB](#tmdb-for-films-and-series) | Yes |
| [Staan](engines.md#staan) | [Staan](#staan) | Yes |
| [Google Lens](engines.md#google-lens) | [SerpApi](#serpapi-for-google-lens) | Yes |
| [Nutrition](plugins/facts.md#nutrition) | [USDA](#usda-for-nutrition) | Works without, but soon runs out |
| [Books / ISBN](plugins/media.md#books--isbn) | [Hardcover](#hardcover-for-books) | No, adds more |
| Ratings on TMDB cards | [OMDb](#omdb-for-ratings) | No, adds more |
| [Marginalia](engines.md#marginalia) | [Marginalia](#marginalia) | No, but the shared key is often busy |
| [OpenAlex](engines.md#openalex) | [OpenAlex](#openalex) | No, allows more searches |
| [SauceNAO](engines.md#saucenao) | [SauceNAO](#saucenao) | No, but it can block you without one |
| [Sports](plugins/news.md#sports) | [football-data.org, BALLDONTLIE](#backups-for-sports) | No, only backups |

## Where a key goes

1. Copy the key from the service's website.
2. In degoog, open **Settings**, then **Plugins** or **Engines**.
3. Find the item, press **Configure**, paste the key and save.

degoog keeps keys on the server and doesn't send them back to the browser. Don't post them anywhere or show them on a screenshot. If one gets out, make a new one on the service's website and delete the old one.

Uninstalling a plugin erases its keys too.

## HERE, for Places

1. Make an account at [platform.here.com](https://platform.here.com/) and sign in.
2. Open **Access Manager** from the menu.
3. On the **Apps** tab, choose your app. Create one first if the list is empty; any name will do.
4. Open **Credentials**, then **API Keys**, and press **Create API key**.
5. Paste it in **HERE API key** in the Places settings. Fill in **Default latitude** and **Default longitude** too, or the plugin stays off.

HERE may ask for a payment card. Read on its [pricing page](https://www.here.com/get-started/pricing) what is free before you give one.

## TMDB, for films and series

1. Make an account at [themoviedb.org](https://www.themoviedb.org/) and sign in. Use a computer: the form isn't made for phones.
2. Open [Settings, API](https://www.themoviedb.org/settings/api) and ask for a key. Say it is for your own personal use, and agree to the terms.
3. Copy the short one, called **API Key**. The long **API Read Access Token** doesn't work here.
4. Paste it in **TMDB API Key** in the TMDB settings.

## OMDb, for ratings

1. Fill in the form at [omdbapi.com](https://www.omdbapi.com/apikey.aspx) and choose the free plan.
2. Open the email you get, and press the link in it to switch the key on.
3. Paste the key in **OMDb API key** in the TMDB settings.

## USDA, for Nutrition

Without a key you use the one everybody tries first. It stops after about 10 searches an hour and 50 a day.

1. Fill in the [sign-up form](https://fdc.nal.usda.gov/api-key-signup) of the US Department of Agriculture.
2. Paste the key in **USDA API key** in the Nutrition settings.

## Hardcover, for books

1. Make an account at [hardcover.app](https://hardcover.app/).
2. Open [Hardcover API](https://hardcover.app/account/api) in your account settings and make a token.
3. If it asks what the token may do, `read:catalog:search` is enough.
4. Paste it in **Hardcover API token** in the Books / ISBN settings. It starts with `hc_pat_`.

If Hardcover refuses the token, the card says so and uses Open Library instead. Save the settings again after you fix it.

## Backups for Sports

Sports works without a key. These two only help when ESPN doesn't answer.

- For soccer, [register at football-data.org](https://www.football-data.org/client/register) and paste the key in **football-data.org API key**.
- For NFL, NBA and MLB, make an account at [app.balldontlie.io](https://app.balldontlie.io). The key is under **Account Settings**. Paste it in **BALLDONTLIE API key**.

## Staan

1. Make an account at [staan.ai](https://staan.ai/) and create a key. A free allowance comes with it each month.
2. Paste it in **API key** in the Staan settings.

## Marginalia

Keys for private, non-commercial use are free. Marginalia hands them out by email; its [page about the API](https://about.marginalia-search.com/article/api/) has the address. Paste yours in **API key** in the Marginalia settings.

## OpenAlex

1. Make an account at [openalex.org](https://openalex.org/).
2. Copy the key under **Settings**, **API key**.
3. Paste it in **API key (optional)** in the OpenAlex settings.

## SerpApi, for Google Lens

1. Make an account at [serpapi.com](https://serpapi.com/). The free plan has 250 searches a month.
2. Copy the key under [Api Key](https://serpapi.com/manage-api-key).
3. Paste it in **SerpApi key** in the Google Lens settings, save, and switch the engine on.

## SauceNAO

1. Make an account at [saucenao.com](https://saucenao.com/).
2. Open **Account**, then the page about the API, and copy the key.
3. In the SauceNAO settings, choose **With a key** and paste it in **API key**. Save, and switch the engine on.
