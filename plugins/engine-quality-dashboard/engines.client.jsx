/** @jsxImportSource degoog */
import { date, decimal, duration, integer, kindOf, percent, percentile } from "./format.client.js";
import { Chevron, Select } from "./select.client.jsx";
import { words } from "./words.client.js";

const ORDERS = { failures: "failRate", latency: "avgMs", requests: "live" };
const SORT_NAMES = { failures: "failureRate", latency: "responseTime", requests: "liveRequests", name: "engineName" };

function sorted(rows, sorting) {
  if (sorting === "name") return [...rows].sort((a, b) => a.name.localeCompare(b.name) || a.type.localeCompare(b.type));
  const by = ORDERS[sorting];
  return [...rows].sort((a, b) => (b[by] ?? -1) - (a[by] ?? -1) || b.live - a.live || a.name.localeCompare(b.name));
}

const severityOf = ({ failRate, failed }) => {
  if (failRate >= 25) return "eq-dashboard__failure--high";
  return failed ? "eq-dashboard__failure--some" : "";
};

const Detail = ({ children }) => <span class="eq-dashboard__detail">{children}</span>;

const LatestFailure = ({ failure }, ctx) => {
  if (!failure) return "—";
  const t = words(ctx);
  return (
    <>
      <span class="eq-dashboard__status">{[t(`statuses.${failure.status}`), failure.httpStatus].filter(Boolean).join(" · ")}</span>
      <Detail>{date(failure.at)}</Detail>
    </>
  );
};

const Row = ({ row, id, isOpen }, ctx) => {
  const { state } = ctx, t = words(ctx);
  const kind = kindOf(row, state.origins);
  const severity = severityOf(row);
  const failures = Object.entries(row.statuses).filter(([status]) => status !== "ok").map(([status, count]) => `${t(`statuses.${status}`)}: ${count}`);
  const fold = () => { state.opened = isOpen ? state.opened.filter(other => other !== id) : [...state.opened, id]; };

  return (
    <tr>
      <td data-label={t("engine")}>
        {/* Narrow cards show this summary button instead of the name; it expands the row's other cells. */}
        <button type="button" class="eq-dashboard__toggle" aria-expanded={String(isOpen)} onClick={fold}>
          <span class="eq-dashboard__engine-name">{row.name}</span>{" "}
          {/* Engines with only cache hits have no rate; the empty span keeps the chevron in its column. */}
          {row.failRate == null ? <span></span> : <span class={`eq-dashboard__status ${severity}`}>{t("successRate", { rate: percent(100 - row.failRate) })}</span>}{" "}
          <Chevron size="16" />
          <Detail>{t("compactDetail", { type: kind, requests: integer(row.live), time: duration(row.avgMs) })}</Detail>
        </button>
        <span class="eq-dashboard__engine-name">{row.name}</span>
        <Detail>{`${kind} · ${t("cacheHits", { count: integer(row.cached) })}`}</Detail>
      </td>
      <td data-label={t("liveRequests")}><span>{integer(row.live)}</span></td>
      <td class={severity} data-label={t("failed")} title={failures.join("; ") || t("noFailures")}>
        <span>{integer(row.failed)}</span>
        <Detail>{percent(row.failRate)}</Detail>
      </td>
      <td data-label={t("responseTime")}>
        <span>{duration(row.avgMs)}</span>
        <Detail>{`p95 ${percentile(row.p95)}`}</Detail>
      </td>
      <td data-label={t("results")}>
        <span>{t("averageResults", { count: decimal(row.avgResults) })}</span>
        <Detail>{t("emptyResults", { count: integer(row.empty), rate: percent(row.emptyRate) })}</Detail>
      </td>
      <td data-label={t("latestFailure")}><LatestFailure failure={row.lastFailure} /></td>
    </tr>
  );
};

const Table = ({ rows }, ctx) => {
  const { opened } = ctx.state, t = words(ctx);
  return (
    <div class="eq-dashboard__table-wrap">
      <table class="eq-dashboard__table">
        <caption class="eq-dashboard__sr-only">{t("tableCaption")}</caption>
        <thead>
          <tr>{["engine", "liveRequests", "failed", "responseTime", "results", "latestFailure"].map(key => <th scope="col">{t(key)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const id = `${row.type}:${row.id}`;
            return <Row key={id} id={id} row={row} isOpen={opened.includes(id)} />;
          })}
        </tbody>
      </table>
    </div>
  );
};

export const Engines = ({ data }, ctx) => {
  const { state } = ctx, t = words(ctx);
  const { search, sorting, origins } = state;
  const wanted = search.trim().toLocaleLowerCase();
  const found = data.rows.filter(row => `${row.name} ${row.type} ${kindOf(row, origins)}`.toLocaleLowerCase().includes(wanted));

  return (
    <>
      <div class="eq-dashboard__table-tools">
        <label class="eq-dashboard__search">
          <span class="eq-dashboard__sr-only">{t("findEngine")}</span>
          <input type="search" placeholder={t("findEngine")} value={search} onInput={({ target }) => { state.search = target.value; }} />
        </label>
        <Select
          label={t("sortBy")}
          value={sorting}
          options={Object.entries(SORT_NAMES).map(([value, name]) => [value, t(name)])}
          onPick={value => { state.sorting = value; }}
        />
        <span>{t("engineCount", { count: integer(found.length) })}</span>
      </div>
      {found.length ? <Table rows={sorted(found, sorting)} /> : (
        <div class="eq-dashboard__empty">
          <h3>{t(wanted ? "noMatching" : "noCalls")}</h3>
          <p>{t(wanted ? "filterHelp" : "startHelp")}</p>
        </div>
      )}
    </>
  );
};
