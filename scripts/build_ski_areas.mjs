#!/usr/bin/env node
/**
 * Build alpine ski station data for the Ski tab.
 *
 * Inputs:
 *   OpenSkiData GeoJSON (OpenSkiMap) cached in SKI_DATA_CACHE or /tmp:
 *     - runs.geojson        downhill ski runs with geometry and difficulty
 *     - ski_areas.geojson   ski areas (name, website, activity, status)
 *
 * Outputs:
 *   public/data/ski-areas.json         station index (no geometry)
 *   public/data/ski-runs/<id>.json     mapped run lines for each station
 *
 * Only Canada is included. Run geometry is simplified and rounded so the
 * browser loads one small file when a station is selected. Official trail
 * status comes from public/data/ski-status.json, built by
 * scripts/update_ski_status.mjs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_INDEX = path.join(ROOT, 'public', 'data', 'ski-areas.json');
const OUT_DIR = path.join(ROOT, 'public', 'data', 'ski-runs');
const CACHE_DIR = process.env.SKI_DATA_CACHE || os.tmpdir();
const RUNS_URL = 'https://tiles.openskimap.org/geojson/runs.geojson';
const AREAS_URL = 'https://tiles.openskimap.org/geojson/ski_areas.geojson';
const MAX_ATTACH_KM = 1.5;
const SIMPLIFY_TOLERANCE = 0.00006;

/* Stations with a live trail-status feed. The key is the station id. */
const STATUS_STATIONS = [
  {
    key: 'le-relais',
    names: ['centre de ski le relais'],
    name: 'Le Relais',
    website: 'https://www.skirelais.com/',
    statusUrl: 'https://www.skirelais.com/hiver/pistes-conditions-de-neige/',
  },
  {
    key: 'stoneham',
    names: ['station touristique stoneham'],
    name: 'Stoneham',
    website: 'https://ski-stoneham.com/',
    statusUrl: 'https://ski-stoneham.com/montagne/conditions/conditions-generales/',
  },
  {
    key: 'mont-sainte-anne',
    names: ['mont-sainte-anne'],
    name: 'Mont-Sainte-Anne',
    website: 'https://mont-sainte-anne.com/',
    statusUrl: 'https://mont-sainte-anne.com/conditions-de-neige-ski-alpin/',
  },
  {
    key: 'sommet-saint-sauveur-qc',
    names: ['sommet saint-sauveur'],
    statusUrl: 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/',
  },
  {
    key: 'ski-morin-heights-qc',
    names: ['ski morin heights', 'sommet morin heights'],
    statusUrl: 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/',
  },
  {
    key: 'sommet-olympia-qc',
    names: ['sommet olympia'],
    statusUrl: 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/',
  },
  {
    key: 'ski-mont-gabriel-qc',
    names: ['ski mont gabriel', 'sommet gabriel'],
    statusUrl: 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/',
  },
  {
    key: 'sommet-edelweiss-qc',
    names: ['sommet edelweiss'],
    statusUrl: 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/',
  },
  {
    key: 'mont-orford-qc',
    names: ['mont orford', 'mont-orford'],
    statusUrl: 'https://montorford.com/fr-ca/hiver/conditions-ski/',
  },
  {
    key: 'mont-sutton-qc',
    names: ['mont sutton'],
    statusUrl: 'https://montsutton.com/conditions/',
  },
  {
    key: 'mont-grand-fonds-qc',
    names: ['mont grand fonds', 'mont grand-fonds'],
    statusUrl: 'https://montgrandfonds.com/fr/live',
  },
  {
    key: 'ski-saint-bruno-qc',
    names: ['ski saint bruno', 'ski saint-bruno'],
    statusUrl: 'https://skisaintbruno.ca/conditions-de-glisse/',
  },
];

const PROVINCE_NAMES = {
  'CA-QC': 'Quebec',
  'CA-ON': 'Ontario',
  'CA-BC': 'British Columbia',
  'CA-AB': 'Alberta',
  'CA-SK': 'Saskatchewan',
  'CA-MB': 'Manitoba',
  'CA-NB': 'New Brunswick',
  'CA-NS': 'Nova Scotia',
  'CA-PE': 'Prince Edward Island',
  'CA-NL': 'Newfoundland and Labrador',
  'CA-YT': 'Yukon',
  'CA-NT': 'Northwest Territories',
  'CA-NU': 'Nunavut',
};

