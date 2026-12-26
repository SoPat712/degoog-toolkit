import assert from "node:assert/strict";
import test from "node:test";
import { parseMusicQuery, slot } from "./index.js";

const RADIOHEAD = "a74b1b7f-71a5-4011-9441-d0b5e4122711";
const group = (n, title, type, date, secondary = []) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  title, "primary-type": type, "first-release-date": date, "secondary-types": secondary,
});

function memoryCache() {
  const store = new Map();
  return { get: async (key) => store.get(key) ?? null, set: async (key, value) => { store.set(key, value); } };
}

test("explicit keywords skip everyday compounds, verbs and topics", () => {
  for (const query of [
    "track my package", "track package", "fedex track", "race track", "train tracks", "go kart track",
    "back on track", "track and field", "track flight 123", "medical records", "my medical records",
    "criminal record", "world record", "guinness world record", "off the record", "record player",
    "record screen on mac", "music theory", "music festival", "photo album", "google photos album",
    "artist statement", "songs about rain", "love songs", "new album", "dune book",
  ]) assert.equal(parseMusicQuery(query), null, query);

  for (const [query, kind, term] of [
    ["radiohead discography", "artist", "radiohead"], ["music radiohead", "artist", "radiohead"],
    ["new order discography", "artist", "new order"], ["album in rainbows", "release-group", "in rainbows"],
    ["album a night at the opera", "release-group", "a night at the opera"], ["song my way", "recording", "my way"],
    ["what a wonderful world song", "recording", "what a wonderful world"],
    ["folklore album", "release-group", "folklore"],
  ]) assert.deepEqual(parseMusicQuery(query), { kind, term }, query);
});

test("\"<artist> albums\" asks for that artist's albums, not albums named after them", () => {
  // "adele albums" used to list singles titled "Adele" by other artists, mostly without covers.
  assert.deepEqual(parseMusicQuery("adele albums"), { kind: "artist", term: "adele", exactArtist: true });
  assert.deepEqual(parseMusicQuery("Taylor Swift albums?"), { kind: "artist", term: "Taylor Swift", exactArtist: true });
  for (const query of ["photo albums", "wedding albums", "rock albums", "best albums", "new albums", "2024 albums"]) {
    assert.equal(parseMusicQuery(query), null, query);
  }
});

