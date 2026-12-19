import type { NearbyTrail } from '../types';

const STORAGE_KEY = 'manypeaks-canada.saved';
const TRAILS_KEY = 'manypeaks-canada.saved-trails';

export interface SavedTrailEntry {
  trail: NearbyTrail;
  peakId: string;
  peakName: string;
}

export function trailSaveKey(peakId: string, trailId: string): string {
  return `${peakId}|${trailId}`;
}

export function readSavedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function saveSavedIds(ids: string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    /* Storage may be blocked in private mode. */
  }
}

export function readSavedTrails(): Record<string, SavedTrailEntry> {
  try {
    const raw = window.localStorage.getItem(TRAILS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, SavedTrailEntry> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Partial<SavedTrailEntry>;
      if (!entry.trail || typeof entry.trail.id !== 'string' || typeof entry.peakId !== 'string') continue;
      result[key] = {
        trail: entry.trail,
        peakId: entry.peakId,
        peakName: typeof entry.peakName === 'string' ? entry.peakName : '',
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveSavedTrails(trails: Record<string, SavedTrailEntry>) {
  try {
    window.localStorage.setItem(TRAILS_KEY, JSON.stringify(trails));
  } catch {
    /* Storage may be blocked in private mode. */
  }
}
