import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Summit } from '../../types';
import { isUnnamedPeak } from '../../lib/format';
import { DOT_LAYERS } from './mapModel';

/* Pick the summit whose dot is closest to a click or pointer position. A padded
   query makes small dots easy to hit, and the nearest dot wins over overlapping
   ones. When two dots are within 3 px, the named and higher one wins. */
export function pickPeakNear(
  map: MapLibreMap,
  byId: Map<string, Summit>,
  x: number,
  y: number,
  radius: number,
): Summit | null {
  const box: [[number, number], [number, number]] = [
    [x - radius, y - radius],
    [x + radius, y + radius],
  ];
  const hits = map.queryRenderedFeatures(box, { layers: DOT_LAYERS });
  let best: Summit | null = null;
  let bestDist = Infinity;
  let bestUnnamed = 2;
  let bestEle = -1;
  for (const hit of hits) {
    const peak = byId.get(String(hit.properties?.id ?? ''));
    if (!peak) continue;
    // The padded query already keeps only dots near the pointer. Rank them by
    // the ground distance; on 3D terrain the drawn dot can sit a few pixels
    // above its ground point, so a hard pixel cut-off would drop valid hits.
    const pt = map.project([peak.lon, peak.lat]);
    const dist = Math.hypot(pt.x - x, pt.y - y);
    const unnamed = isUnnamedPeak(peak.name) ? 1 : 0;
    const closer = dist < bestDist - 3;
    const nearTie = Math.abs(dist - bestDist) <= 3;
    if (!best || closer || (nearTie && (unnamed < bestUnnamed || (unnamed === bestUnnamed && peak.ele > bestEle)))) {
      best = peak;
      bestDist = dist;
      bestUnnamed = unnamed;
      bestEle = peak.ele;
    }
  }
  return best;
}

/* Pick the trail line closest to a click or tap. Trails are thin, so use a
   forgiving pixel radius and rank hits by the nearest projected vertex. */
export function pickTrailNear(map: MapLibreMap, x: number, y: number, radius: number, nearest = true): string | null {
  const box: [[number, number], [number, number]] = [
    [x - radius, y - radius],
    [x + radius, y + radius],
  ];
  const hits = map.queryRenderedFeatures(box, { layers: ['selected-trails-line', 'selected-route-point'] });
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const hit of hits) {
    const trailId = String(hit.properties?.trailId ?? '');
    if (!trailId) continue;
    // Hover only needs to know whether a trail is under the pointer.
    if (!nearest) return trailId;
    const geom = hit.geometry as { type?: string; coordinates?: unknown } | null;
    if (!geom) continue;
    if (geom.type === 'Point') {
      const point = geom.coordinates as [number, number];
      const projected = map.project([point[0], point[1]]);
      const dist = Math.hypot(projected.x - x, projected.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = trailId;
      }
      continue;
    }
    const lines: Array<Array<[number, number]>> =
      geom.type === 'LineString'
        ? [geom.coordinates as Array<[number, number]>]
        : geom.type === 'MultiLineString'
          ? (geom.coordinates as Array<Array<[number, number]>>)
          : [];
    for (const line of lines) {
      for (const point of line) {
        const projected = map.project([point[0], point[1]]);
        const dist = Math.hypot(projected.x - x, projected.y - y);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = trailId;
        }
      }
    }
  }
  return bestId;
}

/* Pick a station run closest to a click or pointer position. */
export function pickStationTrailNear(
  map: MapLibreMap,
  layers: string[],
  x: number,
  y: number,
  radius: number,
  nearest = true,
): string | null {
  const box: [[number, number], [number, number]] = [
    [x - radius, y - radius],
    [x + radius, y + radius],
  ];
  const hits = map.queryRenderedFeatures(box, { layers });
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const hit of hits) {
    const trailId = String(hit.properties?.trailId ?? '');
    if (!trailId) continue;
    if (!nearest) return trailId;
    const geom = hit.geometry as { type?: string; coordinates?: unknown } | null;
    if (!geom) continue;
    if (geom.type === 'Point') {
      const point = geom.coordinates as [number, number];
      const projected = map.project([point[0], point[1]]);
      const dist = Math.hypot(projected.x - x, projected.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = trailId;
      }
      continue;
    }
    const lines: Array<Array<[number, number]>> =
      geom.type === 'LineString'
        ? [geom.coordinates as Array<[number, number]>]
        : geom.type === 'MultiLineString'
          ? (geom.coordinates as Array<Array<[number, number]>>)
          : [];
    for (const line of lines) {
      for (const point of line) {
        const projected = map.project([point[0], point[1]]);
        const dist = Math.hypot(projected.x - x, projected.y - y);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = trailId;
        }
      }
    }
  }
  return bestId;
}

/* Pick the indexed route point closest to a click or pointer position. */
export function pickRouteNear(map: MapLibreMap, x: number, y: number, radius: number): string | null {
  const box: [[number, number], [number, number]] = [
    [x - radius, y - radius],
    [x + radius, y + radius],
  ];
  const hits = map.queryRenderedFeatures(box, { layers: ['all-routes-point'] });
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const hit of hits) {
    const routeId = String(hit.properties?.id ?? '');
    if (!routeId) continue;
    const geom = hit.geometry as { type?: string; coordinates?: [number, number] } | null;
    if (!geom || geom.type !== 'Point' || !geom.coordinates) continue;
    const projected = map.project(geom.coordinates);
    const dist = Math.hypot(projected.x - x, projected.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      bestId = routeId;
    }
  }
  return bestId;
}
