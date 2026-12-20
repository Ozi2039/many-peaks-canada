import type { Feature, FeatureCollection, Point } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { RouteActivity, Summit } from '../../types';
import { isUnnamedPeak } from '../../lib/format';
import type { TrailLookup } from '../../lib/trails';
import type { IndexedRoute } from '../../lib/routesIndex';
import type { Theme } from '../../lib/theme';
import { DOT_TIER_MINZOOM, LOW_LABEL_LAYER_ID, peakColors } from '../../map/mapStyle';

export type PeakProps = { id: string; name: string; ele: number; lat: number; lon: number; unnamed: boolean };
export type RoutePointProps = { id: string; activity: string; name: string };

export interface Viewport {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

export const EMPTY_PEAKS: Summit[] = [];
export const MAP_PEAK_LIMIT = 6500;
export const EMPTY_FC: FeatureCollection<Point, PeakProps> = {
  type: 'FeatureCollection',
  features: [],
};
export const EMPTY_TRAILS: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};
export const EMPTY_ROUTES: IndexedRoute[] = [];
export const MAP_ROUTE_ACTIVITIES = ['rock', 'ice', 'mixed', 'ski', 'mountaineering', 'mtb'] as const;

export const DOT_LAYERS = ['summits-dot-low', 'summits-dot-base', 'summits-dot-mid', 'summits-dot-major'];
export const PEAK_MARKER_LAYER_IDS = [
  ...DOT_LAYERS,
  'summit-labels-elite',
  'summit-labels-major',
  'summit-labels-minor',
  LOW_LABEL_LAYER_ID,
  'selected-halo',
  'selected-dot',
  'selected-label',
];

/* Close to a selected summit, show only local neighbours so the tilted view
   keeps its horizon clear. Zoom out again to see the full atlas. */
export const FOCUS_MIN_ZOOM = 10;
export const FOCUS_RADIUS_KM = 8;

export const CANADA_BOUNDS: [[number, number], [number, number]] = [[-141.5, 41.5], [-52, 83.5]];

/** Keep only trail lines that reach the summit when the filter is on. */
export function trailCollection(
  lookup: TrailLookup,
  summitOnly: boolean,
  activity: RouteActivity | 'all' = 'all',
  grade = 'all',
): TrailLookup['geojson'] {
  if (!summitOnly && activity === 'all' && grade === 'all') return lookup.geojson;
  const direct = summitOnly
    ? new Set(lookup.trails.filter((trail) => trail.reachesSummit).map((trail) => trail.id))
    : null;
  const allowed =
    activity === 'all' && grade === 'all'
      ? null
      : new Set(
          lookup.trails
            .filter((trail) => {
              if (activity !== 'all' && trail.activity !== activity) return false;
              if (grade === '__none__') return !trail.grade;
              if (grade !== 'all' && trail.grade !== grade) return false;
              return true;
            })
            .map((trail) => trail.id),
        );
  return {
    ...lookup.geojson,
    features: lookup.geojson.features.filter((feature) => {
      const id = feature.properties?.trailId ?? '';
      if (direct && !direct.has(id)) return false;
      if (allowed && !allowed.has(id)) return false;
      return true;
    }),
  };
}

function toFeature(peak: Summit): Feature<Point, PeakProps> {
  return {
    type: 'Feature',
    properties: { id: peak.id, name: peak.name, ele: peak.ele, lat: peak.lat, lon: peak.lon, unnamed: isUnnamedPeak(peak.name) },
    geometry: { type: 'Point', coordinates: [peak.lon, peak.lat] },
  };
}

export function toCollection(peaks: Summit[]): FeatureCollection<Point, PeakProps> {
  return {
    type: 'FeatureCollection',
    features: peaks.map(toFeature),
  };
}

function toRouteFeature(route: IndexedRoute): Feature<Point, RoutePointProps> {
  return {
    type: 'Feature',
    properties: { id: route.id, activity: route.activity, name: route.name },
    geometry: { type: 'Point', coordinates: [route.lon, route.lat] },
  };
}

const routeCollectionCache = new WeakMap<IndexedRoute[], FeatureCollection<Point, RoutePointProps>>();

export function routeCollectionFor(routes: IndexedRoute[]): FeatureCollection<Point, RoutePointProps> {
  let collection = routeCollectionCache.get(routes);
  if (!collection) {
    collection = {
      type: 'FeatureCollection',
      features: routes.map(toRouteFeature),
    };
    routeCollectionCache.set(routes, collection);
  }
  return collection;
}

/* Reuse the GeoJSON collection for a peak list that did not change. */
const collectionCache = new WeakMap<Summit[], FeatureCollection<Point, PeakProps>>();

export function collectionFor(peaks: Summit[]): FeatureCollection<Point, PeakProps> {
  let collection = collectionCache.get(peaks);
  if (!collection) {
    collection = toCollection(peaks);
    collectionCache.set(peaks, collection);
  }
  return collection;
}

export function boundsOf(peaks: Summit[]): [[number, number], [number, number]] {
  let w = 180;
  let s = 90;
  let e = -180;
  let n = -90;
  for (const p of peaks) {
    if (p.lon < w) w = p.lon;
    if (p.lon > e) e = p.lon;
    if (p.lat < s) s = p.lat;
    if (p.lat > n) n = p.lat;
  }
  if (w === e) {
    w -= 0.02;
    e += 0.02;
  }
  if (s === n) {
    s -= 0.02;
    n += 0.02;
  }
  return [
    [w, s],
    [e, n],
  ];
}

