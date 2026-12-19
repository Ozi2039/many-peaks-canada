#!/usr/bin/env node
/**
 * Add named downhill freeride runs to the route index.
 *
 * OpenStreetMap tags downhill runs with piste:type=downhill and
 * piste:difficulty=freeride. The main route extract did not include those
 * ways, so this script reads a Canada extract of them (or downloads it),
 * matches each run to its nearest summit within 100 km, and adds one route
 * per name and summit. Existing routes are kept unchanged.
 *
 * Output: public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const HIGH_PEAKS_PATH = path.join(ROOT, 'public/data/peaks.json');
const LOW_PEAKS_PATH = path.join(ROOT, 'public/data/peaks-low.json');
const GEOM_PATH = process.env.FREERIDE_GEOM || '/tmp/freeride-geom.json';
const ROADS_PATH = '/tmp/roads-raw.json';
const MAX_DISTANCE_KM = 100;
const OVERPASS_QUERY = `[out:json][timeout:90];
area["ISO3166-1"="CA"][admin_level=2]->.ca;
(
  way["piste:type"="downhill"]["piste:difficulty"="freeride"]["name"](area.ca);
);
out geom;`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function rounded(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function cleanText(value) {
  if (!value) return null;
  const text = String(value)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function normalizeWord(value) {
  return cleanText(value)?.replace(/_/g, ' ').replace(/;/g, ' and ').toLowerCase() ?? null;
}

function skiStyle(tags) {
  const parts = [];
  const grooming = normalizeWord(tags['piste:grooming']);
  if (grooming === 'backcountry') parts.push('Backcountry');
  else if (grooming) parts.push(grooming.charAt(0).toUpperCase() + grooming.slice(1));
  if (tags.patrolled === 'yes') parts.push('Patrolled');
  return parts.length ? parts.join(' · ') : null;
}

function bboxCenter(points) {
  if (!points.length) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const point of points) {
    if (point.lat < minLat) minLat = point.lat;
    if (point.lat > maxLat) maxLat = point.lat;
    if (point.lon < minLon) minLon = point.lon;
    if (point.lon > maxLon) maxLon = point.lon;
  }
  return { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
}

function lineLengthKm(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineKm(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
  }
  return rounded(total, 3);
}

function loadPeaks(file) {
  const packed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { cols, regions } = packed;
  const peaks = [];
  for (let i = 0; i < cols.id.length; i++) {
    if (!cols.id[i]) continue;
    const regionIndex = cols.region[i];
    peaks.push({
      id: cols.id[i],
      name: cols.name[i],
      lat: cols.lat[i],
      lon: cols.lon[i],
      ele: cols.ele[i],
      region: regionIndex >= 0 ? regions[regionIndex] : null,
    });
  }
  return peaks;
}

function nearestPeak(point, peaks) {
  let best = null;
  let bestDistance = Infinity;
  for (const peak of peaks) {
    const distance = haversineKm(point.lat, point.lon, peak.lat, peak.lon);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = peak;
    }
  }
  return { peak: best, distanceKm: bestDistance };
}

function buildRoadGrid(roads) {
  const CELL = 0.01;
  const grid = new Map();
  const segs = [];
  function addSeg(a, b) {
    const index = segs.length;
    segs.push([a.lon, a.lat, b.lon, b.lat]);
    const c0 = Math.floor(Math.min(a.lon, b.lon) / CELL);
    const c1 = Math.floor(Math.max(a.lon, b.lon) / CELL);
    const r0 = Math.floor(Math.min(a.lat, b.lat) / CELL);
    const r1 = Math.floor(Math.max(a.lat, b.lat) / CELL);
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const key = `${c},${r}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(index);
      }
    }
  }
  for (const road of roads) {
    const geometry = road.geometry;
    if (!geometry || geometry.length < 2) continue;
    for (let i = 0; i < geometry.length - 1; i++) addSeg(geometry[i], geometry[i + 1]);
  }
  return { CELL, grid, segs };
}

function distPointSegKm(lat, lon, seg) {
  const cos = Math.cos((lat * Math.PI) / 180);
  const ax = (seg[0] - lon) * 111.32 * cos;
  const ay = (seg[1] - lat) * 110.574;
  const bx = (seg[2] - lon) * 111.32 * cos;
  const by = (seg[3] - lat) * 110.574;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.sqrt(px * px + py * py);
}

function nearestRoadKm(points, roadData) {
  const { CELL, grid, segs } = roadData;
  let best = Infinity;
  const seen = new Set();
  for (const point of points) {
    const cellX = Math.floor(point.lon / CELL);
    const cellY = Math.floor(point.lat / CELL);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const list = grid.get(`${cellX + dx},${cellY + dy}`);
        if (!list) continue;
        for (const index of list) {
          if (seen.has(index)) continue;
          seen.add(index);
          const distance = distPointSegKm(point.lat, point.lon, segs[index]);
          if (distance < best) best = distance;
        }
      }
    }
  }
  return best;
}

async function loadGeom() {
  if (fs.existsSync(GEOM_PATH)) {
    return JSON.parse(fs.readFileSync(GEOM_PATH, 'utf8')).elements ?? [];
  }
  const url = `https://overpass.openstreetmap.fr/api/interpreter?data=${encodeURIComponent(OVERPASS_QUERY)}`;
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'ManyPeaksCanada/1.0' } });
      if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
      const json = await response.json();
      fs.writeFileSync(GEOM_PATH, JSON.stringify(json));
      return json.elements ?? [];
    } catch (error) {
      lastError = error;
      await sleep(4000 * (attempt + 1));
    }
  }
  throw lastError ?? new Error('Could not load freeride geometry');
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
// Rebuild only the freeride runs added by this script; other routes stay unchanged.
const existingRoutes = packed.routes.filter((route) => route.kind !== 'Ski run');
const existingIds = new Set(existingRoutes.map((route) => `${route.osmType}-${route.osmId}`));
const existingKeys = new Set(existingRoutes.map((route) => `${route.name}|${route.activity}|${route.peakId}`));

const peaks = [...loadPeaks(HIGH_PEAKS_PATH), ...loadPeaks(LOW_PEAKS_PATH)];
const elements = await loadGeom();
const roadData = fs.existsSync(ROADS_PATH)
  ? buildRoadGrid(JSON.parse(fs.readFileSync(ROADS_PATH, 'utf8')).elements)
  : null;

const groups = new Map();
let skippedFar = 0;
let skippedExisting = 0;
let skippedNoGeom = 0;

for (const element of elements) {
  const tags = element.tags ?? {};
  const name = (tags.name ?? tags['name:en'] ?? tags['piste:name'] ?? '').trim();
  if (!name) continue;
  if (existingIds.has(`${element.type}-${element.id}`)) {
    skippedExisting++;
    continue;
  }
  const points = element.geometry ?? [];
  const center = bboxCenter(points);
  if (!center) {
    skippedNoGeom++;
    continue;
  }
  const { peak, distanceKm } = nearestPeak(center, peaks);
  if (!peak) continue;
  if (distanceKm > MAX_DISTANCE_KM) {
    skippedFar++;
    continue;
  }
  const key = `${name}|ski|${peak.id}`;
  if (existingKeys.has(key) || groups.has(key)) continue;
  groups.set(key, { element, name, tags, center, points, peak, distanceKm });
}

const newRoutes = [];
const regions = {};
let totalKm = 0;
for (const { element, name, tags, center, points, peak, distanceKm } of groups.values()) {
  const lengthKm = lineLengthKm(points);
  const description = cleanText(tags.description) ?? cleanText(tags.note);
  const surface = normalizeWord(tags.surface);
  const access = normalizeWord(tags.access);
  const style = skiStyle(tags);
  const route = {
    id: `osm-${element.type}-${element.id}`,
    name,
    activity: 'ski',
    kind: 'Ski run',
    grade: 'Freeride',
    lat: rounded(center.lat, 6),
    lon: rounded(center.lon, 6),
    osmType: element.type,
    osmId: element.id,
    peakId: peak.id,
    peakName: peak.name,
    region: peak.region,
    distanceKm: rounded(distanceKm, 2),
  };
  if (description && description.length >= 8 && description.toLowerCase() !== 'editathon') {
    route.description = description;
  }
  if (surface) route.surface = surface;
  if (access) route.access = access;
  if (tags.oneway === 'yes' || tags['piste:oneway'] === 'yes') route.oneway = true;
  if (style) route.style = style;
  if (lengthKm > 0) route.lengthKm = lengthKm;
  if (roadData) {
    const nearestRoad = nearestRoadKm(points, roadData);
    if (nearestRoad <= 1.0) route.roadAccessKm = rounded(nearestRoad, 2);
  }
  newRoutes.push(route);
  totalKm += lengthKm;
  regions[peak.region ?? '?'] = (regions[peak.region ?? '?'] ?? 0) + 1;
}

const routes = [...existingRoutes, ...newRoutes].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(ROUTES_PATH, JSON.stringify({ v: 2, routes }));

console.log('Kept existing routes:', existingRoutes.length);
console.log('Added freeride ski runs:', newRoutes.length, 'peaks:', new Set(newRoutes.map((r) => r.peakId)).size);
console.log('Regions:', regions);
console.log('Total length km:', Math.round(totalKm));
console.log('Lengths:', newRoutes.filter((r) => r.lengthKm).length, 'Styles:', newRoutes.filter((r) => r.style).length, 'Road access:', newRoutes.filter((r) => r.roadAccessKm != null).length);
console.log('Skipped existing:', skippedExisting, 'no geometry:', skippedNoGeom, 'beyond 100 km:', skippedFar);
console.log('Total routes:', routes.length, 'file bytes:', fs.statSync(ROUTES_PATH).size);
