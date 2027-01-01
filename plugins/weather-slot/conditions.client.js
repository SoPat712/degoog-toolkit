/** What the top of the card says: the weather now, or the whole of a later day. */
export function conditionsOf({ current, days }, at) {
  const day = days[at];
  if (at === 0) return { ...day, ...current, icon: !current.isDay && current.iconType === "sun" ? "moon" : current.iconType };
  return {
    ...day,
    isDay: true,
    temp: day.hi,
    feels: day.feelsHi,
    humidity: day.hourly.humidity[12],
    wind: day.windMax,
    windDir: day.windDirDom,
    gusts: day.gustsMax,
    uv: day.uvMax,
    uvLevel: "",
    clouds: day.cloudsMid,
    precipNow: day.precipSum,
  };
}
