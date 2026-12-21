import type { Language } from './i18n';

export interface NearTown {
  town: string;
  region: string | null;
}

interface NominatimAddress {
  city?: string;
  town?: string;
  municipality?: string;
  village?: string;
  hamlet?: string;
  county?: string;
  state?: string;
  province?: string;
}

interface NominatimResponse {
  address?: NominatimAddress;
}

const cache = new Map<string, Promise<NearTown | null>>();
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

/** Space requests to respect the public Nominatim limit of one per second. */
function schedule<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = 1100 - (Date.now() - lastRequestAt);
    if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return task();
  });
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Look up the nearest town or city for a route point. Used only for routes
 * with no linked peak. Returns null when the lookup fails, so callers keep
 * the province fallback.
 */
export function loadNearTown(lat: number, lon: number, lang: Language): Promise<NearTown | null> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${lang}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url =
    'https://nominatim.openstreetmap.org/reverse' +
    `?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1` +
    `&accept-language=${lang === 'fr' ? 'fr' : 'en'}`;
  const promise = schedule(() =>
    fetch(url)
      .then((response) => (response.ok ? (response.json() as Promise<NominatimResponse>) : null))
      .then((data) => {
        const address = data?.address;
        if (!address) return null;
        const town =
          address.city ?? address.town ?? address.municipality ?? address.village ?? address.hamlet ?? address.county ?? null;
        if (!town) return null;
        return { town, region: address.state ?? address.province ?? null };
      })
      .catch(() => null),
  );
  cache.set(key, promise);
  return promise;
}
