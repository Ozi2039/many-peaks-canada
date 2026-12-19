/**
 * Shared policy for linking a route to a summit.
 *
 * A link is kept only when the nearest summit with a meaningful name is within
 * 2 km of the route point. Unnamed and generic placeholder summits are never
 * used. Routes with no such summit stay unlinked and open without a summit.
 */
export const ROUTE_PEAK_MAX_DISTANCE_KM = 2;

const UNNAMED_PEAK_RE = /^unnamed(?:\s+peak)?(?:\s+\d+)?$/i;
const GENERIC_PEAK_RE = /^(?:sommet|summit|peak|hill)$/i;
const GENERIC_NUMBERED_PEAK_RE = /^(?:peak|sommet|summit|alt\.?|altitude|hill|mont)\s+\d+(?:\.\d+)?$/i;

const GRID_CELL_DEG = 0.02;

export function isMeaningfulPeakName(raw) {
  const name = String(raw ?? '').trim();
  if (!name) return false;
  if (UNNAMED_PEAK_RE.test(name)) return false;
  if (GENERIC_PEAK_RE.test(name)) return false;
  if (GENERIC_NUMBERED_PEAK_RE.test(name)) return false;
  return true;
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0088;
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dp = (lat2 - lat1) * toRad;
  const dl = (lon2 - lon1) * toRad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Index meaningful named summits in a small lat/lon grid for fast lookups.
 * Returns a `nearest(lat, lon, maxKm)` function that yields `{ peak, distanceKm }`
 * for the closest named summit inside `maxKm`, or `null`.
 */
export function buildLinkedPeakIndex(peaks) {
  const grid = new Map();
  let indexed = 0;
  for (const peak of peaks) {
    if (!Number.isFinite(peak?.lat) || !Number.isFinite(peak?.lon)) continue;
    if (!isMeaningfulPeakName(peak.name)) continue;
    const key = `${Math.floor(peak.lat / GRID_CELL_DEG)}:${Math.floor(peak.lon / GRID_CELL_DEG)}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(peak);
    indexed++;
  }

  function nearest(lat, lon, maxKm = ROUTE_PEAK_MAX_DISTANCE_KM) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const latReach = Math.ceil(maxKm / (111.32 * GRID_CELL_DEG)) + 1;
    const lonScale = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    const lonReach = Math.ceil(maxKm / (111.32 * GRID_CELL_DEG * lonScale)) + 1;
    const cellY = Math.floor(lat / GRID_CELL_DEG);
    const cellX = Math.floor(lon / GRID_CELL_DEG);
    let best = null;
    let bestDistance = maxKm;
    for (let dy = -latReach; dy <= latReach; dy++) {
      for (let dx = -lonReach; dx <= lonReach; dx++) {
        const bucket = grid.get(`${cellY + dy}:${cellX + dx}`);
        if (!bucket) continue;
        for (const peak of bucket) {
          const distanceKm = haversineKm(lat, lon, peak.lat, peak.lon);
          if (distanceKm < bestDistance || (best && distanceKm === bestDistance && peak.ele > best.ele)) {
            best = peak;
            bestDistance = distanceKm;
          }
        }
      }
    }
    return best ? { peak: best, distanceKm: bestDistance } : null;
  }

  return { nearest, indexed };
}
