/** @jsxImportSource degoog */
const isWebAddress = (href) => /^https?:\/\//i.test(href) && URL.canParse(href);

const Service = ({ name, href, icon, close }) => (
  <a class="tmdb-service-option" href={href} target="_blank" rel="noopener" onClick={() => setTimeout(close)}>
    <span class="tmdb-service-option-icon">
      {icon ? <img src={icon} alt="" width="24" height="24" loading="lazy" /> : name.slice(0, 1).toUpperCase()}
    </span>
    <span class="tmdb-service-option-label">{name}</span>
    <span class="tmdb-service-option-arrow" aria-hidden="true">↗</span>
  </a>
);

/** Where a title can be opened: in Jellyfin, on IMDb and so on. */
export default function ServiceChooser(_props, { state, t }) {
  const { isOpen, close } = state;
  const services = (state.services || []).filter(({ name, href }) => name && isWebAddress(href));
  return (
    <div
      class={`tmdb-service-modal-overlay${isOpen ? " tmdb-service-modal--visible" : ""}`}
      onClick={({ target, currentTarget }) => target === currentTarget && close()}>
      <div class="tmdb-service-modal" role="dialog" aria-modal="true" aria-labelledby="tmdb-service-modal-title">
        <button class="tmdb-service-modal-close" type="button" aria-label={t("plugin-tmdb.close")} onClick={close}>×</button>
        <div class="tmdb-service-modal-heading">
          <h2 id="tmdb-service-modal-title" class="tmdb-service-modal-title">{state.heading || t("plugin-tmdb.openWith")}</h2>
          <p class="tmdb-service-modal-subtitle">{state.title}</p>
        </div>
        <div class="tmdb-service-modal-list">{services.map((service) => <Service key={service.name} {...service} close={close} />)}</div>
      </div>
    </div>
  );
}
