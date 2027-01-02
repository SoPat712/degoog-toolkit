import { load, asksForMusic, findMusic, answerLyrics } from "../find-music.ts";

export { parseMusicQuery, parseMusicResultHint, implicitMusicHint } from "../find-music.ts";

const PREVIEW_LINES = 16;
let template = "";
let lyricsRoute = "";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function creditHtml(artists) {
  return artists.map(({ name, url }) => url
    ? `<a class="music-artist-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`
    : escapeHtml(name)).join(", ");
}

function platformLinks(term) {
  const encoded = encodeURIComponent(term);
  return `<div class="music-links" data-compact-more aria-label="{{ t:plugin-music.services }}">
    <a class="music-pill" href="https://open.spotify.com/search/${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-spotify" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg><span>Spotify</span></a>
    <a class="music-pill" href="https://music.apple.com/us/search?term=${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-apple" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/></svg><span>Apple Music</span></a>
    <a class="music-pill" href="https://www.deezer.com/search/${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-deezer" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M.693 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807C.312 4.41 0 5.666 0 7.217s.312 2.808.693 2.808ZM21.038 1.56c-.364 0-.684.805-.91 2.096C19.765 1.446 19.184 0 18.526 0c-.78 0-1.464 2.036-1.784 5-.312-2.158-.788-3.536-1.325-3.536-.745 0-1.386 2.704-1.62 6.472-.442-1.932-1.083-3.145-1.793-3.145s-1.35 1.213-1.793 3.145c-.242-3.76-.874-6.463-1.628-6.463-.537 0-1.013 1.378-1.325 3.535C6.938 2.036 6.262 0 5.474 0c-.658 0-1.247 1.447-1.602 3.665-.217-1.291-.546-2.105-.91-2.105-.675 0-1.221 2.807-1.221 6.272 0 3.466.546 6.273 1.221 6.273.277 0 .537-.476.736-1.273.32 2.928.996 4.938 1.776 4.938.606 0 1.143-1.204 1.507-3.11.251 3.622.875 6.195 1.602 6.195.46 0 .875-1.023 1.187-2.677C10.142 21.6 11 24 12.004 24c1.005 0 1.863-2.4 2.235-5.822.312 1.654.727 2.677 1.186 2.677.728 0 1.352-2.573 1.603-6.195.364 1.906.9 3.11 1.507 3.11.78 0 1.455-2.01 1.775-4.938.208.797.46 1.273.737 1.273.675 0 1.22-2.807 1.22-6.273-.008-3.457-.553-6.272-1.23-6.272ZM23.307 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807-.381 0-.693 1.256-.693 2.807s.312 2.808.693 2.808Z"/></svg><span>Deezer</span></a>
    <a class="music-pill" href="https://music.youtube.com/search?q=${encoded}" target="_blank" rel="noopener"><svg class="music-service-icon music-service-icon-youtube" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="12"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="1.25"/><path fill="#fff" d="m10.2 8.7 5.1 3.3-5.1 3.3z"/></svg><span>YouTube Music</span></a>
  </div>`;
}

function coverHtml({ cover, title }) {
  if (!cover) return `<div class="music-cover music-cover-empty" aria-hidden="true"></div>`;
  return `<div class="music-cover"><img src="${escapeHtml(cover)}" alt="{{ t:plugin-music.cover }} ${escapeHtml(title || "{{ t:plugin-music.release }}")}" loading="lazy"></div>`;
}

function releaseGroupHtml(release, extra = false) {
  const title = release.title || "{{ t:plugin-music.untitled }}";
  const titleHtml = release.url
    ? `<a class="music-release-title" href="${escapeHtml(release.url)}" target="_blank" rel="noopener">${escapeHtml(title)}</a>`
    : `<span class="music-release-title">${escapeHtml(title)}</span>`;
  const artists = creditHtml(release.artists);
  return `<article class="music-release${extra ? " music-release-extra" : ""}">
    ${coverHtml(release)}
    <div class="music-release-copy">
      <div class="music-release-name">${titleHtml}</div>
      <div class="music-meta">${escapeHtml([release.year, release.type || "{{ t:plugin-music.release }}"].filter(Boolean).join(" · "))}</div>
      ${artists ? `<div class="music-byline">${artists}</div>` : ""}
    </div>
  </article>`;
}

// Phones show this many releases and a "Show more" pill; wider cards show all.
const PHONE_RELEASES = 4;

