/** @jsxImportSource degoog */
const PATH = "M 4 52 Q 100 6 196 52";

function Arc({ children }) {
  return (
    <svg class="weather-astro-arc" viewBox="0 0 200 60" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path class="weather-astro-arc-bg" d={PATH} fill="none" stroke-width="2" vector-effect="non-scaling-stroke" />
      {children}
    </svg>
  );
}

const Endpoint = ({ label, time, relative, look = "" }) => (
  <div class={`weather-astro-endpoint${look}`}>
    <span class="weather-astro-ep-label">{label}</span>
    <span class="weather-astro-ep-time">{time}</span>
    <span class="weather-astro-relative">{relative}</span>
  </div>
);

/** The way of the sun or the moon over the sky, drawn up to `percent`, with a dot where it is now. */
function Track({ body, percent, length, spot, children, ...rest }) {
  const drawn = length && `stroke-dasharray:${length};stroke-dashoffset:${length - (length * percent) / 100}`;
  return (
    <div class={`weather-astro-track weather-${body}-track`} {...rest}>
      {children}
      <Arc>
        <path class={`weather-astro-arc-fill weather-${body}-arc-fill`} d={PATH} fill="none" stroke-width="2.5" vector-effect="non-scaling-stroke" style={drawn} />
      </Arc>
      <div class={`weather-${body}-dot`} hidden={!spot} style={spot && `left:${spot.left}px;top:${spot.top}px`} />
    </div>
  );
}

/** Sun and moon of one day. Where they are now, and how long until they rise or set, is only said for today. */
export function Sky({ day, sun, isToday, length, spots, say }) {
  const { moon } = day;
  const sunState = sun.isUp ? "up" : sun.pct >= 100 ? "set" : "pre";
  const hasHighest = isToday && moon.apexStr !== "—";
  return (
    <div class="weather-astro-grid">
      <section class="weather-astro-col weather-astro-col-sun">
        <div class="weather-astro-col-head"><span class="weather-astro-col-name">{say("sun")}</span></div>
        <div class="weather-astro-body">
          <Endpoint label={say("sunrise")} time={day.srStr} relative={isToday ? day.srRelative : ""} />
          <Track body="sun" percent={isToday ? sun.pct : 0} length={length} spot={isToday && sunState !== "pre" && spots?.sun} data-sun-state={isToday ? sunState : null} />
          <Endpoint label={say("sunset")} time={day.ssStr} relative={isToday ? day.ssRelative : ""} look=" weather-astro-endpoint-right" />
        </div>
      </section>

      <section class="weather-astro-col weather-astro-col-moon">
        <div class="weather-astro-col-head">
          <span class="weather-astro-col-name">{say("moon")}</span>
          <span class="weather-astro-phase">
            <span class="weather-astro-phase-name">{moon.phaseLabel}</span>{" "}
            <span class="weather-astro-phase-illum">{moon.illuminationLabel}</span>
          </span>
        </div>
        <div class="weather-astro-body">
          <Endpoint label={say("moonrise")} time={moon.riseStr} relative={isToday ? moon.riseRelative : ""} />
          <Track body="moon" percent={100} length={length} spot={isToday && moon.isUp && spots?.moon}>
            <p class="weather-astro-apex" hidden={!hasHighest}>
              <span class="weather-astro-apex-label">{say("apex")}</span>
              <span class="weather-astro-apex-time">{moon.apexStr}</span>
            </p>
          </Track>
          <Endpoint label={say("moonset")} time={moon.setStr} relative={isToday ? moon.setRelative : ""} look=" weather-astro-endpoint-right" />
        </div>
      </section>
    </div>
  );
}

/** Where `percent` of the way over the sky is inside a track, in pixels. */
function spotAt(track, percent) {
  const path = track.querySelector(".weather-astro-arc-bg");
  const svg = path.ownerSVGElement;
  const [around, drawing, { width, height }] = [track.getBoundingClientRect(), svg.getBoundingClientRect(), svg.viewBox.baseVal];
  if (!around.width || !drawing.width) return null;
  const point = path.getPointAtLength((percent / 100) * path.getTotalLength());
  const scale = Math.min(drawing.width / width, drawing.height / height);
  return {
    left: drawing.left + (drawing.width - width * scale) / 2 + point.x * scale - around.left,
    top: drawing.top + (drawing.height - height * scale) + point.y * scale - around.top,
  };
}

/** The sizes the browser has to measure before a track can be filled. */
export function measureSky(card, { sun, moon }) {
  const [sunTrack, moonTrack] = [".weather-sun-track", ".weather-moon-track"].map((part) => card.querySelector(part));
  return {
    length: sunTrack.querySelector(".weather-astro-arc-bg").getTotalLength(),
    spots: { sun: spotAt(sunTrack, sun.pct), moon: spotAt(moonTrack, moon.nowPct) },
  };
}
