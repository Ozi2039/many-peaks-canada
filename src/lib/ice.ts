import type { IndexedRoute } from './routesIndex';

export type IceLevel = 'excellent' | 'good' | 'fair' | 'poor' | 'very-poor';
export type IceTrend = 'forming' | 'stable' | 'melting';

export interface IceCondition {
  /** Estimate from 0 to 100. */
  score: number;
  level: IceLevel;
  trend: IceTrend;
  /** Average temperature over the past 7 days, in °C. */
  pastMeanC: number;
  /** Days in the past 7 with a freezing night and a mild day. */
  freezeThawDays: number;
  coldNights: number;
  rain7Mm: number;
  snow7Cm: number;
  rain3Mm: number;
  snow3Cm: number;
  /** Average daily high over the next 3 days, in °C. */
  nextMaxC: number;
  elevationM: number | null;
}

export interface IceConditionIndex {
  conditions: Map<string, IceCondition>;
  missing: number;
  total: number;
}

const API_URL = 'https://api.open-meteo.com/v1/forecast';
const DAILY_FIELDS = 'temperature_2m_max,temperature_2m_min,rain_sum,snowfall_sum';
const GRID_STEP = 0.05;
const BATCH_SIZE = 60;
const FETCH_TIMEOUT_MS = 12000;

interface OpenMeteoDaily {
  time?: string[];
  temperature_2m_max?: Array<number | null>;
  temperature_2m_min?: Array<number | null>;
  rain_sum?: Array<number | null>;
  snowfall_sum?: Array<number | null>;
}

interface OpenMeteoResponse {
  latitude?: number;
  longitude?: number;
  elevation?: number;
  utc_offset_seconds?: number;
  daily?: OpenMeteoDaily;
}

