/** @jsxImportSource degoog */
import { pathThrough } from "./hours.client.js";

const LegendItem = ({ label, look = "", style }) => (
  <div class="weather-legend-item"><span class={`weather-legend-line${look}`} style={style} />{label}</div>
);

export const Legend = ({ chart, say }) => (
  <>
    <LegendItem label={say(chart.label)} style={`background:${chart.color}`} />
    {chart.second && <LegendItem label={say(chart.second.label)} look=" weather-legend-dashed" style="border-color:var(--text-secondary)" />}
  </>
);

function Bars({ layout: { points, step, bottom }, color }) {
  const width = Math.max(4, Math.min(18, step * 0.45));
  return points
    .filter(({ y }) => bottom - y > 1)
    .map(({ x, y }) => <rect x={x - width / 2} y={y} width={width} height={bottom - y} fill={color} rx="2" opacity="0.75" />);
}

const Lines = ({ layout: { points, others }, color }) => (
  <>
    {others.length > 0 && (
      <path d={pathThrough(others)} fill="none" stroke="var(--text-secondary)" stroke-width="1.5" stroke-dasharray="3,3" opacity="0.65" />
    )}
    <path d={pathThrough(points)} fill="none" stroke={color} stroke-width="2.5" />
    {points.map(({ x, y }, hour) => hour % 2 === 0 && <circle cx={x} cy={y} r="3" fill={color} stroke="var(--bg-hover)" stroke-width="1" />)}
  </>
);

export function Chart({ chart, layout, labels, onPoint }) {
  const { width, height, points, labelEvery } = layout;
  const follow = (event) => onPoint((event.touches?.[0] ?? event).clientX);
  return (
    <div class="weather-chart-mount">
      <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {chart.isBars ? <Bars layout={layout} color={chart.color} /> : <Lines layout={layout} color={chart.color} />}
        {/* It has a key because a finger keeps pointing at the element it came down on. */}
        <rect key="hit" x="0" y="0" width={width} height={height} fill="transparent" style="cursor:crosshair" onMousemove={follow} onTouchstart={follow} />
      </svg>
      <div class="weather-chart-axis" aria-hidden="true">
        {labels.map((label, hour) => hour % labelEvery === 0 && (
          <span class="weather-chart-axis-tick" style={`left:${(points[hour].x / width) * 100}%`}>{label}</span>
        ))}
      </div>
    </div>
  );
}

/** What the hour under the mouse says. It is hidden, not away, between two hours, so its place can be measured. */
export function Tooltip({ chart, layout, labels, pointed, unit, say }) {
  const valueOf = (list) => `${Math.round(list[pointed.hour].value)}${unit}`;
  return (
    <div class="weather-chart-tooltip" style={pointed && `display:block;left:${pointed.left}px;top:${pointed.top}px`}>
      {pointed && (
        <>
          <div style="font-weight:600;font-size:0.75rem;margin-bottom:2px;color:var(--text-secondary)">{labels[pointed.hour]}</div>
          <div style="font-size:0.8rem;color:var(--text-primary)">{`${say(chart.label)}: `}<strong>{valueOf(layout.points)}</strong></div>
          {chart.second && (
            <div style="font-size:0.8rem;color:var(--text-secondary)">{`${say(chart.second.label)}: `}<strong>{valueOf(layout.others)}</strong></div>
          )}
        </>
      )}
    </div>
  );
}
