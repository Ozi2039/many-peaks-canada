#!/usr/bin/env node
/**
 * Add routes, trails and ski/mountaineering lines tied to summits below 1,000 m.
 *
 * Existing high-summit entries are kept unchanged. The remaining OpenStreetMap
 * route elements from the cached Canada extract are matched to their nearest
 * summit among all summits within 100 km, using the same rule and the same
 * name + activity + summit de-duplication as the existing index. Elements whose
 * nearest summit is below 1,000 m are added.
 *
 * Inputs:
 *   public/data/routes.json
 *   public/data/peaks.json
 *   public/data/peaks-low.json
 *   /tmp/routes-geom.json   (Overpass route extract for Canada)
 *   /tmp/roads-raw.json     (Overpass roads extract, used for road access)
 *
 * Output: public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const HIGH_PEAKS_PATH = path.join(ROOT, 'public/data/peaks.json');
const LOW_PEAKS_PATH = path.join(ROOT, 'public/data/peaks-low.json');
const MAX_DISTANCE_KM = 100;
const GEOM_PATH = '/tmp/routes-geom.json';
const ROADS_PATH = '/tmp/roads-raw.json';

const MOUNTAIN_PROJECT_GRADES = {
  '100 Zulu': { grade: '5.10a', url: 'https://www.mountainproject.com/route/119868535/one-hundred-zulu' },
  Centurion: { grade: '5.10b/c', url: 'https://www.mountainproject.com/route/111739226/centurion' },
  'Dancing Sasquatch': { grade: '5.5', url: 'https://www.mountainproject.com/route/117900018/dancing-sasquatch' },
  'Frontside 180': { grade: '5.7', url: 'https://www.mountainproject.com/route/117387778/frontside-180' },
  'Ha Ling NE Face Climbing Route': {
    grade: '5.6',
    url: 'https://www.mountainproject.com/route/105928964/ne-buttress-aka-ne-face',
  },
  SOMWOW: { grade: '5.8-', url: 'https://www.mountainproject.com/route/106863038/somwow-seven-one-move-wonders-of-the-world' },
  'Star Chek': { grade: '5.8+', url: 'https://www.mountainproject.com/route/107104796/star-chek' },
  'Yak Chek': { grade: '5.9', url: 'https://www.mountainproject.com/route/106517307/yak-check' },
};

const SKI_SAC_GRADES = {
  hiking: 'Easy',
  mountain_hiking: 'Intermediate',
  demanding_mountain_hiking: 'Advanced',
  alpine_hiking: 'Expert',
  difficult_alpine_hiking: 'Expert',
};

const MOUNTAIN_SAC_GRADES = {
  alpine_hiking: 'Alpine hike',
  demanding_alpine_hiking: 'Demanding alpine hike',
  difficult_alpine_hiking: 'Difficult alpine hike',
};

const KIND_LABELS = {
  rock: 'Rock route',
  ice: 'Ice route',
  mixed: 'Mixed route',
  ski: 'Ski tour',
  mountaineering: 'Mountaineering route',
};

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

function firstTag(tags, keys) {
  for (const key of keys) {
    const value = tags[key];
    if (value && value.trim()) return value.trim();
  }
  return null;
}

function isMixedClimb(tags) {
  return (
    (tags['climbing:mixed'] !== undefined && tags['climbing:mixed'] !== 'no') ||
    tags['climbing:grade:mixed'] !== undefined ||
    tags.sport === 'mixed_climbing' ||
    tags.climbing === 'mixed'
  );
}

function isIceClimb(tags) {
  return (
    tags['climbing:ice'] !== undefined ||
    tags['climbing:grade:ice'] !== undefined ||
    tags.ice_rating !== undefined ||
    tags['climbing:ice_rating'] !== undefined ||
    tags.sport === 'ice_climbing' ||
    tags.climbing === 'ice'
  );
}

function climbingActivity(tags) {
  if (isMixedClimb(tags)) return 'mixed';
  if (isIceClimb(tags)) return 'ice';
  return 'rock';
}

function climbingGrade(tags) {
  return firstTag(tags, [
    'climbing:grade:yds_class',
    'climbing:grade:yds',
    'climbing:yds',
    'climbing:grade:french',
    'climbing:grade:uiaa',
    'climbing:grade:mixed',
    'climbing:grade:ice',
    'climbing:grade:wi',
    'climbing:grade:ai',
    'climbing:ice_rating',
    'ice_rating',
    'climbing:grade',
  ]);
}

function isAlpineSac(value) {
  return Boolean(value && MOUNTAIN_SAC_GRADES[value]);
}

function classify(element) {
  const tags = element.tags ?? {};
  if (tags.sport === 'climbing' && (tags.climbing === 'route' || tags.climbing === 'route_bottom')) {
    return climbingActivity(tags);
  }
  if (isMixedClimb(tags)) return 'mixed';
  if (isIceClimb(tags)) return 'ice';
  if (tags['piste:type'] && /^(skitour|backcountry|tour)$/.test(tags['piste:type'])) return 'ski';
  if (tags.route === 'ski' && !/^(downhill|nordic)$/.test(tags['piste:type'] ?? '')) return 'ski';
  if (/^(path|footway|track)$/.test(tags.highway ?? '') && isAlpineSac(tags.sac_scale)) return 'mountaineering';
  return null;
}

function parseLengthKm(value) {
  if (!value) return null;
  const num = Number.parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round((num / 1000) * 1000) / 1000;
}

function climbingStyle(tags) {
  const parts = [];
  if (tags['climbing:boulder'] === 'yes') parts.push('Bouldering');
  else if (tags['climbing:ice'] && tags['climbing:ice'] !== 'no') parts.push('Ice');
  else if (tags['climbing:mixed'] && tags['climbing:mixed'] !== 'no') parts.push('Mixed');
  else if (tags['climbing:sport'] === 'yes' && tags['climbing:trad'] === 'yes') parts.push('Sport and trad');
  else if (tags['climbing:sport'] === 'yes') parts.push('Sport');
  else if (tags['climbing:trad'] === 'yes') parts.push('Trad');
  else if (tags['climbing:toprope'] === 'yes') parts.push('Top rope');
  if (tags['climbing:multipitch'] === 'yes') parts.push('Multi-pitch');
  else if (tags['climbing:bolted'] === 'yes' && !parts.includes('Sport')) parts.push('Bolted');
  return parts.length ? parts.join(' · ') : null;
}

function skiStyle(tags) {
  const parts = [];
  const grooming = normalizeWord(tags['piste:grooming']);
  if (grooming === 'backcountry') parts.push('Backcountry');
  else if (grooming) parts.push(grooming.charAt(0).toUpperCase() + grooming.slice(1));
  if (tags.patrolled === 'yes') parts.push('Patrolled');
  if (tags['piste:type'] === 'skitour' && !parts.length) parts.push('Ski tour');
  return parts.length ? parts.join(' · ') : null;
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

function elementPoints(element) {
  if (element.type === 'node') return [{ lat: element.lat, lon: element.lon }];
  if (element.type === 'way') return element.geometry ?? [];
  const points = [];
  for (const member of element.members ?? []) {
    if (member.geometry) points.push(...member.geometry);
    else if (typeof member.lat === 'number' && typeof member.lon === 'number') points.push({ lat: member.lat, lon: member.lon });
  }
  return points;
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

function rounded(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function buildRoadGrid(roads) {
  const CELL = 0.01;
  const grid = new Map();
  const segs = [];
  function addSeg(a, b) {
    const ax = a.lon;
    const ay = a.lat;
    const bx = b.lon;
    const by = b.lat;
    const index = segs.length;
    segs.push([ax, ay, bx, by]);
    const c0 = Math.floor(Math.min(ax, bx) / CELL);
    const c1 = Math.floor(Math.max(ax, bx) / CELL);
    const r0 = Math.floor(Math.min(ay, by) / CELL);
    const r1 = Math.floor(Math.max(ay, by) / CELL);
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
    const lat = point.lat;
    const lon = point.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    const cellX = Math.floor(lon / CELL);
    const cellY = Math.floor(lat / CELL);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const list = grid.get(`${cellX + dx},${cellY + dy}`);
        if (!list) continue;
        for (const index of list) {
          if (seen.has(index)) continue;
          seen.add(index);
          const distance = distPointSegKm(lat, lon, segs[index]);
          if (distance < best) best = distance;
        }
      }
    }
  }
  return best;
}

function loadPeaks(file, low) {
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
      low,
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

function buildRoute(element, activity, center, peak, distanceKm) {
  const tags = element.tags ?? {};
  const name = (tags.name ?? tags['name:en'] ?? '').trim();
  if (!name) return null;

  let grade = null;
  let gradeSource = null;
  let gradeSourceUrl = null;

  if (activity === 'ski') {
    const difficulty = tags['piste:difficulty'];
    if (difficulty) grade = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
    else if (SKI_SAC_GRADES[tags.sac_scale]) {
      grade = SKI_SAC_GRADES[tags.sac_scale];
      gradeSource = 'OSM trail difficulty';
    }
  } else if (activity === 'mountaineering') {
    grade = MOUNTAIN_SAC_GRADES[tags.sac_scale] ?? null;
  } else {
    grade = climbingGrade(tags);
  }

  const mp = MOUNTAIN_PROJECT_GRADES[name];
  if (!grade && mp) {
    grade = mp.grade;
    gradeSource = 'Mountain Project';
    gradeSourceUrl = mp.url;
  } else if (!grade && tags['climbing:grade:hueco']) {
    grade = cleanText(tags['climbing:grade:hueco']);
    gradeSource = 'OSM bouldering grade';
  } else if (!grade && tags['IFAS Grade']) {
    const first = cleanText(String(tags['IFAS Grade']).split(',')[0]);
    if (first) {
      grade = first;
      gradeSource = 'OSM alpine grade';
    }
  } else if (!grade && activity === 'ski' && SKI_SAC_GRADES[tags.sac_scale]) {
    grade = SKI_SAC_GRADES[tags.sac_scale];
    gradeSource = 'OSM trail difficulty';
  }

  const rawDescription = cleanText(tags.description) ?? cleanText(tags.note);
  const description =
    rawDescription && rawDescription.length >= 8 && rawDescription.toLowerCase() !== 'editathon'
      ? rawDescription
      : null;
  const surface = normalizeWord(tags.surface);
  const access = normalizeWord(tags.access);
  const style = activity === 'ski' ? skiStyle(tags) : climbingStyle(tags);
  const pitches = Number.parseInt(tags['climbing:pitches'] ?? '', 10);
  const lengthKm = parseLengthKm(tags['climbing:length']);
  const mpTag = cleanText(tags['climbing:url:mountainproject']) ?? cleanText(tags.url);
  const mountainProjectUrl =
    mpTag && /^https?:\/\/(www\.)?mountainproject\.com\//i.test(mpTag)
      ? mpTag
      : mp?.url ?? null;

  const route = {
    id: `osm-${element.type}-${element.id}`,
    name,
    activity,
    kind: KIND_LABELS[activity],
    grade,
    lat: rounded(center.lat, 6),
    lon: rounded(center.lon, 6),
    osmType: element.type,
    osmId: element.id,
    peakId: peak.id,
    peakName: peak.name,
    region: peak.region,
    distanceKm: rounded(distanceKm, 2),
  };

  if (gradeSource) route.gradeSource = gradeSource;
  if (gradeSourceUrl) route.gradeSourceUrl = gradeSourceUrl;
  if (description) route.description = description;
  if (surface) route.surface = surface;
  if (access) route.access = access;
  if (tags.oneway === 'yes' || tags['piste:oneway'] === 'yes') route.oneway = true;
  if (style) route.style = style;
  if (Number.isFinite(pitches) && pitches > 0) route.pitches = pitches;
  if (lengthKm) route.lengthKm = lengthKm;
  if (mountainProjectUrl) route.mountainProjectUrl = mountainProjectUrl;

  return route;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const highPeaks = loadPeaks(HIGH_PEAKS_PATH, false);
const lowPeaks = loadPeaks(LOW_PEAKS_PATH, true);
const highPeakIds = new Set(highPeaks.map((peak) => peak.id));
const lowPeakIds = new Set(lowPeaks.map((peak) => peak.id));
const allPeaks = [...highPeaks, ...lowPeaks];

// Keep the existing high-summit index; rebuild the low-summit additions so reruns stay clean.
const existingRoutes = packed.routes.filter((route) => !lowPeakIds.has(route.peakId) || route.peakId === null);
const existingIds = new Set(existingRoutes.map((route) => `${route.osmType}-${route.osmId}`));
const existingKeys = new Set(existingRoutes.map((route) => `${route.name}|${route.activity}|${route.peakId}`));

const elements = JSON.parse(fs.readFileSync(GEOM_PATH, 'utf8')).elements;
const roads = JSON.parse(fs.readFileSync(ROADS_PATH, 'utf8')).elements;
const roadData = buildRoadGrid(roads);

const groups = new Map();
let skippedOther = 0;
let skippedNoPoint = 0;
let skippedHigh = 0;
let skippedFar = 0;

for (const element of elements) {
  if (existingIds.has(`${element.type}-${element.id}`)) continue;
  const activity = classify(element);
  if (!activity) {
    skippedOther++;
    continue;
  }
  const name = (element.tags?.name ?? element.tags?.['name:en'] ?? '').trim();
  if (!name) continue;
  const points = elementPoints(element);
  const center = bboxCenter(points);
  if (!center) {
    skippedNoPoint++;
    continue;
  }
  const { peak, distanceKm } = nearestPeak(center, allPeaks);
  if (!peak) continue;
  if (distanceKm > MAX_DISTANCE_KM) {
    skippedFar++;
    continue;
  }
  if (!peak.low) {
    // High-summit groups already exist in the index (same name + activity + summit).
    skippedHigh++;
    continue;
  }
  const key = `${name}|${activity}|${peak.id}`;
  if (existingKeys.has(key) || groups.has(key)) continue;
  groups.set(key, { element, activity, center, points, peak, distanceKm });
}

const newRoutes = [];
const counts = { rock: 0, ice: 0, mixed: 0, ski: 0, mountaineering: 0 };
for (const { element, activity, center, points, peak, distanceKm } of groups.values()) {
  const route = buildRoute(element, activity, center, peak, distanceKm);
  if (!route) continue;
  const nearestRoad = nearestRoadKm(points, roadData);
  if (nearestRoad <= 1.0) route.roadAccessKm = rounded(nearestRoad, 2);
  newRoutes.push(route);
  counts[activity]++;
}

const routes = [...existingRoutes, ...newRoutes].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(ROUTES_PATH, JSON.stringify({ v: 2, routes }));

const coveredLowPeaks = new Set(newRoutes.map((route) => route.peakId));
console.log('Existing high-summit routes kept:', existingRoutes.length, 'high peaks:', highPeakIds.size);
console.log('Added low-summit routes:', newRoutes.length, counts);
console.log('Skipped unsupported:', skippedOther, 'no point:', skippedNoPoint, 'nearest summit high:', skippedHigh, 'beyond 100 km:', skippedFar);
console.log('Low summits with routes now:', coveredLowPeaks.size);
console.log('Total routes:', routes.length, 'file bytes:', fs.statSync(ROUTES_PATH).size);
console.log(
  'New routes with description/length/style/grade/road/MP:',
  newRoutes.filter((r) => r.description).length,
  newRoutes.filter((r) => r.lengthKm).length,
  newRoutes.filter((r) => r.style).length,
  newRoutes.filter((r) => r.grade).length,
  newRoutes.filter((r) => r.roadAccessKm != null).length,
  newRoutes.filter((r) => r.mountainProjectUrl).length,
);