// The newest covers in one line, for the short version.
function shortCoversHtml(releases) {
  const covers = releases
    .filter(({ cover }) => cover)
    .slice(0, PHONE_RELEASES)
    .map((release) => `<a href="${escapeHtml(release.url)}" target="_blank" rel="noopener">${coverHtml(release)}</a>`);
  return covers.length ? `<div class="music-short-covers" data-compact-only hidden>${covers.join("")}</div>` : "";
}

function releasesHtml(releases) {
  const tiles = releases.map((release, index) => releaseGroupHtml(release, index >= PHONE_RELEASES)).join("");
  const more = releases.length > PHONE_RELEASES
    ? `<button type="button" class="music-toggle music-releases-toggle" data-music-releases-toggle aria-expanded="false" data-more="{{ t:plugin-music.showMore }}" data-less="{{ t:plugin-music.showLess }}">{{ t:plugin-music.showMore }}</button>`
    : "";
  return `<div class="music-release-list"><div class="music-releases">${tiles}</div>${more}</div>`;
}

function artistHtml({ name, url, details, releases, services }) {
  const titleHtml = url
    ? `<a class="music-title-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`
    : escapeHtml(name);
  return `<div class="music-heading">
    <div class="music-kicker">{{ t:plugin-music.artist }}</div>
    <h2 class="music-title">${titleHtml}</h2>
    ${details ? `<div class="music-meta">${escapeHtml(details)}</div>` : ""}
  </div>
  ${shortCoversHtml(releases)}
  ${releases.length ? `<section class="music-section" data-compact-more><h3>{{ t:plugin-music.discography }}</h3>${releasesHtml(releases)}</section>` : ""}
  ${platformLinks(services)}`;
}

function albumsHtml({ releases, services }) {
  // A list of releases has no single answer: one header label line names it.
  const label = releases.length === 1 ? "{{ t:plugin-music.album }}" : "{{ t:plugin-music.albums }}";
  return `<div class="music-heading"><h2 class="music-kicker">${label}</h2></div>
    ${shortCoversHtml(releases)}
    <div data-compact-more>${releasesHtml(releases)}</div>
    ${platformLinks(services)}`;
}

function songCoverHtml(cover, title) {
  if (!cover) return `<div class="music-song-cover music-song-cover-empty" aria-hidden="true"><span>♪</span></div>`;
  return `<div class="music-song-cover"><img src="${escapeHtml(cover)}" alt="{{ t:plugin-music.cover }} ${escapeHtml(title)}" loading="lazy"></div>`;
}

function songFact(label, value) {
  return value
    ? `<div class="music-fact"><span class="music-fact-label">${escapeHtml(label)}</span><span class="music-fact-value">${value}</span></div>`
    : "";
}

