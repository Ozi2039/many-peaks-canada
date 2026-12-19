import { haversineKm } from './format';

const TILE_URL = (z: number, x: number, y: number) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const ZOOM = 12;
const SAMPLE_SPACING_KM = 0.035;
const MAX_SAMPLES = 180;

interface ElevationTile {
  size: number;
  data: Float32Array;
}

const tileCache = new Map<string, Promise<ElevationTile | null>>();

function lngLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

async function decodeTile(blob: Blob): Promise<ElevationTile | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = bitmap.width;
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const data = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const r = pixels[i * 4];
      const g = pixels[i * 4 + 1];
      const b = pixels[i * 4 + 2];
      data[i] = r * 256 + g + b / 256 - 32768;
    }
    bitmap.close?.();
    return { size, data };
  } catch {
    return null;
  }
}

function loadTile(z: number, x: number, y: number): Promise<ElevationTile | null> {
  const key = `${z}/${x}/${y}`;
  let pending = tileCache.get(key);
  if (!pending) {
    pending = fetch(TILE_URL(z, x, y))
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => (blob ? decodeTile(blob) : null))
      .catch(() => null);
    tileCache.set(key, pending);
  }
  return pending;
}

function sampleElevation(tile: ElevationTile, lon: number, lat: number): number | null {
  const n = 2 ** ZOOM;
  const fx = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const fy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const px = Math.min(tile.size - 1, Math.max(0, Math.floor((fx - Math.floor(fx)) * tile.size)));
  const py = Math.min(tile.size - 1, Math.max(0, Math.floor((fy - Math.floor(fy)) * tile.size)));
  const value = tile.data[py * tile.size + px];
  return Number.isFinite(value) ? value : null;
}

function resample(lines: Array<Array<[number, number]>>): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let totalKm = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      totalKm += haversineKm(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
    }
  }
  if (totalKm <= 0) return points;
  const spacing = Math.max(SAMPLE_SPACING_KM, totalKm / MAX_SAMPLES);
  for (const line of lines) {
    if (!line.length) continue;
    if (!points.length) points.push(line[0]);
    let carried = 0;
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1];
      const [x1, y1] = line[i];
      const segKm = haversineKm(y0, x0, y1, x1);
      if (segKm <= 0) continue;
      let distance = spacing - carried;
      while (distance <= segKm) {
        const t = distance / segKm;
        points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        distance += spacing;
      }
      carried = (carried + segKm) % spacing;
    }
    const last = line[line.length - 1];
    const prev = points[points.length - 1];
    if (prev && (Math.abs(prev[0] - last[0]) > 1e-7 || Math.abs(prev[1] - last[1]) > 1e-7)) points.push(last);
  }
  return points;
}

/** Estimate total climbing (elevation gain in metres) along a route from the DEM. */
export async function computeElevationGain(lines: Array<Array<[number, number]>>): Promise<number | null> {
  const points = resample(lines);
  if (points.length < 2) return null;
  const tiles = new Map<string, Promise<ElevationTile | null>>();
  for (const [lon, lat] of points) {
    const [x, y] = lngLatToTile(lon, lat, ZOOM);
    const key = `${x}/${y}`;
    if (!tiles.has(key)) tiles.set(key, loadTile(ZOOM, x, y));
  }
  const loaded = new Map<string, ElevationTile | null>();
  await Promise.all(
    [...tiles.entries()].map(async ([key, promise]) => {
      loaded.set(key, await promise);
    }),
  );
  const elevations: number[] = [];
  for (const [lon, lat] of points) {
    const [x, y] = lngLatToTile(lon, lat, ZOOM);
    const tile = loaded.get(`${x}/${y}`);
    if (!tile) continue;
    const elevation = sampleElevation(tile, lon, lat);
    if (elevation != null) elevations.push(elevation);
  }
  if (elevations.length < Math.max(2, points.length * 0.6)) return null;
  // Smooth small DEM steps, then add only real climbs.
  const smoothed = elevations.map((value, index) => {
    const prev = elevations[Math.max(0, index - 1)];
    const next = elevations[Math.min(elevations.length - 1, index + 1)];
    return (prev + value * 2 + next) / 4;
  });
  let gain = 0;
  for (let i = 1; i < smoothed.length; i++) {
    const delta = smoothed[i] - smoothed[i - 1];
    if (delta > 1.5) gain += delta;
  }
  if (gain < 5) return 0;
  return Math.round(gain / 10) * 10;
}
