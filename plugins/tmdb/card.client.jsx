/** @jsxImportSource degoog */
import browse from "./browse.client.js";
import ImageView from "./image-view.client.jsx";
import ServiceChooser from "./service-chooser.client.jsx";

/** Gives `open(values, pressed)` for something that covers the page. It is drawn the first time it's needed. */
function overlay({ show, signal }, { part, place, focus }) {
  let shown;
  let opener;
  const close = () => {
    shown.state.isOpen = false;
    document.body.style.overflow = "";
    if (opener.isConnected) opener.focus({ preventScroll: true });
  };
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !shown?.state.isOpen) return;
    event.preventDefault();
    close();
  }, { signal });
  signal.addEventListener("abort", () => shown?.state.isOpen && close());

  return (values, pressed) => {
    opener = pressed;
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
  const openPicture = overlay(ctx, { part: <ImageView />, place: document.documentElement, focus: "button" });
  const openChooser = overlay(ctx, { part: <ServiceChooser />, focus: "a" });
  browse(el.previousElementSibling, {
    ...ctx,
    openImage: (picture) => openPicture({ src: picture.dataset.tmdbModalSrc }, picture),
    openServices(button) {
      const { tmdbServices, tmdbPickerHeading, tmdbPickerTitle } = button.dataset;
      openChooser({ services: JSON.parse(tmdbServices), heading: tmdbPickerHeading, title: tmdbPickerTitle }, button);
    },
  });
}
