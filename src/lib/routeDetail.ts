import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon } from 'geojson';
import type { IndexedRoute } from './routesIndex';
import { haversineKm } from './format';
import { ROUTE_COLORS } from '../map/mapStyle';

const OVERPASS_URL = 'https://overpass.openstreetmap.fr/api/interpreter';
const OVERPASS_TIMEOUT_MS = 14000;
const SKI_AREA_RADIUS_M = 3500;
const DESCENT_RADIUS_M = 2200;
const MAX_DESCENTS = 12;
const BOWL_RADIUS_KM = 0.38;

export interface DescentSection {
  id: string;
  name: string;
  grade: string | null;
  lengthKm: number;
  lines: Array<Array<[number, number]>>;
}

export interface RouteDetail {
  /** Route lines as [lon, lat] pairs. */
  lines: Array<Array<[number, number]>>;
  lengthKm: number;
  tags: Record<string, string>;
  /** True when the route itself is tagged as a one-way descent. */
  oneWayDescent: boolean;
  areaName: string | null;
  areaKind: 'ski-area' | 'bowl' | null;
  /** Outer rings as [lon, lat] pairs. */
  areaRings: Array<Array<[number, number]>>;
  descentSections: DescentSection[];
}

export type FocusRouteKind = 'route' | 'descent' | 'area' | 'point';
export interface FocusRouteProps {
  kind: FocusRouteKind;
  color: string;
  name?: string;
  grade?: string;
}

const detailCache = new Map<string, Promise<RouteDetail>>();
const MAX_CACHE = 40;

interface OverpassPoint {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type: string;
  ref?: number;
  role?: string;
  geometry?: OverpassPoint[];
}

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: OverpassPoint[];
  members?: OverpassMember[];
  lat?: number;
  lon?: number;
}

interface OverpassDetailResponse {
  elements?: OverpassElement[];
}

type LonLat = [number, number];

function geometryLine(geometry: OverpassPoint[] | undefined): LonLat[] | null {
  if (!geometry || geometry.length < 2) return null;
  const line: LonLat[] = [];
  for (const point of geometry) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
    line.push([point.lon, point.lat]);
  }
  return line.length >= 2 ? line : null;
}

function linesFromElement(element: OverpassElement): LonLat[][] {
  if (element.type === 'way') {
    const line = geometryLine(element.geometry);
    return line ? [line] : [];
  }
  if (element.type === 'relation') {
    const lines: LonLat[][] = [];
    for (const member of element.members ?? []) {
      if (member.type !== 'way' || member.role === 'inner') continue;
      const line = geometryLine(member.geometry);
      if (line) lines.push(line);
    }
    return lines;
  }
  return [];
}

function linesLengthKm(lines: LonLat[][]): number {
  let total = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      total += haversineKm(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
    }
  }
  return total;
}

function pointDistanceKm(line: LonLat[], lat: number, lon: number): number {
  let best = Infinity;
  for (const [x, y] of line) {
    const d = haversineKm(lat, lon, y, x);
    if (d < best) best = d;
  }
  return best;
}

function ringContains(ring: LonLat[], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-18) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function closeRing(points: LonLat[]): LonLat[] | null {
  if (points.length < 3) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-7 || Math.abs(first[1] - last[1]) > 1e-7) return null;
  return points;
}

/** Join fragmented outer ways from a boundary relation into closed rings. */
function assembleRings(segments: LonLat[][]): LonLat[][] {
  const pending = segments.filter((line) => line.length >= 2).map((line) => [...line]);
  const rings: LonLat[][] = [];
  const same = (a: LonLat, b: LonLat) =>
    Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

  while (pending.length) {
    let chain = pending.pop()!;
    let extended = true;
    while (extended) {
      extended = false;
      if (chain.length >= 4 && same(chain[0], chain[chain.length - 1])) break;
      for (let i = 0; i < pending.length; i++) {
        const part = pending[i];
        const tail = chain[chain.length - 1];
        if (same(tail, part[0])) {
          chain = [...chain, ...part.slice(1)];
        } else if (same(tail, part[part.length - 1])) {
          chain = [...chain, ...part.slice(0, -1).reverse()];
        } else if (same(chain[0], part[part.length - 1])) {
          chain = [...part.slice(0, -1), ...chain];
        } else if (same(chain[0], part[0])) {
          chain = [...part.slice(1).reverse(), ...chain];
        } else {
          continue;
        }
        pending.splice(i, 1);
        extended = true;
        break;
      }
    }
    const ring = closeRing(chain);
    if (ring) rings.push(ring);
  }
  return rings;
}

