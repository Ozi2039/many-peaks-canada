#!/usr/bin/env node
/**
 * Rebuild route-to-summit links with the shared strict policy.
 *
 * - Use all summits (high and low).
 * - Ignore unnamed peaks and generic placeholder names.
 * - Keep a link only when the summit is within 2 km of the route point.
 * - Routes without a meaningful nearby summit get peakId/peakName/distanceKm
 *   set to null and open as standalone route cards.
 *
 * Inputs:  public/data/routes.json, public/data/peaks.json, public/data/peaks-low.json
 * Output:  public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROUTE_PEAK_MAX_DISTANCE_KM, buildLinkedPeakIndex } from './route_peak_link.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const HIGH_PEAKS_PATH = path.join(ROOT, 'public/data/peaks.json');
const LOW_PEAKS_PATH = path.join(ROOT, 'public/data/peaks-low.json');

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

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const peaks = [...loadPeaks(HIGH_PEAKS_PATH), ...loadPeaks(LOW_PEAKS_PATH)];
const peakIndex = buildLinkedPeakIndex(peaks);

let linked = 0;
let unlinked = 0;
let cleared = 0;
let changed = 0;
let kept = 0;
let newLinks = 0;
const byActivity = {};

for (const route of routes) {
  const oldPeakId = route.peakId ?? null;
  const match = peakIndex.nearest(route.lat, route.lon);
  const newPeakId = match?.peak.id ?? null;

  if (oldPeakId && !newPeakId) cleared++;
  else if (!oldPeakId && newPeakId) newLinks++;
  else if (oldPeakId && newPeakId && oldPeakId !== newPeakId) changed++;
  else if (oldPeakId && newPeakId) kept++;

  route.peakId = newPeakId;
  route.peakName = match?.peak.name ?? null;
  route.distanceKm = match ? Math.round(match.distanceKm * 100) / 100 : null;

  const activity = route.activity ?? 'unknown';
  byActivity[activity] ??= { total: 0, linked: 0, unlinked: 0 };
  byActivity[activity].total++;
  if (match) {
    linked++;
    byActivity[activity].linked++;
  } else {
    unlinked++;
    byActivity[activity].unlinked++;
  }
}

// Sanity check: every kept link must be named and within the 2 km limit.
const badLinks = routes.filter(
  (route) =>
    route.peakId != null &&
    (route.peakName == null || !Number.isFinite(route.distanceKm) || route.distanceKm > ROUTE_PEAK_MAX_DISTANCE_KM),
);
if (badLinks.length) {
  throw new Error(`Found ${badLinks.length} invalid route links.`);
}

fs.writeFileSync(ROUTES_PATH, JSON.stringify({ ...packed, routes }));

const exampleIds = [
  'mp-108670519',
  'mp-109936047',
  'mp-126672904',
  'mp-119227518',
  'osm-node-14256828562',
  'fqme-site-1615',
  'fqme-site-2853',
  'fqme-site-1666',
  'fqme-site-2056',
  'fqme-site-2255',
  'fqme-site-1664',
];
const examples = routes
  .filter((route) => exampleIds.includes(route.id))
  .map((route) => ({
    id: route.id,
    name: route.name,
    peak: route.peakName,
    distanceKm: route.distanceKm,
    region: route.region,
  }));

console.log(
  JSON.stringify(
    {
      routes: routes.length,
      linked,
      unlinked,
      linkedPercent: Math.round((linked / routes.length) * 1000) / 10,
      maxDistanceKm: ROUTE_PEAK_MAX_DISTANCE_KM,
      meaningfulPeaksIndexed: peakIndex.indexed,
      linkChanges: { cleared, changed, kept, newLinks },
      byActivity,
      examples,
      routesFileBytes: fs.statSync(ROUTES_PATH).size,
    },
    null,
    2,
  ),
);
