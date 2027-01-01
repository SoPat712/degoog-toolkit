import { moonOfDay, phaseKey } from "./moon.ts";
import { locate, nameOf } from "./places.ts";
import { radarAt, stationFor } from "./radar.ts";
import { ask, loadRequests, recall, remember } from "./requests.ts";
import { isBang, loadPhrases, readSearch } from "./searches.ts";
import { settings } from "./settings.ts";
import { localeOf, readTime, writerOf } from "./times.ts";

const ICONS = Object.fromEntries(Object.entries({
  sun: [0, 1],
  partly: [2],
  cloud: [3],
  fog: [45, 48],
  rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82],
  snow: [71, 73, 75, 77, 85, 86],
  storm: [95, 96, 99],
}).flatMap(([icon, codes]) => codes.map((code) => [code, icon])));
const WIND_LABEL = { kmh: "km/h", mph: "mph", ms: "m/s", kn: "kn" };
const PRECIP_LABEL = { mm: "mm", inch: "in" };
const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const METERS = { ft: 0.3048, km: 1000, mi: 1609.344 };

export async function load(ctx) {
  loadRequests(ctx);
  await loadPhrases(ctx);
}

const numberOr0 = (value) => (Number.isFinite(value) ? value : 0);
const oneDecimal = (value) => (Number.isFinite(value) ? value.toFixed(1) : "—");

// "3.4", and "34" from ten on.
const short = (value) => (Number.isFinite(value) ? value.toFixed(value >= 10 ? 0 : 1) : "0");

function pressureIn(unit, hpa) {
  if (!Number.isFinite(hpa)) return "—";
  if (unit === "kPa") return (hpa / 10).toFixed(1);
  if (unit === "mmHg") return (hpa * 0.750062).toFixed(1);
  if (unit === "inHg") return (hpa * 0.02953).toFixed(2);
  return Math.round(hpa).toString();
}

// Open-Meteo reports visibility in feet whenever precipitation is in inches.
function sightOf(value, unit) {
  if (!Number.isFinite(value)) return "—";
  const meters = value * (METERS[String(unit || (settings.precipUnit === "inch" ? "ft" : "m")).toLowerCase()] ?? 1);
  const [far, name] = settings.units === "fahrenheit" ? [meters / METERS.mi, "mi"] : [meters / METERS.km, "km"];
  return `${far >= 10 ? Math.round(far) : far.toFixed(1)} ${name}`;
}

function uvKey(uv) {
  if (uv < 3) return "uvLow";
  if (uv < 6) return "uvModerate";
  if (uv < 8) return "uvHigh";
  return uv < 11 ? "uvVeryHigh" : "uvExtreme";
}

async function fetchForecast({ lat, lon }, context) {
  const key = ["forecast", lat.toFixed(4), lon.toFixed(4), settings.units, settings.windUnit, settings.precipUnit].join(":");
  const known = await recall(key);
  if (known) return known;

  const currentVars = [
    "temperature_2m",
    "apparent_temperature",
    "weather_code",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
    "relative_humidity_2m",
    "surface_pressure",
    "pressure_msl",
    "uv_index",
    "cloud_cover",
    "precipitation",
    "is_day",
    "dew_point_2m",
  ].join(",");
  const hourlyVars = [
    "temperature_2m",
    "apparent_temperature",
    "precipitation_probability",
    "wind_speed_10m",
    "wind_gusts_10m",
    "cloud_cover",
    "visibility",
    "relative_humidity_2m",
    "weather_code",
    "is_day",
  ].join(",");
  const dailyVars = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "apparent_temperature_max",
    "apparent_temperature_min",
    "sunrise",
    "sunset",
    "uv_index_max",
    "precipitation_sum",
    "precipitation_probability_max",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
    "wind_direction_10m_dominant",
    "daylight_duration",
    "dew_point_2m_mean",
    "pressure_msl_mean",
    "visibility_mean",
  ].join(",");
  const response = await ask(context, `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=${currentVars}&hourly=${hourlyVars}&daily=${dailyVars}` +
    `&temperature_unit=${settings.units}&wind_speed_unit=${settings.windUnit}&precipitation_unit=${settings.precipUnit}` +
    `&timezone=auto&forecast_days=7`);
  if (!response.ok) return null;
  const forecast = await response.json();
  await remember(key, forecast);
  return forecast;
}

