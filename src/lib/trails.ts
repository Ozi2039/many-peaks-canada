import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { Feature, FeatureCollection, LineString, MultiLineString, Point } from 'geojson';
import type { NearbyTrail, RouteActivity, RouteSource } from '../types';
import { haversineKm } from './format';
import { isMtbWay, mtbGrade, mtbStyle } from './mtb';
import { routeFieldsFromTags } from './routeInfo';
import {
  ROUTE_COLORS,
  ROUTE_KIND_LABELS,
  TRAIL_CLASSES,
  TRAIL_COLORS,
  TRAIL_KIND_LABELS,
} from '../map/mapStyle';

const TRAIL_ZOOM = 13;
const TRAIL_RADIUS_KM = 4;
/** Climbing, ski and mountaineering routes can sit farther from the summit. */
const ROUTE_RADIUS_KM = 15;
/** A trail counts as reaching the summit when it comes within 250 m of it. */
export const SUMMIT_TRAIL_RADIUS_KM = 0.25;
const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const OVERPASS_URL = 'https://overpass.openstreetmap.fr/api/interpreter';
const OVERPASS_TIMEOUT_MS = 8000;
const OPENBETA_URL = 'https://api.openbeta.io';
const OPENBETA_TIMEOUT_MS = 12000;
const OPENBETA_RADIUS_M = 15000;
const OPENBETA_MAX_CRAGS = 4;
const OPENBETA_MAX_ROUTES = 24;
const UNNAMED_JOIN_TOLERANCE_DEG = 0.00005;
const UNNAMED_NEAR_SUMMIT_M = 1500;
const MAX_TRAILS = 140;

export interface TrailProperties {
  id: string;
  trailId: string;
  name: string;
  kind: string;
  color: string;
}

export interface TrailLookup {
  trails: NearbyTrail[];
  geojson: FeatureCollection<LineString | MultiLineString | Point, TrailProperties>;
}

export interface TrailPath {
  /** One continuous line from start to end, as [lon, lat] pairs. */
  coordinates: Array<[number, number]>;
  /** Cumulative distance in km at each coordinate. */
  cumulativeKm: number[];
  lengthKm: number;
}

interface RawWay {
  id: string;
  cls: string;
  name: string | null;
  segments: Array<Array<[number, number]>>;
  point: [number, number] | null;
  activity: RouteActivity;
  source: RouteSource;
  grade: string | null;
  url: string | null;
  surface: string | null;
  foot: string | null;
  bicycle: string | null;
  horse: string | null;
  official: boolean | null;
  network: string | null;
  ref: string | null;
  difficulty: string | null;
  description: string | null;
  access: string | null;
  oneway: boolean;
  style: string | null;
  pitches: number | null;
  tagLengthKm: number | null;
  mountainProjectUrl: string | null;
}

interface TrailGroup {
  id: string;
  name: string;
  kind: string;
  color: string;
  activity: RouteActivity;
  source: RouteSource;
  grade: string | null;
  url: string | null;
  hasGeometry: boolean;
  point: [number, number] | null;
  imageUrl: string | null;
  imageCredit: string | null;
  imageSourceUrl: string | null;
  distanceKm: number;
  lengthKm: number;
  count: number;
  unnamed: boolean;
  wayIds: Set<string>;
  nearest: [number, number] | null;
  bbox: [number, number, number, number] | null;
  surface: string | null;
  foot: string | null;
  bicycle: string | null;
  horse: string | null;
  official: boolean | null;
  network: string | null;
  ref: string | null;
  difficulty: string | null;
  description: string | null;
  access: string | null;
  oneway: boolean;
  style: string | null;
  pitches: number | null;
  mountainProjectUrl: string | null;
  lines: Array<Array<[number, number]>>;
}

const SAC_SCALE_LABELS: Record<string, string> = {
  hiking: 'Hiking',
  mountain_hiking: 'Mountain hike',
  demanding_mountain_hiking: 'Demanding mountain hike',
  alpine_hiking: 'Alpine hike',
  demanding_alpine_hiking: 'Demanding alpine hike',
  difficult_alpine_hiking: 'Difficult alpine hike',
};

function difficultyLabel(value: string | null): string | null {
  if (!value) return null;
  return SAC_SCALE_LABELS[value] ?? value.replace(/_/g, ' ');
}

function isAlpineSac(value: string): boolean {
  return value === 'alpine_hiking' || value === 'demanding_alpine_hiking' || value === 'difficult_alpine_hiking';
}

function firstTag(tags: Record<string, string>, keys: string[]): string | null {
  for (const key of keys) {
    const value = tags[key];
    if (value && value.trim()) return value.trim();
  }
  return null;
}

function isMixedClimb(tags: Record<string, string>): boolean {
  return (
    (tags['climbing:mixed'] !== undefined && tags['climbing:mixed'] !== 'no') ||
    tags['climbing:grade:mixed'] !== undefined ||
    tags.sport === 'mixed_climbing' ||
    tags.climbing === 'mixed'
  );
}

function isIceClimb(tags: Record<string, string>): boolean {
  return (
    tags['climbing:ice'] !== undefined ||
    tags['climbing:grade:ice'] !== undefined ||
    tags.ice_rating !== undefined ||
    tags['climbing:ice_rating'] !== undefined ||
    tags.sport === 'ice_climbing' ||
    tags.climbing === 'ice'
  );
}

function climbingActivity(tags: Record<string, string>): 'rock' | 'ice' | 'mixed' {
  if (isMixedClimb(tags)) return 'mixed';
  if (isIceClimb(tags)) return 'ice';
  return 'rock';
}

