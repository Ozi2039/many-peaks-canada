import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon } from 'geojson';
import type { IndexedRoute } from './routesIndex';
import { haversineKm } from './format';
import { ROUTE_COLORS } from '../map/mapStyle';

const OVERPASS_URL = 'https://overpass.openstreetmap.fr/api/interpreter';
const OVERPASS_TIMEOUT_MS = 14000;
const SKI_AREA_RADIUS_M = 3500;
const DESCENT_RADIUS_M = 2200;
const MAX_DESCENTS = 12;
const BOWL_MIN_RADIUS_KM = 0.08;
const BOWL_MAX_RADIUS_KM = 0.18;
const BOWL_RADIUS_RATIO = 0.04;
const BOWL_COVERAGE_MIN = 0.6;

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

type LocalPoint = [number, number];

function unitVector(dx: number, dy: number): LocalPoint | null {
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return null;
  return [dx / length, dy / length];
}

/** Build a clean, round-ended corridor around one straight-ish line run. */
function bufferRun(points: LocalPoint[], radius: number): LocalPoint[] | null {
  const count = points.length;
  if (count < 2) return null;
  const normals: LocalPoint[] = [];
  for (let i = 0; i < count - 1; i++) {
    const direction = unitVector(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    if (!direction) continue;
    normals.push([-direction[1], direction[0]]);
  }
  if (normals.length !== count - 1) return null;

  const left: LocalPoint[] = [];
  const right: LocalPoint[] = [];
  for (let i = 0; i < count; i++) {
    let nx: number;
    let ny: number;
    if (i === 0) {
      [nx, ny] = normals[0];
    } else if (i === count - 1) {
      [nx, ny] = normals[normals.length - 1];
    } else {
      const previous = normals[i - 1];
      const next = normals[i];
      const sum = unitVector(previous[0] + next[0], previous[1] + next[1]);
      if (!sum) {
        [nx, ny] = next;
      } else {
        const denominator = Math.max(0.35, sum[0] * previous[0] + sum[1] * previous[1]);
        nx = sum[0] / denominator;
        ny = sum[1] / denominator;
      }
    }
    left.push([points[i][0] + nx * radius, points[i][1] + ny * radius]);
    right.push([points[i][0] - nx * radius, points[i][1] - ny * radius]);
  }

  const ring: LocalPoint[] = [...left];
  const arcs = 6;
  const endStart = Math.atan2(normals[normals.length - 1][1], normals[normals.length - 1][0]);
  const endCenter = points[count - 1];
  for (let step = 1; step < arcs; step++) {
    const angle = endStart - (step / arcs) * Math.PI;
    ring.push([endCenter[0] + Math.cos(angle) * radius, endCenter[1] + Math.sin(angle) * radius]);
  }
  ring.push(...right.reverse());
  const startNormal = normals[0];
  const startCenter = points[0];
  const startRight = Math.atan2(-startNormal[1], -startNormal[0]);
  for (let step = 1; step < arcs; step++) {
    const angle = startRight - (step / arcs) * Math.PI;
    ring.push([startCenter[0] + Math.cos(angle) * radius, startCenter[1] + Math.sin(angle) * radius]);
  }
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

/** Make a fitted corridor around a ski route line. Sharp turns split the corridor. */
function bufferLine(line: LonLat[], radiusKm: number): LonLat[][] {
  if (line.length < 2) return [];
  const cleaned: LonLat[] = [];
  for (const point of line) {
    const previous = cleaned[cleaned.length - 1];
    if (!previous || Math.abs(point[0] - previous[0]) > 1e-9 || Math.abs(point[1] - previous[1]) > 1e-9) {
      cleaned.push(point);
    }
  }
  if (cleaned.length < 2) return [];

  const lat0 = cleaned.reduce((sum, point) => sum + point[1], 0) / cleaned.length;
  const lon0 = cleaned.reduce((sum, point) => sum + point[0], 0) / cleaned.length;
  const cosLat = Math.max(0.2, Math.cos((lat0 * Math.PI) / 180));
  const metresPerLon = 111320 * cosLat;
  const metresPerLat = 110574;
  const local: LocalPoint[] = cleaned.map(([lon, lat]) => [
    (lon - lon0) * metresPerLon,
    (lat - lat0) * metresPerLat,
  ]);
  const radius = radiusKm * 1000;

  const runs: LocalPoint[][] = [];
  let current: LocalPoint[] = [local[0]];
  for (let i = 1; i < local.length - 1; i++) {
    const previous = local[i - 1];
    const point = local[i];
    const next = local[i + 1];
    const incoming = unitVector(point[0] - previous[0], point[1] - previous[1]);
    const outgoing = unitVector(next[0] - point[0], next[1] - point[1]);
    const sharpTurn =
      incoming && outgoing && incoming[0] * outgoing[0] + incoming[1] * outgoing[1] < -0.35;
    if (sharpTurn) {
      current.push(point);
      runs.push(current);
      current = [point];
    } else {
      current.push(point);
    }
  }
  current.push(local[local.length - 1]);
  runs.push(current);

  const rings: LonLat[][] = [];
  for (const run of runs) {
    const ring = bufferRun(run, radius);
    if (!ring) continue;
    const lonLatRing = ring.map(
      ([x, y]) => [lon0 + x / metresPerLon, lat0 + y / metresPerLat] as LonLat,
    );
    const closed = closeRing(lonLatRing);
    if (closed) rings.push(closed);
  }
  return rings;
}

function sampleLinePoints(lines: LonLat[][], limit = 80): LonLat[] {
  const points = lines.flat();
  if (points.length <= limit) return points;
  const sampled: LonLat[] = [];
  for (let i = 0; i < limit; i++) {
    sampled.push(points[Math.round((i * (points.length - 1)) / (limit - 1))]);
  }
  return sampled;
}

function coverageInRings(rings: LonLat[][], points: LonLat[]): number {
  if (!points.length) return 0;
  let inside = 0;
  for (const [lon, lat] of points) {
    if (rings.some((ring) => ringContains(ring, lon, lat))) inside++;
  }
  return inside / points.length;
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
  if (!route.osmType || route.osmId == null) return base;

  const lat = route.lat.toFixed(5);
  const lon = route.lon.toFixed(5);
  const parts: string[] = [`${route.osmType}(id:${route.osmId});`];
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

  // Use a real OSM ski-area polygon only when it covers the route geometry.
  // Otherwise fit a narrow corridor around the actual route line, or omit it.
  const referencePoints = lines.length
    ? sampleLinePoints(lines)
    : [[route.lon, route.lat] as LonLat];
  const areaCandidates: Array<{
    name: string | null;
    rings: LonLat[][];
    coverage: number;
    areaKm2: number;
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
    const coverage = coverageInRings(rings, referencePoints);
    const pointInside = rings.some((ring) => ringContains(ring, route.lon, route.lat));
    const acceptable = lines.length ? coverage >= BOWL_COVERAGE_MIN : pointInside;
    if (!acceptable) continue;
    let areaKm2 = 0;
    for (const ring of rings) {
      let sum = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[(i + 1) % ring.length];
        sum += x1 * y2 - x2 * y1;
      }
      areaKm2 += Math.abs(sum) / 2 * 111.32 * 111.32 * Math.max(0.2, Math.cos((route.lat * Math.PI) / 180));
    }
    areaCandidates.push({
      name: (elTags.name ?? elTags['name:en'] ?? '').trim() || null,
      rings,
      coverage,
      areaKm2,
    });
  }
  areaCandidates.sort((a, b) => b.coverage - a.coverage || a.areaKm2 - b.areaKm2);
  if (areaCandidates.length) {
    detail.areaName = areaCandidates[0].name;
    detail.areaKind = 'ski-area';
    detail.areaRings = areaCandidates[0].rings;
  } else if (lines.length) {
    const routeLengthKm = linesLengthKm(lines);
    const radiusKm = Math.min(
      BOWL_MAX_RADIUS_KM,
      Math.max(BOWL_MIN_RADIUS_KM, routeLengthKm * BOWL_RADIUS_RATIO),
    );
    const rings = lines.flatMap((line) => bufferLine(line, radiusKm));
    if (rings.length) {
      detail.areaKind = 'bowl';
      detail.areaRings = rings;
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