/** What the card shows of a forecast, as words and numbers in the owner's units. `say` gives the words of a key. */
function cardOf(forecast, place, { locale, say }) {
  const offsetSeconds = Number.isFinite(forecast.utc_offset_seconds) ? forecast.utc_offset_seconds : 0;
  const now = new Date();
  const write = writerOf({ locale, offsetSeconds, now, say });
  const timeOf = (text) => readTime(text, offsetSeconds);
  const iconOf = (code) => ICONS[code] ?? "cloud";
  const directionOf = (degrees) => (Number.isFinite(degrees) ? say(`dir_${DIRECTIONS[Math.round(degrees / 45) % 8]}`) : "");
  const { current = {}, hourly = {}, daily = {} } = forecast;
  const hours = (hourly.time || []).map(timeOf);

  const moonOf = (day, at) => {
    const moon = moonOfDay({
      dayStart: timeOf(daily.time[at]),
      place,
      now: at === 0 ? now : null,
      sunrise: day.sunrise,
      sunset: day.sunset,
      nextSunrise: timeOf(daily.sunrise?.[at + 1]),
    });
    return {
      phaseLabel: say(phaseKey(moon.phase)),
      illuminationLabel: `${Math.round(moon.fraction * 100)}% ${say("illuminated")}`,
      riseStr: write.clock(moon.rise),
      riseRelative: write.fromNow(moon.rise),
      setStr: write.clock(moon.set),
      setRelative: write.fromNow(moon.set),
      apexStr: write.clock(moon.highest),
      nowPct: moon.percent,
      isUp: moon.isUp,
    };
  };

  const days = (daily.time || []).map((date, at) => {
    const noon = timeOf(`${date}T12:00:00`);
    const weekday = write.weekday(noon);
    const hi = Math.round(daily.temperature_2m_max[at]);
    const lo = Math.round(daily.temperature_2m_min[at]);
    const sunrise = timeOf(daily.sunrise?.[at]);
    const sunset = timeOf(daily.sunset?.[at]);
    const dewPoint = daily.dew_point_2m_mean?.[at];

    const start = at * 24;
    const hourly24 = { labels: [], temp: [], feels: [], precipProb: [], wind: [], gusts: [], humidity: [] };
    for (let hour = start; hour < start + 24; hour++) {
      if (!hours[hour]) continue;
      hourly24.labels.push(write.clock(hours[hour], { isHour: true }));
      hourly24.temp.push(numberOr0(hourly.temperature_2m?.[hour]));
      hourly24.feels.push(numberOr0(hourly.apparent_temperature?.[hour]));
      hourly24.precipProb.push(numberOr0(hourly.precipitation_probability?.[hour]));
      hourly24.wind.push(numberOr0(hourly.wind_speed_10m?.[hour]));
      hourly24.gusts.push(numberOr0(hourly.wind_gusts_10m?.[hour]));
      hourly24.humidity.push(numberOr0(hourly.relative_humidity_2m?.[hour]));
    }

    return {
      name: say(at === 0 ? "today" : `weekday_short_${weekday}`),
      longName: say(at === 0 ? "today" : `weekday_long_${weekday}`),
      hi,
      lo,
      feelsHi: Math.round(daily.apparent_temperature_max?.[at] ?? hi),
      icon: iconOf(daily.weather_code[at]),
      desc: say(`wmo_${daily.weather_code[at]}`),
      precipProb: Math.round(daily.precipitation_probability_max?.[at] ?? 0),
      precipSum: short(daily.precipitation_sum?.[at] ?? 0),
      windMax: short(daily.wind_speed_10m_max?.[at] ?? 0),
      gustsMax: short(daily.wind_gusts_10m_max?.[at] ?? 0),
      windDirDom: directionOf(daily.wind_direction_10m_dominant?.[at]),
      cloudsMid: numberOr0(hourly.cloud_cover?.[start + 12]),
      dewPoint: Number.isFinite(dewPoint) ? Math.round(dewPoint) : null,
      pressure: pressureIn(settings.pressureUnit, daily.pressure_msl_mean?.[at]),
      visibility: sightOf(daily.visibility_mean?.[at], forecast.daily_units?.visibility_mean),
      uvMax: oneDecimal(daily.uv_index_max?.[at]),
      daylight: write.duration(daily.daylight_duration?.[at]),
      srStr: write.clock(sunrise),
      ssStr: write.clock(sunset),
      srRelative: write.fromNow(sunrise),
      ssRelative: write.fromNow(sunset),
      moon: moonOf({ sunrise, sunset }, at),
      hourly: hourly24,
    };
  });

  const nearest = hours.reduce((best, time, at) => (Math.abs(time - now) < Math.abs(hours[best] - now) ? at : best), 0);
  const iconType = iconOf(current.weather_code);
  const isDay = current.is_day === 1 || current.is_day === true;
  const uv = current.uv_index;
  const sunrise = timeOf(daily.sunrise?.[0]);
  const sunset = timeOf(daily.sunset?.[0]);
  const ofDaylight = sunrise && sunset ? Math.round(((now - sunrise) / (sunset - sunrise)) * 100) : 0;

  // The short version's next hours: now, then one every two hours.
  const nextHours = [];
  for (let hour = nearest; nextHours.length < 6 && hours[hour]; hour += 2) {
    const degrees = Number(hourly.temperature_2m?.[hour]);
    if (!Number.isFinite(degrees)) break;
    const icon = ICONS[hourly.weather_code?.[hour]] ?? iconType;
    const isNight = (hourly.is_day?.[hour] ?? Number(isDay)) === 0;
    nextHours.push({ time: write.clock(hours[hour], { isHour: true }), icon: isNight && icon === "sun" ? "moon" : icon, degrees: Math.round(degrees) });
  }

  return {
    dateLabel: write.day(now),
    tempUnit: settings.units === "fahrenheit" ? "°F" : "°C",
    windUnit: WIND_LABEL[settings.windUnit],
    pressureUnit: settings.pressureUnit,
    precipUnit: PRECIP_LABEL[settings.precipUnit],
    current: {
      temp: Math.round(current.temperature_2m),
      feels: Math.round(current.apparent_temperature),
      desc: say(`wmo_${current.weather_code}`),
      iconType,
      isDay,
      humidity: Math.round(current.relative_humidity_2m),
      wind: short(current.wind_speed_10m),
      gusts: short(current.wind_gusts_10m),
      windDir: directionOf(current.wind_direction_10m),
      pressure: pressureIn(settings.pressureUnit, Number.isFinite(current.pressure_msl) ? current.pressure_msl : current.surface_pressure),
      uv: oneDecimal(uv),
      uvLevel: Number.isFinite(uv) ? say(uvKey(uv)) : "—",
      clouds: Math.round(current.cloud_cover),
      dewPoint: Math.round(current.dew_point_2m),
      precipNow: short(current.precipitation),
      visibility: sightOf(hourly.visibility?.[nearest], forecast.hourly_units?.visibility),
      precipProb: Math.round(daily.precipitation_probability_max?.[0] ?? 0),
    },
    sun: { pct: Math.max(0, Math.min(100, ofDaylight)), isUp: Boolean(sunrise && sunset && now >= sunrise && now <= sunset) },
    days,
    nextHours,
  };
}

/**
 * The weather a search asks for: `{ isUsage }` without a place, `{ isUnknown }` for a place nobody knows, or a card.
 * Null when there is nothing to say. `say(key, places)` gives the words of a key in the language of the page.
 */
export async function findWeather(query, context, say) {
  const locale = localeOf(context);
  const read = readSearch(query, locale);
  if (!read.names.length) return { isUsage: true };
  try {
    const location = await locate(read, context, locale);
    // Only an explicit !weather asks for feedback; a search that merely
    // looked like a place ("under the weather") stays quiet.
    if (!location) return isBang(query) ? { isUnknown: true } : null;
    const place = { lat: parseFloat(location.lat), lon: parseFloat(location.lon) };
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon)) return null;

    const station = read.wantsRadar && stationFor(location, place, context);
    const forecast = await fetchForecast(place, context);
    if (!forecast?.daily?.time?.length) return null;
    return {
      ...cardOf(forecast, place, { locale, say }),
      location: nameOf(location, read.names[0]),
      radar: read.wantsRadar ? radarAt(await station, location, place, context) : null,
    };
  } catch {
    return null;
  }
}
