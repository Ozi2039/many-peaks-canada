import type { ElevationBand, RegionCount, Summit } from '../types';
import { foldText, haversineKm, isUnnamedPeak } from '../lib/format';

export type { RegionCount } from '../types';

export interface Atlas {
  peaks: Summit[];
  byId: Map<string, Summit>;
  searchIndex: string[];
  foldedNames: string[];
  namedCount: number;
  unnamedCount: number;
  highest: Summit;
  regions: RegionCount[];
  namedPeaks: Summit[];
}

/** Pre-computed lookups and indices over the full atlas. */
export function buildAtlas(peaks: Summit[]): Atlas {
  const byId = new Map<string, Summit>();
  const searchIndex = new Array<string>(peaks.length);
  const foldedNames = new Array<string>(peaks.length);
  const counts = new Map<string, number>();
  let namedCount = 0;

  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i];
    byId.set(peak.id, peak);
    foldedNames[i] = foldText(peak.name);
    searchIndex[i] = foldText(
      [peak.name, peak.region ?? '', peak.country, peak.range ?? '', isUnnamedPeak(peak.name) ? 'unnamed' : ''].join(' '),
    );
    if (!isUnnamedPeak(peak.name)) namedCount++;
    if (peak.region) counts.set(peak.region, (counts.get(peak.region) ?? 0) + 1);
  }

  const regions: RegionCount[] = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    peaks,
    byId,
    searchIndex,
    foldedNames,
    namedCount,
    unnamedCount: peaks.length - namedCount,
    highest: peaks[0],
    regions,
    namedPeaks: peaks.filter((peak) => !isUnnamedPeak(peak.name)),
  };
}

export function elevationMatches(ele: number, band: ElevationBand): boolean {
  if (band === 'under1000') return ele < 1000;
  if (band === '1000') return ele < 2000;
  if (band === '2000') return ele >= 2000 && ele < 3000;
  if (band === '3000') return ele >= 3000 && ele < 4000;
  if (band === '4000') return ele >= 4000 && ele < 5000;
  if (band === '5000') return ele >= 5000;
  return true;
}

/** Higher score = the summit name matches the search text more closely. */
export function nameRelevance(foldedName: string, needle: string, tokens: string[]): number {
  if (!tokens.length) return 0;
  if (foldedName === needle) return 4;
  if (foldedName.includes(needle)) return 2;
  if (tokens.every((token) => foldedName.includes(token))) return 1;
  return 0;
}

export interface SummitFilterInput {
  peaks: Summit[];
  searchIndex: string[];
  foldedNames: string[];
  region: string;
  band: ElevationBand;
  tokens: string[];
  sort: 'high' | 'low' | 'az' | 'near';
  hasFilters: boolean;
  savedOnly: boolean;
  savedSet: Set<string>;
  userLocation: { lat: number; lon: number } | null;
}

/** Apply the summit tab filters and sort order. */
export function selectSummits(input: SummitFilterInput): Summit[] {
  const { peaks, searchIndex, foldedNames, region, band, tokens, sort, hasFilters, savedOnly, savedSet, userLocation } = input;
  // No search or filter: reuse the full atlas array so the map is not rebuilt.
  if (!hasFilters && sort === 'high') return peaks;

  const needle = tokens.join(' ');
  const out: Array<{ peak: Summit; relevance: number; distance: number }> = [];
  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i];
    if (savedOnly && !savedSet.has(peak.id)) continue;
    if (region !== 'all' && (peak.region ?? '') !== region) continue;
    if (!elevationMatches(peak.ele, band)) continue;
    if (tokens.length) {
      const hay = searchIndex[i];
      let all = true;
      for (const token of tokens) {
        if (!hay.includes(token)) {
          all = false;
          break;
        }
      }
      if (!all) continue;
    }
    const distance =
      sort === 'near' && userLocation
        ? haversineKm(userLocation.lat, userLocation.lon, peak.lat, peak.lon)
        : 0;
    out.push({ peak, relevance: nameRelevance(foldedNames[i], needle, tokens), distance });
  }

  // Name matches first; the chosen sort order breaks ties.
  out.sort((a, b) => {
    if (sort === 'near' && userLocation) return a.distance - b.distance || a.peak.name.localeCompare(b.peak.name);
    if (b.relevance !== a.relevance) return b.relevance - a.relevance;
    if (sort === 'low') return a.peak.ele - b.peak.ele || a.peak.name.localeCompare(b.peak.name);
    if (sort === 'az') return a.peak.name.localeCompare(b.peak.name) || b.peak.ele - a.peak.ele;
    return 0;
  });
  return out.map((entry) => entry.peak);
}

/** Named summits within 350 km of the selected summit, closest first. */
export function findNearbySummits(selected: Summit, peaks: Summit[]): Array<{ peak: Summit; distance: number }> {
  const found: Array<{ peak: Summit; distance: number }> = [];
  for (const peak of peaks) {
    if (peak.id === selected.id || isUnnamedPeak(peak.name)) continue;
    if (Math.abs(peak.lat - selected.lat) > 3.4) continue;
    if (Math.abs(peak.lon - selected.lon) > 9) continue;
    const distance = haversineKm(selected.lat, selected.lon, peak.lat, peak.lon);
    if (distance <= 350) found.push({ peak, distance });
  }
  found.sort((a, b) => a.distance - b.distance);
  return found.slice(0, 3);
}

/** Count summits that match a search and location filter. */
export function countMatchingSummits(
  peaks: Summit[],
  searchIndex: string[],
  savedSet: Set<string>,
  savedOnly: boolean,
  searchText: string,
  regionValue: string,
  bandValue: ElevationBand,
): number {
  const searchTokens = foldText(searchText).split(/\s+/).filter(Boolean);
  let count = 0;
  for (let i = 0; i < peaks.length; i++) {
    const peak = peaks[i];
    if (savedOnly && !savedSet.has(peak.id)) continue;
    if (regionValue !== 'all' && (peak.region ?? '') !== regionValue) continue;
    if (!elevationMatches(peak.ele, bandValue)) continue;
    if (searchTokens.length) {
      const hay = searchIndex[i];
      let all = true;
      for (const token of searchTokens) {
        if (!hay.includes(token)) {
          all = false;
          break;
        }
      }
      if (!all) continue;
    }
    count++;
  }
  return count;
}
