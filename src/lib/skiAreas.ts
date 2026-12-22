import type { TrailStatus } from '../types';
import { haversineKm } from './format';

export type SkiDifficulty = 'easy' | 'intermediate' | 'advanced' | 'expert' | 'freeride' | 'unknown';
export type SkiTrailStatus = 'groomed' | 'open' | 'closed' | 'unknown';

export interface SkiStation {
  id: string;
  name: string;
  region: string | null;
  locality: string | null;
  country: string;
  lat: number;
  lon: number;
  bbox: [number, number, number, number];
  website: string | null;
  statusKey?: string | null;
  statusUrl?: string | null;
  trailCount: number;
  mappedTrailCount?: number;
  runCount: number;
  difficulty?: Record<string, number>;
}

export interface SkiGeometryTrail {
  n?: string;
  d?: SkiDifficulty;
  l: Array<Array<[number, number]>>;
}

export interface SkiRunsFile {
  id: string;
  trails: SkiGeometryTrail[];
}

export interface SkiStatusTrail {
  name: string;
  difficulty?: SkiDifficulty | null;
  open: boolean;
  groomed: boolean | null;
  glade?: boolean;
}

export interface SkiStatusArea {
  updatedAt: string;
  sourceUrl: string;
  trails: SkiStatusTrail[];
}

export interface SkiStatusFile {
  v: number;
  updatedAt: string;
  areas: Record<string, SkiStatusArea>;
}

export interface SkiTrail {
  id: string;
  name: string;
  difficulty: SkiDifficulty;
  status: SkiTrailStatus;
  official: boolean;
  glade: boolean;
  lines: Array<Array<[number, number]>>;
  listed: boolean;
  lengthKm: number;
}

export interface SkiStationData {
  trails: SkiTrail[];
  statusArea: SkiStatusArea | null;
}

interface SkiAreasFile {
  v: number;
  generatedAt: string;
  source: string;
  areas: SkiStation[];
}

const BASE = import.meta.env.BASE_URL;
let areasPromise: Promise<SkiStation[]> | null = null;
const runsCache = new Map<string, Promise<SkiRunsFile>>();

/** Load the alpine station index (all stations, no geometry). */
export function loadSkiAreas(): Promise<SkiStation[]> {
  if (!areasPromise) {
    areasPromise = fetch(`${BASE}data/ski-areas.json?v=1`)
      .then((response) => {
        if (!response.ok) throw new Error(`Ski areas failed to load (${response.status}).`);
        return response.json() as Promise<SkiAreasFile>;
      })
      .then((file) => file.areas ?? [])
      .catch((error) => {
        areasPromise = null;
        throw error;
      });
  }
  return areasPromise;
}

/**
 * Find the alpine station for a summit. A summit inside a station's run area
 * belongs to that station (for example Montagne des Ormes -> Le Relais).
 * Otherwise use the nearest station within 2 km so a mountain top just outside
 * the mapped runs still opens its station.
 */
export function findStationForPeak(
  peak: { lat: number; lon: number },
  stations: SkiStation[],
): SkiStation | null {
  let contained: { station: SkiStation; distance: number } | null = null;
  let nearest: { station: SkiStation; distance: number } | null = null;
  for (const station of stations) {
    const distance = haversineKm(peak.lat, peak.lon, station.lat, station.lon);
    const [west, south, east, north] = station.bbox;
    if (peak.lon >= west && peak.lon <= east && peak.lat >= south && peak.lat <= north) {
      if (!contained || distance < contained.distance) contained = { station, distance };
    }
    if (distance <= 2 && (!nearest || distance < nearest.distance)) nearest = { station, distance };
  }
  return (contained ?? nearest)?.station ?? null;
}