function climbingGrade(tags: Record<string, string>): string | null {
  return firstTag(tags, [
    'climbing:grade:yds_class',
    'climbing:grade:yds',
    'climbing:yds',
    'climbing:grade:french',
    'climbing:grade:uiaa',
    'climbing:grade:mixed',
    'climbing:grade:ice',
    'climbing:grade:wi',
    'climbing:grade:ai',
    'climbing:ice_rating',
    'ice_rating',
    'climbing:grade',
  ]);
}

const SKI_SAC_GRADES: Record<string, string> = {
  hiking: 'Easy',
  mountain_hiking: 'Intermediate',
  demanding_mountain_hiking: 'Advanced',
  alpine_hiking: 'Expert',
  difficult_alpine_hiking: 'Expert',
};

function pisteGrade(tags: Record<string, string>): string | null {
  const value = tags['piste:difficulty'];
  if (value) return value.charAt(0).toUpperCase() + value.slice(1);
  return SKI_SAC_GRADES[tags.sac_scale] ?? null;
}

interface OverpassWay {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: Array<{ lat: number; lon: number }>;
  lat?: number;
  lon?: number;
}

interface OverpassResponse {
  elements?: OverpassWay[];
}

const tileCache = new Map<string, Promise<RawWay[]>>();
const resultCache = new Map<string, TrailLookup>();
const openBetaCache = new Map<string, NearbyTrail[]>();
const openBetaPending = new Map<string, Promise<NearbyTrail[] | null>>();
let tileTemplatePromise: Promise<string> | null = null;

const PATH_JOIN_TOLERANCE_DEG = 0.00025;

function pathPointDistance(a: [number, number], b: [number, number]): number {
  const cosLat = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * cosLat, a[1] - b[1]);
}

function pathLineLength(line: Array<[number, number]>): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    total += haversineKm(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
  }
  return total;
}

function extendPathChain(
  chain: Array<[number, number]>,
  remaining: Array<Array<[number, number]>>,
  atStart: boolean,
): void {
  let changed = true;
  while (changed && remaining.length) {
    changed = false;
    const anchor = atStart ? chain[0] : chain[chain.length - 1];
    let best = -1;
    let flip = false;
    let bestDistance = PATH_JOIN_TOLERANCE_DEG;
    for (let i = 0; i < remaining.length; i++) {
      const segment = remaining[i];
      const dStart = pathPointDistance(anchor, segment[0]);
      const dEnd = pathPointDistance(anchor, segment[segment.length - 1]);
      if (dStart < bestDistance) {
        best = i;
        flip = false;
        bestDistance = dStart;
      }
      if (dEnd < bestDistance) {
        best = i;
        flip = true;
        bestDistance = dEnd;
      }
    }
    if (best < 0) break;
    const segment = remaining.splice(best, 1)[0];
    const oriented = flip ? segment.slice().reverse() : segment;
    if (atStart) chain.unshift(...oriented.slice(0, -1));
    else chain.push(...oriented.slice(1));
    changed = true;
  }
}

/** Join the mapped ways of one trail into a continuous line for playback. */
export function buildTrailPath(
  lookup: TrailLookup,
  trailId: string,
  near?: { lat: number; lon: number },
): TrailPath | null {
  const segments: Array<Array<[number, number]>> = [];
  for (const feature of lookup.geojson.features) {
    if (feature.properties?.trailId !== trailId) continue;
    const geom = feature.geometry;
    const lines: Array<Array<[number, number]>> =
      geom.type === 'LineString'
        ? [geom.coordinates as Array<[number, number]>]
        : geom.type === 'MultiLineString'
          ? (geom.coordinates as Array<Array<[number, number]>>)
          : [];
    for (const line of lines) {
      if (line.length >= 2) segments.push(line.map(([lon, lat]) => [lon, lat] as [number, number]));
    }
  }
  if (!segments.length) return null;

  const remaining = segments.slice().sort((a, b) => pathLineLength(b) - pathLineLength(a));
  const chains: Array<Array<[number, number]>> = [];
  while (remaining.length) {
    const chain = remaining.shift()!.slice();
    extendPathChain(chain, remaining, false);
    extendPathChain(chain, remaining, true);
    chains.push(chain);
  }
  chains.sort((a, b) => pathLineLength(b) - pathLineLength(a));
  let chain = chains[0];

  const cleaned: Array<[number, number]> = [chain[0]];
  for (let i = 1; i < chain.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    if (Math.abs(chain[i][0] - prev[0]) > 1e-9 || Math.abs(chain[i][1] - prev[1]) > 1e-9) cleaned.push(chain[i]);
  }
  chain = cleaned;
  if (chain.length < 2) return null;

  // Walk toward the nearest summit when a reference point is available.
  if (near) {
    const startDistance = haversineKm(near.lat, near.lon, chain[0][1], chain[0][0]);
    const endDistance = haversineKm(
      near.lat,
      near.lon,
      chain[chain.length - 1][1],
      chain[chain.length - 1][0],
    );
    if (startDistance < endDistance) chain.reverse();
  }

  const cumulativeKm = [0];
  for (let i = 1; i < chain.length; i++) {
    cumulativeKm.push(
      cumulativeKm[i - 1] + haversineKm(chain[i - 1][1], chain[i - 1][0], chain[i][1], chain[i][0]),
    );
  }
  const lengthKm = cumulativeKm[cumulativeKm.length - 1];
  if (!(lengthKm > 0.001)) return null;
  return { coordinates: chain, cumulativeKm, lengthKm };
}

