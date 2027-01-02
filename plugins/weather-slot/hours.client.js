const PAD = { side: 16, top: 14, bottom: 10 };
const AXIS_HEIGHT = 18;
const LABEL_WIDTH = 44;
const HOURS = 24;

/** What each tab draws: a line with a dashed second one, or bars. Labels are keys of the locale files. */
export const CHARTS = {
  temp: { label: "temp", sub: "hourlyForecast", tab: "temperature", series: "temp", color: "var(--weather-sun)", second: { label: "feelsLike", series: "feels" } },
  precip: { label: "precip", sub: "hourlyPrecipSub", tab: "precipitation", series: "precipProb", color: "var(--weather-rain)", isPercent: true, isBars: true },
  wind: { label: "wind", sub: "hourlyWindSub", tab: "wind", series: "wind", color: "var(--weather-wind)", second: { label: "gusts", series: "gusts" } },
  humidity: { label: "humidity", sub: "hourlyHumSub", tab: "humidity", series: "humidity", color: "var(--weather-humidity)", isPercent: true },
};

function rangeOf(values) {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  if (low === high) return [low - 1, high + 1];
  const span = high - low;
  return [Math.floor(low - Math.max(1, span * 0.06)), Math.ceil(high + Math.max(1, span * 0.08))];
}

/** The whole day at the real size of the chart, so a narrow card shows an undistorted curve. */
export function layoutOf({ series, second, isPercent }, hours, size) {
  const width = size.width;
  const height = Math.max(60, size.height - AXIS_HEIGHT);
  const room = height - PAD.top - PAD.bottom;
  const step = (width - 2 * PAD.side) / (HOURS - 1);
  const values = hours[series];
  const others = second ? hours[second.series] : [];
  const [low, high] = isPercent ? [0, 100] : rangeOf([...values, ...others]);
  const pointsOf = (list) => list.map((value, hour) => ({
    value,
    x: PAD.side + hour * step,
    y: PAD.top + room - ((value - low) / (high - low)) * room,
  }));
  return {
    width,
    height,
    step,
    bottom: PAD.top + room,
    points: pointsOf(values),
    others: pointsOf(others),
    labelEvery: [1, 2, 3, 4, 6].find((hoursApart) => hoursApart * step >= LABEL_WIDTH) || 6,
  };
}

/** A line that leaves and reaches every point level. */
export function pathThrough(points) {
  const at = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  return points.map(({ x, y }, hour) => {
    if (!hour) return `M ${at(x, y)}`;
    const before = points[hour - 1];
    const middle = (before.x + x) / 2;
    return `C ${at(middle, before.y)}, ${at(middle, y)}, ${at(x, y)}`;
  }).join(" ");
}

export const hourAt = ({ step }, x) => Math.max(0, Math.min(HOURS - 1, Math.round((x - PAD.side) / step)));
