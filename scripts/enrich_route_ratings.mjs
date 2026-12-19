#!/usr/bin/env node
/**
 * Add Mountain Project star ratings to the route index.
 *
 * Read the `rating` field from the Mountain Project route API for every route
 * that has a Mountain Project route URL. Ratings use a 5-star scale. The
 * script keeps a cache so it can resume after a pause or rate limit.
 *
 * Outputs:
 *   public/data/routes.json
 *   public/data/route-images.json (ratings for routes that appear on summit cards)
 * Cache:
 *   /tmp/mp-route-ratings-cache.json (or MP_RATING_CACHE)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const ROUTE_IMAGES_PATH = path.join(ROOT, 'public/data/route-images.json');
const CACHE_PATH = process.env.MP_RATING_CACHE || '/tmp/mp-route-ratings-cache.json';
const CONCURRENCY = Math.max(1, Number(process.env.MP_CONCURRENCY || 12));
const RATE = Math.max(0.1, Number(process.env.MP_RATING_RATE || 8));
const LIMIT = process.env.MP_RATING_LIMIT ? Number(process.env.MP_RATING_LIMIT) : Infinity;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36';
const ROUTE_URL = /^https?:\/\/(?:www\.)?mountainproject\.com\/route\/(\d+)/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let nextSlot = 0;
let pauseUntil = 0;
async function waitSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot, pauseUntil);
  nextSlot = at + 1000 / RATE;
  const wait = at - now;
  if (wait > 0) await sleep(wait);
}

async function request(url, options = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await waitSlot();
      const response = await fetch(url, {
        ...options,
        headers: { 'User-Agent': UA, ...(options.headers ?? {}) },
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status}`);
        const retryAfter = Number(response.headers.get('retry-after'));
        if (response.status === 429) {
          const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 90000;
          pauseUntil = Math.max(pauseUntil, Date.now() + wait);
          console.warn(`Rate limited. Pausing ${Math.round(wait / 1000)}s.`);
        } else {
          await sleep(1500 * 2 ** attempt);
        }
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < 9) await sleep(800 * 2 ** attempt);
    }
  }
  throw lastError ?? new Error('Request failed');
}

let cache = { ratings: {} };
if (fs.existsSync(CACHE_PATH)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    cache = { ratings: loaded.ratings ?? {} };
  } catch {
    cache = { ratings: {} };
  }
}

let dirty = 0;
function saveCache(force = false) {
  if (!force && dirty < 250) return;
  try {
    const tmp = `${CACHE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, CACHE_PATH);
    dirty = 0;
  } catch {
    // Cache writes are optional; routes.json is the real output.
  }
}

const stats = {
  rated: 0,
  noRating: 0,
  missing: 0,
  errors: 0,
  fetchedNow: 0,
  cachedBefore: 0,
};

async function fetchRating(routeId) {
  if (Object.prototype.hasOwnProperty.call(cache.ratings, routeId)) return cache.ratings[routeId];
  const response = await request(`https://www.mountainproject.com/api/v2/routes/${routeId}`, {
    headers: { Accept: 'application/json' },
  });
  if (response.status === 404) {
    const result = { rating: null, missing: true };
    cache.ratings[routeId] = result;
    dirty++;
    saveCache();
    stats.missing++;
    return result;
  }
  if (!response.ok) throw new Error(`Route API HTTP ${response.status}`);
  const data = await response.json();
  const raw = Number(data.rating);
  const rating = Number.isFinite(raw) && raw > 0 && raw <= 5 ? Math.round(raw * 100) / 100 : null;
  const result = { rating };
  cache.ratings[routeId] = result;
  dirty++;
  saveCache();
  stats.fetchedNow++;
  if (rating != null) stats.rated++;
  else stats.noRating++;
  return result;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const ids = [
  ...new Set(
    routes
      .map((route) => route.mountainProjectUrl?.match(ROUTE_URL)?.[1])
      .filter((id) => typeof id === 'string' && id.length > 0),
  ),
];

for (const id of ids) {
  if (Object.prototype.hasOwnProperty.call(cache.ratings, id)) stats.cachedBefore++;
}
const pending = ids.filter((id) => !Object.prototype.hasOwnProperty.call(cache.ratings, id)).slice(0, LIMIT);

console.log(
  `Mountain Project ratings: ${ids.length} unique routes, ${stats.cachedBefore} cached, ${pending.length} to fetch at ${RATE}/s.`,
);

let next = 0;
let completed = 0;
const started = Date.now();

async function worker() {
  while (true) {
    const index = next++;
    if (index >= pending.length) return;
    const id = pending[index];
    try {
      await fetchRating(id);
    } catch (error) {
      stats.errors++;
      console.warn('Rating error:', id, error.message);
    }
    completed++;
    if (completed % 500 === 0 || completed === pending.length) {
      saveCache(true);
      const seconds = Math.round((Date.now() - started) / 1000);
      const rate = completed > 0 ? (completed / seconds).toFixed(1) : '0';
      const remaining = pending.length - completed;
      const etaMinutes = completed > 0 ? Math.round((remaining / (completed / seconds)) / 60) : 0;
      console.log(
        `[${completed}/${pending.length}] rated=${stats.rated} noRating=${stats.noRating} ` +
          `missing=${stats.missing} errors=${stats.errors} (${seconds}s, ${rate}/s, ETA ${etaMinutes}m)`,
      );
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
saveCache(true);

let routesWithRating = 0;
for (const route of routes) {
  const id = route.mountainProjectUrl?.match(ROUTE_URL)?.[1];
  const rating = id ? cache.ratings[id]?.rating : null;
  if (typeof rating === 'number' && rating > 0) {
    route.rating = rating;
    routesWithRating++;
  } else {
    delete route.rating;
  }
}

const routeImages = {};
for (const route of routes) {
  if (!/^osm-(?:node|way|relation)-\d+$/.test(route.id ?? '')) continue;
  const mp = ROUTE_URL.test(route.mountainProjectUrl ?? '') ? route.mountainProjectUrl : null;
  const rating = typeof route.rating === 'number' && route.rating > 0 ? route.rating : null;
  const hasImage = Boolean(route.imageUrl);
  if (!hasImage && !mp && rating == null && !route.fqmeUrl && !route.escaladeQuebecUrl) continue;
  const entry = {};
  if (hasImage) {
    entry.u = route.imageUrl;
    entry.c = route.imageCredit ?? 'Mountain Project';
    entry.s = route.imageSourceUrl ?? null;
  }
  if (mp) entry.mp = mp;
  if (rating != null) entry.r = rating;
  if (route.fqmeUrl) entry.fq = route.fqmeUrl;
  if (route.escaladeQuebecUrl) entry.eq = route.escaladeQuebecUrl;
  if (Object.keys(entry).length) routeImages[route.id] = entry;
}

const routesTmp = `${ROUTES_PATH}.tmp`;
fs.writeFileSync(routesTmp, JSON.stringify(packed));
fs.renameSync(routesTmp, ROUTES_PATH);
const imagesTmp = `${ROUTE_IMAGES_PATH}.tmp`;
fs.writeFileSync(imagesTmp, JSON.stringify({ v: 4, images: routeImages }));
fs.renameSync(imagesTmp, ROUTE_IMAGES_PATH);

const unresolved = ids.filter((id) => !Object.prototype.hasOwnProperty.call(cache.ratings, id));
const summary = {
  ids: ids.length,
  cachedBefore: stats.cachedBefore,
  fetchedNow: stats.fetchedNow,
  rated: ids.filter((id) => typeof cache.ratings[id]?.rating === 'number').length,
  noRating: ids.filter((id) => Object.prototype.hasOwnProperty.call(cache.ratings, id) && cache.ratings[id]?.rating == null).length,
  missing: ids.filter((id) => cache.ratings[id]?.missing).length,
  errors: stats.errors,
  unresolved: unresolved.length,
  routesWithRating,
  localIndexEntries: Object.keys(routeImages).length,
  localIndexWithRating: Object.values(routeImages).filter((entry) => typeof entry.r === 'number').length,
};
console.log('Done:', JSON.stringify(summary));
console.log('Routes file bytes:', fs.statSync(ROUTES_PATH).size);
console.log('Route image index bytes:', fs.statSync(ROUTE_IMAGES_PATH).size);
if (unresolved.length) {
  console.log('Unresolved route IDs:', unresolved.slice(0, 30).join(', '));
}
