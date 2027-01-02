/** @jsxImportSource degoog */
const SUN = "var(--weather-sun)";
const MOON = "var(--weather-moon)";
const CLOUD = "var(--text-secondary)";

const Ray = ({ from: [x1, y1], to: [x2, y2], ...look }) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke-linecap="round" {...look} />;

const LARGE_RAYS = [[[28, 5], [28, 11]], [[28, 45], [28, 51]], [[5, 28], [11, 28]], [[45, 28], [51, 28]]];
const LARGE_SLANTED_RAYS = [[[12, 12], [16, 16]], [[40, 40], [44, 44]], [[44, 12], [40, 16]], [[12, 44], [16, 40]]];
const SMALL_RAYS = [
  [[10, 1.5], [10, 3.5]], [[10, 16.5], [10, 18.5]], [[1.5, 10], [3.5, 10]], [[16.5, 10], [18.5, 10]],
  [[4, 4], [5.5, 5.5]], [[14.5, 14.5], [16, 16]], [[16, 4], [14.5, 5.5]], [[5.5, 14.5], [4, 16]],
];

const Floating = ({ width, height, children }) => (
  <div class="weather-ani-float"><div style={`position:relative;width:${width}px;height:${height}px`}>{children}</div></div>
);

// The parts of a cloud share one opacity layer, so their overlaps show no seams.
const Cloud = ({ opacity, base, puffs }) => (
  <div style={`position:absolute;inset:0;opacity:${opacity}`}>
    <div style={`position:absolute;${base};background:${CLOUD}`} />
    {puffs.map(([size, place]) => (
      <div style={`position:absolute;width:${size}px;height:${size}px;background:${CLOUD};border-radius:50%;${place}`} />
    ))}
  </div>
);

const WetCloud = ({ opacity }) => (
  <Cloud opacity={opacity} base="top:4px;left:0;right:0;height:28px;border-radius:14px"
    puffs={[[28, "top:-6px;left:12px"], [22, "top:-2px;left:36px"]]} />
);

const LARGE = {
  sun: () => (
    <div class="weather-ani-sun">
      <svg width="80" height="80" viewBox="0 0 56 56" fill="none">
        <circle cx="28" cy="28" r="11" fill={SUN} opacity=".9" />
        <g style="animation:weather-spin 14s linear infinite;transform-origin:28px 28px">
          {LARGE_RAYS.map(([from, to]) => <Ray from={from} to={to} stroke={SUN} stroke-width="2.5" opacity=".7" />)}
          {LARGE_SLANTED_RAYS.map(([from, to]) => <Ray from={from} to={to} stroke={SUN} stroke-width="2.5" opacity=".55" />)}
        </g>
      </svg>
    </div>
  ),
  moon: () => (
    <div class="weather-ani-sun">
      <svg width="80" height="80" viewBox="0 0 56 56" fill="none">
        <path d="M38 32c-8 0-14-6-14-14 0-2 .4-4 1-5.8C16.5 13.5 10 20.6 10 29c0 9.4 7.6 17 17 17 7 0 13-4.3 15.6-10.4-1.5.3-3 .4-4.6.4z" fill={MOON} opacity=".9" />
        <circle cx="15" cy="14" r="1.4" fill={MOON} opacity=".7" />
        <circle cx="46" cy="18" r="1" fill={MOON} opacity=".6" />
        <circle cx="49" cy="40" r="1.2" fill={MOON} opacity=".5" />
      </svg>
    </div>
  ),
  partly: ({ isNight }) => (
    <Floating width={86} height={72}>
      <div style={`position:absolute;top:4px;left:6px;width:30px;height:30px;border-radius:50%;background:${isNight ? MOON : SUN};opacity:.85`} />
      <Cloud opacity=".55" base="bottom:6px;left:14px;right:2px;height:30px;border-radius:16px" puffs={[[28, "bottom:18px;left:16px"], [22, "bottom:20px;left:38px"]]} />
    </Floating>
  ),
  cloud: () => (
    <Floating width={88} height={60}>
      <Cloud opacity=".55" base="bottom:2px;left:0;right:0;height:30px;border-radius:16px" puffs={[[30, "bottom:14px;left:10px"], [24, "bottom:16px;left:34px"]]} />
    </Floating>
  ),
  fog: () => (
    <Floating width={88} height={70}>
      <Cloud opacity=".5" base="top:4px;left:0;right:0;height:28px;border-radius:14px" puffs={[[26, "top:2px;left:12px"], [22, "top:4px;left:36px"]]} />
      {["left:6px;right:6px;bottom:22px;opacity:.45", "left:14px;right:14px;bottom:12px;opacity:.35", "left:8px;right:20px;bottom:2px;opacity:.3"].map((place) => (
        <div style={`position:absolute;${place};height:3px;border-radius:2px;background:${CLOUD}`} />
      ))}
    </Floating>
  ),
  rain: () => (
    <Floating width={88} height={78}>
      <WetCloud opacity=".55" />
      <div style="position:absolute;bottom:4px;left:6px;right:6px;height:26px">
        {[[8, 11, 0], [22, 14, 0.25], [38, 10, 0.1], [54, 12, 0.45], [70, 11, 0.2]].map(([left, height, delay]) => (
          <div class="weather-drop" style={`left:${left}px;height:${height}px;animation-delay:${delay}s`} />
        ))}
      </div>
    </Floating>
  ),
  snow: () => (
    <Floating width={88} height={78}>
      <WetCloud opacity=".5" />
      <div style="position:absolute;bottom:6px;left:6px;right:6px;height:22px">
        {[[10, 0], [28, 0.4], [46, 0.2], [64, 0.6]].map(([left, delay]) => <div class="weather-flake" style={`left:${left}px;animation-delay:${delay}s`} />)}
      </div>
    </Floating>
  ),
  storm: () => (
    <Floating width={88} height={82}>
      <WetCloud opacity=".6" />
      <div style="position:absolute;bottom:4px;left:50%;transform:translateX(-50%)">
        <svg class="weather-bolt" width="22" height="32" viewBox="0 0 18 26" fill="none">
          <path d="M11 2L3 14h7l-3 10 10-14h-7z" fill={SUN} stroke={SUN} stroke-width="1" stroke-linejoin="round" />
        </svg>
      </div>
    </Floating>
  ),
};

