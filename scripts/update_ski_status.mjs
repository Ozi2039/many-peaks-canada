#!/usr/bin/env node
/**
 * Fetch official alpine ski trail status from station websites.
 *
 * Sources (Quebec):
 *   - Le Relais      skirelais.com trails and snow conditions page
 *   - Stoneham       ski-stoneham.com RCR conditions feed
 *   - Mont-Sainte-Anne mont-sainte-anne.com RCR conditions feed
 *
 * Output: public/data/ski-status.json
 * The file is only rewritten when trail status changes, so a scheduled run
 * without changes does not create a commit. Each station keeps its last good
 * data when a fetch fails.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'ski-status.json');
const TIMEOUT_MS = 25000;
const USER_AGENT =
  'Mozilla/5.0 (compatible; ManyPeaksCanada/1.0; +https://ozi2039.github.io/many-peaks-canada/)';

const STATIONS = [
  {
    key: 'le-relais',
    label: 'Le Relais',
    url: 'https://www.skirelais.com/hiver/pistes-conditions-de-neige/',
    parse: parseRelais,
  },
  {
    key: 'stoneham',
    label: 'Stoneham',
    url: 'https://ski-stoneham.com/refresh/refresh.php?lang=fr',
    sourceUrl: 'https://ski-stoneham.com/montagne/conditions/conditions-generales/',
    parse: (html) => parseRcr(html, 'trails-day-element-sto'),
  },
  {
    key: 'mont-sainte-anne',
    label: 'Mont-Sainte-Anne',
    url: 'https://mont-sainte-anne.com/refresh/refresh.php?lang=fr',
    sourceUrl: 'https://mont-sainte-anne.com/conditions-de-neige-ski-alpin/',
    parse: (html) => parseRcr(html, 'trails-day-element-msa'),
  },
];

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  eacute: 'é',
  Eacute: 'É',
  egrave: 'è',
  Egrave: 'È',
  ecirc: 'ê',
  Ecirc: 'Ê',
  agrave: 'à',
  Agrave: 'À',
  acirc: 'â',
  Acirc: 'Â',
  ccedil: 'ç',
  Ccedil: 'Ç',
  icirc: 'î',
  Icirc: 'Î',
  iuml: 'ï',
  Iuml: 'Ï',
  ocirc: 'ô',
  Ocirc: 'Ô',
  ugrave: 'ù',
  Ugrave: 'Ù',
  ucirc: 'û',
  Ucirc: 'Û',
  oelig: 'œ',
  OElig: 'Œ',
  deg: '°',
  frac12: '½',
  laquo: '«',
  raquo: '»',
};

function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, code) => {
    if (code[0] === '#') {
      const num = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(num) ? String.fromCodePoint(num) : match;
    }
    return NAMED_ENTITIES[code] ?? match;
  });
}

function cleanText(value) {
  return decodeEntities(String(value ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function mapDifficultyFromIcon(src) {
  const file = String(src ?? '').toLowerCase();
  if (/ddiamond|d_diamond|d_difficult|double/.test(file)) return 'expert';
  if (/diamond/.test(file)) return 'advanced';
  if (/hard|difficult|blue/.test(file)) return 'intermediate';
  if (/easy|green|facile/.test(file)) return 'easy';
  if (/freeride|freeride/.test(file)) return 'freeride';
  return null;
}

function relaisDifficulty(iconClass) {
  const value = String(iconClass ?? '').toLowerCase();
  if (value === 'easy') return 'easy';
  if (value === 'hard') return 'intermediate';
  if (value === 'very') return 'advanced';
  if (value === 'extreme') return 'expert';
  return null;
}

/** Parse Le Relais trail table (day column). */
function parseRelais(html) {
  const rows = [...html.matchAll(/<tr data-type="trail" data-id="(\d+)">([\s\S]*?)<\/tr>/g)];
  const trails = [];
  for (const [, id, body] of rows) {
    const nameMatch = body.match(/js-table-informations[^>]*>([\s\S]*?)<\/span>/);
    if (!nameMatch) continue;
    const name = cleanText(nameMatch[1]);
    if (!name) continue;
    const statuses = [...body.matchAll(/element-status ([^"]*)"/g)].map((match) => match[1].trim());
    const dayStatus = statuses[0] ?? '';
    if (!dayStatus) continue;
    const diffMatch = body.match(/icon-level-([a-z]+)/);
    const glade = /icon-type-glades/.test(body);
    trails.push({
      id,
      name,
      difficulty: relaisDifficulty(diffMatch?.[1]),
      open: dayStatus.includes('open'),
      groomed: null,
      glade,
    });
  }
  return trails;
}

/** Parse RCR resort conditions feed (Stoneham, Mont-Sainte-Anne). */
function parseRcr(html, elementId) {
  const escapedId = elementId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`getElementById\\('${escapedId}'\\)\\.innerHTML\\s*=\\s*'([\\s\\S]*?)';`));
  if (!match) return [];
  let segment = match[1]
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\n/g, ' ');
  const chunks = segment.split(/<div class="trail-column-row/).slice(1);
  const trails = [];
  for (const chunk of chunks) {
    const nameMatch = chunk.match(/class="trail-name(?:-list)?"[^>]*>([\s\S]*?)<\/div>/);
    if (!nameMatch) continue;
    const rawName = nameMatch[1];
    let name = cleanText(rawName.replace(/<i[^>]*><\/i>/g, ''));
    name = name.replace(/^\d+[A-Za-z]?\s*[-–.]\s*/, '').trim();
    if (!name) continue;
    const openMatch = chunk.match(/class="trail-open"[^>]*>[\s\S]*?title="([^"]*)"/);
    const statusText = cleanText(openMatch?.[1] ?? '').toUpperCase();
    if (!statusText) continue;
    const open = statusText.includes('OUVERT') || statusText.includes('OPEN');
    const closed = statusText.includes('FERM') || statusText.includes('CLOSED');
    if (!open && !closed) continue;
    const groomBlock = chunk.match(/class="trail-groom"[^>]*>([\s\S]*?)<\/div>/);
    const groomed = groomBlock ? /gcircle|plus-circle|check/.test(groomBlock[1]) : false;
    const diffMatch = chunk.match(/class="icon_diff[^"]*"\s+src="([^"]*)"/);
    trails.push({
      name,
      difficulty: mapDifficultyFromIcon(diffMatch?.[1]),
      open,
      groomed,
      glade: /icon-wood|icon_glade_tree/.test(rawName + chunk),
    });
  }
  return trails;
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml',
        'cache-control': 'no-cache',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function sameTrails(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      (x.difficulty ?? null) !== (y.difficulty ?? null) ||
      x.open !== y.open ||
      (x.groomed ?? null) !== (y.groomed ?? null) ||
      !!x.glade !== !!y.glade
    ) {
      return false;
    }
  }
  return true;
}

