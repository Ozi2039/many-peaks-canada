import { useEffect, useState } from 'react';
import type { Summit } from '../types';
import { loadAtlas, loadLowAtlas } from '../lib/atlas';
import { buildAtlas, type Atlas } from './atlasModel';

/** Load the main summit tier first, then merge the lower tier in the background. */
export function useAtlasData(fallbackError: string): { atlas: Atlas | null; error: string | null } {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const lowPromise = loadLowAtlas().catch((err: unknown) => {
      console.warn('Lower summit tier failed to load', err);
      return [] as Summit[];
    });
    loadAtlas()
      .then((high) => {
        if (!alive) return;
        // The main tier paints first. The lower tier arrives in the background,
        // unless the shared link already points to a lower-tier summit or region.
        const params = new URLSearchParams(window.location.search);
        const peakParam = params.get('peak');
        const regionParam = params.get('region');
        const highRegions = new Set(high.map((peak) => peak.region).filter(Boolean));
        const needsLow =
          params.get('band') === 'under1000' ||
          (!!regionParam && !highRegions.has(regionParam)) ||
          (!!peakParam && !high.some((peak) => peak.id === peakParam));
        if (!needsLow) setAtlas(buildAtlas(high));
        lowPromise.then((low) => {
          if (!alive) return;
          if (!low.length) {
            if (needsLow) setAtlas(buildAtlas(high));
            return;
          }
          const merged = [...high, ...low].sort((a, b) => b.ele - a.ele || a.name.localeCompare(b.name));
          setAtlas(buildAtlas(merged));
        });
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : fallbackError);
      });
    return () => {
      alive = false;
    };
  }, []);

  return { atlas, error };
}
