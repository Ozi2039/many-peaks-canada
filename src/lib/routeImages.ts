import type { NearbyTrail } from '../types';

export interface RouteImageEntry {
  /** Picture URL from Mountain Project. */
  u?: string | null;
  /** Picture credit. */
  c?: string | null;
  /** Mountain Project photo page. */
  s?: string | null;
  /** Mountain Project route page. */
  mp?: string | null;
  /** Mountain Project star rating on a 5-star scale. */
  r?: number | null;
}

interface PackedRouteImages {
  v: number;
  images: Record<string, RouteImageEntry>;
}

let routeImagePromise: Promise<Record<string, RouteImageEntry>> | null = null;

/** Load pictures and ratings for OpenStreetMap routes so summit route cards can use them too. */
export function loadRouteImageIndex(): Promise<Record<string, RouteImageEntry>> {
  if (!routeImagePromise) {
    routeImagePromise = fetch(`${import.meta.env.BASE_URL}data/route-images.json?v=2`)
      .then((response) => {
        if (!response.ok) throw new Error(`Route image data failed to load (${response.status}).`);
        return response.json() as Promise<PackedRouteImages>;
      })
      .then((packed) => packed.images ?? {})
      .catch((error) => {
        routeImagePromise = null;
        throw error;
      });
  }
  return routeImagePromise;
}

/** Local OSM trails keep only the numeric element id, so infer the OSM type. */
function routeIndexKey(trail: NearbyTrail, wayId: string): string {
  if (trail.id.startsWith('point:') || trail.url?.includes(`/node/${wayId}`)) return `osm-node-${wayId}`;
  if (trail.url?.includes(`/way/${wayId}`)) return `osm-way-${wayId}`;
  return trail.hasGeometry || trail.lines?.length ? `osm-way-${wayId}` : `osm-node-${wayId}`;
}

/** Fill a local route card with the matching indexed picture, Mountain Project link and star rating. */
export function enrichTrailWithRouteImage(
  trail: NearbyTrail,
  images: Record<string, RouteImageEntry> | null,
): NearbyTrail {
  if (!images) return trail;
  const trailHasRating = typeof trail.rating === 'number' && trail.rating > 0;
  if (trail.imageUrl && trailHasRating && trail.mountainProjectUrl) return trail;
  for (const wayId of trail.wayIds) {
    const entry = images[routeIndexKey(trail, wayId)];
    if (!entry) continue;
    const imageUrl = trail.imageUrl ?? entry.u ?? null;
    const rating = trailHasRating
      ? trail.rating ?? null
      : typeof entry.r === 'number' && entry.r > 0
        ? entry.r
        : trail.rating ?? null;
    const mpUrl = trail.mountainProjectUrl ?? entry.mp ?? null;
    if (!imageUrl && rating == null && !mpUrl) continue;
    return {
      ...trail,
      imageUrl,
      imageCredit: trail.imageCredit ?? (entry.u ? entry.c ?? 'Mountain Project' : null),
      imageSourceUrl: trail.imageSourceUrl ?? (entry.u ? entry.s ?? null : null),
      mountainProjectUrl: mpUrl,
      rating,
    };
  }
  return trail;
}
