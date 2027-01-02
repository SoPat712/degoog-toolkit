/** @jsxImportSource degoog */
import { UNITS, formatTotal, formatWhole, nameOf, partsOf } from "./duration.client.js";
import { targetFor, writeDate } from "./target.client.js";

const FALLS_MS = 353;

// The server writes in the language the card was asked in, the page in its own.
const languageOf = (props) => globalThis.document?.documentElement.lang || props.lang;

/** A split-flap number: the old top half drops away while the new lower half lands over the old one. */
function Flap({ text, before }) {
  const isFalling = before !== undefined && before !== text;
  const upper = isFalling ? before : text;
  return (
    <span class={`until-card__flap${isFalling ? " until-card__flap--anim" : ""}`}>
      <span class="until-card__flap-sizer" aria-hidden="true">{text}</span>
      <span class="until-card__flap-card until-card__flap-card--upper"><span class="until-card__flap-text">{text}</span></span>
      <span class="until-card__flap-card until-card__flap-card--lower" aria-hidden="true"><span class="until-card__flap-text">{upper}</span></span>
      <span class="until-card__flap-card until-card__flap-card--flip-upper" aria-hidden="true"><span class="until-card__flap-text">{upper}</span></span>
      <span class="until-card__flap-card until-card__flap-card--flip-lower" aria-hidden="true"><span class="until-card__flap-text">{text}</span></span>
    </span>
  );
}

function SmallFlap({ text, before }) {
  const isFalling = before !== undefined && before !== text;
  const upper = isFalling ? before : text;
  return (
    <dd class={isFalling ? "until-card__detail-value--anim" : null} aria-label={text}>
      <span class="until-card__detail-sizer" aria-hidden="true">{text}</span>
      <span class="until-card__detail-half until-card__detail-half--upper" aria-hidden="true"><span class="until-card__detail-text">{text}</span></span>
      <span class="until-card__detail-half until-card__detail-half--lower" aria-hidden="true"><span class="until-card__detail-text">{upper}</span></span>
      <span class="until-card__detail-half until-card__detail-half--flip-upper" aria-hidden="true"><span class="until-card__detail-text">{upper}</span></span>
      <span class="until-card__detail-half until-card__detail-half--flip-lower" aria-hidden="true"><span class="until-card__detail-text">{text}</span></span>
    </dd>
  );
}

/** Every number of the card at `ms` from its moment: the large ones, and the whole time in each unit. */
function numbersAt(ms, { unit, topUnits }, lang) {
  const parts = partsOf(ms, unit, topUnits);
  return {
    parts,
    large: Object.fromEntries(parts.map((part) => [part.unit, formatWhole(part.value, lang)])),
    small: Object.fromEntries(UNITS.map((name) => [name, formatTotal(ms, name, lang)])),
  };
}

export default function Countdown(props, { state, t }) {
  const { ms, isFuture, day, before } = { ...props, ...state };
  const say = (key) => t(`plugin-until.${key}`);
  const lang = languageOf(props);
  const { parts, large, small } = numbersAt(ms, props, lang);

  return (
    <div class={`until-card until-card--${isFuture ? "future" : "past"}`} data-compact-label={say("compactMore")}>
      <div class="until-card__panel">
        <div class="until-card__header">
          <span class="until-card__kicker">{say("countdownBoard")}</span>
          <span class="until-card__status">{say(isFuture ? "approaching" : "arrived")}</span>
        </div>
        <div class="until-card__main">
          <div class="until-card__eyebrow">
            {props.holiday && `${props.holiday} · `}
            <span>{say(isFuture ? "until" : "since")}</span> <span>{day}</span>
          </div>
          <div class="until-card__answer" role="timer">
            {parts.length === 0 && <span class="until-card__now">{say("rightNow")}</span>}
            {parts.map(({ unit, value }, at) => (
              <span key={unit} class={`until-card__part until-card__part--${at}`}>
                <Flap text={large[unit]} before={before?.large[unit]} />
                <span class="until-card__part-unit">{nameOf(unit, value, lang)}</span>
              </span>
            ))}
          </div>
          <div class="until-card__caption">{say(isFuture ? "fromNow" : "ago")}</div>
          {props.note && <div class="until-card__caption until-card__holiday-note">{say(props.note)}</div>}
        </div>
        {/* A theme puts its "more" row in here. Anywhere else it would go every second. */}
        <div key="row" data-compact-row static style="display: contents" />
        <dl class="until-card__details" data-compact-more>
          {UNITS.map((unit) => (
            <div class="until-card__detail">
              <dt>{say(unit)}</dt>
              <SmallFlap text={small[unit]} before={before?.small[unit]} />
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function mount(props, { state }) {
  const lang = languageOf(props);
  const { date, hasMoved } = targetFor(props.target, new Date());
  const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let falling = null;

  const tick = () => {
    const ms = date - Date.now();
    const before = isCalm ? null : numbersAt(state.ms ?? props.ms, props, lang);
    Object.assign(state, { ms: Math.abs(ms), isFuture: ms >= 0, before });
    clearTimeout(falling);
    falling = setTimeout(() => { state.before = null; }, FALLS_MS);
  };
  if (hasMoved) state.day = writeDate(date, props.target.precision, lang);
  tick();
  const timer = setInterval(tick, 1000);
  return () => {
    clearInterval(timer);
    clearTimeout(falling);
  };
}
