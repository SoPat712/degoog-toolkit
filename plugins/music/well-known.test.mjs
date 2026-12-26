import assert from "node:assert/strict";
import test from "node:test";
import { implicitMusicHint, slot } from "./index.js";
import { isTitleWithArtist, resultsNameAlbum, titleKeys } from "./result-hints.mjs";

const mbid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const credit = (names) => names.map((name) => ({ name, artist: { name } }));

/** A MusicBrainz recording: `albums` maps each album to its number of releases, "+" marking its secondary type. */
let nextId = 0;
function recording(title, artists, { note, tags = 0, albums = {} } = {}) {
  const releases = Object.entries(albums).flatMap(([name, count]) => {
    const [album, secondary] = name.split("+");
    const single = secondary === "Single";
    const group = { id: mbid(++nextId), title: album, "primary-type": single ? "Single" : "Album", "secondary-types": secondary && !single ? [secondary] : [] };
    return Array.from({ length: count }, () => ({ title: album, status: "Official", "release-group": group,
      ...(album.startsWith("Now ") ? { "artist-credit": credit(["Various Artists"]) } : {}) }));
  });
  return {
    id: mbid(++nextId), title, score: 100, disambiguation: note, "artist-credit": credit(artists), releases,
    tags: tags ? [{ name: "rock", count: tags }] : undefined,
  };
}
const album = (title, artist, count, { type = "Album", score = 100 } = {}) =>
  ({ id: mbid(++nextId), title, count, score, "primary-type": type, "artist-credit": credit([artist]) });

