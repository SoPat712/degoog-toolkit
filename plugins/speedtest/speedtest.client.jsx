/** @jsxImportSource degoog */
import { inFigures } from "./figures.client.js";
import { createGauge } from "./gauge.client.js";
import { reportText, startReport, withEvent } from "./report.client.js";
import { AUTOMATIC, offeredServers, serverName } from "./servers.client.js";
import { runTest } from "./test-run.client.js";

const TICKS = [[25, 170, 0], [35, 118, 5], [65, 75, 10], [108, 45, 50], [160, 35, 100], [212, 45, 250], [255, 75, 500], [285, 118, 750], [295, 170, 1000]];
// The finished gauge empties, and its number is the download result.
const PHASES = { preflight: "selectingServer", latency: "latency", download: "download", upload: "upload", complete: "download", error: "error" };

const words = ({ t }) => (key, values) => t(`plugin-speedtest.${key}`, values);

function show({ state }, changes) {
  Object.assign(state, changes);
  state.gauge.show(state.currentMbps, { isRunning: state.isRunning, isEmptied: state.phase === "complete" });
}

async function start({ version, ...options }, ctx) {
  const { state } = ctx, t = words(ctx);
  const servers = offeredServers(options), choice = state.server, isAutomatic = choice === AUTOMATIC;
  const requested = isAutomatic ? t("autoServer") : serverName(servers.find(({ id }) => id === choice), t);
  const run = state.run = new AbortController();

  // Pings that answer after the test is over, or was cancelled, don't change anything any more.
  const during = (tell) => (...news) => { if (!run.signal.aborted) tell(...news); };
  const log = during((message) => { state.report = withEvent(state.report, message); });
  const describe = during((details) => { state.report = { ...state.report, ...details }; });
  const note = during((phase, details) => { state.report = { ...state.report, phases: { ...state.report.phases, [phase]: details } }; });

  state.report = startReport({ pluginVersion: version, availableServers: servers.length + 1, requestedServer: requested });
  log(isAutomatic ? "Automatic server selection requested." : `Manual server selected: ${requested}.`);
  show(ctx, {
    phase: "preflight",
    isRunning: true,
    currentMbps: 0,
    uploadMbps: 0,
    downloadMbps: 0,
    latencyMs: null,
    serverLabel: isAutomatic ? t("selectingServer") : requested,
    assessment: "",
    status: isAutomatic ? t("selectingServerProgress") : t("preparingServer", { server: requested }),
  });
  await runTest(choice, options, run.signal, { t, log, describe, note, show: during((changes) => show(ctx, changes)) });
  run.abort();
}

function cancel(ctx) {
  const { state } = ctx, status = words(ctx)("cancelled");
  state.run.abort();
  show(ctx, { phase: "idle", isRunning: false, currentMbps: 0, assessment: "", status });
  state.report = withEvent(state.report, status);
}

const Gauge = ({ phase }, ctx) => {
  const t = words(ctx);
  return (
    <div class="speedtest-card__gauge-shell">
      <svg class="speedtest-card__gauge" viewBox="0 0 320 210" aria-hidden="true" focusable="false">
        <path class="speedtest-card__gauge-track" d="M 55 170 A 105 105 0 0 1 265 170" />
        <path class="speedtest-card__gauge-fill" pathLength="100" d="M 55 170 A 105 105 0 0 1 265 170" />
        <circle class="speedtest-card__gauge-tip" cx="55" cy="170" r="4.5" />
        <g class="speedtest-card__ticks">{TICKS.map(([x, y, mbps]) => <text x={x} y={y}>{mbps}</text>)}</g>
      </svg>
      <div class="speedtest-card__center">
        <div class="speedtest-card__phase">{PHASES[phase] && t(PHASES[phase])}</div>
        <div class="speedtest-card__value" static>0.0</div>
        <div class="speedtest-card__unit">{t("megabitsPerSec")}</div>
      </div>
    </div>
  );
};

