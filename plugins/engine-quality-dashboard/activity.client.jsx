/** @jsxImportSource degoog */
import { barsFor, placeTooltip } from "./bars.client.js";
import { date, integer } from "./format.client.js";
import { words } from "./words.client.js";

const TOOLTIP = "eq-activity-tooltip";

const Tooltip = ({ range, live, failed }, ctx) => {
  const t = words(ctx);
  return (
    <div class="eq-dashboard__tooltip" role="tooltip" id={TOOLTIP}>
      <strong class="eq-dashboard__tooltip-date">{range}</strong>
      <dl class="eq-dashboard__tooltip-counts">
        <dt>{t("liveRequests")}</dt><dd>{integer(live)}</dd>
        <dt>{t("successful")}</dt><dd>{integer(live - failed)}</dd>
        <dt>{t("failed")}</dt><dd>{integer(failed)}</dd>
      </dl>
    </div>
  );
};

export const Activity = ({ data }, ctx) => {
  const { state } = ctx, t = words(ctx);
  const bars = barsFor(data);
  const most = Math.max(1, ...bars.map(({ live }) => live));
  const active = bars.find(({ at }) => at === state.bar);

  const show = ({ target }) => {
    const bar = target.closest(".eq-dashboard__bar");
    if (!bar) return;
    state.bar = Number(bar.dataset.at);
    queueMicrotask(() => placeTooltip(ctx));
  };
  const hide = () => { state.bar = null; };

  return (
    <section class="eq-dashboard__activity" aria-label={t("activity")}>
      <div class="eq-dashboard__section-heading">
        <h3>{t("activity")}</h3>
        <span>
          <i class="eq-dashboard__legend eq-dashboard__legend--ok"></i><span>{t("successful")}</span>{" "}
          <i class="eq-dashboard__legend eq-dashboard__legend--failed"></i><span>{t("failed")}</span>
        </span>
      </div>
      <div
        class="eq-dashboard__plot"
        onPointerLeave={({ currentTarget }) => !currentTarget.contains(document.activeElement) && hide()}
      >
        <div
          class="eq-dashboard__chart"
          onPointerOver={event => event.pointerType !== "touch" && show(event)}
          onFocusIn={show}
          onClick={show}
          onFocusOut={({ currentTarget, relatedTarget }) => !currentTarget.parentElement.contains(relatedTarget) && hide()}
        >
          {bars.map(bar => (
            <button
              type="button"
              class={`eq-dashboard__bar${bar === active ? " eq-dashboard__bar--active" : ""}`}
              key={bar.at}
              data-at={bar.at}
              aria-label={t("activityBar", { date: bar.range, count: integer(bar.live), failed: integer(bar.failed) })}
              aria-describedby={bar === active && TOOLTIP}
            >
              <span class="eq-dashboard__bar-failed" aria-hidden="true" style={`height: ${bar.failed / most * 100}%`}></span>
              <span class="eq-dashboard__bar-ok" aria-hidden="true" style={`height: ${(bar.live - bar.failed) / most * 100}%`}></span>
            </button>
          ))}
        </div>
        {active && <Tooltip {...active} />}
      </div>
      <div class="eq-dashboard__chart-labels"><span>{date(bars[0].at)}</span><span>{t("now")}</span></div>
    </section>
  );
};
