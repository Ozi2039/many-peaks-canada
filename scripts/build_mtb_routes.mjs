#!/usr/bin/env node
/**
 * Add OpenStreetMap mountain-bike routes to the route index.
 *
 * Named ways and relations in Canada with one of these tags are included:
 *   - route=mtb
 *   - mtb:scale / mtb:scale:imba / mtb:type
 *   - path=mtb, sport=mtb, mtb=designated
 *   - piste:type=mtb, one-way mtb tags
 *   - piste:difficulty on a one-way bike trail (no shared foot/horse access)
 *   - named linear trails in verified dedicated MTB networks
 *     (Empire 47, SentiersduMoulin, HiawathaFatbike, bike parks)
 *
 * Generic piste:type=fatbike and shared hiking/snowshoe/ski networks are not
 * treated as MTB-only. Elements with the same trail name in the same area are
 * grouped into one route. A named route relation represents its whole route.
 * Each route is linked to a summit with the same strict 2 km rule as other routes.
 *
 * Geometry data is an Overpass extract written to MTB_GEOM (default
 * /tmp/mtbwork/mtb-geom.json):
 *
 * [out:json][timeout:600];
 * area["ISO3166-1"="CA"][admin_level=2]->.ca;
 * (
 *   relation["route"="mtb"]["name"](area.ca);
 *   way["route"="mtb"]["name"](area.ca);
 *   way["highway"~"path|track|cycleway"]["mtb:scale"]["name"](area.ca);
 *   way["highway"~"path|track|cycleway"]["mtb:scale:imba"]["name"](area.ca);
 *   way["highway"~"path|track|cycleway"]["mtb:type"]["name"](area.ca);
 * );
 * out geom;
 *
 * An optional second extract is written to MTB_EXTRA_GEOM (default
 * /tmp/mtbwork/mtb-extra-geom.json):
 *
 * [out:json][timeout:300];
 * area["ISO3166-1"="CA"][admin_level=2]->.ca;
 * (
 *   way["path"="mtb"]["name"](area.ca);
 *   way["sport"="mtb"]["name"](area.ca);
 *   way["piste:type"="fatbike"]["name"](area.ca);
 *   way["oneway:bicycle"="yes"]["piste:difficulty"]["name"](area.ca);
 *   way["network"="HiawathaFatbike"]["name"](area.ca);
 * );
 * out geom;
 *
 * Inputs:  public/data/routes.json, public/data/peaks.json, public/data/peaks-low.json
 * Output:  public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildLinkedPeakIndex, haversineKm } from './route_peak_link.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const HIGH_PEAKS_PATH = path.join(ROOT, 'public/data/peaks.json');
const LOW_PEAKS_PATH = path.join(ROOT, 'public/data/peaks-low.json');
const GEOM_PATH = process.env.MTB_GEOM || '/tmp/mtbwork/mtb-geom.json';
const EXTRA_GEOM_PATH = process.env.MTB_EXTRA_GEOM || '/tmp/mtbwork/mtb-extra-geom.json';
const KIND_LABEL = 'Mountain bike route';
const GROUP_CELL_DEG = 0.1;
const REGION_MAX_KM = 250;
const LINEAR_HIGHWAY = /^(path|track|cycleway|footway|bridleway)$/;
const MTB_NETWORKS = new Set([
  'empire 47',
  'sentiersdumoulin',
  'hiawathafatbike',
  'hartland mountain bike park',
  'whistler mountain bike park',
  'sun peaks bike park',
  'grouse mountain bike park',
  'kamloops bike ranch',
  'langford gravity zone',
  'mount washington bike park',
]);

function norm(value) {
  return String(value ?? '').trim().toLowerCase();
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
      ele: cols.ele[i] ?? 0,
      region: regionIndex >= 0 ? regions[regionIndex] : null,
    });
  }
  return peaks;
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

function foldName(value) {
  return cleanText(value)
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim() ?? '';
}

function rounded(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function hasMtbTag(tags) {
  if (norm(tags.bicycle) === 'no' || norm(tags.bicycle) === 'private') return false;
  if (
    tags.route === 'mtb' ||
    tags['mtb:scale'] !== undefined ||
    tags['mtb:scale:imba'] !== undefined ||
    tags['mtb:type'] !== undefined
  ) {
    return true;
  }
  if (norm(tags.path) === 'mtb' || norm(tags.sport) === 'mtb' || norm(tags.mtb) === 'designated') {
    return true;
  }
  const pisteType = norm(tags['piste:type']);
  if (pisteType === 'mtb') return true;
  if (norm(tags['oneway:mtb']) === 'yes' || norm(tags['mtb:oneway']) === 'yes') return true;
  const foot = norm(tags.foot);
  const horse = norm(tags.horse);
  const sharedUse = foot === 'yes' || foot === 'designated' || horse === 'yes' || horse === 'designated';
  if (
    tags['piste:difficulty'] !== undefined &&
    norm(tags['oneway:bicycle']) === 'yes' &&
    (pisteType === '' || pisteType === 'fatbike') &&
    !sharedUse
  ) {
    return true;
  }
  return MTB_NETWORKS.has(norm(tags.network));
}

function readElements(file) {
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  return parsed.elements ?? [];
}

function geometryLines(element) {
  if (element.type === 'way') {
    if (!element.geometry || element.geometry.length < 2) return [];
    return [element.geometry.map((point) => [point.lon, point.lat])];
  }
  if (element.type === 'relation') {
    const lines = [];
    for (const member of element.members ?? []) {
      if (member.type !== 'way' || member.role === 'inner') continue;
      if (!member.geometry || member.geometry.length < 2) continue;
      lines.push(member.geometry.map((point) => [point.lon, point.lat]));
    }
    return lines;
  }
  return [];
}

function elementBounds(element) {
  if (element.bounds) {
    return {
      minLat: element.bounds.minlat,
      maxLat: element.bounds.maxlat,
      minLon: element.bounds.minlon,
      maxLon: element.bounds.maxlon,
    };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const line of geometryLines(element)) {
    for (const [lon, lat] of line) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
  }
  if (!Number.isFinite(minLat)) return null;
  return { minLat, maxLat, minLon, maxLon };
}

function elementCenter(element) {
  const bounds = elementBounds(element);
  if (!bounds) return null;
  return {
    lat: (bounds.minLat + bounds.maxLat) / 2,
    lon: (bounds.minLon + bounds.maxLon) / 2,
  };
}

function elementLengthKm(element, lines) {
  let total = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      total += haversineKm(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
    }
  }
  return total;
}

function gradeColor(score) {
  if (!Number.isFinite(score)) return null;
  if (score < 0.5) return 'White';
  if (score < 1.5) return 'Green';
  if (score < 2.5) return 'Blue';
  if (score < 3.5) return 'Black';
  return 'Double black';
}

function normalizeMtbGradeValue(raw) {
  const first = cleanText(raw)?.split(/[;,]/, 1)[0]?.trim().toLowerCase();
  if (!first) return null;
  const words = {
    white: 'White',
    green: 'Green',
    easy: 'Green',
    blue: 'Blue',
    'more difficult': 'Blue',
    intermediate: 'Blue',
    black: 'Black',
    difficult: 'Black',
    'very difficult': 'Black',
    'double black': 'Double black',
    'extremely difficult': 'Double black',
    expert: 'Double black',
  };
  if (words[first]) return words[first];
  const numeric = Number.parseFloat(first);
  return Number.isFinite(numeric) ? gradeColor(numeric) : null;
}

function mtbGrade(tags) {
  if (tags['mtb:scale'] !== undefined) return normalizeMtbGradeValue(tags['mtb:scale']);
  if (tags['mtb:scale:imba'] !== undefined) return normalizeMtbGradeValue(tags['mtb:scale:imba']);
  return null;
}

function mtbStyle(tags) {
  const raw = cleanText(tags['mtb:type']);
  if (!raw) return null;
  const first = raw.split(/[;,]/).map((part) => part.trim().toLowerCase()).find(Boolean);
  if (!first) return null;
  const labels = {
    crosscountry: 'Cross-country',
    xc: 'Cross-country',
    'cross country': 'Cross-country',
    allmountain: 'All-mountain',
    am: 'All-mountain',
    'all mountain': 'All-mountain',
    'all mountain/enduro': 'Enduro',
    enduro: 'Enduro',
    downhill: 'Downhill',
    dh: 'Downhill',
    freeride: 'Freeride',
    northshore: 'Northshore',
    trail: 'Trail',
    singletrack: 'Trail',
    uphill: 'Uphill',
    climb: 'Uphill',
    dj: 'Dirt jump',
    'dirt jump': 'Dirt jump',
    trial: 'Trials',
    trials: 'Trials',
  };
  if (labels[first]) return labels[first];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function buildRegionIndex(peaks) {
  const CELL = 0.25;
  const grid = new Map();
  for (const peak of peaks) {
    if (!peak.region || !Number.isFinite(peak.lat) || !Number.isFinite(peak.lon)) continue;
    const key = `${Math.floor(peak.lat / CELL)}:${Math.floor(peak.lon / CELL)}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(peak);
  }
  return {
    nearestRegion(lat, lon) {
      const latReach = Math.ceil(REGION_MAX_KM / (111.32 * CELL)) + 1;
      const lonScale = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
      const lonReach = Math.ceil(REGION_MAX_KM / (111.32 * CELL * lonScale)) + 1;
      const cellY = Math.floor(lat / CELL);
      const cellX = Math.floor(lon / CELL);
      let best = null;
      let bestDistance = REGION_MAX_KM;
      for (let dy = -latReach; dy <= latReach; dy++) {
        for (let dx = -lonReach; dx <= lonReach; dx++) {
          const bucket = grid.get(`${cellY + dy}:${cellX + dx}`);
          if (!bucket) continue;
          for (const peak of bucket) {
            const distanceKm = haversineKm(lat, lon, peak.lat, peak.lon);
            if (distanceKm < bestDistance) {
              bestDistance = distanceKm;
              best = peak;
            }
          }
        }
      }
      return best?.region ?? null;
    },
  };
}

function groupKeyFor(name, center) {
  return `${foldName(name)}:${Math.floor(center.lat / GROUP_CELL_DEG)}:${Math.floor(center.lon / GROUP_CELL_DEG)}`;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const existingRoutes = packed.routes;
const existingIds = new Set(existingRoutes.map((route) => route.id));
const peaks = [...loadPeaks(HIGH_PEAKS_PATH), ...loadPeaks(LOW_PEAKS_PATH)];
const peakLinkIndex = buildLinkedPeakIndex(peaks);
const regionIndex = buildRegionIndex(peaks);

const elements = [];
const seenElementKeys = new Set();
for (const element of [...readElements(GEOM_PATH), ...readElements(EXTRA_GEOM_PATH)]) {
  const key = `${element.type}:${element.id}`;
  if (seenElementKeys.has(key)) continue;
  seenElementKeys.add(key);
  elements.push(element);
}

const relations = [];
const ways = [];
for (const element of elements) {
  if (element.type !== 'relation' && element.type !== 'way') continue;
  const tags = element.tags ?? {};
  if (element.type === 'way' && !LINEAR_HIGHWAY.test(norm(tags.highway))) continue;
  const name = cleanText(tags.name ?? tags['name:en']);
  if (!name || !hasMtbTag(tags)) continue;
  if (tags.access === 'private' || tags.bicycle === 'private' || tags.bicycle === 'no') continue;
  const lines = geometryLines(element);
  if (!lines.length) continue;
  const center = elementCenter(element);
  if (!center) continue;
  const item = {
    element,
    tags,
    name,
    lines,
    center,
    lengthKm: elementLengthKm(element, lines),
  };
  if (element.type === 'relation') relations.push(item);
  else ways.push(item);
}

// Long named route relations absorb member ways with the same trail name so
// one trail does not become several duplicate routes.
const relationKeyByWayId = new Map();
const groups = new Map();
let skippedExisting = 0;
const existingMtbKeys = new Set(
  existingRoutes
    .filter((route) => route.activity === 'mtb' && Number.isFinite(route.lat) && Number.isFinite(route.lon))
    .map((route) => groupKeyFor(route.name, { lat: route.lat, lon: route.lon })),
);
let skippedExistingByName = 0;

function addToGroup(key, item) {
  let group = groups.get(key);
  if (!group) {
    group = { key, items: [] };
    groups.set(key, group);
  }
  group.items.push(item);
}

for (const item of relations) {
  const id = `osm-relation-${item.element.id}`;
  if (existingIds.has(id)) {
    skippedExisting++;
    continue;
  }
  const key = groupKeyFor(item.name, item.center);
  addToGroup(key, item);
  const folded = foldName(item.name);
  for (const member of item.element.members ?? []) {
    if (member.type === 'way') relationKeyByWayId.set(`${member.ref}:${folded}`, key);
  }
}

for (const item of ways) {
  const id = `osm-way-${item.element.id}`;
  if (existingIds.has(id)) {
    skippedExisting++;
    continue;
  }
  const key =
    relationKeyByWayId.get(`${item.element.id}:${foldName(item.name)}`) ??
    groupKeyFor(item.name, item.center);
  addToGroup(key, item);
}

const counts = { added: 0, relations: 0, ways: 0, linked: 0, noRegion: 0, noGrade: 0, noStyle: 0, existingWaySkipped: skippedExisting, existingNameSkipped: 0 };
const byGrade = {};
const byStyle = {};
const byRegion = {};
const newRoutes = [];

for (const group of groups.values()) {
  if (existingMtbKeys.has(group.key)) {
    skippedExistingByName++;
    continue;
  }
  const item =
    group.items.filter((entry) => entry.element.type === 'relation').sort((a, b) => b.lengthKm - a.lengthKm)[0] ??
    [...group.items].sort((a, b) => b.lengthKm - a.lengthKm)[0];
  const { element, tags, name, center, lines, lengthKm } = item;
  const type = element.type;
  if (type !== 'relation' && type !== 'way') continue;
  const routeId = `osm-${type}-${element.id}`;
  if (existingIds.has(routeId)) continue;
  existingMtbKeys.add(group.key);
  const link = peakLinkIndex.nearest(center.lat, center.lon);
  const region = regionIndex.nearestRegion(center.lat, center.lon);
  const grade = mtbGrade(tags);
  const style = mtbStyle(tags);
  const route = {
    id: routeId,
    name,
    activity: 'mtb',
    kind: KIND_LABEL,
    grade,
    lat: rounded(center.lat, 6),
    lon: rounded(center.lon, 6),
    osmType: type,
    osmId: element.id,
    peakId: link?.peak.id ?? null,
    peakName: link?.peak.name ?? null,
    region,
    distanceKm: link ? rounded(link.distanceKm, 2) : null,
  };
  if (style) route.style = style;
  if (lengthKm > 0.005) route.lengthKm = rounded(lengthKm, 3);

  const rawDescription = cleanText(tags.description) ?? cleanText(tags.note);
  if (
    rawDescription &&
    rawDescription.length >= 8 &&
    rawDescription.toLowerCase() !== 'editathon'
  ) {
    route.description = rawDescription.length > 500 ? `${rawDescription.slice(0, 497).trim()}…` : rawDescription;
  }
  const surface = normalizeWord(tags.surface);
  if (surface) route.surface = surface;
  const access = normalizeWord(tags.access);
  if (access) route.access = access;
  if (
    tags.oneway === 'yes' ||
    tags['mtb:oneway'] === 'yes' ||
    tags['oneway:mtb'] === 'yes' ||
    tags['oneway:bicycle'] === 'yes'
  ) {
    route.oneway = true;
  }

  newRoutes.push(route);
  counts.added++;
  if (type === 'relation') counts.relations++;
  else counts.ways++;
  if (link) counts.linked++;
  if (!region) counts.noRegion++;
  if (!grade) counts.noGrade++;
  if (!style) counts.noStyle++;
  if (grade) byGrade[grade] = (byGrade[grade] ?? 0) + 1;
  if (style) byStyle[style] = (byStyle[style] ?? 0) + 1;
  const regionKey = region ?? 'null';
  byRegion[regionKey] = (byRegion[regionKey] ?? 0) + 1;
}

const routes = [...existingRoutes, ...newRoutes].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(ROUTES_PATH, JSON.stringify({ ...packed, routes }));

console.log(
  JSON.stringify(
    {
      sourceElements: elements.length,
      existingWaySkipped: skippedExisting,
      existingNameSkipped: skippedExistingByName,
      newRoutes: counts.added,
      fromRelations: counts.relations,
      fromWays: counts.ways,
      linkedToSummit: counts.linked,
      withoutRegion: counts.noRegion,
      withoutGrade: counts.noGrade,
      withoutStyle: counts.noStyle,
      byGrade,
      byStyle,
      byRegion,
      totalRoutes: routes.length,
      routesFileBytes: fs.statSync(ROUTES_PATH).size,
    },
    null,
    2,
  ),
);