async function main() {
  let previous = { updatedAt: null, areas: {} };
  try {
    previous = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
  } catch {
    // First run: no previous file.
  }

  const areas = { ...(previous.areas ?? {}) };
  let changed = false;
  const now = new Date().toISOString();
  let okCount = 0;

  for (const station of STATIONS) {
    try {
      const html = await fetchText(station.url);
      let trails = station.parse(html);
      if (!trails || !trails.length) throw new Error('No trails parsed');
      trails = trails.map((trail) => ({
        name: trail.name,
        ...(trail.difficulty ? { difficulty: trail.difficulty } : {}),
        open: !!trail.open,
        groomed: trail.groomed ?? null,
        ...(trail.glade ? { glade: true } : {}),
      }));
      okCount++;
      const old = areas[station.key];
      if (old && sameTrails(old.trails, trails) && old.sourceUrl === (station.sourceUrl ?? station.url)) {
        console.log(`${station.label}: unchanged (${trails.length} trails)`);
        continue;
      }
      areas[station.key] = {
        updatedAt: now,
        sourceUrl: station.sourceUrl ?? station.url,
        trails,
      };
      changed = true;
      const openCount = trails.filter((t) => t.open).length;
      const groomedCount = trails.filter((t) => t.open && t.groomed).length;
      console.log(`${station.label}: ${trails.length} trails, ${openCount} open, ${groomedCount} groomed`);
    } catch (error) {
      console.error(`${station.label}: fetch failed — ${error instanceof Error ? error.message : error}`);
    }
  }

  if (!okCount) {
    console.error('No station status could be fetched. Keeping the existing file.');
    process.exitCode = 1;
    return;
  }

  if (!changed) {
    console.log('Ski status is up to date.');
    return;
  }

  const sortedAreas = {};
  for (const key of Object.keys(areas).sort()) sortedAreas[key] = areas[key];
  const output = {
    v: 1,
    updatedAt: now,
    areas: sortedAreas,
  };
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output));
  console.log(`Wrote ${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
