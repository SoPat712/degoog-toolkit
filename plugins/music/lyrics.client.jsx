/** @jsxImportSource degoog */
import Toggle from "./toggle.client.jsx";

// The lines shown before "Show more".
const PREVIEW_LINES = 16;

export const Lyrics = ({ id, lines }, { t }) => (
  <section class="music-lyrics" hidden={!lines.length} aria-label={t("plugin-music.lyrics")}>
    <h3 class="music-lyrics-title">{t("plugin-music.lyrics")}</h3>
    <div class="music-lyrics-text" id={id}>
      {lines.map((line, at) => (
        <span class={`music-lyrics-${line ? "line" : "break"}${at >= PREVIEW_LINES ? " music-lyrics-extra" : ""}`} aria-hidden={line ? null : "true"}>{line}</span>
      ))}
    </div>
    <Toggle what="lyrics" controls={id} hidden={lines.length <= PREVIEW_LINES} />
    <div class="music-lyrics-source">
      {`${t("plugin-music.lyricsFrom")} `}<a href="https://lrclib.net/" target="_blank" rel="noopener">LRCLIB</a>
    </div>
  </section>
);

/** A song card shows first; its lyrics follow, when there are any. */
export default function LateLyrics({ id }, { state }) {
  return <Lyrics id={id} lines={state.lines || []} />;
}

export async function mount({ track: { title, artist, album, duration } }, { state, api }) {
  try {
    state.lines = (await api("lyrics", { track: title, artist, album: album || null, duration: duration || null })).lines;
  } catch {
    // No lyrics for this one.
  }
}
