# Films, music and books

## TMDB

Films, series and the people in them: story, cast, seasons, trailers and ratings, with links to open the title on IMDb, Letterboxd or your own Jellyfin.

![A series page with its poster, ratings, seasons and cast](../../plugins/tmdb/screenshots/1.webp)

This one needs a free [TMDB key](../keys.md#tmdb-for-films-and-series).

- `dune movie`
- `dune cast`
- `breaking bad tv show`
- `tom hanks movies`

It also shows up when one of your first results is a page on TMDB, IMDb or AlloCiné, so many titles work without the word "movie".

| Setting | What it does | Default |
| --- | --- | --- |
| TMDB API Key | Needed for everything on this card | Empty |
| TMDB Language | The language of titles and stories. Missing texts are shown in English | Follow interface language |
| YouTube / Invidious URL | Opens trailers on your own Invidious instead of YouTube | Empty |
| Jellyfin URL (Internal) | The address your server uses to reach your Jellyfin | Empty |
| Jellyfin URL (External) | The address you use to open Jellyfin, if it is a different one | Empty |
| Jellyfin API Key | Goes with the Jellyfin address | Empty |
| Seerr URL | Your Overseerr, Jellyseerr or Seerr. Shows what is available and what has been requested | Empty |
| Seerr API Key | Goes with the Seerr address | Empty |
| OMDb API key | Adds ratings from IMDb, and from Rotten Tomatoes for films | Empty |

**Outside services:** your server asks TMDB (`api.themoviedb.org`), and OMDb (`omdbapi.com`), your Jellyfin and your Seerr if you set them up. Posters and trailer pictures come through your server. A trailer only contacts YouTube when you open it.

## Music / Discography

Artists with their albums, albums with their songs, and songs with their lyrics.

![A song card with its cover, album and links to listen](../../plugins/music/screenshots/1.png)

- `radiohead discography`
- `album ok computer`
- `song hey jude`
- `lyrics to bohemian rhapsody`
- `21 album`

A song also gets a card when your results include it on Spotify, Apple Music or SoundCloud. When many artists share a title, the best known one comes first. Add the artist's name to get another, for example `hurt johnny cash song`.

There is nothing to set.

**Outside services:** your server asks MusicBrainz (`musicbrainz.org`) about the music, the Cover Art Archive (`coverartarchive.org`) for covers and LRCLIB (`lrclib.net`) for lyrics.

## Books / ISBN

What a book is about, its rating, who wrote it, what else they wrote, and where to read it.

![A book with its cover, author, editions and subjects](../../plugins/books/screenshots/1.webp)

- `book dune`
- `books by ursula le guin`
- `9780140328721` is the number above a book's barcode

A title alone works too when one of your first results is that book's page on Goodreads or Open Library.

| Setting | What it does | Default |
| --- | --- | --- |
| Hardcover API token | Asks Hardcover first, which adds series, moods and reader counts, and Open Library when Hardcover can't answer. See [Keys](../keys.md#hardcover-for-books) | Empty |

**Outside services:** your server asks Open Library (`openlibrary.org`), and Hardcover (`api.hardcover.app`) if you gave it a key. Covers come through your server.