export function LargeIcon({ name, isNight }) {
  const Icon = LARGE[name] ?? LARGE.cloud;
  return <Icon isNight={isNight} />;
}

// Two overlapping ovals: [x, y, width, height, opacity].
const Ovals = ({ of }) => of.map(([cx, cy, rx, ry, opacity]) => <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={CLOUD} opacity={opacity} />);

const SMALL = {
  sun: () => (
    <>
      <circle cx="10" cy="10" r="4.5" fill={SUN} opacity=".9" />
      <g stroke={SUN} stroke-width="1.4" stroke-linecap="round">{SMALL_RAYS.map(([from, to]) => <Ray from={from} to={to} />)}</g>
    </>
  ),
  moon: () => <path d="M14 11.5c-3 0-5.5-2.5-5.5-5.5 0-.8.2-1.5.5-2.2A6.5 6.5 0 1016.2 14c-.7.3-1.5.5-2.2.5z" fill={MOON} opacity=".9" />,
  partly: () => (
    <>
      <circle cx="7" cy="7.5" r="3.6" fill={SUN} opacity=".8" />
      <Ovals of={[[11.5, 12.5, 6, 3.8, 0.6], [7, 11.5, 4.8, 3.2, 0.5]]} />
    </>
  ),
  cloud: () => <Ovals of={[[7, 10.5, 4.8, 3.2, 0.55], [12, 9.5, 5.6, 3.8, 0.7]]} />,
  fog: () => (
    <>
      <Ovals of={[[10, 7.5, 6, 3.2, 0.55]]} />
      {[[3, 17, 12, 0.7], [5, 15, 15, 0.5], [4, 13, 18, 0.4]].map(([left, right, y, opacity]) => (
        <Ray from={[left, y]} to={[right, y]} stroke={CLOUD} stroke-width="1.3" opacity={opacity} />
      ))}
    </>
  ),
  rain: () => (
    <>
      <Ovals of={[[7, 8.5, 4.5, 3, 0.55], [12, 7.5, 5.5, 3.5, 0.7]]} />
      {[7, 11, 15].map((x) => <Ray from={[x, 13]} to={[x - 1.5, 17]} stroke="var(--weather-rain)" stroke-width="1.6" />)}
    </>
  ),
  snow: () => (
    <>
      <Ovals of={[[7, 8.5, 4.5, 3, 0.55], [12, 7.5, 5.5, 3.5, 0.7]]} />
      {[[6.5, 15], [10.5, 17], [14, 15]].map(([cx, cy]) => <circle cx={cx} cy={cy} r="1.3" fill="var(--weather-snow)" />)}
    </>
  ),
  storm: () => (
    <>
      <Ovals of={[[7, 7.5, 4.5, 3, 0.6], [12, 6.5, 5.5, 3.5, 0.75]]} />
      <path d="M11 10.5l-3 5h3l-2 4 5-6h-3z" fill={SUN} />
    </>
  ),
};

export function SmallIcon({ name, size = 20 }) {
  const Shape = SMALL[name];
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none"><Shape /></svg>;
}
