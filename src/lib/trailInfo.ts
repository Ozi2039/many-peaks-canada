import type { NearbyTrail } from '../types';

export type TrailLevel = 'Easy' | 'Moderate' | 'Hard' | 'Very hard';

const OSM_LEVELS: Record<string, TrailLevel> = {
  Hiking: 'Easy',
  'Mountain hike': 'Moderate',
  'Demanding mountain hike': 'Hard',
  'Alpine hike': 'Hard',
  'Demanding alpine hike': 'Very hard',
  'Difficult alpine hike': 'Very hard',
};

/** A simple difficulty level for every trail, using the mapped grade when present. */
export function trailLevel(trail: NearbyTrail): TrailLevel {
  if (trail.difficulty) {
    const mapped = OSM_LEVELS[trail.difficulty];
    if (mapped) return mapped;
    const lower = trail.difficulty.toLowerCase();
    if (lower.includes('difficult')) return 'Very hard';
    if (lower.includes('demanding') || lower.includes('alpine')) return 'Hard';
    if (lower.includes('mountain')) return 'Moderate';
    if (lower.includes('hiking')) return 'Easy';
  }

  if (trail.reachesSummit) return trail.lengthKm >= 6 ? 'Hard' : 'Moderate';
  if (trail.lengthKm >= 10) return 'Hard';
  if (trail.lengthKm >= 4) return 'Moderate';
  if (trail.kind === 'Steps') return 'Moderate';
  return 'Easy';
}

const SPEED_KMH: Record<TrailLevel, number> = {
  Easy: 4,
  Moderate: 3,
  Hard: 2.2,
  'Very hard': 1.8,
};

/** Estimated one-way walking time in minutes, rounded to five minutes. */
export function estimateTrailMinutes(trail: NearbyTrail): number {
  const level = trailLevel(trail);
  const minutes = (trail.lengthKm / SPEED_KMH[level]) * 60;
  return Math.max(5, Math.round(minutes / 5) * 5);
}

export function fmtTrailTime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}
