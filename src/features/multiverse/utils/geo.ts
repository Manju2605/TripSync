/**
 * Converts geographic coordinates (degrees) to 3D Cartesian coordinates
 * aligned with Three.js SphereGeometry equirectangular UV mapping.
 */
export function latLngToCartesian(
  lat: number,
  lng: number,
  radius: number
): [number, number, number] {
  const phi = ((lng + 180) * Math.PI) / 180;
  const theta = ((90 - lat) * Math.PI) / 180;

  const x = -radius * Math.cos(phi) * Math.sin(theta);
  const y = radius * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);

  return [x, y, z];
}

/**
 * Computes great-circle distance between two coordinates in kilometers.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Generates elevated 3D points along a spherical arc between two coordinates.
 */
export function buildGreatCircleArc(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  radius: number,
  peakAltitude = 0.28,
  segments = 48
): Array<[number, number, number]> {
  const [x1, y1, z1] = latLngToCartesian(fromLat, fromLng, 1);
  const [x2, y2, z2] = latLngToCartesian(toLat, toLng, 1);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);

  const points: Array<[number, number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let nx: number;
    let ny: number;
    let nz: number;

    if (sinOmega < 1e-4) {
      nx = x1;
      ny = y1;
      nz = z1;
    } else {
      const a = Math.sin((1 - t) * omega) / sinOmega;
      const b = Math.sin(t * omega) / sinOmega;
      nx = a * x1 + b * x2;
      ny = a * y1 + b * y2;
      nz = a * z1 + b * z2;
    }

    const len = Math.hypot(nx, ny, nz) || 1;
    const lift = Math.sin(Math.PI * t) * peakAltitude;
    const r = radius + lift;
    points.push([(nx / len) * r, (ny / len) * r, (nz / len) * r]);
  }

  return points;
}

export function formatCoords(lat: number, lng: number): string {
  const latLabel = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lngLabel = `${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'W'}`;
  return `${latLabel}, ${lngLabel}`;
}