// A muted dash marks a result that hasn't been measured yet.
const Result = ({ value, label, children }) => (
  <div class="speedtest-card__stat">
    <div class={`speedtest-card__stat-value${value > 0 ? "" : " speedtest-card__stat-value--empty"}`}>{value > 0 ? children : "–"}</div>
    <div class="speedtest-card__stat-label">{label}</div>
  </div>
);

export default (props, ctx) => {
  const { state } = ctx, t = words(ctx);
  const { phase, isRunning = false, server = AUTOMATIC, serverLabel, downloadMbps, uploadMbps, latencyMs, status, assessment, report } = state;
  const isFinished = phase === "complete" || phase === "error";

  return (
    <div class="speedtest-card" data-compact="answer">
      <div class="speedtest-card__title">{t("name")}</div>
      <Gauge phase={phase} />
      <div class="speedtest-card__stats">
        <Result value={downloadMbps} label={t("mbpsDownload")}>{inFigures(downloadMbps)}</Result>
        <Result value={uploadMbps} label={t("mbpsUpload")}>{inFigures(uploadMbps)}</Result>
        <Result value={latencyMs} label={t("msLatency")}>{Math.round(latencyMs)}</Result>
      </div>

      {/* Before a test the picker already says which server will be used. */}
      <div class="speedtest-card__server-line" hidden={!serverLabel}>
        <span>{t("serverLabel")}</span> <strong>{serverLabel}</strong>
      </div>
      <div class="speedtest-card__status" hidden={!status}>{status}</div>
      <div class="speedtest-card__assessment" hidden={!assessment}>{assessment}</div>

      <div class="speedtest-card__footer">
        <select
          class="speedtest-card__server-select"
          aria-label={t("serverLabel")}
          disabled={isRunning}
          value={server}
          onChange={({ target }) => { state.server = target.value; }}
        >
          <option value={AUTOMATIC}>{t("autoServer")}</option>
          {offeredServers(props).map((each) => <option value={each.id}>{serverName(each, t)}</option>)}
        </select>
        <button
          class={`speedtest-card__action${isFinished ? "" : " speedtest-card__action--start"}`}
          type="button"
          hidden={isRunning}
          onClick={() => start(props, ctx)}
        >
          {t(isFinished ? "runAgain" : "start")}
        </button>
        <button class="speedtest-card__action speedtest-card__action--cancel" type="button" hidden={!isRunning} onClick={() => cancel(ctx)}>
          {t("cancel")}
        </button>
      </div>

      {/* Hidden and not left out: the details below would be drawn anew, and close. */}
      <p class="speedtest-card__notice" hidden={server !== "mlab"}>{t("mlabNotice")}</p>
      <p class="speedtest-card__notice" hidden={server !== AUTOMATIC || !props.isMlabAutomatic}>{t("mlabAutoNotice")}</p>

      <details class="speedtest-card__debug" hidden={!props.isDebug}>
        <summary class="speedtest-card__debug-summary">{t("debugDetails")}</summary>
        <pre class="speedtest-card__debug-output">{props.isDebug && reportText(report, t)}</pre>
      </details>
    </div>
  );
};

export function mount({ startsItself, ...options }, ctx) {
  const { el, state, signal } = ctx;
  state.gauge = createGauge(el);
  state.server = AUTOMATIC;
  signal.addEventListener("abort", () => {
    state.run?.abort();
    state.gauge.stop();
  });
  if (!startsItself) return;

  // A test opens several large downloads, so a card in a background tab waits until the tab is shown.
  const waiting = new AbortController();
  signal.addEventListener("abort", () => waiting.abort());
  const startWhenVisible = () => {
    if (document.visibilityState === "hidden") return;
    waiting.abort();
    if (!state.isRunning) void start(options, ctx);
  };
  document.addEventListener("visibilitychange", startWhenVisible, { signal: waiting.signal });
  startWhenVisible();
}
