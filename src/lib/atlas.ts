import type { Summit, SummitSource } from '../types';

/**
 * The atlas ships as a compact column-based JSON file (public/data/peaks.json).
 * Repeated text (countries, regions, ranges) is stored once in lookup tables,
 * which keeps the download small and parsing fast.
 */
interface PackedAtlas {
  v: number;
  countries: string[];
  codes: string[];
  regions: string[];
  ranges: string[];
  sources: SummitSource[];
  cols: {
    id: string[];
    name: string[];
    lat: number[];
    lon: number[];
    ele: number[];
    country: number[];
    region: number[];
    range: number[];
    prominence: number[];
    volcano: number[];
    source: number[];
    osmId: number[];
    wikidata: string[];
    wikipedia: string[];
  };
}

export function unpackAtlas(packed: PackedAtlas): Summit[] {
  const { cols, countries, codes, regions, ranges, sources } = packed;
  const total = cols.id.length;
  const peaks = new Array<Summit>(total);
  for (let i = 0; i < total; i++) {
    const countryIndex = cols.country[i];
    const regionIndex = cols.region[i];
    const rangeIndex = cols.range[i];
    peaks[i] = {
      id: cols.id[i],
      name: cols.name[i],
      lat: cols.lat[i],
      lon: cols.lon[i],
      ele: cols.ele[i],
      country: countries[countryIndex],
      countryCode: codes[countryIndex] ?? '',
      region: regionIndex >= 0 ? regions[regionIndex] : null,
      range: rangeIndex >= 0 ? ranges[rangeIndex] : null,
      prominence: cols.prominence[i] || null,
      volcano: cols.volcano[i] === 1,
      source: sources[cols.source[i]] ?? 'osm',
      osmId: cols.osmId[i] || null,
      wikidata: cols.wikidata[i] || null,
      wikipedia: cols.wikipedia[i] || null,
    };
  }
  return peaks;
}

async function fetchTier(path: string, label: string): Promise<Summit[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!response.ok) {
    throw new Error(`${label} failed to load (${response.status}).`);
  }
  const packed = (await response.json()) as PackedAtlas;
  return unpackAtlas(packed);
}

/** Main tier: every mapped summit at or above 1,000 m. */
export async function loadAtlas(): Promise<Summit[]> {
  return fetchTier('data/peaks.json', 'Summit data');
}

/** Lower tier: mapped summits below 1,000 m, loaded after first paint. */
export async function loadLowAtlas(): Promise<Summit[]> {
  return fetchTier('data/peaks-low.json', 'Lower summit data');
}
