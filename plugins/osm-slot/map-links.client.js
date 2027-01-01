/** Where a point is shown on other map sites. */
export const mapLinks = (lat, lon, name) => {
  const point = `${lat},${lon}`;
  const label = String(name || "Location").trim();
  return {
    osm: `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lon)}#map=15/${encodeURIComponent(lat)}/${encodeURIComponent(lon)}`,
    google: `https://www.google.com/maps?q=${encodeURIComponent(point)}`,
    apple: `https://maps.apple.com/?ll=${encodeURIComponent(point)}&q=${encodeURIComponent(label || point)}`,
  };
};