const DIFFICULTY_ORDER = ['easy', 'intermediate', 'advanced', 'expert', 'freeride', 'unknown'];

function normText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/* Match key shared with src/lib/skiAreas.ts. */
function trailKey(name) {
  let text = normText(name);
  text = text.replace(/^\d+[a-z]?\s+/, '');
  const tokens = text.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && ['la', 'le', 'les', 'l', 'the'].includes(tokens[0])) tokens.shift();
  return tokens.join('');
}

/* Grouping key for run geometry: keep bracketed names such as
   "La Gondoleuse (Haut)" separate from other runs. */
function geometryKey(name) {
  let text = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'")
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  text = text.replace(/^\d+[a-z]?\s+/, '');
  const tokens = text.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && ['la', 'le', 'les', 'l', 'the'].includes(tokens[0])) tokens.shift();
  return tokens.join('');
}

function slugify(value) {
  return normText(value).replace(/\s+/g, '-').slice(0, 60) || 'station';
}

function difficultyFrom(value) {
  const text = String(value ?? '').toLowerCase();
  if (text === 'novice' || text === 'easy') return 'easy';
  if (text === 'intermediate') return 'intermediate';
  if (text === 'advanced') return 'advanced';
  if (text === 'expert') return 'expert';
  if (text === 'freeride') return 'freeride';
  return 'unknown';
}

function cleanName(value) {
  if (!value) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text || null;
}

function isUsableWebsite(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (/\.(jpe?g|png|webp|gif|pdf)(\?|$)/i.test(url)) return false;
  return true;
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

/** Perpendicular distance from point p to the line a-b, in degrees. */
function pointLineDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const dist = pointLineDistance(points[i], first, last);
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist <= tolerance) return [first, last];
  const left = simplify(points.slice(0, index + 1), tolerance);
  const right = simplify(points.slice(index), tolerance);
  return [...left.slice(0, -1), ...right];
}

function roundPoint(point) {
  return [Number(point[0].toFixed(5)), Number(point[1].toFixed(5))];
}

function geometryLines(geometry) {
  if (!geometry) return [];
  const lines = [];
  const add = (coords) => {
    if (!Array.isArray(coords) || coords.length < 2) return;
    const rounded = [];
    for (const coord of coords) {
      if (!Array.isArray(coord) || coord.length < 2) continue;
      const point = roundPoint(coord);
      const prev = rounded[rounded.length - 1];
      if (prev && prev[0] === point[0] && prev[1] === point[1]) continue;
      rounded.push(point);
    }
    if (rounded.length < 2) return;
    const simple = simplify(rounded, SIMPLIFY_TOLERANCE).map(roundPoint);
    if (simple.length >= 2) lines.push(simple);
  };
  if (geometry.type === 'LineString') add(geometry.coordinates);
  else if (geometry.type === 'MultiLineString') for (const line of geometry.coordinates) add(line);
  return lines;
}

function midpointOfGeometry(geometry) {
  const lines = geometryLines(geometry);
  if (!lines.length) return null;
  const line = lines[0];
  return line[Math.floor(line.length / 2)];
}

async function ensureFile(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 10000) return;
  console.log(`Downloading ${url}…`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buffer = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(file, buffer);
}

async function loadCanadaRuns(runsPath) {
  const runs = [];
  const input = fs.createReadStream(runsPath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"iso3166_2":"CA-') && !line.includes('"iso3166_2": "CA-')) continue;
    let feature;
    try {
      feature = JSON.parse(line.replace(/,\s*$/, ''));
    } catch {
      continue;
    }
    const p = feature?.properties;
    if (!p || !Array.isArray(p.uses) || !p.uses.includes('downhill')) continue;
    if (p.status === 'abandoned' || p.status === 'disused' || p.status === 'proposed') continue;
    const place = (p.places ?? []).find((item) => item.iso3166_1Alpha2 === 'CA');
    if (!place) continue;
    runs.push(feature);
  }
  return runs;
}

function areaPlace(feature) {
  return (feature.properties.places ?? []).find((item) => item.iso3166_1Alpha2 === 'CA') ?? null;
}

function placeName(feature, key) {
  const place = areaPlace(feature);
  const localized = place?.localized?.en ?? place?.localized?.fr ?? {};
  return cleanName(localized[key]);
}

