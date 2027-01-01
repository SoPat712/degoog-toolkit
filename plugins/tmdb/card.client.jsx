import browse from "./browse.client.js";
import ImageView from "./image-view.client.jsx";
import ServiceChooser from "./service-chooser.client.jsx";

/** Gives `open(values)` for something that covers the page. It is drawn the first time it's needed. */
function overlay({ show, signal }, { part, place, focus, onClose }) {
  let shown;
  const close = () => {
    shown.state.isOpen = false;
    document.body.style.overflow = "";
    onClose?.();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !shown?.state.isOpen) return;
    event.preventDefault();
    close();
  }, { signal });
  signal.addEventListener("abort", () => shown?.state.isOpen && close());

  return (values) => {
    shown ||= show(part, place);
    Object.assign(shown.state, values, { close, isOpen: true });
    document.body.style.overflow = "hidden";
    // The state is drawn in the next microtask.
    queueMicrotask(() => shown.el.querySelector(focus)?.focus());
  };
}

/** Draws nothing: it brings the card before it to life. */
export default () => null;

export function mount(_props, { el, ...ctx }) {
  let chooser;
  const openPicture = overlay(ctx, { part: <ImageView />, place: document.documentElement, focus: "button" });
  const openChooser = overlay(ctx, {
    part: <ServiceChooser />, focus: "a",
    onClose: () => chooser.isConnected && chooser.focus(),
  });
  browse(el.previousElementSibling, {
    ...ctx,
    openImage: ({ dataset }) => openPicture({ src: dataset.tmdbModalSrc }),
    openServices(button) {
      const { tmdbServices, tmdbPickerHeading, tmdbPickerTitle } = button.dataset;
      chooser = button;
      openChooser({ services: JSON.parse(tmdbServices), heading: tmdbPickerHeading, title: tmdbPickerTitle });
    },
  });
}
