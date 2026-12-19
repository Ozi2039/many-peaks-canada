import type { Summit } from '../types';
import type { PeakPhoto } from './photo';

interface PackedPeakInfo {
  /** Wikipedia summary. */
  d?: string;
  /** Photo thumbnail URL. */
  u?: string;
  /** Photo source page. */
  s?: string;
  /** Photo credit and license. */
  c?: string;
  /** Wikipedia article URL. */
  w?: string;
}

export interface PeakInfo {
  description: string | null;
  photo: PeakPhoto | null;
  wikiUrl: string | null;
}

let infoPromise: Promise<Record<string, PackedPeakInfo>> | null = null;

function loadAllInfo(): Promise<Record<string, PackedPeakInfo>> {
  if (!infoPromise) {
    infoPromise = fetch(`${import.meta.env.BASE_URL}data/peak-info.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`Peak info failed to load (${response.status}).`);
        return response.json() as Promise<Record<string, PackedPeakInfo>>;
      })
      .catch((err) => {
        infoPromise = null;
        throw err;
      });
  }
  return infoPromise;
}

/** Load the precomputed Wikipedia summary and Commons photo for a summit. */
export async function loadPeakInfo(peak: Summit): Promise<PeakInfo | null> {
  try {
    const all = await loadAllInfo();
    const entry = all[peak.id];
    if (!entry) return null;
    return {
      description: entry.d ?? null,
      photo:
        entry.u && entry.s
          ? {
              url: entry.u,
              sourceUrl: entry.s,
              credit: entry.c ?? 'Wikimedia Commons',
            }
          : null,
      wikiUrl: entry.w ?? null,
    };
  } catch {
    return null;
  }
}