function basePath() {
  const raw = String(globalThis.process?.env?.DEGOOG_BASE_URL || "").trim().replace(/\/+$/, "");
  try {
    const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
    return /^(?:\/[\w.~%-]+)+$/.test(path) ? path : "";
  } catch {
    return "";
  }
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

function lyricsRouteSrc(signature) {
  if (!lyricsRoute) return "";
  const params = new URLSearchParams({ track: signature.title, artist: signature.artist });
  if (signature.album) params.set("album", signature.album);
  if (signature.duration) params.set("duration", String(signature.duration));
  return `${withBasePath(lyricsRoute)}?${params}`;
}

/** The lyrics block: a few lines with "Show more", or everything when `open`. */
export function lyricsSectionHtml(lines, { id, open = false, src = "" } = {}) {
  const body = (lines || []).map((line, index) => {
    const extra = index >= PREVIEW_LINES ? " music-lyrics-extra" : "";
    return line
      ? `<span class="music-lyrics-line${extra}">${escapeHtml(line)}</span>`
      : `<span class="music-lyrics-break${extra}" aria-hidden="true"></span>`;
  }).join("");
  const more = !src && (lines || []).length <= PREVIEW_LINES ? " hidden" : "";
  return `<section class="music-lyrics"${open ? " data-music-lyrics-open" : ""}${src ? ` data-music-lyrics-src="${escapeHtml(src)}" hidden` : ""} aria-label="{{ t:plugin-music.lyrics }}">
      <h3 class="music-lyrics-title">{{ t:plugin-music.lyrics }}</h3>
      <div class="music-lyrics-text" id="${escapeHtml(id)}">${body}</div>
      <button type="button" class="music-toggle music-lyrics-toggle" data-music-lyrics-toggle aria-controls="${escapeHtml(id)}" aria-expanded="${open ? "true" : "false"}" data-more="{{ t:plugin-music.showMore }}" data-less="{{ t:plugin-music.showLess }}"${more}>${open ? "{{ t:plugin-music.showLess }}" : "{{ t:plugin-music.showMore }}"}</button>
      <div class="music-lyrics-source">{{ t:plugin-music.lyricsFrom }} <a href="https://lrclib.net/" target="_blank" rel="noopener">LRCLIB</a></div>
    </section>`;
}

function lyricsHtml({ id, lines, track }) {
  if (lines) return lines.length ? lyricsSectionHtml(lines, { id }) : "";
  const src = track && lyricsRouteSrc(track);
  return src ? lyricsSectionHtml([], { id, src }) : "";
}

/** A lyrics query is answered by the words, so the short version starts them: the first verse, up to four lines. */
function firstVerse(lines) {
  const verse = (lines || []).slice(0, 4);
  return verse.includes("") ? verse.slice(0, verse.indexOf("")) : verse;
}

function songHtml({ title, artists: credited, album, cover: coverUrl, year, length, tags, services, lyrics }) {
  const artists = creditHtml(credited);
  const albumHtml = album.url
    ? `<a class="music-release-title" href="${escapeHtml(album.url)}" target="_blank" rel="noopener">${escapeHtml(album.title)}</a>`
    : escapeHtml(album.title);
  const cover = songCoverHtml(coverUrl, album.title || title);
  const line = [album.title ? albumHtml : "", escapeHtml(year), escapeHtml(length)].filter(Boolean).join(" · ");
  const words = lyricsHtml(lyrics);
  const firstLines = firstVerse(lyrics.lines);

  return `<div class="music-short" data-compact-only hidden>
    ${cover}
    <div class="music-short-copy">
      <strong>${escapeHtml(title)}</strong>
      ${artists ? `<span>${artists}</span>` : ""}
      ${line ? `<span>${line}</span>` : ""}
    </div>
  </div>
  ${firstLines.length ? `<p class="music-short-lyrics" data-compact-only hidden>${firstLines.map(escapeHtml).join("<br>")}</p>` : ""}
  <article class="music-song" data-compact-more>
    ${cover}
    <div class="music-song-content">
      <div class="music-kicker">{{ t:plugin-music.song }}</div>
      <h2 class="music-song-title">${escapeHtml(title)}</h2>
      ${artists ? `<div class="music-song-subtitle">{{ t:plugin-music.songBy }} ${artists}</div>` : ""}
      <div class="music-facts">
        ${songFact("{{ t:plugin-music.artist }}", artists)}
        ${songFact("{{ t:plugin-music.album }}", album.title ? albumHtml : "")}
        ${songFact("{{ t:plugin-music.released }}", escapeHtml(year))}
        ${songFact("{{ t:plugin-music.duration }}", escapeHtml(length))}
      </div>
      ${tags.length ? `<div class="music-tags" aria-label="{{ t:plugin-music.genres }}">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
      ${platformLinks(services)}
    </div>
  </article>
  ${lyrics.lines && words ? `<div class="music-lyrics-asked" data-compact-more>${words}</div>` : words}`;
}

function cardHtml(card) {
  const content = { artist: artistHtml, albums: albumsHtml, song: songHtml }[card.kind](card);
  const source = template || '<div class="music-card">{{content}}</div>';
  return source.replace("{{compact_label}}", card.kind === "song" ? "compactSong" : "compactAlbums").replace(/\{\{content\}\}/g, () => content);
}

export const slot = {
  id: "music",
  name: "Music / Discography",
  description: "Shows song, artist, and album information from MusicBrainz.",
  isClientExposed: false,
  position: "full-width-above-results",
  slotPositions: ["full-width-above-results", "knowledge-panel"],
  waitForResults: true,

  init(ctx) {
    template = ctx?.template || "";
    lyricsRoute = typeof ctx?.routeUrl === "function" ? ctx.routeUrl("lyrics") : "";
    return load(ctx);
  },

  trigger: asksForMusic,

  async execute(query, context) {
    const card = await findMusic(query, context);
    return { title: "", html: card ? cardHtml(card) : "" };
  },
};

export const routes = [{ method: "get", path: "lyrics", rateLimit: true, handler: answerLyrics }];

export default slot;
