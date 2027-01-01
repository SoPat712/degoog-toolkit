import { date } from "./format.client.js";

const HOUR = 3_600_000;
const HOURS = { "1h": 1, "6h": 6, "24h": 24, "48h": 48, "7d": 168 };

export function barsFor({ window: period, retentionHours, generatedAt, trend }) {
  const count = Math.min(HOURS[period] || 24, retentionHours);
  const end = Math.floor(generatedAt / HOUR) * HOUR, start = end - count * HOUR;
  // Limit long windows to 48 display bars; stored hourly counters remain exact.
  const step = HOUR * Math.max(1, Math.ceil((count + 1) / 48));
  const bars = [];
  for (let at = start; at <= end; at += step) {
    const hours = trend.filter(hour => hour.at >= at && hour.at < at + step);
    const sum = key => hours.reduce((total, hour) => total + hour[key], 0);
    bars.push({ at, range: `${date(at)} – ${date(Math.min(at + step, generatedAt))}`, live: sum("live"), failed: sum("failed") });
  }
  return bars;
}

// Above the chart when there is room, and never past its sides.
export function placeTooltip({ el }) {
  const bar = el.querySelector(".eq-dashboard__bar--active"), tooltip = el.querySelector(".eq-dashboard__tooltip");
  if (!bar || !tooltip) return;
  const area = tooltip.parentElement.getBoundingClientRect(), target = bar.getBoundingClientRect(), size = tooltip.getBoundingClientRect();
  const isAbove = area.top >= size.height + 12;
  tooltip.style.left = `${Math.max(0, Math.min(area.width - size.width, target.left - area.left + target.width / 2 - size.width / 2))}px`;
  tooltip.style.top = `${isAbove ? -size.height - 8 : area.height + 8}px`;
  tooltip.dataset.placement = isAbove ? "above" : "below";
}
