/** @jsxImportSource degoog */
/** A picture over the whole page. */
export default function ImageView(_props, { state: { isOpen, src, close }, t }) {
  return (
    <div
      class={`tmdb-modal-overlay${isOpen ? " tmdb-modal--visible" : ""}`}
      role="dialog" aria-modal="true" aria-label={t("plugin-tmdb.imagePreview")}
      onClick={({ target, currentTarget }) => target === currentTarget && close()}>
      <button class="tmdb-modal-close" type="button" aria-label={t("plugin-tmdb.closeImage")} onClick={close}>×</button>
      <img class="tmdb-modal-img" src={isOpen ? src : ""} alt="" />
    </div>
  );
}
