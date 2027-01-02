/** @jsxImportSource degoog */
import { writeTime } from "./times.client.js";

/** Enter and Space press what looks like a button. */
export const withKeys = (press) => (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  press();
};

/** Pictures that didn't load are left out, and what is behind them stays. */
export const pictureOf = (address, state) => ({
  isShown: Boolean(address) && !state.broken?.[address],
  onError: () => { state.broken = { ...state.broken, [address]: true }; },
});

/** A team's logo, or its letters until the logo is there. */
export function Mark({ mark: { text, color, logo } }, { state }) {
  const { isShown, onError } = pictureOf(logo, state);
  const onLoad = ({ currentTarget }) => currentTarget.parentElement.classList.add("sports-slot__team-mark--logo-ready");
  return (
    <span key={logo || undefined} class={`sports-slot__team-mark${isShown ? "" : " sports-slot__team-mark--logo-failed"}`} style={color ? `--team-color:${color}` : undefined}>
      {isShown && <img class="sports-slot__team-mark-image" alt="" loading="lazy" decoding="async" width="56" height="56" referrerpolicy="no-referrer" onLoad={onLoad} onError={onError} src={logo} />}
      <span class="sports-slot__team-mark-fallback">{text}</span>
    </span>
  );
}

export const Time = ({ at, style, lang }) => <time class="sports-slot__local-time" datetime={at}>{writeTime(at, style, lang)}</time>;

/** What a live game says. Its clock is counted down in between two answers. */
function Live({ live: { text, clock }, onRefresh }, { state, t }) {
  const counted = clock && { "data-live-prefix": clock.prefix, "data-live-seconds": clock.seconds };
  // Each answer writes the text anew, also when it says the same as the one before.
  const inside = [
    <span key={`text-${state.turn ?? 0}`} class="sports-slot__live-status-text">{text}</span>,
    <span class="sports-slot__live-track" aria-hidden="true"><span class="sports-slot__live-bar" /></span>,
  ];
  if (!onRefresh) return <span class="sports-slot__live-status" {...counted}>{inside}</span>;
  return (
    <span class={`sports-slot__live-control${state.asked ? " sports-slot__live-control--refreshing" : ""}`}>
      <span class="sports-slot__live-refresh-spinner" aria-hidden="true" />
      <span class="sports-slot__live-status sports-slot__live-status--refresh" {...counted} role="button" tabindex="0" aria-label={t("plugin-sports-slot.refresh")}
        aria-busy={String(Boolean(state.asked))} onClick={onRefresh} onKeydown={withKeys(onRefresh)}>{inside}</span>
    </span>
  );
}

/** "Final", a start time, or the clock of a live game. */
export function Status({ status, onRefresh }) {
  if (status.live) return <Live live={status.live} onRefresh={onRefresh} />;
  return status.at ? <Time {...status} /> : <>{status.text}</>;
}
