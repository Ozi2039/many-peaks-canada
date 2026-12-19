#!/usr/bin/env node
/**
 * Find route-specific photos on Mountain Project for indexed routes.
 *
 * For each climbing route (rock, ice, mixed), search Mountain Project by name,
 * keep only exact name matches within 10 km of the route point, then read the
 * route page. Routes with no photos are skipped so the card does not show a
 * nearby mountain or area photo instead. Routes that already have a Mountain
 * Project route URL are read directly.
 *
 * Results are written to public/data/routes.json as imageUrl, imageCredit and
 * imageSourceUrl. A cache in /tmp lets the script resume after a restart.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const CACHE_PATH = process.env.MP_CACHE || '/tmp/mp-route-images-cache.json';
const CONCURRENCY = Math.max(1, Number(process.env.MP_CONCURRENCY || 5));
const LIMIT = process.env.MP_LIMIT ? Number(process.env.MP_LIMIT) : Infinity;
const SEARCH_DISTANCE_KM = 10;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36';
const CLIMBING = new Set(['rock', 'ice', 'mixed']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { 'User-Agent': UA, ...(options.headers ?? {}) },
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status}`);
        await sleep((response.status === 429 ? 3500 : 1200) * 2 ** attempt);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await sleep(800 * 2 ** attempt);
    }
  }
  throw lastError ?? new Error('Request failed');
}

let cache = { search: {}, pages: {} };
if (fs.existsSync(CACHE_PATH)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    cache = { search: loaded.search ?? {}, pages: loaded.pages ?? {} };
  } catch {
    cache = { search: {}, pages: {} };
  }
}

let dirty = 0;
function saveCache(force = false) {
  if (!force && dirty < 15) return;
  try {
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
    dirty = 0;
  } catch {
    // Cache writes are optional; the route data file is the real output.
  }
}

async function searchRoutes(name) {
  if (Array.isArray(cache.search[name])) return cache.search[name];
  const response = await request(
    `https://www.mountainproject.com/api/v2/search?q=${encodeURIComponent(name)}&from=0`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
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
    }));
  cache.search[name] = hits;
  dirty++;
  saveCache();
  return hits;
}

function parseRoutePage(html, url) {
  if (/- No Photos -/i.test(html) || !/carousel-item-1/.test(html)) return null;
  const rawImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  if (!rawImage) return null;
  const imageUrl = rawImage.replace(/&amp;/g, '&');
  if (!/mountainproject\.com\/assets\/photos\//i.test(imageUrl)) return null;

  let imageSourceUrl = url;
  const photoId = imageUrl.match(/\/(\d+)_medium/i)?.[1];
  if (photoId) {
    const match = html.match(
      new RegExp(`href="(https://www\\.mountainproject\\.com/photo/${photoId}/[^"]+)"`),
    );
    if (match) imageSourceUrl = match[1].replace(/&amp;/g, '&');
  }
  return { imageUrl, imageSourceUrl };
}

async function fetchPageImage(url) {
  if (Object.prototype.hasOwnProperty.call(cache.pages, url)) return cache.pages[url];
  const response = await request(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Page HTTP ${response.status}`);
  const html = await response.text();
  const result = parseRoutePage(html, url);
  cache.pages[url] = result;
  dirty++;
  saveCache();
  return result;
}

function pickMatch(route, hits) {
  const wanted = normalize(route.name);
  if (wanted.length < 2) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const hit of hits) {
    if (hit.lat == null || hit.lon == null) continue;
    if (normalize(hit.title) !== wanted) continue;
    const distance = haversineKm(route.lat, route.lon, hit.lat, hit.lon);
    if (distance <= SEARCH_DISTANCE_KM && distance < bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
for (const route of routes) {
  delete route.imageUrl;
  delete route.imageCredit;
  delete route.imageSourceUrl;
}

const candidates = routes
  .filter((route) => CLIMBING.has(route.activity) || /\/route\/\d+/.test(route.mountainProjectUrl ?? ''))
  .slice(0, LIMIT);

const stats = {
  candidates: candidates.length,
  searched: 0,
  searchMiss: 0,
  matched: 0,
  images: 0,
  noPhotos: 0,
  errors: 0,
  byActivity: { rock: 0, ice: 0, mixed: 0 },
};
let processed = 0;
let completed = 0;
const started = Date.now();

async function processRoute(route) {
  let mpUrl = /\/route\/\d+/.test(route.mountainProjectUrl ?? '') ? route.mountainProjectUrl : null;
  if (!mpUrl) {
    if (!CLIMBING.has(route.activity)) return;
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
    mpUrl = match.url;
  }
  stats.matched++;
  // Keep the specific Mountain Project route page, even when no photo exists.
  if (/^https?:\/\/(www\.)?mountainproject\.com\/route\/\d+/i.test(mpUrl)) route.mountainProjectUrl = mpUrl;
  let image;
  try {
    image = await fetchPageImage(mpUrl);
  } catch (error) {
    stats.errors++;
    console.warn('Page error:', route.name, mpUrl, error.message);
    return;
  }
  if (!image) {
    stats.noPhotos++;
    return;
  }
  route.imageUrl = image.imageUrl;
  route.imageCredit = 'Mountain Project';
  route.imageSourceUrl = image.imageSourceUrl;
  stats.images++;
  stats.byActivity[route.activity]++;
}

async function worker() {
  while (true) {
    const index = processed;
    if (index >= candidates.length) return;
    processed++;
    const route = candidates[index];
    await processRoute(route);
    completed++;
    if (completed % 100 === 0 || completed === candidates.length) {
      const seconds = Math.round((Date.now() - started) / 1000);
      console.log(
        `[${completed}/${candidates.length}] images=${stats.images} matched=${stats.matched} noPhotos=${stats.noPhotos} miss=${stats.searchMiss} errors=${stats.errors} (${seconds}s)`,
      );
      saveCache(true);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
saveCache(true);
fs.writeFileSync(ROUTES_PATH, JSON.stringify(packed));
console.log('Done:', JSON.stringify({ ...stats, byActivity: stats.byActivity, routes: routes.length }));
console.log('Routes file bytes:', fs.statSync(ROUTES_PATH).size);