function ringsFromAreaElement(element: OverpassElement): LonLat[][] {
  if (element.type === 'way') {
    const line = geometryLine(element.geometry);
    const ring = line ? closeRing(line) : null;
    return ring ? [ring] : [];
  }
  if (element.type === 'relation') {
    const segments: LonLat[][] = [];
    for (const member of element.members ?? []) {
      if (member.type !== 'way' || member.role === 'inner') continue;
      const line = geometryLine(member.geometry);
      if (line) segments.push(line);
    }
    return assembleRings(segments);
  }
  return [];
}

function circleRing(lon: number, lat: number, radiusKm: number): LonLat[] {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const dLat = radiusKm / 110.574;
  const dLon = radiusKm / (111.32 * Math.max(0.2, cosLat));
  const ring: LonLat[] = [];
  for (let i = 0; i <= 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    ring.push([lon + Math.cos(angle) * dLon, lat + Math.sin(angle) * dLat]);
  }
  return ring;
}

/** Make a bowl-shaped corridor around a ski route line. */
function bufferLine(line: LonLat[], radiusKm: number): LonLat[] | null {
  if (line.length < 2) return null;
  const lat0 = line.reduce((sum, point) => sum + point[1], 0) / line.length;
  const cosLat = Math.max(0.2, Math.cos((lat0 * Math.PI) / 180));
  const left: LonLat[] = [];
  const right: LonLat[] = [];
  for (let i = 0; i < line.length; i++) {
    const prev = line[Math.max(0, i - 1)];
    const next = line[Math.min(line.length - 1, i + 1)];
    const dx = (next[0] - prev[0]) * cosLat;
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy);
    const nx = len > 1e-9 ? -dy / len : 0;
    const ny = len > 1e-9 ? dx / len : 1;
    const offsetLat = (ny * radiusKm) / 110.574;
    const offsetLon = (nx * radiusKm) / (111.32 * cosLat);
    left.push([line[i][0] + offsetLon, line[i][1] + offsetLat]);
    right.push([line[i][0] - offsetLon, line[i][1] - offsetLat]);
  }
  const ring = [...left, ...right.reverse(), left[0]];
  return closeRing(ring);
}

