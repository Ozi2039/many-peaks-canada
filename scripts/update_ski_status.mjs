#!/usr/bin/env node
/**
 * Fetch official alpine ski trail status from station websites.
 *
 * Sources (Quebec):
 *   - Le Relais      skirelais.com trails and snow conditions page
 *   - Stoneham       ski-stoneham.com RCR conditions feed
 *   - Mont-Sainte-Anne mont-sainte-anne.com RCR conditions feed
 *   - Les Sommets    sommets.com trail conditions page (5 stations)
 *   - Mont Orford    montorford.com conditions page
 *   - Mont Sutton    montsutton.com conditions page
 *   - Mont Grand-Fonds montgrandfonds.com live conditions page
 *   - Ski Saint-Bruno skisaintbruno.ca conditions page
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

const SOMMETS_URL = 'https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/';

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
  {
    key: 'sommet-saint-sauveur-qc',
    label: 'Sommet Saint-Sauveur',
    url: SOMMETS_URL,
    parse: (html) => parseSommets(html, 'Sommet Saint-Sauveur'),
  },
  {
    key: 'ski-morin-heights-qc',
    label: 'Ski Morin Heights',
    url: SOMMETS_URL,
    parse: (html) => parseSommets(html, 'Sommet Morin Heights'),
  },
  {
    key: 'sommet-olympia-qc',
    label: 'Sommet Olympia',
    url: SOMMETS_URL,
    parse: (html) => parseSommets(html, 'Sommet Olympia'),
  },
  {
    key: 'ski-mont-gabriel-qc',
    label: 'Ski Mont Gabriel',
    url: SOMMETS_URL,
    parse: (html) => parseSommets(html, 'Sommet Gabriel'),
  },
  {
    key: 'sommet-edelweiss-qc',
    label: 'Sommet Edelweiss',
    url: SOMMETS_URL,
    parse: (html) => parseSommets(html, 'Sommet Edelweiss'),
  },
  {
    key: 'mont-orford-qc',
    label: 'Mont Orford',
    url: 'https://montorford.com/fr-ca/hiver/conditions-ski/',
    parse: parseOrford,
  },
  {
    key: 'mont-sutton-qc',
    label: 'Mont Sutton',
    url: 'https://montsutton.com/conditions/',
    parse: parseSutton,
  },
  {
    key: 'mont-grand-fonds-qc',
    label: 'Mont Grand-Fonds',
    url: 'https://montgrandfonds.com/fr/live',
    parse: parseGrandfonds,
  },
  {
    key: 'ski-saint-bruno-qc',
    label: 'Ski Saint-Bruno',
    url: 'https://skisaintbruno.ca/conditions-de-glisse/',
    parse: parseSaintBruno,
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

const DIFFICULTY_RANK = { easy: 0, intermediate: 1, advanced: 2, expert: 3 };

function difficultyFromText(text) {
  const value = String(text ?? '').toLowerCase();
  if (!value) return null;
  if (value.includes('extr')) return 'expert';
  if (value.includes('très difficile') || value.includes('tres difficile') || value.includes('very difficult')) {
    return 'advanced';
  }
  if (value.includes('difficile') || value.includes('difficult')) return 'intermediate';
  if (value.includes('facile') || value.includes('easy')) return 'easy';
  return null;
}

/** Parse Les Sommets trail HTML data (five stations share one page). */
function parseSommets(html, wantedName) {
  const tags = html.match(/<[^>]*data-component="sommets-app-conditions-winter-list"[^>]*>/g) ?? [];
  for (const tag of tags) {
    const attrs = {};
    for (const match of tag.matchAll(/([a-z-]+)="([^"]*)"/g)) attrs[match[1]] = decodeEntities(match[2]);
    let summary;
    let items;
    try {
      summary = JSON.parse(attrs['data-summary'] ?? '{}');
      items = JSON.parse(attrs['data-trail-items'] ?? '[]');
    } catch {
      continue;
    }
    if (summary?.Name !== wantedName || !Array.isArray(items)) continue;
    const trails = [];
    for (const item of items) {
      const name = String(item.Name ?? '').trim();
      const type = String(item.Type ?? '').trim();
      if (!name || !type) continue;
      const difficulty = difficultyFromText(item.Difficulty);
      const open = !!item.IsDayOpen;
      trails.push({
        name,
        ...(difficulty ? { difficulty } : {}),
        open,
        groomed: open ? /dam[eé]e/i.test(type) : false,
        ...(/sous-bois/i.test(type) ? { glade: true } : {}),
      });
    }
    if (trails.length) return trails;
  }
  return [];
}