function isTrailClass(cls: string): boolean {
  return (TRAIL_CLASSES as readonly string[]).includes(cls);
}

function stringProp(props: Record<string, number | string | boolean>, key: string): string | null {
  const value = props[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function boolProp(props: Record<string, number | string | boolean>, key: string): boolean | null {
  const value = props[key];
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  return null;
}

function fetchTileTemplate(): Promise<string> {
  if (!tileTemplatePromise) {
    tileTemplatePromise = fetch(TILEJSON_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`Trail tile index failed (${response.status}).`);
        return response.json() as Promise<{ tiles?: string[] }>;
      })
      .then((json) => {
        const template = json.tiles?.[0];
        if (typeof template !== 'string') throw new Error('Trail tile index has no tile URL.');
        return template;
      })
      .catch((err) => {
        tileTemplatePromise = null;
        throw err;
      });
  }
  return tileTemplatePromise;
}

function lngLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

function parseTile(buffer: Uint8Array, x: number, y: number, z: number): RawWay[] {
  const tile = new VectorTile(new PbfReader(buffer));
  const names = new Map<string, string>();

  const nameLayer = tile.layers.transportation_name;
  if (nameLayer) {
    for (let i = 0; i < nameLayer.length; i++) {
      const feature = nameLayer.feature(i);
      if (!isTrailClass(String(feature.properties.class ?? ''))) continue;
      const id = feature.id != null ? String(feature.id) : '';
      if (!id) continue;
      const rawName = feature.properties.name_en ?? feature.properties.name;
      const name = typeof rawName === 'string' ? rawName.trim() : '';
      if (name) names.set(id, name);
    }
  }

  const ways: RawWay[] = [];
  const layer = tile.layers.transportation;
  if (!layer) return ways;

  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const cls = String(feature.properties.class ?? '');
    if (!isTrailClass(cls)) continue;
    const id = feature.id != null ? String(feature.id) : '';
    if (!id) continue;
    const props = feature.properties as Record<string, number | string | boolean>;
    const geo = feature.toGeoJSON(x, y, z);
    const geom = geo.geometry as { type?: string; coordinates?: unknown } | null;
    if (!geom) continue;
    const lines: Array<Array<[number, number]>> =
      geom.type === 'LineString'
        ? [geom.coordinates as Array<[number, number]>]
        : geom.type === 'MultiLineString'
          ? (geom.coordinates as Array<Array<[number, number]>>)
          : [];
    const segments = lines.filter((line) => line && line.length >= 2);
    if (!segments.length) continue;
    ways.push({
      id,
      cls,
      name: names.get(id) ?? null,
      segments,
      point: null,
      activity: 'hike',
      source: 'osm',
      grade: null,
      url: `https://www.openstreetmap.org/way/${id}`,
      surface: stringProp(props, 'surface'),
      foot: stringProp(props, 'foot'),
      bicycle: stringProp(props, 'bicycle'),
      horse: stringProp(props, 'horse'),
      official: boolProp(props, 'official'),
      network: stringProp(props, 'network'),
      ref: stringProp(props, 'ref'),
      difficulty: difficultyLabel(stringProp(props, 'sac_scale')),
      description: null,
      access: null,
      oneway: false,
      style: null,
      pitches: null,
      tagLengthKm: null,
      mountainProjectUrl: null,
    });
  }
  return ways;
}

