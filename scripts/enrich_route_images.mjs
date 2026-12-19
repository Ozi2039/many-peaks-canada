#!/usr/bin/env node
/**
 * Add route pictures from Mountain Project for every route in the index.
 *
 * Each route with a Mountain Project route URL is read from the small route
 * API endpoint, which returns the route's main photo or topo image as
 * `thumbnail`. Routes without a Mountain Project link are searched by exact
 * name within 10 km. A ski route is linked only to a Mountain Project snow
 * route. Existing route pictures are kept.
 *
 * Output: public/data/routes.json
 * Cache:  /tmp/mp-route-images-cache.json (or MP_CACHE)
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanDuplicateRouteImages } from './clean_duplicate_route_images.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const ROUTE_IMAGES_PATH = path.join(ROOT, 'public/data/route-images.json');
const CACHE_PATH = process.env.MP_CACHE || '/tmp/mp-route-images-cache.json';
const CONCURRENCY = Math.max(1, Number(process.env.MP_CONCURRENCY || 12));
const RATE = Math.max(0.1, Number(process.env.MP_RATE || 8));
const LIMIT = process.env.MP_LIMIT ? Number(process.env.MP_LIMIT) : Infinity;
const WRITE_ROUTES = process.env.MP_WRITE !== '0';
const SEARCH_DISTANCE_KM = 10;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36';
const ROUTE_URL = /^https?:\/\/(?:www\.)?mountainproject\.com\/route\/(\d+)/i;
const CLIMBING = new Set(['rock', 'ice', 'mixed', 'mountaineering']);
const PHOTO_ID = /\/climb\/(\d+)_/;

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

function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0088;
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dp = (lat2 - lat1) * toRad;
  const dl = (lon2 - lon1) * toRad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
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

let cache = { routes: {}, search: {} };
if (fs.existsSync(CACHE_PATH)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    cache = {
      routes: loaded.routes ?? {},
      search: loaded.search ?? {},
    };
  } catch {
    cache = { routes: {}, search: {} };
  }
}

let dirty = 0;
function saveCache(force = false) {
  if (!force && dirty < 500) return;
  try {
    const tmp = `${CACHE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, CACHE_PATH);
    dirty = 0;
  } catch {
    // Cache writes are optional; routes.json is the real output.
  }
}

async function fetchRoutePicture(routeId) {
  if (Object.prototype.hasOwnProperty.call(cache.routes, routeId)) return cache.routes[routeId];
  const response = await request(`https://www.mountainproject.com/api/v2/routes/${routeId}`, {
    headers: { Accept: 'application/json' },
  });
  if (response.status === 404) {
    const result = { thumbnail: '', missing: true };
    cache.routes[routeId] = result;
    dirty++;
    saveCache();
    return result;
  }
  if (!response.ok) throw new Error(`Route API HTTP ${response.status}`);
  const data = await response.json();
  const thumbnail = typeof data.thumbnail === 'string' ? data.thumbnail.trim() : '';
  const result = {
    thumbnail: /^https?:\/\/(?:www\.)?mountainproject\.com\/assets\/photos\//i.test(thumbnail) ? thumbnail : '',
  };
  cache.routes[routeId] = result;
  dirty++;
  saveCache();
  return result;
}

async function searchRoutes(name) {
  if (Array.isArray(cache.search[name])) return cache.search[name];
  const response = await request(
    `https://www.mountainproject.com/api/v2/search?q=${encodeURIComponent(name)}&from=0`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Accept: 'application/json' },
      body: JSON.stringify({ types: ['Route'], filter: [], sort: [] }),
    },
  );
  if (!response.ok) throw new Error(`Search HTTP ${response.status}`);
  const data = await response.json();
  const hits = (data.hits ?? [])
    .map((hit) => hit?._source)
    .filter((source) => source?.type === 'Route' && /\/route\/\d+/.test(source.url ?? ''))
    .map((source) => ({
      url: source.url,
      title: source.title ?? '',
      lat: Array.isArray(source.location) ? source.location[1] : null,
      lon: Array.isArray(source.location) ? source.location[0] : null,
      tags: Array.isArray(source.tags) ? source.tags : [],
    }));
  cache.search[name] = hits;
  dirty++;
  saveCache();
  return hits;
}

function pickMatch(route, hits) {
  const wanted = normalize(route.name);
  if (wanted.length < 2) return null;
  const isSki = route.activity === 'ski';
  let best = null;
  let bestDistance = Infinity;
  for (const hit of hits ?? []) {
    if (hit.lat == null || hit.lon == null) continue;
    if (normalize(hit.title) !== wanted) continue;
    if (!ROUTE_URL.test(hit.url ?? '')) continue;
    if (isSki && !(hit.tags ?? []).some((tag) => /^snow$/i.test(tag))) continue;
    if (!isSki && !CLIMBING.has(route.activity)) continue;
    const distance = haversineKm(route.lat, route.lon, hit.lat, hit.lon);
    if (distance <= SEARCH_DISTANCE_KM && distance < bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best;
}

function pictureSourceUrl(route, mpUrl, thumbnail) {
  const photoId = thumbnail.match(PHOTO_ID)?.[1] ?? null;
  const existing = route.imageSourceUrl ?? '';
  if (/\/photo\/\d+/.test(existing) && (!photoId || existing.includes(`/photo/${photoId}`))) {
    return existing;
  }
  if (photoId) return `https://www.mountainproject.com/photo/${photoId}`;
  return mpUrl;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const initialWithImage = routes.filter((route) => route.imageUrl).length;

const candidates = routes.slice(0, LIMIT);

const stats = {
  candidates: candidates.length,
  direct: 0,
  searched: 0,
  searchMiss: 0,
  matched: 0,
  addedLinks: 0,
  addedImages: 0,
  updatedImages: 0,
  keptExisting: 0,
  noPhotos: 0,
  notFound: 0,
  errors: 0,
  byActivity: {},
};

let processed = 0;
let completed = 0;
const started = Date.now();

async function processRoute(route) {
  let mpUrl = ROUTE_URL.test(route.mountainProjectUrl ?? '') ? route.mountainProjectUrl : null;
  if (!mpUrl) {
    stats.searched++;
    let hits;
    try {
      hits = await searchRoutes(route.name);
    } catch (error) {
      stats.errors++;
      console.warn('Search error:', route.name, error.message);
      return;
    }
    const match = pickMatch(route, hits);
    if (!match) {
      stats.searchMiss++;
      return;
    }
    const before = route.mountainProjectUrl ?? null;
    mpUrl = match.url;
    route.mountainProjectUrl = mpUrl;
    if (before !== mpUrl) stats.addedLinks++;
  } else {
    stats.direct++;
  }

  stats.matched++;
  const routeId = mpUrl.match(ROUTE_URL)?.[1];
  if (!routeId) return;

  let result;
  try {
    result = await fetchRoutePicture(routeId);
  } catch (error) {
    stats.errors++;
    console.warn('Route error:', route.name, routeId, error.message);
    return;
  }

  if (result.missing) stats.notFound++;
  const thumbnail = result.thumbnail;
  if (!thumbnail) {
    if (route.imageUrl) stats.keptExisting++;
    else stats.noPhotos++;
    return;
  }

  const hadImage = Boolean(route.imageUrl);
  if (!hadImage) stats.addedImages++;
  else if (route.imageUrl !== thumbnail) stats.updatedImages++;
  route.imageUrl = thumbnail;
  route.imageCredit = 'Mountain Project';
  route.imageSourceUrl = pictureSourceUrl(route, mpUrl, thumbnail);
  stats.byActivity[route.activity] = (stats.byActivity[route.activity] ?? 0) + 1;
}

async function worker() {
  while (true) {
    const index = processed;
    if (index >= candidates.length) return;
    processed++;
    const route = candidates[index];
    await processRoute(route);
    completed++;
    if (completed % 500 === 0 || completed === candidates.length) {
      const seconds = Math.round((Date.now() - started) / 1000);
      console.log(
        `[${completed}/${candidates.length}] images+${stats.addedImages} links+${stats.addedLinks} ` +
          `matched=${stats.matched} noPhotos=${stats.noPhotos} notFound=${stats.notFound} ` +
          `errors=${stats.errors} (${seconds}s)`,
      );
      saveCache(true);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
saveCache(true);

const duplicateCleanup = cleanDuplicateRouteImages(routes);
const finalWithImage = routes.filter((route) => route.imageUrl).length;
const summary = {
  ...stats,
  initialWithImage,
  finalWithImage,
  duplicatePhotoGroups: duplicateCleanup.duplicatePhotoGroups,
  routesWithDuplicateImagesCleared: duplicateCleanup.routesWithImageCleared,
  routes: routes.length,
  routesWithMountainProjectUrl: routes.filter((route) => ROUTE_URL.test(route.mountainProjectUrl ?? '')).length,
  skiRoutesWithoutLink: routes.filter(
    (route) => route.activity === 'ski' && !ROUTE_URL.test(route.mountainProjectUrl ?? ''),
  ).length,
};

const isFullRun = !Number.isFinite(LIMIT);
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
if (WRITE_ROUTES && isFullRun) {
  const tmp = `${ROUTES_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(packed));
  fs.renameSync(tmp, ROUTES_PATH);
  const imagesTmp = `${ROUTE_IMAGES_PATH}.tmp`;
  fs.writeFileSync(imagesTmp, JSON.stringify({ v: 4, images: routeImages }));
  fs.renameSync(imagesTmp, ROUTE_IMAGES_PATH);
}
console.log('Done:', JSON.stringify({ ...summary, localImageIndex: Object.keys(routeImages).length }));
if (WRITE_ROUTES && isFullRun) {
  console.log('Routes file bytes:', fs.statSync(ROUTES_PATH).size);
  console.log('Route image index bytes:', fs.statSync(ROUTE_IMAGES_PATH).size);
}
