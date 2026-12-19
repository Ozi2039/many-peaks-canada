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
  /** FQME site page. */
  fq?: string | null;
  /** Escalade Québec topo page or file. */
  eq?: string | null;
}

interface PackedRouteImages {
  v: number;
  images: Record<string, RouteImageEntry>;
}

let routeImagePromise: Promise<Record<string, RouteImageEntry>> | null = null;

/** Load pictures, ratings and source links for OpenStreetMap routes so summit route cards can use them too. */
export function loadRouteImageIndex(): Promise<Record<string, RouteImageEntry>> {
  if (!routeImagePromise) {
    routeImagePromise = fetch(`${import.meta.env.BASE_URL}data/route-images.json?v=3`)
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

/** Fill a local route card with the matching indexed picture, rating and source links. */
export function enrichTrailWithRouteImage(
  trail: NearbyTrail,
  images: Record<string, RouteImageEntry> | null,
): NearbyTrail {
  if (!images) return trail;
  const trailHasRating = typeof trail.rating === 'number' && trail.rating > 0;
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
    const fqmeUrl = trail.fqmeUrl ?? entry.fq ?? null;
    const eqUrl = trail.escaladeQuebecUrl ?? entry.eq ?? null;
    if (!imageUrl && rating == null && !mpUrl && !fqmeUrl && !eqUrl) continue;
    if (
      imageUrl === trail.imageUrl &&
      rating === (trail.rating ?? null) &&
      mpUrl === (trail.mountainProjectUrl ?? null) &&
      fqmeUrl === (trail.fqmeUrl ?? null) &&
      eqUrl === (trail.escaladeQuebecUrl ?? null)
    ) {
      return trail;
    }
    return {
      ...trail,
      imageUrl,
      imageCredit: trail.imageCredit ?? (entry.u ? entry.c ?? 'Mountain Project' : null),
      imageSourceUrl: trail.imageSourceUrl ?? (entry.u ? entry.s ?? null : null),
      mountainProjectUrl: mpUrl,
      rating,
      fqmeUrl,
      escaladeQuebecUrl: eqUrl,
    };
  }
  return trail;
}