/** Runs one search against a fixed answer and reads the card. */
async function show(query, answer, results = []) {
  slot.init({});
  const requests = [];
  const { html } = await slot.execute(query, {
    results,
    fetch: async (input) => {
      requests.push(new URL(input));
      return Response.json(Array.isArray(answer) ? { recordings: answer } : answer);
    },
  });
  const text = (pattern) => (html.match(pattern)?.[1] || "").replace(/<[^>]+>/g, "").replace(/\{\{.*?\}\}/g, "").trim();
  return {
    html, requests,
    title: text(/music-song-title">([\s\S]*?)<\/h2>/),
    artist: text(/music-song-subtitle">([\s\S]*?)<\/div>/),
    album: text(/<a class="music-release-title"[^>]*>([\s\S]*?)<\/a>/),
    albums: [...html.matchAll(/<article class="music-release[\s\S]*?music-release-title"[^>]*>([^<]+)<[\s\S]*?music-byline">([^<]+)</g)]
      .map((match) => `${match[1]} — ${match[2]}`),
  };
}

const BOHEMIAN_RHAPSODY = [
  recording("Bohemian Rhapsody", ["The Queen's College Choir"], { albums: { "Choral Pop": 1 } }),
  recording("Bohemian Rhapsody", ["The Cruel Sea"], { albums: { "Three Legged Dog": 2 } }),
  recording("Bohemian Rhapsody", ["Queen"], { note: "live, 1979-02-02: Festhalle, Frankfurt, Germany", tags: 11, albums: { "Live Killers+Live": 25 } }),
  recording("Bohemian Rhapsody", ["Queen"], { note: "karaoke version", albums: { "Greatest Karaoke Hits+Compilation": 3 } }),
  recording("Bohemian Rhapsody", ["Queen"], { tags: 86, albums: { "Greatest Hits+Compilation": 90, "Bohemian Rhapsody: The Original Soundtrack+Soundtrack": 12, "A Night at the Opera": 71 } }),
];

test("a bare title shows the recording most people know, with one request", async () => {
  const song = await show("bohemian rhapsody song", BOHEMIAN_RHAPSODY);
  assert.deepEqual([song.title, song.artist, song.album], ["Bohemian Rhapsody", "Queen", "A Night at the Opera"]);
  assert.equal(song.requests.length, 1);
  assert.equal(song.requests[0].searchParams.get("limit"), "25");
  assert.match(song.html, /open\.spotify\.com\/search\/Bohemian%20Rhapsody%20Queen"/, "the links look for the artist too");
});

test("an artist is that artist, not a longer name with the word in it", async () => {
  const results = [{ title: "Queen – Bohemian Rhapsody Lyrics | Genius Lyrics", url: "https://genius.com/Queen-bohemian-rhapsody-lyrics" }];
  assert.equal((await show("bohemian rhapsody queen", BOHEMIAN_RHAPSODY, results)).artist, "Queen");
  assert.equal((await show("bohemian rhapsody queen", BOHEMIAN_RHAPSODY.slice(0, 2), results)).html, "", "\"Queen's\" is not Queen");
  const tribute = recording("Bohemian Rhapsody", ["Queen Tribute Band"], { tags: 99, albums: { "The Tribute": 400 } });
  assert.equal((await show("bohemian rhapsody queen", [tribute, ...BOHEMIAN_RHAPSODY], results)).artist, "Queen");
  const watchtower = [recording("All Along the Watchtower", ["The Jimi Hendrix Experience"], { albums: { "Electric Ladyland": 55 } })];
  const hendrix = [{ title: "Jimi Hendrix - All Along the Watchtower - YouTube", url: "https://www.youtube.com/watch?v=abc" }];
  assert.equal((await show("jimi hendrix all along the watchtower", watchtower, hendrix)).artist, "The Jimi Hendrix Experience");
});

test("listener tags count beside releases, and a soundtrack can be a song's album", async () => {
  assert.equal((await show("valerie song", [
    recording("Valerie", ["Steve Winwood"], { tags: 19, albums: { "Talking Back to the Night": 88 } }),
    recording("Valerie", ["Mark Ronson", "Amy Winehouse"], { note: "version revisited", tags: 37, albums: { Version: 59 } }),
  ])).artist, "Mark Ronson, Amy Winehouse");
  assert.equal((await show("i will always love you song", [
    recording("I Will Always Love You", ["Whitney Houston"], { tags: 65, albums: {
      "All Time Greatest Love Songs": 1, "The Bodyguard: Original Soundtrack Album+Soundtrack": 15, "The Greatest Hits+Compilation": 40 } }),
  ])).album, "The Bodyguard: Original Soundtrack Album");
});

test("titles match without their brackets, but bracketed takes come last", async () => {
  const song = await show("gangnam style song", [
    recording("Gangnam Style", ["Kidz Bop"], { albums: { "Kidz Bop 23": 16 } }),
    recording("Gangnam Style (강남스타일)", ["PSY"], { tags: 24, albums: { "Now 40 Hits": 170, "Gangnam Style+Single": 5 } }),
    recording("Gangnam Style (remix)", ["PSY"], { tags: 24, albums: { Remixes: 300 } }),
  ]);
  assert.deepEqual([song.title, song.artist, song.album], ["Gangnam Style (강남스타일)", "PSY", "Gangnam Style"]);
  assert.deepEqual(titleKeys("Legend: The Best of Bob Marley and The Wailers").at(-1), "legend");
  assert.deepEqual(titleKeys("(I Can’t Get No) Satisfaction"), ["i cant get no satisfaction", "satisfaction"]);
  assert.deepEqual(titleKeys("(…)"), []);
});

test("a live take is shown only when it is far better known", async () => {
  const live = { note: "live, 1975-07-18: Lyceum, London", tags: 22, albums: { "Legend+Compilation": 42, "Live!+Live": 26 } };
  const studio = recording("No Woman, No Cry", ["Bob Marley & The Wailers"], { tags: 11, albums: { "Natty Dread": 18 } });
  const cover = recording("No Woman No Cry", ["Bob Marley"], { albums: { "Now That Is Reggae": 1 } });
  const known = await show("bob marley no woman no cry song", [studio, cover, recording("No Woman, No Cry", ["Bob Marley & The Wailers"], live)]);
  assert.deepEqual([known.artist, known.album], ["Bob Marley &amp; The Wailers", "Live!"]);
  const equal = await show("no woman no cry song", [recording("No Woman, No Cry", ["Bob Marley & The Wailers"], { ...live, tags: 5 }), studio]);
  assert.equal(equal.album, "Natty Dread");
});

test("an artist typed with the title is always the artist shown", async () => {
  const hurt = [
    recording("Hurt (Johnny Cash)", ["A Cover Trio"], { albums: { "Covers": 1 } }),
    recording("Hurt", ["Christina Aguilera"], { tags: 19, albums: { "Back to Basics": 109 } }),
    recording("Hurt", ["Johnny Cash"], { tags: 36, albums: { "American IV: The Man Comes Around": 36 } }),
  ];
  for (const query of ["hurt johnny cash song", "song johnny cash hurt", "hurt by johnny cash song"]) {
    const song = await show(query, hurt);
    assert.equal(song.artist, "Johnny Cash", query);
    assert.match(song.requests[0].searchParams.get("query"), /\+\(recording:"johnny" artist:"johnny"\)/);
    assert.doesNotMatch(song.requests[0].searchParams.get("query"), /"by"\)/);
  }
  assert.equal((await show("hurt song", hurt)).artist, "Christina Aguilera");
  assert.equal((await show("hurt someone else song", hurt)).html, "", "no other artist stands in");
  assert.equal(isTitleWithArtist("yesterday by the beatles", "Yesterday", "The Beatles"), true);
  assert.equal(isTitleWithArtist("yesterday beatles live", "Yesterday", "The Beatles"), false);
});

test("the answer kept for a week holds one release per song, not hundreds", async () => {
  const kept = [];
  slot.init({ useCache: () => ({ get: async () => null, set: async (key, value) => void kept.push([key, value]) }) });
  await slot.execute("bohemian rhapsody song", { results: [], fetch: async () => Response.json({ recordings: BOHEMIAN_RHAPSODY }) });
  const [[key, { recordings }]] = kept;
  assert.equal(key, "recording:known:bohemian rhapsody", "answers kept by older versions are not reused");
  assert.ok(recordings.every(({ releases }) => releases.length <= 1));
  assert.equal(recordings.at(-1).releaseCount, 173);
  const again = { get: async () => ({ recordings }), set: async () => {} };
  slot.init({ useCache: () => again });
  const { html } = await slot.execute("bohemian rhapsody song", { results: [], fetch: () => { throw new Error("must use cache"); } });
  assert.match(html, />A Night at the Opera</);
});

const TWENTY_ONE = { "release-groups": [
  album("21", "Uakti", 1), album("21", "VaVa", 1), album("21 at 33", "Elton John", 13, { score: 93 }), album("21", "Adele", 30),
] };
const ADELE_PAGES = [
  { title: "21 (Adele album) - Wikipedia", url: "https://en.wikipedia.org/wiki/21_(Adele_album)" },
  { title: "‎21 - Album by Adele - Apple Music", url: "https://music.apple.com/us/album/21/1544491232" },
  { title: "Listen to 21 - Album by Adele | Spotify", url: "https://open.spotify.com/album/0Lg1uZvI312TPqxNWShFXL" },
  { title: "Adele - 21 Lyrics and Tracklist | Genius", url: "https://genius.com/albums/Adele/21" },
];

test("an album whose name is a number leads its namesakes, and stands alone with its artist", async () => {
  const albums = await show("21 album", TWENTY_ONE);
  assert.deepEqual(albums.albums, ["21 — Adele", "21 — Uakti", "21 — VaVa", "21 at 33 — Elton John"]);
  assert.match(albums.html, /open\.spotify\.com\/search\/21%20Adele"/);
  for (const query of ["adele 21 album", "album 21 adele", "21 by adele album"]) {
    const one = await show(query, TWENTY_ONE);
    assert.deepEqual(one.albums, ["21 — Adele"], query);
    assert.match(one.html, /music-kicker">\{\{ t:plugin-music\.album \}\}</, "one album is not a list");
  }
});

test("a title and artist with no music word need an album page that is exactly theirs", async () => {
  for (const page of ADELE_PAGES) for (const query of ["adele 21", "21 adele", "21 by adele"]) {
    assert.equal(resultsNameAlbum(query, [page]), true, `${query}, ${page.url}`);
  }
  const card = await show("adele 21", TWENTY_ONE, ADELE_PAGES);
  assert.deepEqual(card.albums, ["21 — Adele"]);
  assert.equal(card.requests.length, 1);
  assert.equal((await show("adele 21", { "release-groups": [album("21", "VaVa", 1)] }, ADELE_PAGES)).html, "", "another artist's album");
  assert.equal(resultsNameAlbum("beatles abbey road", [
    { title: "Listen to Abbey Road (Remastered 2009) - Album by The Beatles | Spotify", url: "https://open.spotify.com/album/0ETFjACtuP2ADo6LFhL6HN" },
  ]), true);
  const mustNotFetch = () => { throw new Error("must not fetch"); };
  slot.init({});
  for (const query of ["21", "25", "1989", "21 adele tour", "adele tickets", "adele 25", "abbey road", "21 jump street", "yesterday weather", "thriller movie"]) {
    assert.equal((await slot.execute(query, { results: ADELE_PAGES, fetch: mustNotFetch })).html, "", query);
  }
  const filler = Array(10).fill({ title: "Elsewhere", url: "https://example.com" });
  assert.equal(resultsNameAlbum("adele 21", [...filler, ...ADELE_PAGES]), false, "past the first page");
  for (const url of ["https://open.spotify.com.evil.test/album/0Lg1uZvI312TPqxNWShFXL", "http://open.spotify.com/album/0Lg1uZvI312TPqxNWShFXL",
    "https://open.spotify.com/playlist/0Lg1uZvI312TPqxNWShFXL", "https://music.apple.com/us/album/21/1544491232?i=1544491233", "not a URL"]) {
    assert.equal(resultsNameAlbum("adele 21", [{ ...ADELE_PAGES[2], url }]), false, url);
  }
});

test("a misspelled upload or a second credit doesn't hide a song named with its artist", () => {
  const page = (title, url = "https://www.youtube.com/watch?v=abc") => ({ title, url });
  assert.equal(implicitMusicHint("hurt johnny cash", [
    page("Johny Cash - Hurt - YouTube"), page("Johnny Cash - Hurt - YouTube"),
  ])?.artist, "Johnny Cash");
  assert.equal(implicitMusicHint("valerie amy winehouse", [
    page("Mark Ronson ft. Amy Winehouse - Valerie (Official Video)"),
    page("Amy Winehouse - Valerie Lyrics | AZLyrics.com", "https://www.azlyrics.com/lyrics/amywinehouse/valerie.html"),
  ])?.artist, "Amy Winehouse");
});

test("a famous title counts its official videos and the whole first page", () => {
  const other = { title: "Elsewhere", url: "https://example.com" };
  const results = [
    { title: "Bohemian Rhapsody - Wikipedia", url: "https://en.wikipedia.org/wiki/Bohemian_Rhapsody" },
    { title: "Queen – Bohemian Rhapsody (Official Video Remastered) - YouTube", url: "https://www.youtube.com/watch?v=fJ9rUzIMcZQ" },
    { title: "Queen – Bohemian Rhapsody Lyrics | Genius Lyrics", url: "https://genius.com/Queen-bohemian-rhapsody-lyrics" },
    other, other, other, other, other,
    { title: "Bohemian Rhapsody - song and lyrics by Queen | Spotify", url: "https://open.spotify.com/track/1KRpJeeB2JEG6AW6Uri3QX" },
  ];
  assert.equal(implicitMusicHint("bohemian rhapsody", results)?.artist, "Queen");
  assert.equal(implicitMusicHint("bohemian rhapsody", results.slice(0, 8)), null, "two results are still not enough");
  assert.equal(implicitMusicHint("bohemian rhapsody", [...results.slice(0, 3), other, other, ...results.slice(3)]), null, "past the first page");
});
