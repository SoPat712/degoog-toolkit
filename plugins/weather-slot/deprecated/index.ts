import { findWeather, load } from "../forecast.ts";
import { asksForWeather } from "../searches.ts";
import { configure } from "../settings.ts";

const LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];

let template = "";
let localeBanks = {};

const esc = (value) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// degoog puts the words of the page's language in when the card is ready, but it leaves the places in them open.
const wordsFor = (context) => (key, places) => {
  if (!places) return `{{ t:plugin-weather-slot.${key} }}`;
  const bank = localeBanks[String(context?.locale || context?.lang || "en").split("-")[0].toLowerCase()] || localeBanks.en;
  return bank?.[key]?.replace("{time}", places.time);
};

const smallHour = ({ time, icon, degrees }) =>
  `<div class="weather-short-hour"><span>${esc(time)}</span>` +
  `<i data-weather-small-icon="${icon}"></i>` +
  `<strong>${degrees}°</strong></div>`;

function radarHtml({ href, still, moving, height }) {
  const map = moving
    ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${esc(still)}">` +
      `<img src="${esc(moving)}" width="600" height="${height}" alt="{{ t:plugin-weather-slot.radar }}"></picture>`
    : "";
  return (
    `<a class="weather-radar" href="${esc(href)}" target="_blank" rel="noopener">` +
    `${map}<span>{{ t:plugin-weather-slot.openRadar }}</span></a><div data-compact-row></div>`
  );
}

function cardHtml({ nextHours, radar, dateLabel, location, days, ...card }) {
  const payload = { ...card, days: days.map((day) => ({ ...day, moon: { ...day.moon, show: true } })) };
  const { tempUnit, windUnit, pressureUnit, precipUnit, current } = card;
  const [today] = days;
  const { moon } = today;
  const { iconType, isDay } = current;
  const values = {
    radar: radar ? radarHtml(radar) : "",
    location: esc(location),
    short_location: esc(location.split(", ").slice(0, 2).join(", ")),
    short_icon: iconType === "sun" && !isDay ? "moon" : iconType,
    short_hours: nextHours.map(smallHour).join(""),
    date_label: esc(dateLabel),
    now_label: today.longName,
    temp: current.temp,
    temp_unit: tempUnit,
    desc: current.desc,
    feels: `${current.feels}${tempUnit}`,
    hi: today.hi,
    lo: today.lo,
    precip_prob: current.precipProb,
    wind: `${current.wind} ${windUnit} ${current.windDir}`.trim(),
    gusts: `${current.gusts} ${windUnit}`,
    humidity: current.humidity,
    pressure: `${current.pressure} ${pressureUnit}`,
    uv: current.uv,
    uv_level: current.uvLevel,
    clouds: current.clouds,
    dew_point: `${current.dewPoint}${tempUnit}`,
    visibility: esc(current.visibility),
    precip_now: `${current.precipNow} ${precipUnit}`,
    daylight: esc(today.daylight),
    sunrise: esc(today.srStr),
    sunset: esc(today.ssStr),
    sunrise_relative: esc(today.srRelative),
    sunset_relative: esc(today.ssRelative),
    moon_phase: moon.phaseLabel,
    moon_illum: moon.illuminationLabel,
    moonrise: esc(moon.riseStr),
    moonset: esc(moon.setStr),
    moonrise_relative: esc(moon.riseRelative),
    moonset_relative: esc(moon.setRelative),
    moon_apex: esc(moon.apexStr),
    icon_type: iconType,
    is_day: isDay ? "1" : "0",
    payload: esc(JSON.stringify(payload)),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (whole, key) => String(values[key] ?? whole));
}

const slotDef = {
  id: "weather",
  name: "Weather",
  description: "Shows weather forecast.",
  isClientExposed: false,
  position: "full-width-above-results",

  settingsSchema: [
    {
      key: "units",
      label: "Temperature units",
      fieldset: "Units",
      type: "select",
      options: ["fahrenheit", "celsius"],
      description: "Unit for temperature display.",
    },
    {
      key: "windUnit",
      label: "Wind speed units",
      fieldset: "Units",
      type: "select",
      options: ["mph", "kmh", "ms", "kn"],
      description:
        "Unit for wind speed. mph = miles/hour, kmh = km/h, ms = m/s, kn = knots.",
    },
    {
      key: "pressureUnit",
      label: "Pressure units",
      fieldset: "Units",
      type: "select",
      options: ["mmHg", "inHg", "hPa", "kPa"],
      description: "Unit for atmospheric pressure.",
    },
    {
      key: "precipUnit",
      label: "Precipitation units",
      fieldset: "Units",
      type: "select",
      options: ["inch", "mm"],
      description: "Unit for precipitation amounts.",
    },
    {
      key: "timeFormat",
      label: "Time format",
      fieldset: "Display",
      type: "select",
      options: ["auto", "24h", "12h"],
      description: "How to display times. 'auto' follows the browser locale.",
    },
    {
      key: "defaultCity",
      label: "Default city",
      fieldset: "Defaults",
      type: "text",
      default: "",
      description: "Used when no location is specified, including 'weather today'. Enter city, state/region, and optionally country—for example, Albany, NY, USA.",
    },
  ],

  async init(ctx) {
    template = ctx.template;
    await load(ctx);
    if (ctx.readFile) {
      localeBanks = Object.fromEntries(await Promise.all(LANGUAGES.map(async (lang) => {
        try { return [lang, JSON.parse(await ctx.readFile(`locales/${lang}.json`))["plugin-weather-slot"]]; }
        catch { return [lang, {}]; }
      })));
    }
  },

  trigger: asksForWeather,
  configure,

  async execute(args, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    const found = await findWeather(args, context, wordsFor(context));
    if (!found) return { html: "" };
    if (found.isUsage) {
      return {
        title: "{{ t:plugin-weather-slot.weather }}",
        html: "<p class=\"command-result\">{{ t:plugin-weather-slot.usage }} <code>!weather</code> &lt;{{ t:plugin-weather-slot.cityPlaceholder }}&gt;</p>",
      };
    }
    return { html: found.isUnknown ? "<p class=\"command-result\">{{ t:plugin-weather-slot.cityNotFound }}</p>" : cardHtml(found) };
  },
};

// Bangs never reach slots, so `!weather <city>` needs a command; it renders the
// slot's card. The slot keeps the settings schema (and the values users already
// saved) and this command shares its module state. No naturalLanguagePhrases: they
// would add a Natural language toggle, and the slot already matches "weather in tokyo".
const command = {
  name: "Weather",
  description: "Shows weather forecast. Usage: `!weather <city>`",
  isClientExposed: false,
  trigger: "weather",
  aliases: ["forecast", "météo", "meteo", "wetter", "погода", "метео"],

  init: (ctx) => slotDef.init(ctx),

  async execute(args, context) {
    // The bang is put back so an unknown city answers "not found" instead
    // of staying silent like a search that only looked like a place.
    const result = await slotDef.execute(`!weather ${args || ""}`, context);
    return { ...result, title: "" };
  },
};

// The card and its command share one row in Settings, on degoog versions that can do that.
// The id is the one degoog gives the card anyway, so saved settings stay where they are.
const installedAs = decodeURIComponent(new URL("..", import.meta.url).pathname).split("/").filter(Boolean).pop().toLowerCase();

export const plugin = {
  id: installedAs.endsWith("-slot") ? installedAs : `${installedAs}-slot`,
  name: slotDef.name,
  description: slotDef.description,
};

export const slot = slotDef;
export const slotPlugin = slotDef;
export default command;
