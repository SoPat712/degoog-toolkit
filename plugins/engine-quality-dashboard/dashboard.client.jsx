/** @jsxImportSource degoog */
import { Activity } from "./activity.client.jsx";
import { Engines } from "./engines.client.jsx";
import { date, duration, integer, kindOf, percent, percentile, time, typeLabel } from "./format.client.js";
import { clearHistory, load } from "./history.client.js";
import { Select } from "./select.client.jsx";
import { words } from "./words.client.js";

const PERIODS = ["1h", "6h", "24h", "48h", "7d"];
const REFRESH_MS = 10_000;
// The two kinds of advice: engines that can go, and engines that need a look.
const LOOK_AT = ["failing", "empty", "slow"];

const Header = (_props, ctx) => {
  const { state } = ctx, t = words(ctx);
  const { data, asking, isClearing } = state;
  return (
    <header class="eq-dashboard__header">
      <div>
        <span class="eq-dashboard__eyebrow">{t("eyebrow")}</span>
        <h2>{t("title")}</h2>
        <p class="eq-dashboard__subtitle">{t("subtitle")}</p>
      </div>
      <div class="eq-dashboard__actions">
        <button type="button" class="eq-dashboard__button" disabled={Boolean(asking || isClearing)} onClick={() => load(ctx)}>{t("refresh")}</button>
        {data && (
          <>
            <button type="button" class="eq-dashboard__button" disabled={isClearing} onClick={() => load(ctx, { isDownload: true })}>{t("download")}</button>
            <button type="button" class="eq-dashboard__button eq-dashboard__button--danger" disabled={isClearing || !data.storage.ready} onClick={() => clearHistory(ctx)}>
              {t(isClearing ? "clearing" : "clearHistory")}
            </button>
          </>
        )}
      </div>
    </header>
  );
};

const Toolbar = ({ types }, ctx) => {
  const { state } = ctx, t = words(ctx);
  const pick = choice => {
    if (state.isClearing) return;
    Object.assign(state, choice);
    void load(ctx);
  };
  return (
    <div class="eq-dashboard__toolbar">
      <div class="eq-dashboard__periods" role="group" aria-label={t("historyPeriod")}>
        {PERIODS.map(period => (
          <button type="button" aria-pressed={String(period === state.data.window)} onClick={() => pick({ period })}>{period}</button>
        ))}
      </div>
      <div class="eq-dashboard__toolbar-controls">
        <Select
          label={t("searchType")}
          value={state.type}
          options={[["all", t("allTypes")], ...types.map(type => [type, typeLabel(type)])]}
          onPick={type => pick({ type })}
        />
        <label class="eq-dashboard__live">
          <input type="checkbox" checked={state.isLive} onChange={({ target }) => { state.isLive = target.checked; }} />
          <span class="eq-dashboard__switch" aria-hidden="true"></span>
          <span>{t("liveUpdates")}</span>
        </label>
      </div>
    </div>
  );
};

const Metric = ({ label, value, detail }) => (
  <div class="eq-dashboard__metric">
    <span class="eq-dashboard__metric-label">{label}</span>
    <strong class="eq-dashboard__metric-value">{value}</strong>
    <span class="eq-dashboard__metric-detail">{detail}</span>
  </div>
);

const Summary = ({ live, cached, failed, failRate, avgMs, p95, empty, emptyRate }, ctx) => {
  const t = words(ctx);
  return (
    <div class="eq-dashboard__summary">
      <Metric label={t("liveRequests")} value={integer(live)} detail={t("cacheDetail", { count: integer(cached) })} />
      <Metric label={t("failedRequests")} value={integer(failed)} detail={t("failDetail", { rate: percent(failRate) })} />
      <Metric label={t("averageResponse")} value={duration(avgMs)} detail={t("p95Detail", { time: percentile(p95) })} />
      <Metric label={t("emptyReplies")} value={integer(empty)} detail={t("emptyDetail", { rate: percent(emptyRate) })} />
    </div>
  );
};

const Tip = ({ tip }, ctx) => {
  const t = words(ctx);
  const { kind, engine, rate, others, other, ms, reason } = tip;
  const text = t(`advice.${kind}`, {
    rate: percent(Math.round(rate ?? 0)),
    others: kind === "slow" ? duration(others) : percent(Math.round(others ?? 0)),
    other,
    time: duration(ms),
    reason: reason && t(`statuses.${reason}`),
  });
  return (
    <li>
      <strong>{t(LOOK_AT.includes(kind) ? "advice.check" : "advice.turnOff", { engine })}</strong>
      <span class="eq-dashboard__detail">{`${kindOf(tip, ctx.state.origins)} · ${text}`}</span>
    </li>
  );
};

const noTips = ({ searches, needed }, t) => {
  if (!needed) return t("advice.steady");
  return searches < needed ? t("advice.waiting", { needed: integer(needed), count: integer(searches) }) : t("advice.none");
};

const Advice = ({ advice }, ctx) => {
  const t = words(ctx);
  return (
    <section class="eq-dashboard__advice" aria-label={t("advice.title")}>
      <div class="eq-dashboard__section-heading"><h3>{t("advice.title")}</h3></div>
      <ul>{advice.items.length ? advice.items.map(tip => <Tip tip={tip} />) : <li class="eq-dashboard__detail">{noTips(advice, t)}</li>}</ul>
    </section>
  );
};

const Footer = ({ startedAt, savedAt, storage }, ctx) => {
  const t = words(ctx);
  const status = t("historyStatus", { date: date(startedAt), saved: savedAt ? t("saved", { time: time(savedAt) }) : t("notSaved") });
  return (
    <footer class="eq-dashboard__footer">
      <p>{t("metricHelp")}</p>
      <p>{t("aggregateHelp")}</p>
      <p>{storage.pending ? `${status} · ${t("pending")}` : status}</p>
    </footer>
  );
};

const Locked = ({ adminPath }, ctx) => {
  const t = words(ctx);
  return (
    <div class="eq-dashboard__locked">
      <h3>{t("adminRequired")}</h3>
      <p>{t("signIn")}</p>
      <a class="eq-dashboard__button eq-dashboard__button--primary" href={adminPath}>{t("openAdmin")}</a>
    </div>
  );
};

export default ({ adminPath }, ctx) => {
  const { state } = ctx, t = words(ctx);
  const { data, isLocked, notice = { text: t("checking") } } = state;
  const hide = () => { state.bar = null; };

  return (
    <section
      class="eq-dashboard"
      aria-label={t("name")}
      onKeyDown={({ key }) => key === "Escape" && hide()}
      onPointerDown={({ target }) => !target.closest(".eq-dashboard__plot") && hide()}
    >
      <Header />
      <div class={`eq-dashboard__notice${notice.isError ? " eq-dashboard__notice--error" : ""}`} role="status" hidden={!notice.text}>{notice.text}</div>
      {isLocked && <Locked adminPath={adminPath} />}
      {data && (
        <div>
          <Toolbar types={data.types} />
          <Summary {...data.summary} />
          <Advice advice={data.advice} />
          <Activity data={data} />
          <Engines data={data} />
          <Footer {...data} />
        </div>
      )}
    </section>
  );
};

export function mount({ period }, ctx) {
  const { state } = ctx;
  Object.assign(state, { period, type: "all", sorting: "failures", search: "", opened: [], isLive: true });
  void load(ctx);
  const timer = setInterval(() => {
    if (!document.hidden && state.isLive && !state.asking && !state.isClearing) void load(ctx);
  }, REFRESH_MS);
  return () => {
    clearInterval(timer);
    state.asking?.abort();
  };
}