function parseOverpassWays(json: OverpassResponse): RawWay[] {
  const ways: RawWay[] = [];
  const seen = new Set<string>();
  for (const element of json.elements ?? []) {
    const key = `${element.type}:${element.id}`;
    if (seen.has(key)) continue;
    const tags = element.tags ?? {};
    const name = (tags.name ?? tags['name:en'] ?? '').trim() || null;

    if (element.type === 'node') {
      if (element.lat == null || element.lon == null || !name) continue;
      let activity: RouteActivity | null = null;
      if (tags.sport === 'climbing' && tags.climbing === 'route_bottom') {
        activity = climbingActivity(tags);
      } else if (isMixedClimb(tags)) {
        activity = 'mixed';
      } else if (isIceClimb(tags)) {
        activity = 'ice';
      }
      if (!activity) continue;
      seen.add(key);
      const fields = routeFieldsFromTags(tags, activity);
      ways.push({
        id: String(element.id),
        cls: activity,
        name,
        segments: [],
        point: [element.lon, element.lat],
        activity,
        source: 'osm',
        grade: climbingGrade(tags),
        url: `https://www.openstreetmap.org/node/${element.id}`,
        surface: fields.surface,
        foot: null,
        bicycle: null,
        horse: null,
        official: null,
        network: null,
        ref: null,
        difficulty: null,
        description: fields.description,
        access: fields.access,
        oneway: fields.oneway,
        style: fields.style,
        pitches: fields.pitches,
        tagLengthKm: fields.lengthKm,
        mountainProjectUrl: fields.mountainProjectUrl,
      });
      continue;
    }

    if (element.type !== 'way' || !element.geometry || element.geometry.length < 2) continue;
    const cls = String(tags.highway ?? '');
    let activity: RouteActivity | null = null;
    let kindCls = cls;
    let grade: string | null = null;
    if (isTrailClass(cls)) {
      const sac = (tags.sac_scale ?? '').trim();
      if (isMtbWay(tags)) {
        activity = 'mtb';
        kindCls = 'mtb';
        grade = mtbGrade(tags);
      } else {
        activity = isAlpineSac(sac) ? 'mountaineering' : 'hike';
      }
    } else if (tags.sport === 'climbing' && tags.climbing === 'route') {
      activity = climbingActivity(tags);
      kindCls = activity;
      grade = climbingGrade(tags);
    } else if (isMixedClimb(tags) && (tags.climbing === 'route' || tags.sport === 'climbing')) {
      activity = 'mixed';
      kindCls = 'mixed';
      grade = climbingGrade(tags);
    } else if (isIceClimb(tags) && (tags.climbing === 'route' || tags.sport === 'climbing')) {
      activity = 'ice';
      kindCls = 'ice';
      grade = climbingGrade(tags);
    } else if (tags['piste:type'] && /^(skitour|backcountry|tour)$/.test(tags['piste:type'])) {
      activity = 'ski';
      kindCls = 'ski';
      grade = pisteGrade(tags);
    } else if (tags.route === 'ski' && !/^(downhill|nordic)$/.test(tags['piste:type'] ?? '')) {
      activity = 'ski';
      kindCls = 'ski';
      grade = pisteGrade(tags);
    }
    if (!activity) continue;
    if (activity !== 'hike' && activity !== 'mountaineering' && !name) continue;
    const segments: Array<Array<[number, number]>> = [
      element.geometry.map((point) => [point.lon, point.lat] as [number, number]),
    ];
    const official = tags.official === 'yes' ? true : tags.official === 'no' ? false : null;
    const fields = routeFieldsFromTags(tags, activity);
    const oneway =
      fields.oneway ||
      (activity === 'mtb' &&
        (tags['oneway:bicycle'] === 'yes' || tags['oneway:mtb'] === 'yes' || tags['mtb:oneway'] === 'yes'));
    const style = activity === 'mtb' ? mtbStyle(tags) : fields.style;
    seen.add(key);
    ways.push({
      id: String(element.id),
      cls: kindCls,
      name,
      segments,
      point: null,
      activity,
      source: 'osm',
      grade,
      url: `https://www.openstreetmap.org/way/${element.id}`,
      surface: fields.surface ?? ((tags.surface ?? '').trim() || null),
      foot: (tags.foot ?? '').trim() || null,
      bicycle: (tags.bicycle ?? '').trim() || null,
      horse: (tags.horse ?? '').trim() || null,
      official,
      network: (tags.network ?? '').trim() || null,
      ref: (tags.ref ?? '').trim() || null,
      difficulty: difficultyLabel((tags.sac_scale ?? '').trim() || null),
      description: fields.description,
      access: fields.access,
      oneway,
      style,
      pitches: fields.pitches,
      tagLengthKm: fields.lengthKm,
      mountainProjectUrl: fields.mountainProjectUrl,
    });
  }
  return ways;
}

/** Load full trail ways from OpenStreetMap through the Overpass API. */
async function fetchOverpassWays(peak: { lat: number; lon: number }): Promise<RawWay[]> {
  const radius = Math.round(TRAIL_RADIUS_KM * 1000);
  const routeRadius = Math.round(ROUTE_RADIUS_KM * 1000);
  const lat = peak.lat.toFixed(5);
  const lon = peak.lon.toFixed(5);
  const filter = `["highway"~"^(path|footway|steps|track|bridleway)$"]["footway"!~"^(sidewalk|crossing|access_aisle|traffic_island)$"]`;
  // Named trails within 4 km, unnamed paths close to the summit, and
  // climbing, ski and mountaineering routes within 15 km.
  const query = `[out:json][timeout:25];(
way${filter}["name"](around:${radius},${lat},${lon});
way${filter}(around:${UNNAMED_NEAR_SUMMIT_M},${lat},${lon});
way["sport"="climbing"]["climbing"="route"]["name"](around:${routeRadius},${lat},${lon});
node["sport"="climbing"]["climbing"="route_bottom"]["name"](around:${routeRadius},${lat},${lon});
way["climbing:ice"]["name"](around:${routeRadius},${lat},${lon});
node["climbing:ice"]["name"](around:${routeRadius},${lat},${lon});
way["piste:type"~"^(skitour|backcountry|tour)$"]["name"](around:${routeRadius},${lat},${lon});
way["route"="ski"]["piste:type"!~"^(downhill|nordic)$"]["name"](around:${routeRadius},${lat},${lon});
way["highway"~"^(path|footway|track)$"]["sac_scale"~"alpine"]["name"](around:${routeRadius},${lat},${lon});
);out geom;`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
  try {
    const response = await fetch(`${OVERPASS_URL}?data=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Overpass trail lookup failed (${response.status}).`);
    const json = (await response.json()) as OverpassResponse;
    return parseOverpassWays(json);
  } finally {
    window.clearTimeout(timer);
  }
}

