#!/usr/bin/env node
/**
 * Fill missing route grades and route facts from OpenStreetMap tags, plus
 * verified Mountain Project grades where an exact route match exists.
 *
 * Output: public/data/routes.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTES_PATH = path.join(ROOT, 'public/data/routes.json');
const OVERPASS_URL = 'https://overpass.openstreetmap.fr/api/interpreter';

// Exact matches checked on Mountain Project (route name -> grade and page).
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

function peakRegions() {
  const map = new Map();
  for (const file of ['peaks.json', 'peaks-low.json']) {
    const packed = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data', file), 'utf8'));
    const { cols, regions } = packed;
    for (let i = 0; i < cols.id.length; i++) {
      const regionIndex = cols.region[i];
      if (regionIndex >= 0 && regions[regionIndex]) map.set(cols.id[i], regions[regionIndex]);
    }
  }
  return map;
}

async function fetchTags(routes) {
  const query = `[out:json][timeout:90];(${routes
    .map((route) => `${route.osmType}(id:${route.osmId});`)
    .join('')});out tags;`;
  const response = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
  });
  if (!response.ok) throw new Error(`Overpass returned ${response.status}`);
  const json = await response.json();
  const byKey = new Map();
  for (const element of json.elements ?? []) {
    byKey.set(`${element.type}${element.id}`, element.tags ?? {});
  }
  return byKey;
}

const packed = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8'));
const routes = packed.routes;
const regions = peakRegions();
const tagsByKey = await fetchTags(routes);

let filledGrades = 0;
let filledDescriptions = 0;
let filledLengths = 0;
let filledRegions = 0;

for (const route of routes) {
  const tags = tagsByKey.get(`${route.osmType}${route.osmId}`) ?? {};

  if (!route.region) {
    const region = route.peakId ? regions.get(route.peakId) : null;
    if (region) {
      route.region = region;
      filledRegions++;
    }
  }

  if (!route.grade) {
    const mp = MOUNTAIN_PROJECT_GRADES[route.name];
    if (mp) {
      route.grade = mp.grade;
      route.gradeSource = 'Mountain Project';
      route.gradeSourceUrl = mp.url;
      filledGrades++;
    } else if (tags['climbing:grade:hueco']) {
      route.grade = cleanText(tags['climbing:grade:hueco']);
      route.gradeSource = 'OSM bouldering grade';
      filledGrades++;
    } else if (tags['IFAS Grade']) {
      const grade = cleanText(tags['IFAS Grade'].split(',')[0]);
      if (grade) {
        route.grade = grade;
        route.gradeSource = 'OSM alpine grade';
        filledGrades++;
      }
    } else if (route.activity === 'ski' && SKI_SAC_GRADES[tags.sac_scale]) {
      route.grade = SKI_SAC_GRADES[tags.sac_scale];
      route.gradeSource = 'OSM trail difficulty';
      filledGrades++;
    }
  }

  const description = cleanText(tags.description) ?? cleanText(tags.note);
  if (description && description.length >= 8 && description.toLowerCase() !== 'editathon') {
    route.description = description;
    filledDescriptions++;
  }

  const lengthKm = parseLengthKm(tags['climbing:length']);
  if (lengthKm) {
    route.lengthKm = lengthKm;
    filledLengths++;
  }

  const surface = normalizeWord(tags.surface);
  if (surface) route.surface = surface;

  const access = normalizeWord(tags.access);
  if (access) route.access = access;

  if (tags.oneway === 'yes' || tags['piste:oneway'] === 'yes') route.oneway = true;

  const style = route.activity === 'ski' ? skiStyle(tags) : climbingStyle(tags);
  if (style) route.style = style;

  const mpUrl = cleanText(tags['climbing:url:mountainproject']) ?? cleanText(tags.url);
  if (mpUrl && /^https?:\/\/(www\.)?mountainproject\.com\//i.test(mpUrl)) route.mountainProjectUrl = mpUrl;
  if (MOUNTAIN_PROJECT_GRADES[route.name]) route.mountainProjectUrl = MOUNTAIN_PROJECT_GRADES[route.name].url;

  const pitches = Number.parseInt(tags['climbing:pitches'] ?? '', 10);
  if (Number.isFinite(pitches) && pitches > 0) route.pitches = pitches;
}

fs.writeFileSync(ROUTES_PATH, JSON.stringify(packed));
const missing = routes.filter((route) => !route.grade).length;
console.log(
  JSON.stringify(
    {
      routes: routes.length,
      filledGrades,
      filledDescriptions,
      filledLengths,
      filledRegions,
      missingGrades: missing,
      withDescription: routes.filter((route) => route.description).length,
      withLength: routes.filter((route) => route.lengthKm).length,
      withStyle: routes.filter((route) => route.style).length,
    },
    null,
    2,
  ),
);