function representativePoint(feature) {
  if (feature.geometry?.type === 'Point') {
    const [lon, lat] = feature.geometry.coordinates;
    return [lat, lon];
  }
  const coords = feature.geometry?.coordinates;
  const first = feature.geometry?.type === 'Polygon' ? coords?.[0]?.[0] : coords?.[0]?.[0]?.[0];
  if (Array.isArray(first) && first.length >= 2) return [first[1], first[0]];
  return null;
}

async function main() {
  const runsPath = path.join(CACHE_DIR, 'openski-runs.geojson');
  const areasPath = path.join(CACHE_DIR, 'openski-areas.geojson');
  await Promise.all([ensureFile(RUNS_URL, runsPath), ensureFile(AREAS_URL, areasPath)]);

  const allAreas = JSON.parse(fs.readFileSync(areasPath, 'utf8')).features ?? [];
  const canadaAreas = allAreas.filter((feature) => {
    const p = feature.properties;
    return (
      areaPlace(feature) &&
      Array.isArray(p.activities) &&
      p.activities.includes('downhill') &&
      p.status !== 'abandoned' &&
      p.status !== 'proposed'
    );
  });
  console.log(`Canada downhill areas: ${canadaAreas.length}`);

  const groups = new Map();
  for (const feature of canadaAreas) {
    const p = feature.properties;
    const prov = areaPlace(feature)?.iso3166_2 ?? '';
    const name = cleanName(p.name);
    const key = `${trailKey(name ?? '')}|${prov}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name,
        prov,
        ids: new Set(),
        features: [],
        runs: [],
      });
    }
    const group = groups.get(key);
    group.ids.add(p.id);
    group.features.push(feature);
    if (!group.name && name) group.name = name;
  }

  const idToGroup = new Map();
  for (const group of groups.values()) for (const id of group.ids) idToGroup.set(id, group);

  const runs = await loadCanadaRuns(runsPath);
  console.log(`Canada downhill runs: ${runs.length}`);

  const unassigned = [];
  for (const run of runs) {
    const p = run.properties;
    const areaIds = (p.skiAreas ?? []).map((area) => area.properties?.id).filter(Boolean);
    let target = null;
    for (const id of areaIds) {
      const group = idToGroup.get(id);
      if (group) {
        target = group;
        break;
      }
    }
    if (target) target.runs.push(run);
    else unassigned.push(run);
  }

  // Attach runs without a linked area to the nearest station that already has
  // mapped runs, when they sit on the same hill (within 1.5 km).
  const midpoints = [];
  for (const group of groups.values()) {
    if (!group.runs.length) continue;
    for (const run of group.runs) {
      const mid = midpointOfGeometry(run.geometry);
      if (mid) midpoints.push({ group, lat: mid[1], lon: mid[0] });
    }
  }
  let attached = 0;
  for (const run of unassigned) {
    const mid = midpointOfGeometry(run.geometry);
    if (!mid) continue;
    let best = null;
    let bestKm = MAX_ATTACH_KM;
    for (const item of midpoints) {
      const km = haversineKm(mid[1], mid[0], item.lat, item.lon);
      if (km < bestKm) {
        bestKm = km;
        best = item.group;
      }
    }
    if (best) {
      best.runs.push(run);
      attached++;
      const runMid = midpointOfGeometry(run.geometry);
      if (runMid) midpoints.push({ group: best, lat: runMid[1], lon: runMid[0] });
    }
  }
  console.log(`Unassigned runs attached by proximity: ${attached} / ${unassigned.length}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const statusByMatch = new Map();
  for (const config of STATUS_STATIONS) {
    for (const name of config.names) statusByMatch.set(`${trailKey(name)}|CA-QC`, config);
  }

  const usedIds = new Set();
  const index = [];
  const stats = { stations: 0, runs: 0, trails: 0, files: 0 };

  for (const group of groups.values()) {
    if (!group.runs.length) continue;

    const statusConfig = statusByMatch.get(group.key) ?? null;
    const website =
      statusConfig?.website ??
      group.features.flatMap((f) => f.properties.websites ?? []).find(isUsableWebsite) ??
      null;
    const displayName = statusConfig?.name ?? group.name ?? (placeName(group.features[0], 'locality') ? `Ski hill near ${placeName(group.features[0], 'locality')}` : 'Ski area');
    const locality = placeName(group.features[0], 'locality') ?? null;
    const region = placeName(group.features[0], 'region') ?? PROVINCE_NAMES[group.prov] ?? null;

    let id = statusConfig?.key ?? `${slugify(displayName)}-${group.prov.replace(/^CA-/i, '').toLowerCase()}`;
    if (usedIds.has(id)) {
      let n = 2;
      while (usedIds.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    usedIds.add(id);

    const trailMap = new Map();
    let w = 180;
    let s = 90;
    let e = -180;
    let n = -90;
    let minLat = 90;
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;

    for (const run of group.runs) {
      const p = run.properties;
      const lines = geometryLines(run.geometry);
      if (!lines.length) continue;
      for (const line of lines) {
        for (const [lon, lat] of line) {
          if (lon < w) w = lon;
          if (lon > e) e = lon;
          if (lat < s) s = lat;
          if (lat > n) n = lat;
        }
      }
      const rawName = cleanName(p.name);
      const key = rawName ? geometryKey(rawName) : '';
      const trailKeyId = rawName && key ? `t:${key}` : `u:${trailMap.size}`;
      if (!trailMap.has(trailKeyId)) {
        trailMap.set(trailKeyId, {
          name: rawName ?? '',
          difficulty: difficultyFrom(p.difficulty),
          diffCounts: {},
          lines: [],
        });
      }
      const trail = trailMap.get(trailKeyId);
      if (!trail.name && rawName) trail.name = rawName;
      trail.diffCounts[difficultyFrom(p.difficulty)] = (trail.diffCounts[difficultyFrom(p.difficulty)] ?? 0) + 1;
      trail.lines.push(...lines);
    }

    const trails = [...trailMap.values()].map((trail) => {
      const order = DIFFICULTY_ORDER;
      let difficulty = trail.difficulty;
      let bestCount = -1;
      for (const [diff, count] of Object.entries(trail.diffCounts)) {
        const rank = order.indexOf(diff);
        const bestRank = order.indexOf(difficulty);
        if (count > bestCount || (count === bestCount && rank < bestRank)) {
          difficulty = diff;
          bestCount = count;
        }
      }
      return { n: trail.name || undefined, d: difficulty, l: trail.lines };
    });

    const namedKeys = new Set();
    const difficultyCounts = {};
    let runSegments = 0;
    for (const trail of trails) {
      runSegments += trail.l.length;
      difficultyCounts[trail.d] = (difficultyCounts[trail.d] ?? 0) + 1;
      if (trail.n) namedKeys.add(trailKey(trail.n));
    }

    const lat = Number(((s + n) / 2).toFixed(5));
    const lon = Number(((w + e) / 2).toFixed(5));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    fs.writeFileSync(
      path.join(OUT_DIR, `${id}.json`),
      JSON.stringify({ id, trails }),
    );

    index.push({
      id,
      name: displayName,
      region,
      locality,
      country: 'Canada',
      lat,
      lon,
      bbox: [Number(w.toFixed(5)), Number(s.toFixed(5)), Number(e.toFixed(5)), Number(n.toFixed(5))],
      website,
      statusKey: statusConfig?.key ?? null,
      statusUrl: statusConfig?.statusUrl ?? null,
      trailCount: namedKeys.size || trails.length,
      mappedTrailCount: trails.length,
      runCount: runSegments,
      difficulty: difficultyCounts,
    });

    stats.stations++;
    stats.runs += runSegments;
    stats.trails += namedKeys.size;
    stats.files++;
  }

  // Remove stale run files from a previous build.
  const keep = new Set(index.map((area) => `${area.id}.json`));
  for (const file of fs.readdirSync(OUT_DIR)) {
    if (file.endsWith('.json') && !keep.has(file)) fs.unlinkSync(path.join(OUT_DIR, file));
  }

  index.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const output = {
    v: 1,
    generatedAt: new Date().toISOString(),
    source: 'OpenSkiData / OpenStreetMap (ODbL)',
    areas: index,
  };
  fs.writeFileSync(OUT_INDEX, JSON.stringify(output));
  const sizeKb = Math.round(fs.statSync(OUT_INDEX).size / 1024);
  console.log(`Wrote ${stats.stations} stations, ${stats.runs} run lines, ${stats.trails} named trails (${stats.files} files, index ${sizeKb} KB).`);
  for (const config of STATUS_STATIONS) {
    const area = index.find((item) => item.id === config.key);
    console.log(`  ${config.key}: ${area ? `${area.name} — ${area.runCount} run lines, ${area.trailCount} trails` : 'MISSING'}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