export function elevationColor(ele: number, theme: Theme): string {
  const colors = peakColors(theme);
  if (ele >= 5000) return colors.elite;
  if (ele >= 4000) return colors.high;
  if (ele >= 3000) return colors.mid;
  if (ele >= 2000) return colors.low;
  if (ele >= 1000) return colors.foothill;
  return colors.lowland;
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing from point A to point B, in degrees clockwise from north. */
export function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const phi1 = lat1 * toRad;
  const phi2 = lat2 * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const isSmallScreen = () => typeof window !== 'undefined' && window.innerWidth <= 820;
export const isCoarsePointer = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
export const mobileDetailBottomPad = () => Math.min(window.innerHeight * 0.68 + 18, 660);

/** Filter indexed route points by the activity and grade chosen on the map. */
export function filterMapRoutes(
  routes: IndexedRoute[],
  activity: RouteActivity | 'all',
  grade: string,
): IndexedRoute[] {
  if (activity === 'all' && grade === 'all') return routes;
  return routes.filter((route) => {
    if (activity !== 'all' && route.activity !== activity) return false;
    if (grade === '__none__') return !route.grade;
    if (grade !== 'all' && route.grade !== grade) return false;
    return true;
  });
}

export function viewportFromMap(map: MapLibreMap): Viewport {
  const bounds = map.getBounds();
  return {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
    zoom: map.getZoom(),
  };
}

/* Keep only the summits that can appear in the current view and zoom tier.
   This is the main defence against a large atlas slowing the map down: the
   GeoJSON source holds a few thousand points at most instead of every peak. */
export function selectVisiblePeaks(
  peaks: Summit[],
  mapSelected: Summit | null,
  focusLocal: boolean,
  viewport: Viewport | null,
  isFiltered: boolean,
): Summit[] {
  if (!viewport) return EMPTY_PEAKS;
  let list = peaks;
  if (mapSelected && focusLocal) {
    list = list.filter(
      (p) =>
        p.id !== mapSelected.id &&
        distanceKm(p.lat, p.lon, mapSelected.lat, mapSelected.lon) <= FOCUS_RADIUS_KM,
    );
  }
  const padLon = Math.max(0.4, (viewport.east - viewport.west) * 0.15);
  const padLat = Math.max(0.4, (viewport.north - viewport.south) * 0.15);
  const west = viewport.west - padLon;
  const east = viewport.east + padLon;
  const south = viewport.south - padLat;
  const north = viewport.north + padLat;
  const selectedId = mapSelected?.id;
  const showAll = isFiltered;
  const out: Summit[] = [];
  for (const p of list) {
    if (p.lon < west || p.lon > east || p.lat < south || p.lat > north) continue;
    if (!showAll && p.id !== selectedId) {
      if (p.ele >= 4000) {
        // always visible
      } else if (p.ele >= 3000) {
        if (viewport.zoom < DOT_TIER_MINZOOM['summits-dot-mid']) continue;
      } else if (p.ele >= 2000) {
        if (viewport.zoom < DOT_TIER_MINZOOM['summits-dot-base']) continue;
      } else if (viewport.zoom < DOT_TIER_MINZOOM['summits-dot-low']) {
        continue;
      }
    }
    out.push(p);
  }
  if (out.length > MAP_PEAK_LIMIT) {
    out.sort(
      (a, b) =>
        Number(b.id === selectedId) - Number(a.id === selectedId) ||
        Number(!isUnnamedPeak(a.name)) - Number(!isUnnamedPeak(b.name)) ||
        b.ele - a.ele,
    );
    out.length = MAP_PEAK_LIMIT;
  }
  return out;
}

/** Build the highlighted trail features and their bounds for the selected trail. */
export function buildTrailFocus(lookup: TrailLookup | null, selectedTrailId: string) {
  if (!lookup) return null;
  const features = lookup.geojson.features.filter((feature) => feature.properties?.trailId === selectedTrailId);
  if (!features.length) return null;
  const selectedTrail = lookup.trails.find((trail) => trail.id === selectedTrailId);
  const focusFeatures = [...features];
  // Line-only routes get a dot at their closest point to the summit. Point
  // routes already carry their point feature and use the same dot layers.
  if (selectedTrail && !features.some((feature) => feature.geometry.type === 'Point')) {
    let marker: [number, number] | null = selectedTrail.point ?? selectedTrail.nearest ?? null;
    if (!marker) {
      for (const feature of features) {
        const geom = feature.geometry;
        if (geom.type === 'LineString' && geom.coordinates.length) {
          marker = geom.coordinates[0] as [number, number];
          break;
        }
        if (geom.type === 'MultiLineString' && geom.coordinates.length && geom.coordinates[0].length) {
          marker = geom.coordinates[0][0] as [number, number];
          break;
        }
      }
    }
    if (marker) {
      focusFeatures.push({
        type: 'Feature',
        properties: {
          id: selectedTrail.id,
          trailId: selectedTrail.id,
          name: selectedTrail.name,
          kind: selectedTrail.kind,
          color: selectedTrail.color,
        },
        geometry: { type: 'Point', coordinates: marker },
      });
    }
  }

  let w = 180;
  let s = 90;
  let e = -180;
  let n = -90;
  let point: [number, number] | null = null;
  for (const feature of focusFeatures) {
    const geom = feature.geometry;
    if (geom.type === 'Point') {
      point = geom.coordinates as [number, number];
      continue;
    }
    const lines: Array<Array<[number, number]>> =
      geom.type === 'LineString'
        ? [geom.coordinates as Array<[number, number]>]
        : geom.type === 'MultiLineString'
          ? (geom.coordinates as Array<Array<[number, number]>>)
          : [];
    for (const line of lines) {
      for (const [lon, lat] of line) {
        if (lon < w) w = lon;
        if (lon > e) e = lon;
        if (lat < s) s = lat;
        if (lat > n) n = lat;
      }
    }
  }
  return { focusFeatures, selectedTrail, point, w, s, e, n };
}
