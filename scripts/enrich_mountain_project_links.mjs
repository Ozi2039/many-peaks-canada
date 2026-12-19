#!/usr/bin/env node
/**
 * Add Mountain Project route page links to the route index.
 *
 * Uses the cached Mountain Project search results from
 * scripts/enrich_route_images.mjs. A link is added only when the route name
 * matches exactly and the Mountain Project route is within 10 km.
 *
 * Output: public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const CACHE_PATH = process.env.MP_CACHE || '/tmp/mp-route-images-cache.json';
const SEARCH_DISTANCE_KM = 10;
const CLIMBING = new Set(['rock', 'ice', 'mixed']);
const ROUTE_URL = /^https?:\/\/(www\.)?mountainproject\.com\/route\/\d+/i;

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

function pickMatch(route, hits) {
  const wanted = normalize(route.name);
  if (wanted.length < 2) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const hit of hits ?? []) {
    if (hit.lat == null || hit.lon == null) continue;
    if (normalize(hit.title) !== wanted) continue;
    if (!ROUTE_URL.test(hit.url ?? '')) continue;
    const distance = haversineKm(route.lat, route.lon, hit.lat, hit.lon);
    if (distance <= SEARCH_DISTANCE_KM && distance < bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best;
}

if (!fs.existsSync(CACHE_PATH)) {
  throw new Error(`Missing Mountain Project cache: ${CACHE_PATH}`);
}
const cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;

let added = 0;
let replaced = 0;
let withPhoto = 0;
for (const route of routes) {
  if (route.imageSourceUrl && ROUTE_URL.test(route.imageSourceUrl)) {
    if (route.mountainProjectUrl !== route.imageSourceUrl) {
      route.mountainProjectUrl = route.imageSourceUrl;
      added++;
    }
  }
  if (!CLIMBING.has(route.activity) && !route.mountainProjectUrl) continue;
  const match = pickMatch(route, cache.search?.[route.name]);
  if (!match) continue;
  if (route.mountainProjectUrl && ROUTE_URL.test(route.mountainProjectUrl) && route.mountainProjectUrl !== match.url) {
    replaced++;
  } else if (!route.mountainProjectUrl || route.mountainProjectUrl !== match.url) {
    added++;
  }
  route.mountainProjectUrl = match.url;
  if (route.imageUrl) withPhoto++;
}

fs.writeFileSync(ROUTES_PATH, JSON.stringify({ v: 2, routes }));
const linked = routes.filter((route) => ROUTE_URL.test(route.mountainProjectUrl ?? '')).length;
console.log('Routes with Mountain Project route link:', linked);
console.log('Added:', added, 'Replaced:', replaced, 'With photo:', withPhoto);
console.log('File bytes:', fs.statSync(ROUTES_PATH).size);
