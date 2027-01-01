import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { extension } from "degoog";
import Forecast from "./forecast.client.jsx";
import { findWeather, load } from "./forecast.ts";
import { asksForWeather } from "./searches.ts";
import { configure } from "./settings.ts";

// The settings were always saved under the card's id. Without this degoog would look under the command's.
const folder = basename(fileURLToPath(new URL(".", import.meta.url))).toLowerCase();

const Note = ({ children }) => <p class="command-result">{children}</p>;

async function show(query, ctx) {
  const say = (key, places) => ctx.t(`plugin-weather-slot.${key}`, places);
  const found = await findWeather(query, ctx, say);
  if (!found) return null;
  if (found.isUsage) return <Note>{`${say("usage")} `}<code>!weather</code>{` <${say("cityPlaceholder")}>`}</Note>;
  return found.isUnknown ? <Note>{say("cityNotFound")}</Note> : <Forecast {...found} />;
}

export default extension({
  id: folder.endsWith("-slot") ? folder : `${folder}-slot`,
  name: "Weather",
  description: "Shows weather forecast.",
  isClientExposed: false,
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
      description: "Unit for wind speed. mph = miles/hour, kmh = km/h, ms = m/s, kn = knots.",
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
  init: load,
  configure,
  slot: {
    position: "full-width-above-results",
    supportsNojs: false,
    trigger: asksForWeather,
    execute: show,
  },
  // A search with a bang never reaches the card, so !weather is a command that shows the same one.
  command: {
    trigger: "weather",
    aliases: ["forecast", "météo", "meteo", "wetter", "погода", "метео"],
    description: "Shows weather forecast. Usage: `!weather <city>`",
    // The bang is put back so that an unknown city is answered with "not found". The card names the place itself.
    execute: async (args, ctx) => ({ title: "", html: await show(`!weather ${args || ""}`, ctx) }),
  },
});
