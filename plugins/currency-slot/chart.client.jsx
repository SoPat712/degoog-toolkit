/** @jsxImportSource degoog */
import { GRID_LINES, HEIGHT, PAD, curveThrough, formatDay, formatPoint, labelledDays, layoutOf } from "./layout.client.js";

const px = (number) => number.toFixed(2);

export function Chart({ chart, width, pointed, gradient, onPoint, onLeave }) {
  const { history, days, from, to } = chart;
  const { low, left, range, room, height, points, bottom } = layoutOf(history, width);
  const names = history.map(({ date }) => formatDay(date, days));
  const line = curveThrough(points);
  const hitWidth = room / points.length;
  const point = pointed && points[pointed.at];

  return (
    <>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet" class="cxs-chart-svg" width="100%" height="100%"
        onMouseover={({ target }) => target.dataset.at && onPoint(Number(target.dataset.at))} onMouseleave={onLeave}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.3" />
            <stop offset="100%" stop-color="var(--primary)" stop-opacity="0" />
          </linearGradient>
        </defs>
        {GRID_LINES.map((at) => {
          const share = at / (GRID_LINES.length - 1);
          const y = bottom - share * height;
          return (
            <>
              <line x1={left} y1={px(y)} x2={width - PAD.right} y2={px(y)} class="cxs-chart-grid-line" />
              <text x={left - 8} y={px(y + 4)} class="cxs-chart-y-label" text-anchor="end">{formatPoint(low + share * range)}</text>
            </>
          );
        })}
        {labelledDays(points, names, room).map((at) => (
          <text x={px(points[at].x)} y={px(HEIGHT - 14)} class="cxs-chart-x-label" text-anchor={at === points.length - 1 ? "end" : "middle"}>{names[at]}</text>
        ))}
        <path d={`${line} L ${px(points.at(-1).x)} ${px(bottom)} L ${px(points[0].x)} ${px(bottom)} Z`} class="cxs-chart-fill" fill={`url(#${gradient})`} />
        <path d={line} class="cxs-chart-line" />
        {point && (
          <g class="cxs-chart-hl">
            <line x1={px(point.x)} y1={PAD.top} x2={px(point.x)} y2={bottom} class="cxs-chart-hl-line" />
            <circle cx={px(point.x)} cy={px(point.y)} r="4" class="cxs-chart-hl-dot" />
          </g>
        )}
        {points.map(({ x }, at) => (
          <rect x={px(x - hitWidth / 2)} y={PAD.top} width={px(hitWidth)} height={height} class="cxs-chart-hit" data-at={at} />
        ))}
      </svg>
      {point && (
        <div class="cxs-chart-tooltip cxs-chart-tooltip--visible" style={`left: ${pointed.left}px; top: 0`}>
          <div class="cxs-tt-date">{names[pointed.at]}</div>
          <div class="cxs-tt-rate">{`1 ${from} = ${formatPoint(history[pointed.at].rate)} ${to}`}</div>
        </div>
      )}
    </>
  );
}

const Stat = ({ name, look = "", children }) => (
  <div class="cxs-stat">
    <span class="cxs-stat-label">{name}</span>
    <span class={`cxs-stat-value${look}`}>{children}</span>
  </div>
);

export function Stats({ history, say }) {
  const rates = history.map(({ rate }) => rate);
  const change = rates.at(-1) - rates[0];
  return (
    <>
      <Stat name={say("low")}>{formatPoint(Math.min(...rates))}</Stat>
      <Stat name={say("high")}>{formatPoint(Math.max(...rates))}</Stat>
      <Stat name={say("average")}>{formatPoint(rates.reduce((sum, rate) => sum + rate, 0) / rates.length)}</Stat>
      <Stat name={say("change")} look={change >= 0 ? " cxs-stat-value--up" : " cxs-stat-value--down"}>
        {`${change >= 0 ? "+" : ""}${((change / rates[0]) * 100).toFixed(2)}%`}
      </Stat>
    </>
  );
}

/** Keeps the room of the numbers that are on their way. */
export const StatsToCome = ({ say }) => GRID_LINES.map(() => (
  <div class="cxs-stat cxs-stat--placeholder">
    <span class="cxs-stat-label">{say("average")}</span>
    <span class="cxs-stat-value">0.000000</span>
  </div>
));
