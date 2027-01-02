/** @jsxImportSource degoog */
const SAYS_COPIED_MS = 1600;

// A page opened over plain http has no clipboard of its own.
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const field = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
  field.style.cssText = "position: fixed; opacity: 0";
  document.body.append(field);
  field.select();
  const isCopied = document.execCommand("copy");
  field.remove();
  return isCopied ? Promise.resolve() : Promise.reject(new Error("copy failed"));
}

export default function CopyButton({ number }, { state, t }) {
  const say = (key) => t(`plugin-package-tracking.${key}`);
  const copy = async () => {
    try {
      await copyText(number);
    } catch {
      return;
    }
    clearTimeout(state.timer);
    state.isCopied = true;
    state.timer = setTimeout(() => { state.isCopied = false; }, SAYS_COPIED_MS);
  };
  return (
    <button type="button" class="pkgtrack-copy" data-pkgtrack-done={state.isCopied ? "" : null} aria-label={say("copyLabel")} onClick={copy}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M8 7V4.5A1.5 1.5 0 0 1 9.5 3h10A1.5 1.5 0 0 1 21 4.5v10a1.5 1.5 0 0 1-1.5 1.5H17v2.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H8Zm2 0h5.5A1.5 1.5 0 0 1 17 8.5V14h2V5h-9v2Zm-4 2v9h9V9H6Z" />
      </svg>
      <span>{say(state.isCopied ? "copied" : "copy")}</span>
    </button>
  );
}
