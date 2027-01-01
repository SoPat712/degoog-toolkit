import { Chart, Legend, Tooltip } from "./chart.client.jsx";
import { conditionsOf } from "./conditions.client.js";
import { CHARTS, hourAt, layoutOf } from "./hours.client.js";
import { LargeIcon, SmallIcon } from "./icons.client.jsx";
import { Sky, measureSky } from "./sky.client.jsx";

const TABS = Object.keys(CHARTS);

// A narrow card scrolls its tabs and its days sideways. A faded edge marks the side that has more.
function edgesOf(row) {
  const most = row.scrollWidth - row.clientWidth;
  if (most <= 1) return "";
  return `${row.scrollLeft > 1 ? " weather-scroll-more-left" : ""}${row.scrollLeft < most - 1 ? " weather-scroll-more-right" : ""}`;
}

function reveal(button) {
  const row = button.parentElement;
  if (row.scrollWidth <= row.clientWidth) return;
  const left = button.offsetLeft - row.offsetLeft;
  const right = left + button.offsetWidth;
  if (left < row.scrollLeft) row.scrollLeft = left;
  else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
}

function Short({ card, say }) {
  const { current, tempUnit, location, nextHours } = card;
  return (
    <div class="weather-short" data-compact-only hidden>
      <div class="weather-short-now">
        <i data-weather-small-icon><SmallIcon name={conditionsOf(card, 0).icon} size={48} /></i>
        <div class="weather-short-copy">
          <strong>{location.split(", ").slice(0, 2).join(", ")}</strong>
          <span>{`${current.desc} · ${say("feelsLike")} ${current.feels}${tempUnit}`}</span>
        </div>
        <span class="weather-short-temp">{`${current.temp}°`}</span>
      </div>
      <div class="weather-short-hours">
        {nextHours.map(({ time, icon, degrees }) => (
          <div class="weather-short-hour">
            <span>{time}</span>
            <i data-weather-small-icon><SmallIcon name={icon} /></i>
            <strong>{`${degrees}°`}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Where a theme puts its "more" row. Anywhere else, drawing the card again would move the days and lose their scroll. */
const MoreRow = () => <div key="row" data-compact-row static style="display: contents" />;

function Radar({ radar, isBroken, say, onError }) {
  return (
    <>
      <a class="weather-radar" href={radar.href} target="_blank" rel="noopener">
        {radar.moving && !isBroken && (
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcset={radar.still} />
            <img src={radar.moving} width="600" height={radar.height} alt={say("radar")} onError={onError} />
          </picture>
        )}
        <span>{say("openRadar")}</span>
      </a>
      <MoreRow />
    </>
  );
}

const Row = ({ label, children }) => (
  <div class="weather-meta-row">
    <span>{label}</span>
    <strong>{children}</strong>
  </div>
);

const Tile = ({ label, children }) => (
  <div class="weather-now-item">
    <div class="weather-now-label">{label}</div>
    <div class="weather-value">{children}</div>
  </div>
);

export default function Forecast(props, { el, state, t }) {
  const say = (key) => t(`plugin-weather-slot.${key}`);
  const { days, tempUnit, windUnit, pressureUnit, precipUnit } = props;
  const { dayAt = 0, tab = "temp", size, pointed } = state;
  const now = conditionsOf(props, dayAt);
  const { hourly } = days[dayAt];
  const chart = CHARTS[tab];
  const layout = size && hourly.temp.length > 0 && layoutOf(chart, hourly, size);

  const openTab = (name, button) => {
    Object.assign(state, { tab: name, pointed: null, isIntroduced: true });
    reveal(button);
  };
  const switchTab = (event) => {
    const at = TABS.indexOf(tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const name = TABS.at(next % TABS.length);
    const button = event.currentTarget.parentElement.querySelector(`#weather-tab-${name}`);
    openTab(name, button);
    button.focus({ preventScroll: true });
  };
  const openDay = (at, button) => {
    Object.assign(state, { dayAt: at, pointed: null });
    reveal(button);
  };
  const point = (clientX) => {
    const body = el.querySelector(".weather-chart");
    const hour = hourAt(layout, clientX - body.getBoundingClientRect().left);
    if (!layout.points[hour]) return;
    state.pointed = { left: 0, top: 0, ...state.pointed, hour };
    // The box is as large as its words, so its place is known once they are in it.
    queueMicrotask(() => {
      const box = el.querySelector(".weather-chart-tooltip");
      const { x, y } = layout.points[hour];
      const room = body.parentElement.getBoundingClientRect().width;
      state.pointed = {
        hour,
        left: Math.max(4, Math.min(room - box.offsetWidth - 4, x - box.offsetWidth / 2)),
        top: Math.max(4, y - box.offsetHeight - 8),
      };
    });
  };

  return (
    <div class="command-result weather-result" data-weather-is-day={props.current.isDay ? "1" : "0"} data-compact-label={say("compactMore")}>
      <Short card={props} say={say} />

      {!props.radar && <MoreRow />}
      <div class="weather-header" data-compact-more>
        <div class="weather-eyebrow weather-sep-row">
          <span class="weather-sep-item">{`${say("resultsFor")} `}<span class="weather-location">{props.location}</span></span>{" "}
          <span class="weather-sep-item">{props.dateLabel}</span>
        </div>
      </div>

      {props.radar && <Radar radar={props.radar} isBroken={state.isRadarBroken} say={say} onError={() => { state.isRadarBroken = true; }} />}

      <div class="weather-hero" data-compact-more>
        <div class="weather-hero-left">
          <div class="weather-hero-icon"><LargeIcon name={now.icon} isNight={!now.isDay} /></div>
          <div class="weather-temp-wrap">
            <span class="weather-temp">{now.temp}</span>{" "}
            <span class="weather-deg">{tempUnit}</span>
          </div>
          <div class="weather-hero-meta">
            <Row label={say("feelsLike")}>{`${now.feels}${tempUnit}`}</Row>
            <Row label={say("precipitation")}>{`${now.precipProb}%`}</Row>
            <Row label={say("humidity")}>{`${now.humidity}%`}</Row>
            <Row label={say("wind")}>{`${now.wind} ${windUnit} ${now.windDir}`}</Row>
          </div>
        </div>
        <div class="weather-hero-right">
          <div class="weather-hero-date">{now.longName}</div>
          <div class="weather-desc">{now.desc}</div>
          <div class="weather-hero-hilo">
            <span>{`${say("tempHi")} `}<strong>{`${now.hi}°`}</strong></span>{" "}
            <span>·</span>{" "}
            <span>{`${say("tempLo")} `}<strong>{`${now.lo}°`}</strong></span>
          </div>
        </div>
      </div>

      <div class={`weather-tabs${state.tabEdges ?? ""}`} data-compact-more role="tablist" aria-label={say("weather")} onScroll={(event) => { state.tabEdges = edgesOf(event.currentTarget); }}>
        {TABS.map((name) => (
          <button class={`weather-tab${name === tab ? " weather-tab-active" : ""}`} id={`weather-tab-${name}`} type="button" role="tab" aria-selected={String(name === tab)}
            aria-controls="weather-chart-panel" tabindex={name === tab ? 0 : -1} onClick={(event) => openTab(name, event.currentTarget)} onKeydown={switchTab}>
            {say(CHARTS[name].tab)}
          </button>
        ))}
      </div>

      <div class="weather-chart-wrap" data-compact-more id="weather-chart-panel" role="tabpanel" aria-labelledby={`weather-tab-${tab}`}>
        <div class="weather-chart-head">
          <div class="weather-chart-title">{say(chart.label)}</div>
          <div class="weather-chart-sub">{say(state.isIntroduced ? chart.sub : "hourlyForecast")}</div>
        </div>
        <div class="weather-chart" onMouseleave={() => { state.pointed = null; }}>
          {layout && <Chart chart={chart} layout={layout} labels={hourly.labels} onPoint={point} />}
        </div>
        <div class="weather-chart-legend">{hourly.temp.length > 0 && <Legend chart={chart} say={say} />}</div>
        <Tooltip chart={chart} layout={layout} labels={hourly.labels} pointed={pointed} unit={chart.isPercent ? "%" : tempUnit} say={say} />
      </div>

      <div class="weather-week-heading" data-compact-more>
        {`${say("weeklyForecast")} `}
        <span class="weather-week-hint">{say("weeklyHint")}</span>
      </div>
      <div class={`weather-days${state.dayEdges ?? ""}`} data-compact-more onScroll={(event) => { state.dayEdges = edgesOf(event.currentTarget); }}>
        {days.map((day, at) => (
          <button class={`weather-day-card${at === dayAt ? " weather-day-card-active" : ""}`} type="button" onClick={(event) => openDay(at, event.currentTarget)}>
            <span class="weather-day-name">{day.name}</span>
            <span class="weather-day-ico"><SmallIcon name={day.icon} /></span>
            <span class="weather-day-temps">
              <span class="weather-day-hi">{`${day.hi}°`}</span>
              <span class="weather-day-lo">{`${day.lo}°`}</span>
            </span>
          </button>
        ))}
      </div>

      <div class="weather-details-label" data-compact-more>{say("currentConditions")}</div>
      <div class="weather-now-grid" data-compact-more>
        <Tile label={say("windGusts")}>{`${now.gusts} ${windUnit}`}</Tile>
        <Tile label={say("pressure")}>{now.pressure === "—" ? "—" : `${now.pressure} ${pressureUnit}`}</Tile>
        <Tile label={say("uvIndex")}>
          <span>{now.uv}</span>{" "}
          <span class="weather-detail-sub">{now.uvLevel}</span>
        </Tile>
        <Tile label={say("visibility")}>{now.visibility}</Tile>
        <Tile label={say("dewPoint")}>{Number.isFinite(now.dewPoint) ? `${now.dewPoint}${tempUnit}` : "—"}</Tile>
        <Tile label={say("cloudCover")}>{`${now.clouds}%`}</Tile>
        <Tile label={say("precipAmount")}>{`${now.precipNow} ${precipUnit}`}</Tile>
        <Tile label={say("daylight")}>{now.daylight}</Tile>
      </div>

      <div class="weather-astro" data-compact-more>
        <Sky day={days[dayAt]} sun={props.sun} isToday={dayAt === 0} length={state.length} spots={state.spots} say={say} />
      </div>

      <div class="weather-footer" data-compact-more>
        <div class="weather-sep-row">
          <span class="weather-sep-item">{`${say("weatherData")} `}<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></span>{" "}
          <span class="weather-sep-item">{`${say("locationLabel")} `}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></span>
        </div>
      </div>
    </div>
  );
}

export function mount(props, { el, state }) {
  const card = el.querySelector(".weather-result");
  const [tabs, chart, days] = [".weather-tabs", ".weather-chart", ".weather-days"].map((part) => card.querySelector(part));
  const measure = () => {
    const { clientWidth: width, clientHeight: height } = chart;
    if (width && width !== state.size?.width) Object.assign(state, { size: { width, height }, pointed: null });
    Object.assign(state, { tabEdges: edgesOf(tabs), dayEdges: edgesOf(days), ...measureSky(card, { sun: props.sun, moon: props.days[0].moon }) });
  };

  // A picture that failed before the card was ready doesn't say so again.
  const map = card.querySelector(".weather-radar img");
  if (map?.complete && !map.naturalWidth) state.isRadarBroken = true;

  measure();
  const resized = new ResizeObserver(measure);
  resized.observe(card);
  return () => resized.disconnect();
}