/** Parse Mont-Orford trail cards; lift rows include hours and have no infos list. */
function parseOrford(html) {
  const starts = [...html.matchAll(/<li class="item track">/g)].map((match) => match.index);
  const trails = [];
  for (let i = 0; i < starts.length; i++) {
    const chunk = html.slice(starts[i], starts[i + 1] ?? html.length);
    if (chunk.includes('class="hours"') || !chunk.includes('class="infos list"')) continue;
    const nameRaw = chunk.match(/<span class="name">([\s\S]*?)<\/span>/)?.[1];
    const name = cleanText(nameRaw);
    if (!name) continue;
    const statusRaw = chunk.match(/class="icon status"[^>]*data-tippy="([^"]*)"/)?.[1] ?? '';
    const statusText = decodeEntities(statusRaw).toLowerCase();
    const open = statusText.includes('ouvert');
    const levelRaw = chunk.match(/class="item level"[^>]*data-tippy="([^"]*)"/)?.[1] ?? '';
    const difficulty = difficultyFromText(decodeEntities(levelRaw));
    const typeBlock = chunk.match(/<li class="item type">([\s\S]*?)<\/li>/)?.[1] ?? '';
    const typeRaw = typeBlock.match(/data-tippy="([^"]*)"/)?.[1] ?? '';
    const typeText = decodeEntities(typeRaw).toLowerCase();
    trails.push({
      name,
      ...(difficulty ? { difficulty } : {}),
      open,
      groomed: open ? /^ouvert\s+dam/.test(statusText) : false,
      ...(/sous-bois|glade/.test(typeText) ? { glade: true } : {}),
    });
  }
  return trails;
}

/** Parse Mont Sutton trail table; chalets and snowshoe paths use the same rows. */
function parseSutton(html) {
  const starts = [...html.matchAll(/<div class="flexible_liste_des_pistes_list_row js-pistes-row"/g)].map(
    (match) => match.index,
  );
  const seen = new Set();
  const trails = [];
  for (let i = 0; i < starts.length; i++) {
    const chunk = html.slice(starts[i], starts[i + 1] ?? html.length);
    const openTag = chunk.slice(0, chunk.indexOf('>') + 1);
    const nameRaw = openTag.match(/data-name="([^"]*)"/)?.[1] ?? '';
    const name = cleanText(nameRaw);
    if (!name || seen.has(name)) continue;
    if (/^Chalet Alt\./i.test(name) || /\bSentier\b/i.test(name)) continue;
    seen.add(name);
    const levelRaw = openTag.match(/data-level="([^"]*)"/)?.[1] ?? '';
    const statusMatch = chunk.match(/-status\s+-(open|closed)"/);
    const statusText = cleanText(chunk.match(/-status[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '');
    const open = statusMatch ? statusMatch[1] === 'open' : /open|ouvert/i.test(statusText);
    const surface = cleanText(chunk.match(/-surface[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '');
    const typeHtml = chunk.match(/-type[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    let difficulty = null;
    for (const token of levelRaw.toLowerCase().split(/\s+/)) {
      const mapped =
        token === 'facile'
          ? 'easy'
          : token === 'moyenne'
            ? 'intermediate'
            : token === 'difficile'
              ? 'advanced'
              : token.startsWith('extreme') || token === 'expert'
                ? 'expert'
                : null;
      if (mapped && (!difficulty || DIFFICULTY_RANK[mapped] > DIFFICULTY_RANK[difficulty])) difficulty = mapped;
    }
    trails.push({
      name,
      ...(difficulty ? { difficulty } : {}),
      open,
      groomed: open ? /groomed|dam[eé]/i.test(surface) : false,
      ...(/sousbois|glade/i.test(typeHtml) || /sous-bois/i.test(name) ? { glade: true } : {}),
    });
  }
  return trails;
}

/** Parse Mont Grand-Fonds alpine trail list (other lists are lifts, trails and refuges). */
function parseGrandfonds(html) {
  const start = html.indexOf('mgf_informationInfo_item-skiPiste');
  const sub = start >= 0 ? html.slice(start, start + 30000) : html;
  const list = sub.match(/<ul class="mgf_liveInfo_list">([\s\S]*?)<\/ul>/)?.[1] ?? '';
  const trails = [];
  for (const match of list.matchAll(/<li class="mgf_liveInfo_item">([\s\S]*?)<\/li>/g)) {
    const body = match[1];
    const rawName = cleanText(body.match(/mgf_liveInfo_name">([\s\S]*?)<\/span>/)?.[1] ?? '');
    const name = rawName.replace(/^\d+[A-Za-z]?\s+/, '').trim();
    if (!name) continue;
    const open = /mgf_opening-open/.test(body);
    trails.push({
      name,
      open,
      groomed: open ? /mgfIcon-dameuse/.test(body) : false,
    });
  }
  return trails;
}

/** Parse Ski Saint-Bruno slope rows (north and south sectors). */
function parseSaintBruno(html) {
  const trails = [];
  for (const match of html.matchAll(/<li class="track-element slope([^"]*)">([\s\S]*?)<\/li>/g)) {
    const [, extraClass, body] = match;
    if (/listing-header/.test(extraClass)) continue;
    const name = cleanText(body.match(/track-element-col name">([\s\S]*?)<\/div>/)?.[1] ?? '');
    if (!name) continue;
    const level = cleanText(body.match(/level-label">([\s\S]*?)<\/p>/)?.[1] ?? '');
    const statusText = cleanText(body.match(/track-element-col status">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const difficulty = difficultyFromText(level);
    trails.push({
      name,
      ...(difficulty ? { difficulty } : {}),
      open: /\bopen\b/.test(extraClass) || /ouvert/i.test(statusText),
      groomed: null,
      ...(/sous-bois/i.test(name) ? { glade: true } : {}),
    });
  }
  return trails;
}

const pageCache = new Map();

async function fetchPage(url) {
  let promise = pageCache.get(url);
  if (!promise) {
    promise = fetchText(url).catch((error) => {
      pageCache.delete(url);
      throw error;
    });
    pageCache.set(url, promise);
  }
  return promise;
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
      const html = await fetchPage(station.url);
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