function loadTile(z: number, x: number, y: number): Promise<RawWay[]> {
  const key = `${z}/${x}/${y}`;
  let pending = tileCache.get(key);
  if (!pending) {
    pending = (async () => {
      const template = await fetchTileTemplate();
      const url = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Trail tile failed (${response.status}).`);
      const buffer = new Uint8Array(await response.arrayBuffer());
      return parseTile(buffer, x, y, z);
    })();
    tileCache.set(key, pending);
    pending.catch(() => tileCache.delete(key));
  }
  return pending;
}

interface WayMeasure {
  distanceKm: number;
  lengthKm: number;
  nearest: [number, number] | null;
  bbox: [number, number, number, number] | null;
}

function measureWay(peakLat: number, peakLon: number, way: RawWay): WayMeasure {
  if (way.point) {
    const [lon, lat] = way.point;
    return {
      distanceKm: haversineKm(peakLat, peakLon, lat, lon),
      lengthKm: 0,
      nearest: [lon, lat],
      bbox: [lon, lat, lon, lat],
    };
  }
  let distanceKm = Infinity;
  let lengthKm = 0;
  let nearest: [number, number] | null = null;
  let minLon = 180;
  let minLat = 90;
  let maxLon = -180;
  let maxLat = -90;
  for (const line of way.segments) {
    for (let i = 0; i < line.length; i++) {
      const [lon, lat] = line[i];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      const d = haversineKm(peakLat, peakLon, lat, lon);
      if (d < distanceKm) {
        distanceKm = d;
        nearest = [lon, lat];
      }
      if (i > 0) {
        const [prevLon, prevLat] = line[i - 1];
        lengthKm += haversineKm(prevLat, prevLon, lat, lon);
      }
    }
  }
  return {
    distanceKm,
    lengthKm,
    nearest,
    bbox: minLon <= maxLon && minLat <= maxLat ? [minLon, minLat, maxLon, maxLat] : null,
  };
}

async function fetchNearbyTrailsFromTiles(peak: { lat: number; lon: number }): Promise<TrailLookup> {
  const [centerX, centerY] = lngLatToTile(peak.lon, peak.lat, TRAIL_ZOOM);
  const tileKm = (40075.0167 * Math.cos((peak.lat * Math.PI) / 180)) / 2 ** TRAIL_ZOOM;
  const pad = Math.min(4, Math.max(2, Math.ceil(TRAIL_RADIUS_KM / Math.max(0.2, tileKm))));
  const limit = 2 ** TRAIL_ZOOM;
  const jobs: Array<Promise<RawWay[]>> = [];
  for (let dx = -pad; dx <= pad; dx++) {
    for (let dy = -pad; dy <= pad; dy++) {
      const x = centerX + dx;
      const y = centerY + dy;
      if (x < 0 || y < 0 || x >= limit || y >= limit) continue;
      jobs.push(loadTile(TRAIL_ZOOM, x, y));
    }
  }

  const settled = await Promise.allSettled(jobs);
  const loaded = settled.filter((item): item is PromiseFulfilledResult<RawWay[]> => item.status === 'fulfilled');
  if (jobs.length > 0 && loaded.length === 0) throw new Error('Trails could not load.');

  const ways = new Map<string, RawWay>();
  const seenSegments = new Set<string>();
  for (const item of loaded) {
    for (const way of item.value) {
      let merged = ways.get(way.id);
      if (!merged) {
        merged = { ...way, segments: [] };
        ways.set(way.id, merged);
      }
      if (!merged.name && way.name) merged.name = way.name;
      if (!merged.surface && way.surface) merged.surface = way.surface;
      if (!merged.foot && way.foot) merged.foot = way.foot;
      if (!merged.bicycle && way.bicycle) merged.bicycle = way.bicycle;
      if (!merged.horse && way.horse) merged.horse = way.horse;
      if (merged.official === null && way.official !== null) merged.official = way.official;
      if (!merged.network && way.network) merged.network = way.network;
      if (!merged.ref && way.ref) merged.ref = way.ref;
      if (!merged.difficulty && way.difficulty) merged.difficulty = way.difficulty;
      for (const line of way.segments) {
        const first = line[0];
        const last = line[line.length - 1];
        const key = `${way.id}:${line.length}:${first[0].toFixed(6)},${first[1].toFixed(6)}:${last[0].toFixed(6)},${last[1].toFixed(6)}`;
        if (seenSegments.has(key)) continue;
        seenSegments.add(key);
        merged.segments.push(line);
      }
    }
  }

  return buildLookup(peak, ways.values());
}

/** Build trail groups and map features from raw OSM ways. */
function buildLookup(peak: { lat: number; lon: number }, rawWays: Iterable<RawWay>): TrailLookup {
  const ways = [...rawWays];
  const unnamedWays = ways.filter((way) => !way.name);
  const unnamedIndex = new Map<string, number>();
  unnamedWays.forEach((way, index) => unnamedIndex.set(way.id, index));

  // Join unnamed ways that share an endpoint into one trail, so each unnamed
  // path is its own entry instead of one large group for the whole area.
  const parent = unnamedWays.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== root) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  const endpoints = unnamedWays.map((way) =>
    way.segments.flatMap((line) => [line[0], line[line.length - 1]]),
  );
  const grid = new Map<string, number[]>();
  const cellKey = (lon: number, lat: number) =>
    `${Math.floor(lon / UNNAMED_JOIN_TOLERANCE_DEG)}:${Math.floor(lat / UNNAMED_JOIN_TOLERANCE_DEG)}`;
  for (let i = 0; i < unnamedWays.length; i++) {
    for (const point of endpoints[i]) {
      const cx = Math.floor(point[0] / UNNAMED_JOIN_TOLERANCE_DEG);
      const cy = Math.floor(point[1] / UNNAMED_JOIN_TOLERANCE_DEG);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(`${cx + dx}:${cy + dy}`);
          if (!bucket) continue;
          for (const j of bucket) {
            if (j === i) continue;
            for (const other of endpoints[j]) {
              if (pathPointDistance(point, other) <= UNNAMED_JOIN_TOLERANCE_DEG) {
                union(i, j);
                break;
              }
            }
          }
        }
      }
    }
    for (const point of endpoints[i]) {
      const key = cellKey(point[0], point[1]);
      const bucket = grid.get(key);
      if (bucket) bucket.push(i);
      else grid.set(key, [i]);
    }
  }

  const features: Array<Feature<LineString | MultiLineString | Point, TrailProperties>> = [];
  const groups = new Map<string, TrailGroup>();

  for (const way of ways) {
    const measured = measureWay(peak.lat, peak.lon, way);
    const radius = way.activity === 'hike' ? TRAIL_RADIUS_KM : ROUTE_RADIUS_KM;
    if (measured.distanceKm > radius) continue;

    const unnamed = !way.name;
    const kind = way.activity === 'hike' ? (TRAIL_KIND_LABELS[way.cls] ?? 'Trail') : (ROUTE_KIND_LABELS[way.activity] ?? 'Route');
    const color = way.activity === 'hike' ? (TRAIL_COLORS[way.cls] ?? TRAIL_COLORS.path) : (ROUTE_COLORS[way.activity] ?? TRAIL_COLORS.path);
    const displayName = unnamed ? `Unnamed ${kind.toLowerCase()}` : way.name!;
    const unnamedId = unnamed ? unnamedIndex.get(way.id) : undefined;
    const key = way.point
      ? `point:${way.id}`
      : unnamed
        ? `unnamed:${unnamedId !== undefined ? find(unnamedId) : way.id}`
        : way.activity === 'hike'
          ? `name:${way.name!.toLowerCase()}`
          : `route:${way.activity}:${way.name!.toLowerCase()}`;

    if (way.segments.length) {
      features.push({
        type: 'Feature',
        properties: { id: way.id, trailId: key, name: unnamed ? '' : way.name!, kind, color },
        geometry: { type: 'MultiLineString', coordinates: way.segments },
      });
    } else if (way.point) {
      features.push({
        type: 'Feature',
        properties: { id: way.id, trailId: key, name: unnamed ? '' : way.name!, kind, color },
        geometry: { type: 'Point', coordinates: way.point },
      });
    }

    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        name: displayName,
        kind,
        color,
        activity: way.activity,
        source: way.source,
        grade: way.grade,
        url: way.url,
        hasGeometry: way.segments.length > 0,
        point: way.point,
        imageUrl: null,
        imageCredit: null,
        imageSourceUrl: null,
        distanceKm: measured.distanceKm,
        lengthKm: way.tagLengthKm ?? 0,
        count: 0,
        unnamed,
        wayIds: new Set<string>(),
        nearest: measured.nearest,
        bbox: measured.bbox,
        surface: way.surface,
        foot: way.foot,
        bicycle: way.bicycle,
        horse: way.horse,
        official: way.official,
        network: way.network,
        ref: way.ref,
        difficulty: way.difficulty,
        description: way.description,
        access: way.access,
        oneway: way.oneway,
        style: way.style,
        pitches: way.pitches,
        mountainProjectUrl: way.mountainProjectUrl,
        lines: [],
      };
      groups.set(key, group);
    } else {
      if (measured.distanceKm < group.distanceKm) {
        group.distanceKm = measured.distanceKm;
        group.nearest = measured.nearest;
      }
      if (measured.bbox) {
        if (!group.bbox) group.bbox = measured.bbox;
        else {
          group.bbox = [
            Math.min(group.bbox[0], measured.bbox[0]),
            Math.min(group.bbox[1], measured.bbox[1]),
            Math.max(group.bbox[2], measured.bbox[2]),
            Math.max(group.bbox[3], measured.bbox[3]),
          ];
        }
      }
      if (!group.surface && way.surface) group.surface = way.surface;
      if (!group.foot && way.foot) group.foot = way.foot;
      if (!group.bicycle && way.bicycle) group.bicycle = way.bicycle;
      if (!group.horse && way.horse) group.horse = way.horse;
      if (group.official === null && way.official !== null) group.official = way.official;
      if (!group.network && way.network) group.network = way.network;
      if (!group.ref && way.ref) group.ref = way.ref;
      if (!group.difficulty && way.difficulty) group.difficulty = way.difficulty;
      if (!group.description && way.description) group.description = way.description;
      if (!group.access && way.access) group.access = way.access;
      if (!group.oneway && way.oneway) group.oneway = way.oneway;
      if (!group.style && way.style) group.style = way.style;
      if (!group.pitches && way.pitches) group.pitches = way.pitches;
      if (!group.grade && way.grade) group.grade = way.grade;
      if (!group.url && way.url) group.url = way.url;
      if (!group.mountainProjectUrl && way.mountainProjectUrl) group.mountainProjectUrl = way.mountainProjectUrl;
      if (!group.point && way.point) group.point = way.point;
      if (way.segments.length) {
        group.hasGeometry = true;
        for (const line of way.segments) group.lines.push(line);
      }
    }
    group.wayIds.add(way.id);
    if (measured.lengthKm > 0) group.lengthKm += measured.lengthKm;
    else if (way.tagLengthKm && group.lengthKm === 0) group.lengthKm = way.tagLengthKm;
    group.count += 1;
  }

  const trails: NearbyTrail[] = [...groups.values()].map(({ wayIds, ...group }) => ({
    ...group,
    reachesSummit: group.distanceKm <= SUMMIT_TRAIL_RADIUS_KM,
    wayIds: [...wayIds],
  }));
  for (const trail of trails) {
    if (trail.unnamed && trail.count > 1 && !trail.name.endsWith('s')) trail.name = `${trail.name}s`;
  }
  trails.sort((a, b) => Number(a.unnamed) - Number(b.unnamed) || a.distanceKm - b.distanceKm);

  // Keep the list and map light: all summit trails plus the nearest others.
  if (trails.length > MAX_TRAILS) {
    const direct = trails.filter((trail) => trail.reachesSummit);
    const rest = trails.filter((trail) => !trail.reachesSummit);
    const kept = [...direct, ...rest.slice(0, Math.max(0, MAX_TRAILS - direct.length))];
    kept.sort((a, b) => Number(a.unnamed) - Number(b.unnamed) || a.distanceKm - b.distanceKm);
    const keptIds = new Set(kept.map((trail) => trail.id));
    for (let i = features.length - 1; i >= 0; i--) {
      if (!keptIds.has(features[i].properties?.trailId ?? '')) features.splice(i, 1);
    }
    trails.length = 0;
    trails.push(...kept);
  }

  return {
    trails,
    geojson: { type: 'FeatureCollection', features },
  };
}

interface OpenBetaCrag {
  uuid: string;
  areaName: string;
  totalClimbs: number;
  metadata?: { lat?: number | null; lng?: number | null } | null;
}

interface OpenBetaClimb {
  uuid: string;
  name: string;
  length?: number | null;
  grades?: { yds?: string | null; vscale?: string | null; wi?: string | null; french?: string | null } | null;
  type?: {
    sport?: boolean;
    trad?: boolean;
    alpine?: boolean;
    ice?: boolean;
    mixed?: boolean;
    snow?: boolean;
    bouldering?: boolean;
    tr?: boolean;
  } | null;
  metadata?: { lat?: number | null; lng?: number | null } | null;
  media?: Array<{ mediaUrl?: string | null; username?: string | null }> | null;
}

interface OpenBetaArea {
  areaName?: string;
  climbs?: OpenBetaClimb[] | null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function openBetaQuery<T>(query: string): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), OPENBETA_TIMEOUT_MS);
    try {
      const response = await fetch(OPENBETA_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
        signal: controller.signal,
      });
      if (response.ok) {
        const json = (await response.json()) as { data?: T };
        if (json.data) return json.data;
      }
    } catch {
      // Retry once; the public OpenBeta endpoint sometimes returns 502.
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt === 0) await new Promise((resolve) => window.setTimeout(resolve, 350));
  }
  return null;
}

function openBetaActivity(type: OpenBetaClimb['type']): RouteActivity {
  if (!type) return 'rock';
  if (type.mixed) return 'mixed';
  if (type.ice) return 'ice';
  if (type.sport || type.trad || type.bouldering || type.tr) return 'rock';
  if (type.snow) return 'ice';
  if (type.alpine) return 'mountaineering';
  return 'rock';
}

function openBetaStyle(type: OpenBetaClimb['type']): string | null {
  if (!type) return null;
  const parts: string[] = [];
  if (type.bouldering) parts.push('Bouldering');
  if (type.ice) parts.push('Ice');
  if (type.mixed) parts.push('Mixed');
  if (type.sport && type.trad) parts.push('Sport and trad');
  else if (type.sport) parts.push('Sport');
  else if (type.trad) parts.push('Trad');
  if (type.tr) parts.push('Top rope');
  if (type.alpine) parts.push('Alpine');
  if (type.snow) parts.push('Snow');
  return parts.length ? parts.join(' · ') : null;
}

function openBetaGrade(climb: OpenBetaClimb, activity: RouteActivity): string | null {
  const grades = climb.grades;
  if (!grades) return null;
  if (activity === 'ice' || activity === 'mixed') {
    return grades.wi || grades.yds || grades.french || grades.vscale || null;
  }
  return grades.yds || grades.french || grades.wi || grades.vscale || null;
}

/** Load climbing routes near a summit from the OpenBeta GraphQL API. */
async function fetchOpenBetaRoutes(peak: { lat: number; lon: number }): Promise<NearbyTrail[] | null> {
  const cragData = await openBetaQuery<{ cragsNear?: Array<{ crags?: OpenBetaCrag[] }> }>(
    `query { cragsNear(lnglat: {lat: ${peak.lat.toFixed(5)}, lng: ${peak.lon.toFixed(5)}}, maxDistance: ${OPENBETA_RADIUS_M}, includeCrags: true) { crags { uuid areaName totalClimbs metadata { lat lng } } } }`,
  );
  if (!cragData) return null;
  const crags = (cragData.cragsNear ?? [])
    .flatMap((group) => group.crags ?? [])
    .filter((crag) => crag.totalClimbs > 0 && crag.uuid)
    .map((crag) => ({
      ...crag,
      distanceKm:
        crag.metadata?.lat != null && crag.metadata?.lng != null
          ? haversineKm(peak.lat, peak.lon, crag.metadata.lat, crag.metadata.lng)
          : Infinity,
    }))
    .filter((crag) => crag.distanceKm <= ROUTE_RADIUS_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, OPENBETA_MAX_CRAGS);
  if (!crags.length) return [];

  const areas = await Promise.all(
    crags.map(async (crag) => {
      const data = await openBetaQuery<{ area?: OpenBetaArea | null }>(
        `query { area(uuid: "${crag.uuid}") { areaName climbs { uuid name length grades { yds vscale wi french } type { sport trad alpine ice mixed snow bouldering tr } metadata { lat lng } media { mediaUrl username } } } }`,
      );
      return { crag, area: data?.area ?? null };
    }),
  );
  if (areas.every(({ area }) => area === null)) return null;

  const routes: NearbyTrail[] = [];
  const seen = new Set<string>();
  for (const { crag, area } of areas) {
    for (const climb of area?.climbs ?? []) {
      if (!climb.uuid || !climb.name || seen.has(climb.uuid)) continue;
      const lat = climb.metadata?.lat ?? crag.metadata?.lat;
      const lng = climb.metadata?.lng ?? crag.metadata?.lng;
      if (lat == null || lng == null) continue;
      const distanceKm = haversineKm(peak.lat, peak.lon, lat, lng);
      if (distanceKm > ROUTE_RADIUS_KM) continue;
      seen.add(climb.uuid);
      const activity = openBetaActivity(climb.type);
      const lengthKm = climb.length && climb.length > 0 ? climb.length / 1000 : 0;
      const media = (climb.media ?? []).find((item) => item.mediaUrl);
      const imageUrl = media?.mediaUrl
        ? media.mediaUrl.startsWith('http')
          ? media.mediaUrl
          : `https://openbeta.io${media.mediaUrl}`
        : null;
      routes.push({
        id: `openbeta-${climb.uuid}`,
        name: decodeEntities(climb.name),
        kind: ROUTE_KIND_LABELS[activity] ?? 'Route',
        color: ROUTE_COLORS[activity] ?? ROUTE_COLORS.rock,
        activity,
        source: 'openbeta',
        grade: openBetaGrade(climb, activity),
        url: `https://openbeta.io/climb/${climb.uuid}`,
        hasGeometry: false,
        point: [lng, lat],
        imageUrl,
        imageCredit: imageUrl ? (media?.username ? `OpenBeta · ${media.username}` : 'OpenBeta') : null,
        imageSourceUrl: imageUrl ? `https://openbeta.io/climb/${climb.uuid}` : null,
        distanceKm,
        lengthKm,
        count: 1,
        unnamed: false,
        wayIds: [],
        reachesSummit: distanceKm <= SUMMIT_TRAIL_RADIUS_KM,
        nearest: [lng, lat],
        bbox: null,
        surface: null,
        foot: null,
        bicycle: null,
        horse: null,
        official: null,
        network: null,
        ref: null,
        difficulty: null,
        style: openBetaStyle(climb.type),
      });
    }
  }
  routes.sort((a, b) => a.distanceKm - b.distanceKm);
  return routes.slice(0, OPENBETA_MAX_ROUTES);
}

function mergeRoutes(lookup: TrailLookup, routes: NearbyTrail[]): TrailLookup {
  if (!routes.length) return lookup;
  const existing = new Set(lookup.trails.map((trail) => trail.id));
  const added = routes.filter((route) => !existing.has(route.id));
  if (!added.length) return lookup;
  const features = [...lookup.geojson.features];
  for (const route of added) {
    if (!route.point) continue;
    features.push({
      type: 'Feature',
      properties: { id: route.id, trailId: route.id, name: route.name, kind: route.kind, color: route.color },
      geometry: { type: 'Point', coordinates: route.point },
    });
  }
  const trails = [...lookup.trails, ...added].sort(
    (a, b) => Number(a.unnamed) - Number(b.unnamed) || a.distanceKm - b.distanceKm,
  );
  return { trails, geojson: { type: 'FeatureCollection', features } };
}

/** Load trails and routes near a summit. Prefer full OpenStreetMap data from
    Overpass; fall back to OpenFreeMap vector tiles if that fails. Climbing
    routes from OpenBeta are merged in when they arrive, without delaying the
    OpenStreetMap trails. */
export async function fetchNearbyTrails(
  peak: { id: string; lat: number; lon: number },
  onUpdate?: (lookup: TrailLookup) => void,
): Promise<TrailLookup> {
  const startOpenBeta = () => {
    const pending =
      openBetaPending.get(peak.id) ??
      fetchOpenBetaRoutes(peak).catch((err) => {
        console.warn('OpenBeta routes failed', err);
        return null;
      });
    openBetaPending.set(peak.id, pending);
    return pending;
  };

  const cached = resultCache.get(peak.id);
  if (cached) {
    if (!openBetaCache.has(peak.id)) {
      const pending = startOpenBeta();
      pending.then((routes) => {
        openBetaPending.delete(peak.id);
        if (!routes) return;
        openBetaCache.set(peak.id, routes);
        if (!routes.length) return;
        const merged = mergeRoutes(cached, routes);
        resultCache.set(peak.id, merged);
        onUpdate?.(merged);
      });
    }
    return cached;
  }

  // Start the tile fallback only if Overpass does not return usable trails.
  let tilesPromise: Promise<TrailLookup> | null = null;
  const getTiles = () => {
    if (!tilesPromise) {
      tilesPromise = fetchNearbyTrailsFromTiles(peak);
      tilesPromise.catch(() => {});
    }
    return tilesPromise;
  };
  const openBetaPromise = startOpenBeta();
  let result: TrailLookup | null = null;
  try {
    const ways = await fetchOverpassWays(peak);
    if (ways.length) {
      const built = buildLookup(peak, ways);
      if (built.trails.length) result = built;
    }
  } catch (err) {
    console.warn('Overpass trails failed, using map tiles', err);
  }
  if (!result) result = await getTiles();

  const cachedOpenBeta = openBetaCache.get(peak.id);
  if (cachedOpenBeta?.length) result = mergeRoutes(result, cachedOpenBeta);
  const baseResult = result;
  resultCache.set(peak.id, baseResult);
  if (resultCache.size > 60) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }

  openBetaPromise.then((routes) => {
    openBetaPending.delete(peak.id);
    if (!routes) return;
    openBetaCache.set(peak.id, routes);
    if (!routes.length) return;
    const merged = mergeRoutes(baseResult, routes);
    resultCache.set(peak.id, merged);
    onUpdate?.(merged);
  });

  return baseResult;
}
