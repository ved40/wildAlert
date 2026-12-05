const EARTH_RADIUS_KM = 6371.0088;
const toRad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in km between two [lng, lat] pairs. */
export function haversineKm([lng1, lat1], [lng2, lat2]) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function isValidLatLng(lat, lng) {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

export function toPoint(lat, lng) {
  return { type: 'Point', coordinates: [lng, lat] };
}

/** Round to ~1 km so a public tracking page doesn't pin an exact spot. */
export function approximate([lng, lat]) {
  const r = (n) => Math.round(n * 100) / 100;
  return [r(lng), r(lat)];
}