/** Load the latest official station trail status. It is small and always fresh. */
export async function loadSkiStatus(): Promise<SkiStatusFile | null> {
  try {
    const response = await fetch(`${BASE}data/ski-status.json`, { cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as SkiStatusFile;
  } catch {
    return null;
  }
}

/** Load mapped run geometry for one station. */
export function loadSkiRuns(id: string): Promise<SkiRunsFile> {
  let promise = runsCache.get(id);
  if (!promise) {
    promise = fetch(`${BASE}data/ski-runs/${encodeURIComponent(id)}.json?v=1`)
      .then((response) => {
        if (!response.ok) throw new Error(`Ski runs failed to load (${response.status}).`);
        return response.json() as Promise<SkiRunsFile>;
      })
      .catch((error) => {
        runsCache.delete(id);
        throw error;
      });
    runsCache.set(id, promise);
  }
  return promise;
}

function normText(value: string, keepBrackets: boolean): string {
  let text = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'");
  if (!keepBrackets) text = text.replace(/[([][^)\]]*[)\]]/g, ' ');
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Keys used to match a station trail name with an OpenStreetMap run name.
 * The first key ignores notes in brackets; the second keeps them so names
 * such as "La Gondoleuse [Haut]" stay distinct.
 */
export function trailKeys(name: string): string[] {
  const keys: string[] = [];
  for (const keepBrackets of [false, true]) {
    let text = normText(name, keepBrackets);
    text = text.replace(/^\d+[a-z]?\s+/, '');
    const tokens = text.split(/\s+/).filter(Boolean);
    while (tokens.length > 1 && ['la', 'le', 'les', 'l', 'the'].includes(tokens[0])) tokens.shift();
    const key = tokens.join('');
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function trailKey(name: string): string {
  return trailKeys(name)[0] ?? '';
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let previous = Array.from({ length: n + 1 }, (_, index) => index);
  for (let i = 1; i <= m; i++) {
    const current = [i];
    for (let j = 1; j <= n; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[n];
}

function linesLengthKm(lines: Array<Array<[number, number]>>): number {
  let total = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [lon1, lat1] = line[i - 1];
      const [lon2, lat2] = line[i];
      const toRad = Math.PI / 180;
      const dLat = (lat2 - lat1) * toRad;
      const dLon = (lon2 - lon1) * toRad;
      const a =
        Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
      total += 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
    }
  }
  return total;
}

interface GeometryEntry {
  index: number;
  name: string;
  difficulty: SkiDifficulty;
  keys: string[];
  lines: Array<Array<[number, number]>>;
  lengthKm: number;
}

/**
 * Join official trail status with mapped OpenStreetMap run lines.
 * Official trails keep the station's own name, difficulty and status; mapped
 * runs that are not on the official list stay available with status unknown.
 */
export function mergeStationTrails(
  station: SkiStation,
  runsFile: SkiRunsFile | null,
  statusArea: SkiStatusArea | null,
): SkiStationData {
  const geometry: GeometryEntry[] = (runsFile?.trails ?? []).map((trail, index) => {
    const name = (trail.n ?? '').trim();
    const lines = (trail.l ?? []).filter((line) => line.length >= 2);
    return {
      index,
      name,
      difficulty: trail.d ?? 'unknown',
      keys: name ? trailKeys(name) : [],
      lines,
      lengthKm: linesLengthKm(lines),
    };
  });

  const byKey = new Map<string, number>();
  geometry.forEach((entry, index) => {
    for (const key of entry.keys) if (!byKey.has(key)) byKey.set(key, index);
  });

  const used = new Set<number>();
  const trails: SkiTrail[] = [];
  const usedIds = new Set<string>();

  const uniqueId = (base: string): string => {
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) id = `${base}-${suffix++}`;
    usedIds.add(id);
    return id;
  };

  for (const official of statusArea?.trails ?? []) {
    const keys = trailKeys(official.name);
    let geometryIndex: number | null = null;
    for (const key of keys) {
      const found = byKey.get(key);
      if (found != null && !used.has(found)) {
        geometryIndex = found;
        break;
      }
    }
    if (geometryIndex == null) {
      let best = -1;
      let bestDistance = 99;
      for (let i = 0; i < geometry.length; i++) {
        if (used.has(i) || !geometry[i].keys.length) continue;
        for (const key of keys) {
          for (const geometryKey of geometry[i].keys) {
            if (Math.min(key.length, geometryKey.length) < 8) continue;
            if (Math.abs(key.length - geometryKey.length) > 2) continue;
            const distance = levenshtein(key, geometryKey);
            if (distance < bestDistance) {
              bestDistance = distance;
              best = i;
            }
          }
        }
      }
      if (best >= 0 && bestDistance <= 2) geometryIndex = best;
    }
    if (geometryIndex != null) used.add(geometryIndex);
    const geometryEntry = geometryIndex != null ? geometry[geometryIndex] : null;
    const status: SkiTrailStatus = official.open
      ? official.groomed === true
        ? 'groomed'
        : 'open'
      : 'closed';
    trails.push({
      id: uniqueId(`t:${keys[0] ?? official.name}`),
      name: official.name,
      difficulty: official.difficulty ?? geometryEntry?.difficulty ?? 'unknown',
      status,
      official: true,
      glade: !!official.glade,
      lines: geometryEntry?.lines ?? [],
      listed: true,
      lengthKm: geometryEntry?.lengthKm ?? 0,
    });
  }

  for (const entry of geometry) {
    if (used.has(entry.index)) continue;
    trails.push({
      id: uniqueId(`g:${entry.index}`),
      name: entry.name,
      difficulty: entry.difficulty,
      status: 'unknown',
      official: false,
      glade: false,
      lines: entry.lines,
      listed: !!entry.name,
      lengthKm: entry.lengthKm,
    });
  }

  return { trails, statusArea };
}

export interface SkiStatusCounts {
  groomed: number;
  open: number;
  closed: number;
  total: number;
}

export function stationStatusCounts(statusArea: SkiStatusArea | null): SkiStatusCounts {
  const counts: SkiStatusCounts = { groomed: 0, open: 0, closed: 0, total: 0 };
  for (const trail of statusArea?.trails ?? []) {
    counts.total++;
    if (!trail.open) counts.closed++;
    else {
      counts.open++;
      if (trail.groomed === true) counts.groomed++;
    }
  }
  return counts;
}

export type { TrailStatus };
