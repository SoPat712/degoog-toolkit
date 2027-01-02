/** @jsxImportSource degoog */
/** "Show more" for the box it is in: all the `what` ("lyrics" or "releases") of a song or an artist. */
export default function Toggle({ what, controls, hidden }, { el, state, t }) {
  const isOpen = Boolean(state.isOpen);
  const flip = () => {
    el.parentElement.toggleAttribute(`data-music-${what}-open`, !isOpen);
    state.isOpen = !isOpen;
  };
  return (
    <button type="button" class={`music-toggle music-${what}-toggle`} hidden={hidden} aria-controls={controls} aria-expanded={String(isOpen)} onClick={flip}>
      {t(isOpen ? "plugin-music.showLess" : "plugin-music.showMore")}
    </button>
  );
}