test("an album search puts the best-known exact match first and caches only the albums shown", async () => {
  // 419 albums are called "Folklore"; by title alone Taylor Swift's was 43rd.
  const cache = memoryCache();
  const stored = [];
  slot.init({ useCache: () => ({ get: cache.get, set: async (key, value) => { stored.push(value); await cache.set(key, value); } }) });
  const requests = [];
  const candidates = [
    ...Array.from({ length: 12 }, (_, i) => ({ ...group(i + 1, "Folklore", "Album", "2006"), score: 100, count: 1 })),
    { ...group(40, "Pale Folklore", "Album", "1999"), score: 88, count: 8 },
    { ...group(43, "folklore", "Album", "2020-07-24"), score: 100, count: 87 },
    { ...group(44, "Folklore", "Album", "2003-11-23"), score: 100, count: 9 },
  ];
  const rendered = await slot.execute("folklore album", {
    results: [],
    fetch: async (input) => { requests.push(new URL(input)); return Response.json({ count: 419, "release-groups": candidates }); },
  });
  assert.equal(requests[0].searchParams.get("limit"), "25");
  assert.match(requests[0].searchParams.get("query"), /^\+releasegroup:"folklore" .*releases:\[15 TO \*\]/, "asks for the well-known one first");
  const titles = [...rendered.html.matchAll(/music-release-title"[^>]*>([^<]+)</g)].map((match) => match[1]);
  assert.equal(titles.length, 8);
  assert.deepEqual(titles.slice(0, 3), ["folklore", "Folklore", "Folklore"]);
  const firstLink = rendered.html.match(/class="music-release-title" href="([^"]+)"/)?.[1];
  assert.equal(firstLink, `https://musicbrainz.org/release-group/${group(43).id}`);
  assert.equal(titles.includes("Pale Folklore"), false, "a weaker match never outranks an exact one");
  assert.equal(stored[0]["release-groups"].length, 8);
  slot.init({});
});

test("rejected explicit queries never contact MusicBrainz", async () => {
  slot.init({});
  for (const query of ["track my package", "world record", "photo album", "record player"]) {
    const rendered = await slot.execute(query, { results: [], fetch: () => { throw new Error("must not fetch"); } });
    assert.equal(rendered.html, "", query);
  }
});

test("video and lyrics titles need a matching MusicBrainz recording", async () => {
  slot.init({});
  const results = [{ title: "Gordon Ramsay - Beef Wellington", url: "https://www.youtube.com/watch?v=abc" }];
  for (const fetch of [
    async () => Response.json({ recordings: [] }),
    async () => new Response("", { status: 500 }),
    async () => { throw new Error("offline"); },
  ]) assert.equal((await slot.execute("gordon ramsay beef wellington", { results, fetch })).html, "");
});

test("explicit song searches never fall back to the first unrelated recording", async () => {
  slot.init({});
  const rendered = await slot.execute("song mirrors", {
    results: [],
    fetch: async () => Response.json({ recordings: [{ title: "Reflections", "artist-credit": [{ name: "Someone" }] }] }),
  });
  assert.equal(rendered.html, "");
});

test("artist cards browse studio albums and EPs by MBID and cache the discography", async () => {
  slot.init({ template: '<div class="music-card">{{content}}</div>', useCache: memoryCache });
  const requests = [];
  const fetch = async (input, init) => {
    const url = new URL(input);
    requests.push(url);
    assert.match(init.headers["User-Agent"], /degoog-toolkit/);
    if (url.pathname.endsWith("/artist")) {
      return Response.json({ artists: [{ id: RADIOHEAD, name: "Radiohead", type: "Group", country: "GB" }] });
    }
    return Response.json({ "release-groups": [
      group(1, "Pablo Honey", "Album", "1993-02-22"),
      group(2, "I Might Be Wrong: Live Recordings", "Album", "2001-11-07", ["Live"]),
      group(3, "My Iron Lung", "EP", "1994-09-24"),
      group(4, "A Moon Shaped Pool", "Album", "2016-05-08"),
      group(5, "The Best Of", "Album", "2008-05-28", ["Compilation"]),
      { id: "not-an-mbid", title: "Broken", "primary-type": "Album" },
    ] });
  };

  const rendered = await slot.execute("radiohead discography", { results: [], fetch });
  assert.equal(requests.length, 2);
  const browse = requests[1];
  assert.equal(browse.pathname, "/ws/2/release-group");
  assert.equal(browse.searchParams.get("artist"), RADIOHEAD);
  assert.equal(browse.searchParams.get("type"), "album|ep");
  assert.equal(browse.searchParams.get("release-group-status"), "website-default");
  assert.equal(browse.searchParams.has("inc"), false);

  const titles = [...rendered.html.matchAll(/class="music-release-title"[^>]*>([^<]+)</g)].map((match) => match[1]);
  assert.deepEqual(titles, ["A Moon Shaped Pool", "Pablo Honey", "My Iron Lung"]);
  assert.match(rendered.html, /\{\{ t:plugin-music\.discography \}\}/);

  const cached = await slot.execute("radiohead discography", { results: [], fetch: () => { throw new Error("must use cache"); } });
  assert.equal(cached.html, rendered.html);
  slot.init({});
});

test("a failed discography browse still renders the artist", async () => {
  slot.init({ template: '<div class="music-card">{{content}}</div>' });
  const rendered = await slot.execute("artist Radiohead", {
    results: [],
    fetch: async (input) => new URL(input).pathname.endsWith("/artist")
      ? Response.json({ artists: [{ id: RADIOHEAD, name: "Radiohead", type: "Group" }] })
      : new Response("", { status: 500 }),
  });
  assert.match(rendered.html, /music-title-link[^>]*>Radiohead</);
  assert.doesNotMatch(rendered.html, /plugin-music\.discography/);
});

test("<artist> songs shows only that exact artist; topics stay out", async () => {
  assert.deepEqual(parseMusicQuery("taylor swift songs"), { kind: "artist", term: "taylor swift", exactArtist: true });
  assert.deepEqual(parseMusicQuery("beatles songs"), { kind: "artist", term: "beatles", exactArtist: true });
  for (const query of ["love songs", "80s rock songs", "disney songs", "top 10 songs", "best 2023 songs", "christmas songs"]) {
    assert.equal(parseMusicQuery(query), null, query);
  }
  for (const [name, visible] of [["The Beatles", true], ["Beatles Revival Band", false]]) {
    slot.init({});
    const rendered = await slot.execute("beatles songs", {
      results: [],
      fetch: async (input) => new URL(input).pathname.endsWith("/artist")
        ? Response.json({ artists: [{ id: RADIOHEAD, name }] })
        : Response.json({ "release-groups": [] }),
    });
    assert.equal(Boolean(rendered.html), visible, name);
  }
});

test("a long discography marks releases past four for the phone Show more pill", async () => {
  slot.init({});
  const rendered = await slot.execute("radiohead discography", {
    results: [],
    fetch: async (input) => new URL(input).pathname.endsWith("/artist")
      ? Response.json({ artists: [{ id: RADIOHEAD, name: "Radiohead" }] })
      : Response.json({ "release-groups": Array.from({ length: 6 }, (_, i) => group(i + 1, `Album ${i + 1}`, "Album", `${2000 + i}-01-01`)) }),
  });
  assert.equal((rendered.html.match(/class="music-release"/g) || []).length, 4);
  assert.equal((rendered.html.match(/class="music-release music-release-extra"/g) || []).length, 2);
  assert.match(rendered.html, /data-music-releases-toggle aria-expanded="false"[^>]*>\{\{ t:plugin-music\.showMore \}\}</);
});

test("a song card names the studio album, not a live take or a compilation", async () => {
  slot.init({});
  const release = (title, secondary = []) => ({ title, status: "Official", "release-group": { id: RADIOHEAD, title, "primary-type": "Album", "secondary-types": secondary } });
  const credit = [{ name: "The Weeknd" }];
  const rendered = await slot.execute("blinding lights the weeknd", {
    results: [{ title: "The Weeknd – Blinding Lights Lyrics | Genius Lyrics", url: "https://genius.com/The-weeknd-blinding-lights-lyrics" }],
    fetch: async () => Response.json({ recordings: [
      { title: "Blinding Lights", disambiguation: "live, 2024", "artist-credit": credit, releases: [release("Live in Brazil", ["Live"])] },
      { title: "Blinding Lights", disambiguation: "Dolby Atmos mix", "artist-credit": credit, releases: [release("After Hours"), release("The Highlights", ["Compilation"])] },
      { title: "Blinding Lights", "artist-credit": credit, releases: [release("Silvesterparty-Hits", ["Compilation"])] },
    ] }),
  });
  assert.match(rendered.html, /music-release-title"[^>]*>After Hours</);
});

test("a busy MusicBrainz is asked again until it answers, and the answer is kept", async () => {
  const store = new Map();
  await slot.init({
    template: "",
    useCache: () => ({
      get: async (key) => store.get(key) ?? null,
      set: async (key, value, ttl) => void store.set(key, value) || assert.ok(ttl >= 24 * 60 * 60 * 1000, "kept for days"),
    }),
  });
  let asked = 0;
  const fetch = async () => {
    asked += 1;
    if (asked === 1) throw new Error("connection reset");
    if (asked === 2) return new Response("", { status: 503 });
    return Response.json({ recordings: [{ id: "1a32b097-49d6-43d0-9616-b84700000000", title: "Wonderwall", score: 100, "artist-credit": [{ name: "Oasis", artist: { name: "Oasis" } }] }] });
  };
  const first = await slot.execute("wonderwall song", { fetch, results: [] });
  assert.match(first.html, /Wonderwall/);
  assert.equal(asked, 3);
  const again = await slot.execute("wonderwall song", { fetch, results: [] });
  assert.equal(again.html, first.html);
  assert.equal(asked, 3, "no second round of requests");
});

test("an empty answer is not kept for long", async () => {
  const kept = [];
  await slot.init({
    template: "",
    useCache: () => ({ get: async () => null, set: async (key, value, ttl) => void kept.push(ttl) }),
  });
  await slot.execute("a song nobody has added song", { fetch: async () => Response.json({ recordings: [] }), results: [] });
  assert.ok(kept.length && kept.every((ttl) => ttl <= 60 * 60 * 1000));
});
