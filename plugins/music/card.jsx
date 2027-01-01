import Cover from "./cover.client.jsx";
import LateLyrics, { Lyrics } from "./lyrics.client.jsx";
import Toggle from "./toggle.client.jsx";

// Phones show this many releases and a "Show more" pill; wider cards show all.
const PHONE_RELEASES = 4;

const SERVICES = [
  {
    name: "Spotify",
    icon: "spotify",
    search: "https://open.spotify.com/search/",
    path: "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z",
  },
  {
    name: "Apple Music",
    icon: "apple",
    search: "https://music.apple.com/us/search?term=",
    path: "M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z",
  },
  {
    name: "Deezer",
    icon: "deezer",
    search: "https://www.deezer.com/search/",
    path: "M.693 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807C.312 4.41 0 5.666 0 7.217s.312 2.808.693 2.808ZM21.038 1.56c-.364 0-.684.805-.91 2.096C19.765 1.446 19.184 0 18.526 0c-.78 0-1.464 2.036-1.784 5-.312-2.158-.788-3.536-1.325-3.536-.745 0-1.386 2.704-1.62 6.472-.442-1.932-1.083-3.145-1.793-3.145s-1.35 1.213-1.793 3.145c-.242-3.76-.874-6.463-1.628-6.463-.537 0-1.013 1.378-1.325 3.535C6.938 2.036 6.262 0 5.474 0c-.658 0-1.247 1.447-1.602 3.665-.217-1.291-.546-2.105-.91-2.105-.675 0-1.221 2.807-1.221 6.272 0 3.466.546 6.273 1.221 6.273.277 0 .537-.476.736-1.273.32 2.928.996 4.938 1.776 4.938.606 0 1.143-1.204 1.507-3.11.251 3.622.875 6.195 1.602 6.195.46 0 .875-1.023 1.187-2.677C10.142 21.6 11 24 12.004 24c1.005 0 1.863-2.4 2.235-5.822.312 1.654.727 2.677 1.186 2.677.728 0 1.352-2.573 1.603-6.195.364 1.906.9 3.11 1.507 3.11.78 0 1.455-2.01 1.775-4.938.208.797.46 1.273.737 1.273.675 0 1.22-2.807 1.22-6.273-.008-3.457-.553-6.272-1.23-6.272ZM23.307 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807-.381 0-.693 1.256-.693 2.807s.312 2.808.693 2.808Z",
  },
  {
    name: "YouTube Music",
    icon: "youtube",
    search: "https://music.youtube.com/search?q=",
  },
];

const Out = ({ href, children, ...rest }) => <a href={href} target="_blank" rel="noopener" {...rest}>{children}</a>;

const YouTubeMark = () => (
  <>
    <circle cx="12" cy="12" r="12" />
    <circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="1.25" />
    <path fill="#fff" d="m10.2 8.7 5.1 3.3-5.1 3.3z" />
  </>
);

