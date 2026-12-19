#!/usr/bin/env node
/**
 * Link route entries to their source pages and fill missing Quebec entries.
 *
 * - Match Quebec climbing routes to the nearest FQME site/sector (within 500 m)
 *   and attach the dedicated FQME site page.
 * - Attach the matching Escalade Québec topo file when a site has one.
 * - Add one route entry for each FQME site that has no nearby route yet.
 * - Add individual routes present in the FQME feed.
 * - Remove route entries with no source link at all.
 * - Rebuild the compact route-images index with the new source fields.
 *
 * Inputs:  public/data/routes.json, public/data/peaks.json, public/data/peaks-low.json
 * Outputs: public/data/routes.json, public/data/route-images.json
 * Cache:   /tmp/fqme-sync.json, /tmp/fqme-se.json, /tmp/fqme-ice-sites.json, /tmp/eq-topos.html
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const ROUTE_IMAGES_PATH = path.join(ROOT, 'public/data/route-images.json');
const HIGH_PEAKS_PATH = path.join(ROOT, 'public/data/peaks.json');
const LOW_PEAKS_PATH = path.join(ROOT, 'public/data/peaks-low.json');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36';
const FQME_SYNC_URL = 'https://api.mobile.fqme.qc.ca/wp-json/fqme/v2/sync';
const FQME_ROCK_URL = 'https://fqme.qc.ca/wp-json/wp/v2/site_escalade?per_page=100&_fields=id,slug,title,link';
const FQME_ICE_URL = 'https://fqme.qc.ca/wp-json/wp/v2/site_escalade_glace?per_page=100&_fields=id,slug,title,link';
const EQ_TOPOS_URL = 'https://www.escaladequebec.com/topos-du-quebec/';
const EQ_ORIGIN = 'https://www.escaladequebec.com';
const FQME_RADIUS_KM = 0.5;
const FQME_MISSING_RADIUS_KM = 1;
const KIND_LABELS = {
  rock: 'Rock route',
  ice: 'Ice route',
  mixed: 'Mixed route',
};

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&rsquo;|&#8217;/g, '’')
    .replace(/&lsquo;|&#8216;/g, '‘')
    .replace(/&ldquo;|&#8220;/g, '“')
    .replace(/&rdquo;|&#8221;/g, '”')
    .replace(/&ndash;|&#8211;/g, '–')
    .replace(/&mdash;|&#8212;/g, '—')
    .replace(/&eacute;/g, 'é')
    .replace(/&egrave;/g, 'è')
    .replace(/&agrave;/g, 'à')
    .replace(/&ccedil;/g, 'ç')
    .replace(/&ecirc;/g, 'ê')
    .replace(/&ocirc;/g, 'ô')
    .replace(/&icirc;/g, 'î')
    .replace(/&ucirc;/g, 'û')
    .replace(/&acirc;/g, 'â')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»');
}

function cleanHtml(value) {
  return decodeHtml(String(value ?? '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function validCoord(lat, lon) {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) > 0.0001 &&
    Math.abs(lon) > 0.0001
  );
}

function normalize(value) {
  return decodeHtml(value)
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

function rounded(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function loadCached(url, cachePath) {
  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 100) {
    return fs.readFileSync(cachePath, 'utf8');
  }
  console.log(`Fetching ${url}`);
  const response = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  const text = await response.text();
  fs.writeFileSync(cachePath, text);
  return text;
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

function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function fqmeStyle(types, activity) {
  const parts = [];
  const set = new Set(asArray(types));
  if (set.has('boulder')) parts.push('Bouldering');
  if (set.has('sport')) parts.push('Sport');
  if (set.has('traditional')) parts.push('Trad');
  if (set.has('top_rope')) parts.push('Top rope');
  if (set.has('mixed')) parts.push('Mixed');
  if (activity === 'ice' || set.has('Glace')) parts.push('Ice');
  return parts.length ? [...new Set(parts)].join(' · ') : null;
}

function parseTopos(html) {
  const article = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  const links = [...article.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({ href: match[1], title: cleanHtml(match[2]) }))
    .filter((item) => /\/topos\//.test(item.href));
  const byHref = new Map();
  for (const link of links) {
    if (!byHref.has(link.href)) byHref.set(link.href, link);
  }
  return [...byHref.values()].map((link) => ({
    ...link,
    url: link.href.startsWith('http') ? link.href : `${EQ_ORIGIN}${link.href}`,
  }));
}

// Escalade Québec topo files that match named FQME sites. Values are path fragments.
const EQ_TOPO_BY_SITE = {
  'gros bonnet': { default: '/topos/topo_GrosBonnet_2016.zip' },
  'lac du cap': {
    rock: '/topos/Lac-du-cap-rocher-2023.pdf',
    ice: '/topos/topoCapHiver_Folles.pdf',
  },
  'lac long': { default: '/topos/lac_Long_2021_FR.pdf' },
  'magic spot': {
    ice: '/topos/Topo_Magic_Spot_2020.pdf',
    default: '/topos/magic-spot-dry.pdf',
  },
  'chute a guy': { default: '/topos/Chute_A_Guy_2023.pdf' },
  'julien labedan': { default: '/topos/labedan2010.pdf' },
  'pont rouge ile aux raisins': { default: '/topos/topo_ileauxraisins_pontrouge.pdf' },
  sanatorium: { default: '/topos/Topo_Sanatorium.pdf' },
  'site d escalade de trois rives': { default: '/topos/Topo_Trois-Rives.pdf' },
  'vallee bras du nord tite etoile': { default: '/topos/topo_Tite_Etoile.pdf' },
  'montagne du tranchant': { default: '/topos/topo_tranchant2012.pdf' },
};

function eqUrlForSite(siteName, activity, toposByPath) {
  const entry = EQ_TOPO_BY_SITE[normalize(siteName)];
  if (!entry) return null;
  const href = activity === 'ice' ? entry.ice ?? entry.default : entry.rock ?? entry.default;
  if (!href) return null;
  const topo = toposByPath.get(href);
  return topo?.url ?? null;
}

const sync = JSON.parse(await loadCached(FQME_SYNC_URL, '/tmp/fqme-sync.json'));
const rockPages = JSON.parse(await loadCached(FQME_ROCK_URL, '/tmp/fqme-se.json'));
const icePages = JSON.parse(await loadCached(FQME_ICE_URL, '/tmp/fqme-ice-sites.json'));
const toposHtml = await loadCached(EQ_TOPOS_URL, '/tmp/eq-topos.html');
const topos = parseTopos(toposHtml);
const toposByPath = new Map(topos.map((item) => [item.href, item]));

const rockPageByNorm = new Map(rockPages.map((page) => [normalize(page.title.rendered), page.link]));
const icePageByNorm = new Map(icePages.map((page) => [normalize(page.title.rendered), page.link]));

const allSites = [];
let missingFqmePages = 0;
for (const [activity, list, pageMap] of [
  ['rock', sync.escalades ?? [], rockPageByNorm],
  ['ice', sync.glaces ?? [], icePageByNorm],
]) {
  for (const site of list) {
    const name = decodeHtml(site.name).trim();
    const pageUrl = pageMap.get(normalize(name)) ?? null;
    if (!pageUrl) missingFqmePages++;
    const sectors = (site.secteurs ?? [])
      .map((sector) => {
        const lat = validCoord(sector.latitude, sector.longitude) ? sector.latitude : site.latitude;
        const lon = validCoord(sector.latitude, sector.longitude) ? sector.longitude : site.longitude;
        if (!validCoord(lat, lon)) return null;
        return {
          id: String(sector.id ?? ''),
          name: decodeHtml(sector.name).trim(),
          lat,
          lon,
          types: [...new Set([...asArray(sector.type), ...asArray(site.type)])],
          voies: sector.voies ?? [],
        };
      })
      .filter(Boolean);
    allSites.push({
      id: String(site.id),
      name,
      norm: normalize(name),
      activity,
      siteActivity: activity,
      region: site.region ?? null,
      latitude: site.latitude,
      longitude: site.longitude,
      types: [...new Set([...asArray(site.type), ...(site.secteurs ?? []).flatMap((sector) => asArray(sector.type))])],
      website: site.website ?? null,
      notes: cleanHtml(site.notes_generales ?? ''),
      pageUrl,
      eqUrl: eqUrlForSite(name, activity, toposByPath),
      sectors,
    });
  }
}

const sectors = allSites.flatMap((site) =>
  (site.sectors.length
    ? site.sectors
    : [{ id: '', name: site.name, lat: site.latitude, lon: site.longitude, types: site.types, voies: [] }]
  )
    .filter((sector) => validCoord(sector.lat, sector.lon))
    .map((sector) => ({ ...sector, site })),
);

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const peaks = [...loadPeaks(HIGH_PEAKS_PATH), ...loadPeaks(LOW_PEAKS_PATH)];
const isQuebecClimbing = (route) =>
  /quebec/i.test(route.region ?? '') && ['rock', 'ice', 'mixed'].includes(route.activity);

// Match existing Quebec climbing routes to the nearest FQME site page (500 m).
let fqmeLinked = 0;
let eqLinked = 0;
const sectorIndex = sectors;
for (const route of routes) {
  if (!isQuebecClimbing(route)) continue;
  let best = null;
  let bestDistance = Infinity;
  for (const sector of sectorIndex) {
    // Cheap bounding-box rejection before the exact distance.
    if (Math.abs(sector.lat - route.lat) > 0.02 || Math.abs(sector.lon - route.lon) > 0.03) continue;
    const distance = haversineKm(route.lat, route.lon, sector.lat, sector.lon);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = sector;
    }
  }
  if (!best || bestDistance > FQME_RADIUS_KM) continue;
  if (best.site.pageUrl) {
    route.fqmeUrl = best.site.pageUrl;
    fqmeLinked++;
  }
  if (best.site.eqUrl) {
    route.escaladeQuebecUrl = best.site.eqUrl;
    eqLinked++;
  }
}

// Group FQME sites by normalized name so a rock and an ice page for the same place
// do not create two entries.
const siteGroups = new Map();
for (const site of allSites) {
  const group = siteGroups.get(site.norm) ?? [];
  group.push(site);
  siteGroups.set(site.norm, group);
}

const existingQuebecClimbing = routes.filter(isQuebecClimbing);
const siteHasNearbyRoute = (group) => {
  for (const site of group) {
    const points = site.sectors.length
      ? site.sectors
      : [{ lat: site.latitude, lon: site.longitude }];
    for (const point of points) {
      if (!validCoord(point.lat, point.lon)) continue;
      for (const route of existingQuebecClimbing) {
        if (Math.abs(route.lat - point.lat) > 0.02 || Math.abs(route.lon - point.lon) > 0.03) continue;
        if (haversineKm(route.lat, route.lon, point.lat, point.lon) <= FQME_MISSING_RADIUS_KM) return true;
      }
    }
  }
  return false;
};

const addedSites = [];
let addedSiteCount = 0;
let skippedNearby = 0;
for (const [norm, group] of siteGroups) {
  if (siteHasNearbyRoute(group)) {
    skippedNearby++;
    continue;
  }
  const primary = group.find((site) => site.siteActivity === 'rock') ?? group[0];
  const withPage = group.find((site) => site.pageUrl) ?? primary;
  const point = primary.sectors[0] ?? { lat: primary.latitude, lon: primary.longitude };
  if (!validCoord(point.lat, point.lon)) continue;
  const { peak, distanceKm } = nearestPeak(point, peaks);
  if (!peak || distanceKm > 100) continue;
  const types = [...new Set(group.flatMap((site) => site.types))];
  const activity = primary.siteActivity === 'ice' ? 'ice' : types.includes('mixed') && !types.some((t) => t !== 'mixed') ? 'mixed' : 'rock';
  const eqUrl = group.map((site) => site.eqUrl).find(Boolean) ?? eqUrlForSite(primary.name, activity, toposByPath);
  const notes = group.map((site) => site.notes).find((text) => text.length > 10) ?? '';
  const route = {
    id: `fqme-site-${primary.id}`,
    source: 'fqme',
    name: primary.name,
    activity,
    kind: KIND_LABELS[activity],
    grade: null,
    lat: rounded(point.lat, 6),
    lon: rounded(point.lon, 6),
    peakId: peak.id,
    peakName: peak.name,
    region: peak.region ?? 'Quebec',
    distanceKm: rounded(distanceKm, 2),
  };
  const style = fqmeStyle(types, activity);
  if (style) route.style = style;
  if (notes) route.description = notes.length > 500 ? `${notes.slice(0, 497).trim()}…` : notes;
  if (withPage.pageUrl) route.fqmeUrl = withPage.pageUrl;
  if (eqUrl) route.escaladeQuebecUrl = eqUrl;
  addedSites.push(route);
  addedSiteCount++;
}

// Add individual routes published in the FQME feed.
const addedRoutes = [];
let skippedExistingRoutes = 0;
for (const site of allSites) {
  for (const sector of site.sectors) {
    for (const voie of sector.voies ?? []) {
      const name = decodeHtml(voie.name).trim();
      if (!name) continue;
      if (
        routes.some(
          (route) =>
            isQuebecClimbing(route) &&
            normalize(route.name) === normalize(name) &&
            haversineKm(route.lat, route.lon, sector.lat, sector.lon) <= FQME_RADIUS_KM,
        )
      ) {
        skippedExistingRoutes++;
        continue;
      }
      const { peak, distanceKm } = nearestPeak(sector, peaks);
      if (!peak || distanceKm > 100) continue;
      const voieTypes = asArray(voie.types);
      const types = [...new Set(voieTypes.length ? voieTypes : sector.types)];
      const activity = site.siteActivity === 'ice' ? 'ice' : types.includes('mixed') && !types.includes('traditional') && !types.includes('sport') ? 'mixed' : 'rock';
      const route = {
        id: `fqme-route-${voie.id}`,
        source: 'fqme',
        name,
        activity,
        kind: KIND_LABELS[activity],
        grade: voie.difficulte ? String(voie.difficulte).trim() : null,
        lat: rounded(sector.lat, 6),
        lon: rounded(sector.lon, 6),
        peakId: peak.id,
        peakName: peak.name,
        region: peak.region ?? 'Quebec',
        distanceKm: rounded(distanceKm, 2),
      };
      const style = fqmeStyle(types, activity);
      if (style) route.style = style;
      const height = Number.parseFloat(String(voie.height ?? '').replace(',', '.'));
      if (Number.isFinite(height) && height > 0) route.lengthKm = rounded(height / 1000, 3);
      if (route.grade) route.gradeSource = 'FQME';
      if (site.pageUrl) {
        route.fqmeUrl = site.pageUrl;
        if (route.grade) route.gradeSourceUrl = site.pageUrl;
      }
      if (site.eqUrl) route.escaladeQuebecUrl = site.eqUrl;
      if (voie.credit) route.description = `First ascent: ${decodeHtml(voie.credit)}.`;
      addedRoutes.push(route);
    }
  }
}

let allRoutes = [...routes, ...addedSites, ...addedRoutes];

// Keep only routes that have at least one source page button.
const hasSourceLink = (route) =>
  Boolean(route.mountainProjectUrl || (route.osmType && route.osmId) || route.fqmeUrl || route.escaladeQuebecUrl);
const beforeRemove = allRoutes.length;
allRoutes = allRoutes.filter(hasSourceLink);
const removedNoSource = beforeRemove - allRoutes.length;
allRoutes.sort((a, b) => a.name.localeCompare(b.name));

fs.writeFileSync(ROUTES_PATH, JSON.stringify({ v: 2, routes: allRoutes }));

// Keep the local summit card index in sync.
const routeImages = {};
for (const route of allRoutes) {
  if (!/^osm-(?:node|way|relation)-\d+$/.test(route.id ?? '')) continue;
  const mp = /^https?:\/\/(?:www\.)?mountainproject\.com\/route\/\d+/i.test(route.mountainProjectUrl ?? '')
    ? route.mountainProjectUrl
    : null;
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
fs.writeFileSync(ROUTE_IMAGES_PATH, JSON.stringify({ v: 3, images: routeImages }));

// Verification: no route is left without a source page.
const noButton = allRoutes.filter((route) => {
  const mp = /^https?:\/\/(?:www\.)?mountainproject\.com\/route\/\d+/i.test(route.mountainProjectUrl ?? '');
  const osm = Boolean(route.osmType && route.osmId);
  const fqme = Boolean(route.fqmeUrl);
  const eq = Boolean(route.escaladeQuebecUrl);
  return !mp && !osm && !fqme && !eq;
});

console.log(
  JSON.stringify(
    {
      routesBefore: routes.length,
      addedFqmeSites: addedSiteCount,
      addedFqmeRoutes: addedRoutes.length,
      skippedExistingFqmeRoutes: skippedExistingRoutes,
      removedNoSource,
      routesAfter: allRoutes.length,
      fqmeLinkedRoutes: fqmeLinked,
      escaladeQuebecLinkedRoutes: eqLinked,
      fqmeSites: allSites.length,
      fqmeSectors: sectors.length,
      fqmeSitesMissingPages: missingFqmePages,
      fqmeGroupsSkippedNearby: skippedNearby,
      escaladeQuebecTopos: topos.length,
      localIndexEntries: Object.keys(routeImages).length,
      localIndexWithFqme: Object.values(routeImages).filter((entry) => entry.fq).length,
      localIndexWithEscaladeQuebec: Object.values(routeImages).filter((entry) => entry.eq).length,
      routesWithoutSource: noButton.length,
      routesWithMp: allRoutes.filter((route) => /mountainproject\.com\/route/i.test(route.mountainProjectUrl ?? '')).length,
      routesWithOsm: allRoutes.filter((route) => route.osmType && route.osmId).length,
      routesWithFqme: allRoutes.filter((route) => route.fqmeUrl).length,
      routesWithEscaladeQuebec: allRoutes.filter((route) => route.escaladeQuebecUrl).length,
      routesFileBytes: fs.statSync(ROUTES_PATH).size,
      routeImagesBytes: fs.statSync(ROUTE_IMAGES_PATH).size,
    },
    null,
    2,
  ),
);
if (addedSites.length) {
  console.log('Added FQME sites:', addedSites.map((route) => route.name).join(' | '));
}
if (addedRoutes.length) {
  console.log('Added FQME routes:', addedRoutes.map((route) => `${route.name} (${route.grade ?? 'no grade'})`).join(' | '));
}
if (noButton.length) {
  console.log('Remaining source-less routes:', noButton.slice(0, 20).map((route) => `${route.id} ${route.name}`).join(' | '));
}
