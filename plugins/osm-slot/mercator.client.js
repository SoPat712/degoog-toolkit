// Web Mercator, the projection of every {z}/{x}/{y} tile server.

export const TILE_SIZE = 256;
const MAX_LAT = 85.05112878;

export function latLonToTile(lat, lon, zoom) {
  const sinLat = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  const scale = 2 ** zoom;
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale,
  };
}

export function tileToLatLon(x, y, zoom) {
  const scale = 2 ** zoom;
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI,
    lon: (x / scale) * 360 - 180,
  };
}

export function boundsOf(points) {
  const lats = points.map(({ lat }) => lat);
  const lons = points.map(({ lon }) => lon);
  return { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lons), east: Math.max(...lons) };
}

export function centerOf(points) {
  const { south, north, west, east } = boundsOf(points);
  return { lat: (south + north) / 2, lon: (west + east) / 2 };
}

/** The closest zoom that shows all points, with some room around the outermost. One point keeps the given zoom. */
export function zoomFor(points, width, height, alone) {
  if (points.length <= 1) return alone;
  const { south, north, west, east } = boundsOf(points);
  const room = TILE_SIZE * 1.25;
  for (let zoom = 18; zoom >= 2; zoom--) {
    const topLeft = latLonToTile(north, west, zoom);
    const bottomRight = latLonToTile(south, east, zoom);
    if ((bottomRight.x - topLeft.x) * room <= width && (bottomRight.y - topLeft.y) * room <= height) return zoom;
  }
  return 2;
}

export function kilometersBetween(from, to) {
  const rad = Math.PI / 180;
  const x = (to.lon - from.lon) * rad * Math.cos(((to.lat + from.lat) / 2) * rad);
  const y = (to.lat - from.lat) * rad;
  return Math.hypot(x, y) * 6371;
}
