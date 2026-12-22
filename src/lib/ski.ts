import type { IceLevel } from './ice';

export interface SkiPoint {
  id: string;
  lat: number;
  lon: number;
}

export type SkiLevel = IceLevel;
export type SkiTrend = 'fresh' | 'stable' | 'melting';

export interface SkiCondition {
  /** Estimate from 0 to 100. */
  score: number;
  level: SkiLevel;
  trend: SkiTrend;
  /** Average temperature over the past 7 days, in °C. */
  pastMeanC: number;
  coldNights: number;
  rain7Mm: number;
  snow7Cm: number;
  rain3Mm: number;
  snow3Cm: number;
  /** Average daily high over the next 3 days, in °C. */
  nextMaxC: number;
  elevationM: number | null;
}

export interface SkiConditionIndex {
  conditions: Map<string, SkiCondition>;
  missing: number;
  total: number;
}

const API_URL = 'https://api.open-meteo.com/v1/forecast';
const DAILY_FIELDS = 'temperature_2m_max,temperature_2m_min,rain_sum,snowfall_sum';
const GRID_STEP = 0.05;
const BATCH_SIZE = 60;
const RETRY_BATCH_SIZE = 20;
const FETCH_TIMEOUT_MS = 12000;
const FETCH_RETRY_DELAYS_MS = [500, 1500];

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

const cellCache = new Map<string, SkiCondition>();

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

export function skiLevelFor(score: number): SkiLevel {
  if (score >= 80) return 'excellent';
  if (score >= 65) return 'good';
  if (score >= 48) return 'fair';
  if (score >= 30) return 'poor';
  return 'very-poor';
}

/**
 * Estimate ski conditions from daily weather. Fresh snow builds the base,
 * cold air preserves it, and rain or warm days melt it.
 */
function conditionFromResponse(response: OpenMeteoResponse): SkiCondition | null {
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
  const rain7 = past.reduce((sum, index) => sum + Math.max(0, numberOrZero(rain[index])), 0);
  const snow7 = past.reduce((sum, index) => sum + Math.max(0, numberOrZero(snow[index])), 0);
  const rain3 = future.reduce((sum, index) => sum + Math.max(0, numberOrZero(rain[index])), 0);
  const snow3 = future.reduce((sum, index) => sum + Math.max(0, numberOrZero(snow[index])), 0);
  const nextMax = average(future.map((index) => numberOrZero(tmax[index])));

  let score = 24;
  score += clamp(snow7 * 1.8, 0, 26);
  score += clamp(snow3 * 2.8, 0, 22);
  score += clamp(-pastMean * 1.6, -20, 10);
  score += clamp(-nextMax * 1.0, -18, 6);
  score -= clamp(rain7 * 1.7 + rain3 * 2.4, 0, 30);
  score = Math.round(clamp(score, 0, 100));

  const futureMeans = future.map((index) => (numberOrZero(tmax[index]) + numberOrZero(tmin[index])) / 2);
  const futureMean = average(futureMeans);
  const trend: SkiTrend =
    snow3 >= 3 && futureMean <= 0.5 ? 'fresh' : futureMean > 1.5 || rain3 >= 4 ? 'melting' : 'stable';

  return {
    score,
    level: skiLevelFor(score),
    trend,
    pastMeanC: round1(pastMean),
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
    if (!response.ok) {
      const error = new Error(`Weather forecast failed (${response.status}).`) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isRetryableWeatherError(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  const status = (error as Error & { status?: number }).status;
  // Retry timeouts, network failures, rate limits and server errors. A bad
  // request (other 4xx) will not succeed on a second try.
  if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429) return false;
  return true;
}

/** Fetch one forecast batch and retry transient failures with a small pause. */
async function fetchCellChunkWithRetry(cells: GridCell[]): Promise<void> {
  if (!cells.length) return;
  let lastError: unknown = new Error('Weather forecast failed.');
  for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt++) {
    try {
      await fetchCellChunk(cells);
      return;
    } catch (error) {
      lastError = error;
      if (!isRetryableWeatherError(error) || attempt >= FETCH_RETRY_DELAYS_MS.length) throw error;
      const delay = FETCH_RETRY_DELAYS_MS[attempt] ?? FETCH_RETRY_DELAYS_MS[FETCH_RETRY_DELAYS_MS.length - 1];
      await sleep(delay + Math.round(Math.random() * 200));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Weather forecast failed.');
}

/** Load or reuse snow forecast scores for a list of ski routes or stations. */
export async function loadSkiConditionIndex(routes: SkiPoint[]): Promise<SkiConditionIndex> {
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
  const results = await Promise.allSettled(chunks.map((chunk) => fetchCellChunkWithRetry(chunk)));
  const anyFulfilled = results.some((result) => result.status === 'fulfilled');
  if (anyFulfilled) {
    /* One failed batch must not drop stations from the list. Retry the still
       missing grid cells in smaller groups after the other batches finish. */
    const stillMissing = [...cells.values()].filter((cell) => !cellCache.has(cell.key));
    if (stillMissing.length) {
      const retryChunks: GridCell[][] = [];
      for (let index = 0; index < stillMissing.length; index += RETRY_BATCH_SIZE) {
        retryChunks.push(stillMissing.slice(index, index + RETRY_BATCH_SIZE));
      }
      await Promise.allSettled(retryChunks.map((chunk) => fetchCellChunkWithRetry(chunk)));
    }
  }
  const conditions = new Map<string, SkiCondition>();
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

/** Load one snow forecast score for a route card. */
export async function loadSkiConditionForPoint(lat: number, lon: number): Promise<SkiCondition | null> {
  const cell = cellFor(lat, lon);
  const cached = cellCache.get(cell.key);
  if (cached) return cached;
  try {
    await fetchCellChunkWithRetry([cell]);
  } catch {
    return null;
  }
  return cellCache.get(cell.key) ?? null;
}
