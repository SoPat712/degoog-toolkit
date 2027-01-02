/** @jsxImportSource degoog */
/** A cover that fails to load leaves the empty tile, never a broken picture. */
export default function Cover({ isSong, url, alt }, { state }) {
  const name = isSong ? "music-song-cover" : "music-cover";
  if (!url || state.isBroken) return <div class={`${name} ${name}-empty`} aria-hidden="true">{isSong && <span>♪</span>}</div>;
  return <div class={name}><img src={url} alt={alt} loading="lazy" onError={() => { state.isBroken = true; }} /></div>;
}