function normalizeGrade(value: string | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim();
  if (!cleaned) return null;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function emptyDetail(route: IndexedRoute): RouteDetail {
  return {
    lines: [],
    lengthKm: 0,
    tags: {},
    oneWayDescent: false,
    areaName: null,
    areaKind: null,
    areaRings: [],
    descentSections: [],
  };
}

async function requestRouteDetail(route: IndexedRoute): Promise<RouteDetail> {
  const base = emptyDetail(route);
  if (route.osmType === 'node' && route.activity !== 'ski') return base;

  const lat = route.lat.toFixed(5);
  const lon = route.lon.toFixed(5);
  const parts: string[] = [];
  if (route.osmType === 'way' || route.osmType === 'relation') {
    parts.push(`${route.osmType}(id:${route.osmId});`);
  }
  if (route.activity === 'ski') {
    parts.push(`way["landuse"="winter_sports"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`relation["landuse"="winter_sports"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`way["leisure"="winter_sports"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`relation["leisure"="winter_sports"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`way["leisure"="ski_resort"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`relation["leisure"="ski_resort"](around:${SKI_AREA_RADIUS_M},${lat},${lon});`);
    parts.push(`way["piste:type"="downhill"](around:${DESCENT_RADIUS_M},${lat},${lon});`);
  }
  if (!parts.length) return base;

  // `out geom` is required so relation members include their geometry.
  const query = `[out:json][timeout:20];(\n${parts.join('\n')}\n);out geom;`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
  let json: OverpassDetailResponse;
  try {
    const response = await fetch(`${OVERPASS_URL}?data=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Overpass returned ${response.status}`);
    json = (await response.json()) as OverpassDetailResponse;
  } finally {
    window.clearTimeout(timer);
  }

  const elements = json.elements ?? [];
  const routeEl = elements.find((el) => el.type === route.osmType && el.id === route.osmId);
  const lines = routeEl ? linesFromElement(routeEl) : [];
  const tags = routeEl?.tags ?? {};
  const detail: RouteDetail = {
    ...base,
    lines,
    lengthKm: Math.round(linesLengthKm(lines) * 100) / 100,
    tags,
    oneWayDescent:
      tags['piste:oneway'] === 'yes' ||
      tags['oneway'] === 'yes' ||
      tags['piste:oneway'] === '1' ||
      tags['oneway'] === '1',
  };

  if (route.activity !== 'ski') return detail;

  // Find the ski area (bowl) that contains or sits closest to the route.
  const areaCandidates: Array<{
    name: string | null;
    rings: LonLat[][];
    contains: boolean;
    distance: number;
  }> = [];
  for (const el of elements) {
    const elTags = el.tags ?? {};
    const isSkiArea =
      elTags.landuse === 'winter_sports' ||
      elTags.leisure === 'winter_sports' ||
      elTags.leisure === 'ski_resort';
    if (!isSkiArea) continue;
    const rings = ringsFromAreaElement(el);
    if (!rings.length) continue;
    const minDist = rings.reduce((best, ring) => {
      if (ringContains(ring, route.lon, route.lat)) return 0;
      return Math.min(
        best,
        Math.min(...ring.map(([x, y]) => haversineKm(route.lat, route.lon, y, x))),
      );
    }, Infinity);
    if (minDist > 3.5) continue;
    areaCandidates.push({
      name: (elTags.name ?? elTags['name:en'] ?? '').trim() || null,
      rings,
      contains: ringContains(rings[0], route.lon, route.lat),
      distance: minDist,
    });
  }
  areaCandidates.sort((a, b) => Number(b.contains) - Number(a.contains) || a.distance - b.distance);
  if (areaCandidates.length) {
    detail.areaName = areaCandidates[0].name;
    detail.areaKind = 'ski-area';
    detail.areaRings = areaCandidates[0].rings;
  } else {
    // Backcountry routes have no ski-area polygon: shade a bowl corridor around the route.
    detail.areaKind = 'bowl';
    if (lines.length) {
      detail.areaRings = lines
        .map((line) => bufferLine(line, BOWL_RADIUS_KM))
        .filter((ring): ring is LonLat[] => !!ring);
    } else {
      detail.areaRings = [circleRing(route.lon, route.lat, BOWL_RADIUS_KM)];
    }
  }

  // Downhill pistes near the route are the mapped descent sections.
  const descents: Array<DescentSection & { distance: number }> = [];
  for (const el of elements) {
    const elTags = el.tags ?? {};
    if (elTags['piste:type'] !== 'downhill') continue;
    if (el.type === 'way' && el.id === route.osmId) continue;
    const descentLines = linesFromElement(el);
    if (!descentLines.length) continue;
    const distance = Math.min(...descentLines.map((line) => pointDistanceKm(line, route.lat, route.lon)));
    if (distance > DESCENT_RADIUS_M / 1000) continue;
    const name =
      (elTags.name ?? elTags['name:en'] ?? elTags['piste:name'] ?? elTags.ref ?? '').trim() ||
      `Descent run ${descents.length + 1}`;
    descents.push({
      id: `${el.type}-${el.id}`,
      name,
      grade: normalizeGrade(elTags['piste:difficulty']),
      lengthKm: Math.round(linesLengthKm(descentLines) * 100) / 100,
      lines: descentLines,
      distance,
    });
  }
  descents.sort((a, b) => a.distance - b.distance || b.lengthKm - a.lengthKm);
  detail.descentSections = descents.slice(0, MAX_DESCENTS).map(({ distance: _distance, ...section }) => section);
  return detail;
}

export function loadRouteDetail(route: IndexedRoute): Promise<RouteDetail> {
  const cached = detailCache.get(route.id);
  if (cached) return cached;
  const promise = requestRouteDetail(route).catch((err) => {
    console.warn('Route details failed to load', err);
    return emptyDetail(route);
  });
  detailCache.set(route.id, promise);
  if (detailCache.size > MAX_CACHE) {
    const oldest = detailCache.keys().next().value;
    if (oldest) detailCache.delete(oldest);
  }
  return promise;
}

export function buildFocusRouteCollection(
  route: IndexedRoute | null,
  detail: RouteDetail | null,
): FeatureCollection<Point | LineString | MultiLineString | Polygon, FocusRouteProps> {
  const empty: FeatureCollection<Point | LineString | MultiLineString | Polygon, FocusRouteProps> = {
    type: 'FeatureCollection',
    features: [],
  };
  if (!route) return empty;
  const color = ROUTE_COLORS[route.activity] ?? '#2563eb';
  const features: Array<Feature<Point | LineString | MultiLineString | Polygon, FocusRouteProps>> = [];
  features.push({
    type: 'Feature',
    properties: { kind: 'point', color, name: route.name },
    geometry: { type: 'Point', coordinates: [route.lon, route.lat] },
  });

  if (detail) {
    for (const ring of detail.areaRings) {
      if (ring.length < 4) continue;
      features.push({
        type: 'Feature',
        properties: { kind: 'area', color, name: detail.areaName ?? undefined },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    }
    for (const line of detail.lines) {
      if (line.length < 2) continue;
      features.push({
        type: 'Feature',
        properties: { kind: 'route', color, name: route.name },
        geometry: { type: 'LineString', coordinates: line },
      });
    }
    for (const descent of detail.descentSections) {
      for (const line of descent.lines) {
        if (line.length < 2) continue;
        features.push({
          type: 'Feature',
          properties: {
            kind: 'descent',
            color: '#ff8a1f',
            name: descent.name,
            grade: descent.grade ?? undefined,
          },
          geometry: { type: 'LineString', coordinates: line },
        });
      }
    }
  }
  return { type: 'FeatureCollection', features };
}