const Services = ({ term, say }) => (
  <div class="music-links" data-compact-more aria-label={say("services")}>
    {SERVICES.map(({ name, icon, search, path }) => (
      <Out class="music-pill" href={`${search}${encodeURIComponent(term)}`}>
        <svg class={`music-service-icon music-service-icon-${icon}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {path ? <path d={path} /> : <YouTubeMark />}
        </svg>
        <span>{name}</span>
      </Out>
    ))}
  </div>
);

const Artists = ({ artists }) => artists.map(({ name, url }, at) => (
  <>
    {at > 0 && ", "}
    {url ? <Out class="music-artist-link" href={url}>{name}</Out> : name}
  </>
));

const ReleaseCover = ({ release, say }) => <Cover url={release.cover} alt={`${say("cover")} ${release.title || say("release")}`} />;

function Release({ release, isExtra, say }) {
  const { url, year, type, artists } = release;
  const title = release.title || say("untitled");
  return (
    <article class={`music-release${isExtra ? " music-release-extra" : ""}`}>
      <ReleaseCover release={release} say={say} />
      <div class="music-release-copy">
        <div class="music-release-name">
          {url ? <Out class="music-release-title" href={url}>{title}</Out> : <span class="music-release-title">{title}</span>}
        </div>
        <div class="music-meta">{[year, type || say("release")].filter(Boolean).join(" · ")}</div>
        {artists.length > 0 && <div class="music-byline"><Artists artists={artists} /></div>}
      </div>
    </article>
  );
}

const Releases = ({ releases, say }) => (
  <div class="music-release-list">
    <div class="music-releases">{releases.map((release, at) => <Release release={release} isExtra={at >= PHONE_RELEASES} say={say} />)}</div>
    {releases.length > PHONE_RELEASES && <Toggle what="releases" />}
  </div>
);

// The newest covers in one line, for the short version.
function ShortCovers({ releases, say }) {
  const shown = releases.filter(({ cover }) => cover).slice(0, PHONE_RELEASES);
  return shown.length > 0 && (
    <div class="music-short-covers" data-compact-only hidden>
      {shown.map((release) => <Out href={release.url}><ReleaseCover release={release} say={say} /></Out>)}
    </div>
  );
}

const Artist = ({ name, url, details, releases, services, say }) => (
  <>
    <div class="music-heading">
      <div class="music-kicker">{say("artist")}</div>
      <h2 class="music-title">{url ? <Out class="music-title-link" href={url}>{name}</Out> : name}</h2>
      {details && <div class="music-meta">{details}</div>}
    </div>
    <ShortCovers releases={releases} say={say} />
    {releases.length > 0 && (
      <section class="music-section" data-compact-more>
        <h3>{say("discography")}</h3>
        <Releases releases={releases} say={say} />
      </section>
    )}
    <Services term={services} say={say} />
  </>
);

// A list of releases has no single answer: one header label line names it.
const Albums = ({ releases, services, say }) => (
  <>
    <div class="music-heading"><h2 class="music-kicker">{say(releases.length === 1 ? "album" : "albums")}</h2></div>
    <ShortCovers releases={releases} say={say} />
    <div data-compact-more><Releases releases={releases} say={say} /></div>
    <Services term={services} say={say} />
  </>
);

const Fact = ({ name, children }) => (
  <div class="music-fact">
    <span class="music-fact-label">{name}</span>
    <span class="music-fact-value">{children}</span>
  </div>
);

const Album = ({ title, url }) => (url ? <Out class="music-release-title" href={url}>{title}</Out> : title);

// A lyrics query is answered by the words, so the short version starts them:
// the first verse, up to four lines.
function FirstVerse({ lines }) {
  const verse = lines.slice(0, 4);
  const shown = verse.includes("") ? verse.slice(0, verse.indexOf("")) : verse;
  return shown.length > 0 && (
    <p class="music-short-lyrics" data-compact-only hidden>{shown.map((line, at) => <>{at > 0 && <br />}{line}</>)}</p>
  );
}

function Song({ title, artists, album, cover, year, length, tags, services, lyrics, say }) {
  const picture = { isSong: true, url: cover, alt: `${say("cover")} ${album.title || title}` };
  const facts = [album.title && <Album {...album} />, year, length].filter(Boolean);
  return (
    <>
      <div class="music-short" data-compact-only hidden>
        <Cover {...picture} />
        <div class="music-short-copy">
          <strong>{title}</strong>
          {artists.length > 0 && <span><Artists artists={artists} /></span>}
          {facts.length > 0 && <span>{facts.map((fact, at) => <>{at > 0 && " · "}{fact}</>)}</span>}
        </div>
      </div>
      {lyrics.lines && <FirstVerse lines={lyrics.lines} />}
      <article class="music-song" data-compact-more>
        <Cover {...picture} />
        <div class="music-song-content">
          <div class="music-kicker">{say("song")}</div>
          <h2 class="music-song-title">{title}</h2>
          {artists.length > 0 && <div class="music-song-subtitle">{`${say("songBy")} `}<Artists artists={artists} /></div>}
          <div class="music-facts">
            {artists.length > 0 && <Fact name={say("artist")}><Artists artists={artists} /></Fact>}
            {album.title && <Fact name={say("album")}><Album {...album} /></Fact>}
            {year && <Fact name={say("released")}>{year}</Fact>}
            {length && <Fact name={say("duration")}>{length}</Fact>}
          </div>
          {tags.length > 0 && <div class="music-tags" aria-label={say("genres")}>{tags.map((tag) => <span>{tag}</span>)}</div>}
          <Services term={services} say={say} />
        </div>
      </article>
      {lyrics.lines?.length > 0 && <div class="music-lyrics-asked" data-compact-more><Lyrics {...lyrics} /></div>}
      {lyrics.track && <LateLyrics id={lyrics.id} track={lyrics.track} />}
    </>
  );
}

const CARDS = { artist: Artist, albums: Albums, song: Song };

/** `card` is what findMusic() returns. */
export function MusicCard({ card, say }) {
  const Content = CARDS[card.kind];
  return (
    <div class="music-card" data-compact-label={say(card.kind === "song" ? "compactSong" : "compactAlbums")}>
      <Content {...card} say={say} />
    </div>
  );
}
