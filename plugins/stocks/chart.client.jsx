/** @jsxImportSource degoog */
import { PAD, labelledPoints, layoutOf, movesOf, pointAt } from "./layout.client.js";
import { formatAxisTime, formatPercent, formatPointTime, formatPrice } from "./prices.client.js";

const px = (number) => number.toFixed(2);

export function Chart({ chart, size, pointed, gradient, label, onPoint, onLeave }) {
  const layout = layoutOf(chart, size);
  const { width, height, room, bottom, lines, points } = layout;
  const line = points.map(({ x, y }, at) => `${at ? "L" : "M"} ${px(x)} ${px(y)}`).join(" ");
  const last = points.at(-1);
  const point = pointed && points[pointed.at];
  const follow = (event) => {
    const { clientX } = event.touches?.[0] ?? event;
    onPoint(pointAt(layout, event.currentTarget.ownerSVGElement, clientX));
  };

  return (
    <>
      <svg class="stocks-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" aria-label={label}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--stocks-line)" stop-opacity="0.3" />
            <stop offset="100%" stop-color="var(--stocks-line)" stop-opacity="0" />
          </linearGradient>
        </defs>
        {lines.map(({ price, y }) => (
          <>
            <line x1={PAD.left} y1={px(y)} x2={width - PAD.right} y2={px(y)} class="stocks-chart-grid-line" />
            <text x={px(PAD.left - 8)} y={px(y + 4)} class="stocks-chart-y-label" text-anchor="end">{formatPrice(price, chart.priceHint)}</text>
          </>
        ))}
        {size && labelledPoints(layout).map((at) => (
          <text x={px(points[at].x)} y={px(height - 4)} class="stocks-chart-x-label" text-anchor={points[at] === last ? "end" : "middle"}>
            {formatAxisTime(points[at].time, chart.period)}
          </text>
        ))}
        <path d={`${line} L ${px(last.x)} ${px(bottom)} L ${px(points[0].x)} ${px(bottom)} Z`} class="stocks-sparkline-area" fill={`url(#${gradient})`} />
        <path d={line} class="stocks-sparkline-line" />
        <circle key={`last-${chart.turn}`} cx={px(last.x)} cy={px(last.y)} r="3" class={`stocks-sparkline-dot${chart.turn ? " stocks-sparkline-dot--pulse" : ""}`} />
        {point && (
          <g class="stocks-chart-hl">
            <line x1={px(point.x)} y1={PAD.top} x2={px(point.x)} y2={bottom} class="stocks-chart-hl-line" />
            <circle cx={px(point.x)} cy={px(point.y)} r="4" class="stocks-chart-hl-dot" />
          </g>
        )}
        {/* It has a key because a finger keeps pointing at the element it came down on. */}
        <rect key="hit" x={PAD.left} y={PAD.top} width={room.width} height={room.height} class="stocks-chart-hit"
          onMouseenter={follow} onMousemove={follow} onTouchstart={follow} onTouchmove={follow} onTouchend={onLeave} onTouchcancel={onLeave} />
      </svg>
      {point && (
        <div class="stocks-chart-tooltip stocks-chart-tooltip--visible" style={`left: ${pointed.left}px; top: 0`}>
          <div class="stocks-tt-date">{formatPointTime(point.time, chart.period)}</div>
          <div class="stocks-tt-price">{formatPrice(point.price, chart.priceHint)}</div>
        </div>
      )}
    </>
  );
}

const Stat = ({ name, look = "", children }) => (
  <div class="stocks-chart-stat">
    <span class="stocks-chart-stat-label">{name}</span>
    <span class={`stocks-chart-stat-value${look}`}>{children}</span>
  </div>
);

export function Stats({ chart, say }) {
  const { low, high, last, change, percent } = movesOf(chart);
  return (
    <>
      <Stat name={say("low")}>{formatPrice(low, chart.priceHint)}</Stat>
      <Stat name={say("high")}>{formatPrice(high, chart.priceHint)}</Stat>
      <Stat name={say("last")}>{formatPrice(last, chart.priceHint)}</Stat>
      <Stat name={say("change")} look={change >= 0 ? " stocks-chart-stat-value--up" : " stocks-chart-stat-value--down"}>
        {`${change >= 0 ? "+" : ""}${formatPercent(percent)}`}
      </Stat>
    </>
  );
}
