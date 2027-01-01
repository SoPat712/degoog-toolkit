const CHOICES = {
  units: ["fahrenheit", "celsius"],
  windUnit: ["mph", "kmh", "ms", "kn"],
  pressureUnit: ["mmHg", "inHg", "hPa", "kPa"],
  precipUnit: ["inch", "mm"],
  timeFormat: ["auto", "24h", "12h"],
};

/** What the owner chose, or the first choice of each list. */
export const settings = {
  units: "fahrenheit",
  windUnit: "mph",
  pressureUnit: "mmHg",
  precipUnit: "inch",
  timeFormat: "auto",
  defaultCity: "",
};

export function configure(saved) {
  for (const [key, allowed] of Object.entries(CHOICES)) {
    settings[key] = allowed.includes(saved?.[key]) ? saved[key] : allowed[0];
  }
  settings.defaultCity = String(saved?.defaultCity || "").trim();
}