const cellCache = new Map<string, IceCondition>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function numberOrZero(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function iceLevelFor(score: number): IceLevel {
  if (score >= 80) return 'excellent';
  if (score >= 65) return 'good';
  if (score >= 48) return 'fair';
  if (score >= 30) return 'poor';
  return 'very-poor';
}

/**
 * Estimate ice conditions from daily weather. Cold days build ice, freezing
 * nights preserve it, freeze-thaw cycles rebuild it, and rain or heavy snow
 * make it weaker or harder to find.
 */
function conditionFromResponse(response: OpenMeteoResponse): IceCondition | null {
  const daily = response.daily;
  const time = daily?.time ?? [];
  const tmax = daily?.temperature_2m_max ?? [];
  const tmin = daily?.temperature_2m_min ?? [];
  const rain = daily?.rain_sum ?? [];
  const snow = daily?.snowfall_sum ?? [];
  const length = Math.min(time.length, tmax.length, tmin.length, rain.length, snow.length);
  if (length < 8) return null;

  const offsetSeconds = numberOrZero(response.utc_offset_seconds);
  const localDate = new Date(Date.now() + offsetSeconds * 1000).toISOString().slice(0, 10);
  const todayFound = time.indexOf(localDate);
  // The API returns 7 past days first, then today and the forecast.
  const todayIndex = clamp(todayFound >= 7 ? todayFound : 7, 7, length - 1);
  const past = Array.from({ length: 7 }, (_, step) => todayIndex - 7 + step);
  const future: number[] = [];
  for (let index = todayIndex; index < Math.min(length, todayIndex + 3); index++) future.push(index);

  const means = past.map((index) => (numberOrZero(tmax[index]) + numberOrZero(tmin[index])) / 2);
  const pastMean = average(means);
  const coldNights = past.filter((index) => numberOrZero(tmin[index]) <= -2).length;
  const freezeThawDays = past.filter(
    (index) => numberOrZero(tmin[index]) <= -2 && numberOrZero(tmax[index]) >= 1,
  ).length;
  const rain7 = past.reduce((sum, index) => sum + Math.max(0, numberOrZero(rain[index])), 0);
  const snow7 = past.reduce((sum, index) => sum + Math.max(0, numberOrZero(snow[index])), 0);
  const rain3 = future.reduce((sum, index) => sum + Math.max(0, numberOrZero(rain[index])), 0);
  const snow3 = future.reduce((sum, index) => sum + Math.max(0, numberOrZero(snow[index])), 0);
  const nextMax = average(future.map((index) => numberOrZero(tmax[index])));

  let score = 45;
  score += clamp(-pastMean * 3.0, -28, 18);
  score += clamp((coldNights / 7) * 14, 0, 14);
  score += Math.min(9, freezeThawDays * 3);
  score += clamp(-nextMax * 1.8, -20, 9);
  score -= clamp(rain7 * 1.6 + rain3 * 2.0, 0, 32);
  score -= clamp(snow7 * 0.45 + snow3 * 0.8, 0, 16);
  score = Math.round(clamp(score, 0, 100));

  const past3Mean = average(means.slice(-3));
  const futureMeans = future.map((index) => (numberOrZero(tmax[index]) + numberOrZero(tmin[index])) / 2);
  const futureMean = average(futureMeans);
  const trend: IceTrend =
    futureMean < past3Mean - 1.5 ? 'forming' : futureMean > past3Mean + 1.5 ? 'melting' : 'stable';

  return {
    score,
    level: iceLevelFor(score),
    trend,
    pastMeanC: round1(pastMean),
    freezeThawDays,
    coldNights,
    rain7Mm: round1(rain7),
    snow7Cm: round1(snow7),
    rain3Mm: round1(rain3),
    snow3Cm: round1(snow3),
    nextMaxC: round1(nextMax),
    elevationM: typeof response.elevation === 'number' ? Math.round(response.elevation) : null,
  };
}

interface GridCell {
  key: string;
  lat: number;
  lon: number;
}

function cellFor(lat: number, lon: number): GridCell {
  const snappedLat = Math.floor(lat / GRID_STEP) * GRID_STEP + GRID_STEP / 2;
  const snappedLon = Math.floor(lon / GRID_STEP) * GRID_STEP + GRID_STEP / 2;
  return {
    key: `${snappedLat.toFixed(3)},${snappedLon.toFixed(3)}`,
    lat: Number(snappedLat.toFixed(4)),
    lon: Number(snappedLon.toFixed(4)),
  };
}

async function fetchCellChunk(cells: GridCell[]): Promise<void> {
  if (!cells.length) return;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      latitude: cells.map((cell) => cell.lat.toFixed(4)).join(','),
      longitude: cells.map((cell) => cell.lon.toFixed(4)).join(','),
      daily: DAILY_FIELDS,
      past_days: '7',
      forecast_days: '4',
      timezone: 'auto',
    });
    const response = await fetch(`${API_URL}?${params.toString()}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Weather forecast failed (${response.status}).`);
    const json = (await response.json()) as OpenMeteoResponse | OpenMeteoResponse[];
    const list = Array.isArray(json) ? json : [json];
    if (list.length !== cells.length) throw new Error('Weather forecast response size mismatch.');
    list.forEach((entry, index) => {
      const condition = conditionFromResponse(entry);
      if (condition) cellCache.set(cells[index].key, condition);
    });
  } finally {
    window.clearTimeout(timer);
  }
}

/** Load or reuse forecast scores for a list of routes. */
export async function loadIceConditionIndex(routes: IndexedRoute[]): Promise<IceConditionIndex> {
  const cells = new Map<string, GridCell>();
  for (const route of routes) {
    const cell = cellFor(route.lat, route.lon);
    if (!cellCache.has(cell.key)) cells.set(cell.key, cell);
  }
  const pending = [...cells.values()];
  const chunks: GridCell[][] = [];
  for (let index = 0; index < pending.length; index += BATCH_SIZE) {
    chunks.push(pending.slice(index, index + BATCH_SIZE));
  }
  const results = await Promise.allSettled(chunks.map(fetchCellChunk));
  const conditions = new Map<string, IceCondition>();
  let missing = 0;
  for (const route of routes) {
    const condition = cellCache.get(cellFor(route.lat, route.lon).key);
    if (condition) conditions.set(route.id, condition);
    else missing++;
  }
  if (routes.length > 0 && conditions.size === 0) {
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failed) throw failed.reason instanceof Error ? failed.reason : new Error('Weather forecast failed.');
  }
  return { conditions, missing, total: routes.length };
}

/** Load one forecast score for a route card. */
export async function loadIceConditionForPoint(lat: number, lon: number): Promise<IceCondition | null> {
  const cell = cellFor(lat, lon);
  const cached = cellCache.get(cell.key);
  if (cached) return cached;
  try {
    await fetchCellChunk([cell]);
  } catch {
    return null;
  }
  return cellCache.get(cell.key) ?? null;
}

