import type { NearbyTrail, RouteActivity } from '../types';
import { ROUTE_COLORS } from '../map/mapStyle';

export interface IndexedRoute {
  id: string;
  name: string;
  activity: RouteActivity;
  kind: string;
  grade: string | null;
  gradeDetails?: string | null;
  lat: number;
  lon: number;
  source?: 'osm' | 'mountainproject' | 'fqme' | 'escaladequebec';
  osmType?: 'node' | 'way' | 'relation';
  osmId?: number;
  peakId: string | null;
  peakName: string | null;
  region: string | null;
  /** Distance to the linked summit in km, or null when no summit is linked. */
  distanceKm: number | null;
  /** Distance to the nearest road in km, or null when no road is within 1 km. */
  roadAccessKm?: number | null;
  description?: string | null;
  surface?: string | null;
  access?: string | null;
  oneway?: boolean;
  style?: string | null;
  pitches?: number | null;
  lengthKm?: number;
  gradeSource?: string | null;
  gradeSourceUrl?: string | null;
  mountainProjectUrl?: string | null;
  rating?: number | null;
  fqmeUrl?: string | null;
  escaladeQuebecUrl?: string | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
  imageSourceUrl?: string | null;
}

interface PackedRoutes {
  v: number;
  routes: IndexedRoute[];
}

let routeIndexPromise: Promise<IndexedRoute[]> | null = null;

/** Load the searchable route index built from OpenStreetMap. */
export function loadRouteIndex(): Promise<IndexedRoute[]> {
  if (!routeIndexPromise) {
    routeIndexPromise = fetch(`${import.meta.env.BASE_URL}data/routes.json?v=20`)
      .then((response) => {
        if (!response.ok) throw new Error(`Route data failed to load (${response.status}).`);
        return response.json() as Promise<PackedRoutes>;
      })
      .then((packed) => packed.routes ?? [])
      .catch((err) => {
        routeIndexPromise = null;
        throw err;
      });
  }
  return routeIndexPromise;
}

/** Convert an indexed route into the route model used by the route card. */
export function indexedRouteToTrail(route: IndexedRoute): NearbyTrail {
  const isMountainProject = route.source === 'mountainproject';
  const source: NearbyTrail['source'] =
    route.source === 'fqme'
      ? 'fqme'
      : route.source === 'escaladequebec'
        ? 'escaladequebec'
        : isMountainProject
          ? 'mountainproject'
          : 'osm';
  return {
    id: route.id,
    name: route.name,
    kind: route.kind,
    color: ROUTE_COLORS[route.activity] ?? '#d4572b',
    activity: route.activity,
    source,
    grade: route.activity === 'mountaineering' && !isMountainProject ? null : route.grade,
    gradeDetails: route.gradeDetails ?? null,
    url: isMountainProject
      ? route.mountainProjectUrl ?? null
      : route.osmType && route.osmId != null
        ? `https://www.openstreetmap.org/${route.osmType}/${route.osmId}`
        : route.fqmeUrl ?? null,
    region: route.region ?? null,
    peakName: route.peakName ?? null,
    hasGeometry: false,
    point: [route.lon, route.lat],
    imageUrl: route.imageUrl ?? null,
    imageCredit: route.imageCredit ?? null,
    imageSourceUrl: route.imageSourceUrl ?? null,
    distanceKm: route.distanceKm ?? 0,
    lengthKm: route.lengthKm ?? 0,
    count: 1,
    unnamed: false,
    wayIds: route.osmId != null ? [String(route.osmId)] : [],
    reachesSummit: route.distanceKm != null && route.distanceKm <= 0.25,
    nearest: [route.lon, route.lat],
    bbox: null,
    surface: route.surface ?? null,
    foot: null,
    bicycle: null,
    horse: null,
    official: null,
    network: null,
    ref: null,
    difficulty: route.activity === 'mountaineering' && !isMountainProject ? route.grade : null,
    roadAccessKm: route.roadAccessKm ?? null,
    description: route.description ?? null,
    access: route.access ?? null,
    oneway: route.oneway ?? false,
    style: route.style ?? null,
    pitches: route.pitches ?? null,
    gradeSource: route.gradeSource ?? null,
    gradeSourceUrl: route.gradeSourceUrl ?? null,
    mountainProjectUrl: route.mountainProjectUrl ?? null,
    rating: route.rating ?? null,
    fqmeUrl: route.fqmeUrl ?? null,
    escaladeQuebecUrl: route.escaladeQuebecUrl ?? null,
  };
}
