#!/usr/bin/env node
/**
 * Build public/data/peak-info.json with Wikipedia summaries and Wikimedia
 * Commons photos for summits that have Wikipedia or Wikidata links.
 *
 * Sources: Wikipedia (CC BY-SA), Wikidata (CC0), Wikimedia Commons.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_PATH = path.join(ROOT, 'public/data/peak-info.json');
const USER_AGENT = 'ManyPeaksCanada/1.0 (https://github.com/Ozi2039/many-peaks-canada)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url, tries = 3) {
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (response.ok) return await response.json();
      if (response.status === 404) return null;
    } catch {
      /* retry */
    }
    await sleep(350 * (attempt + 1));
  }
  return null;
}

function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function cleanText(value) {
  if (!value) return '';
  return String(value)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function trimSummary(text, max = 700) {
  const clean = cleanText(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > max * 0.55 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

function parseWikiTag(tag) {
  if (!tag) return null;
  const match = tag.match(/^([a-z-]{2,12}):(.+)$/i);
  return match
    ? { lang: match[1].toLowerCase(), title: match[2].trim() }
    : { lang: 'en', title: tag.trim() };
}

function loadPeaks() {
  const peaks = [];
  for (const file of ['peaks.json', 'peaks-low.json']) {
    const packed = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data', file), 'utf8'));
    const { cols } = packed;
    for (let i = 0; i < cols.id.length; i++) {
      peaks.push({
        id: cols.id[i],
        name: cols.name[i],
        wikidata: cols.wikidata[i] || null,
        wikipedia: cols.wikipedia[i] || null,
      });
    }
  }
  return peaks;
}

const peaks = loadPeaks();
const qids = [...new Set(peaks.map((peak) => peak.wikidata).filter(Boolean))];
const wikidata = new Map();

for (const batch of chunks(qids, 50)) {
  const params = new URLSearchParams({
    action: 'wbgetentities',
    ids: batch.join('|'),
    props: 'claims|sitelinks',
    sitefilter: 'enwiki|frwiki',
    format: 'json',
    origin: '*',
  });
  const data = await getJson(`https://www.wikidata.org/w/api.php?${params.toString()}`);
  for (const [qid, entity] of Object.entries(data?.entities ?? {})) {
    const claims = entity?.claims?.P18 ?? [];
    const claim =
      claims.find((entry) => entry.rank === 'preferred') ??
      claims.find((entry) => entry.rank === 'normal') ??
      claims[0];
    const image = claim?.mainsnak?.datavalue?.value;
    const sitelinks = entity?.sitelinks ?? {};
    const wikiTitle = sitelinks.enwiki?.title ?? sitelinks.frwiki?.title ?? null;
    const wikiLang = sitelinks.enwiki?.title ? 'en' : sitelinks.frwiki?.title ? 'fr' : null;
    wikidata.set(qid, {
      image: typeof image === 'string' && image ? image : null,
      wiki: wikiTitle && wikiLang ? { lang: wikiLang, title: wikiTitle } : null,
    });
  }
  await sleep(60);
}

const targets = new Map();
for (const peak of peaks) {
  const fromTag = parseWikiTag(peak.wikipedia);
  const fromWd = peak.wikidata ? wikidata.get(peak.wikidata)?.wiki ?? null : null;
  const target = fromTag ?? fromWd;
  if (target) targets.set(peak.id, target);
}

const wikiPages = new Map();
const byLang = new Map();
for (const target of targets.values()) {
  const list = byLang.get(target.lang) ?? [];
  list.push(target.title);
  byLang.set(target.lang, list);
}

for (const [lang, titles] of byLang) {
  const unique = [...new Set(titles)];
  for (const batch of chunks(unique, 20)) {
    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts|pageimages',
      exintro: '1',
      explaintext: '1',
      exlimit: 'max',
      piprop: 'thumbnail|name',
      pithumbsize: '960',
      redirects: '1',
      titles: batch.join('|'),
      format: 'json',
      origin: '*',
    });
    const data = await getJson(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`);
    const redirects = new Map();
    for (const item of data?.query?.normalized ?? []) redirects.set(item.from, item.to);
    for (const item of data?.query?.redirects ?? []) redirects.set(item.from, item.to);
    const pagesByTitle = new Map();
    for (const page of Object.values(data?.query?.pages ?? {})) {
      if (page?.title) pagesByTitle.set(page.title, page);
    }
    for (const requested of batch) {
      let title = requested;
      for (let i = 0; i < 3; i++) {
        const next = redirects.get(title);
        if (!next || next === title) break;
        title = next;
      }
      const page = pagesByTitle.get(title) ?? pagesByTitle.get(requested);
      if (!page) continue;
      wikiPages.set(`${lang}:${requested}`, {
        lang,
        title: page.title ?? title,
        extract: page.extract ?? '',
        pageimage: page.pageimage ?? null,
        thumbnail: page.thumbnail?.source ?? null,
      });
    }
    await sleep(60);
  }
}

const imageFiles = new Map();
for (const peak of peaks) {
  const target = targets.get(peak.id);
  const page = target ? wikiPages.get(`${target.lang}:${target.title}`) : null;
  const file = page?.pageimage ?? (peak.wikidata ? wikidata.get(peak.wikidata)?.image : null);
  if (file) imageFiles.set(peak.id, file);
}

const fileInfo = new Map();
const uniqueFiles = [...new Set(imageFiles.values())];
for (const batch of chunks(uniqueFiles, 50)) {
  const params = new URLSearchParams({
    action: 'query',
    titles: batch.map((file) => `File:${file}`).join('|'),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '960',
    format: 'json',
    origin: '*',
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  const normalized = new Map();
  for (const item of data?.query?.normalized ?? []) normalized.set(item.from, item.to);
  const pages = Object.values(data?.query?.pages ?? {});
  for (const file of batch) {
    const wanted = `File:${file}`.replace(/_/g, ' ');
    const title = normalized.get(wanted) ?? wanted;
    const page = pages.find((entry) => entry?.title === title) ?? pages.find((entry) => entry?.title === wanted);
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    const license = cleanText(info.extmetadata?.LicenseShortName?.value);
    fileInfo.set(file, {
      url: info.thumburl ?? info.url ?? null,
      sourceUrl: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
      credit: license ? `Wikimedia Commons · ${license}` : 'Wikimedia Commons',
    });
  }
  await sleep(60);
}

const info = {};
let descriptions = 0;
let photos = 0;
for (const peak of peaks) {
  const target = targets.get(peak.id);
  const page = target ? wikiPages.get(`${target.lang}:${target.title}`) : null;
  const file = imageFiles.get(peak.id);
  const image = file ? fileInfo.get(file) : null;
  const entry = {};
  const summary = page?.extract ? trimSummary(page.extract) : '';
  if (summary) {
    entry.d = summary;
    descriptions++;
  }
  if (page?.title && target) {
    entry.w = `https://${target.lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
  }
  if (image?.url) {
    entry.u = image.url;
    entry.s = image.sourceUrl;
    entry.c = image.credit;
    photos++;
  }
  if (Object.keys(entry).length) info[peak.id] = entry;
}

fs.writeFileSync(OUT_PATH, JSON.stringify(info));
console.log(
  JSON.stringify(
    {
      peaks: peaks.length,
      wikidataItems: wikidata.size,
      wikiTargets: targets.size,
      wikiPages: wikiPages.size,
      imageFiles: uniqueFiles.length,
      fileInfo: fileInfo.size,
      entries: Object.keys(info).length,
      descriptions,
      photos,
      bytes: fs.statSync(OUT_PATH).size,
    },
    null,
    2,
  ),
);
