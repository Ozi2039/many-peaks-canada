import type { NearbyTrail, Summit } from '../types';
import { foldText, wikipediaUrl } from './format';
import { loadPeakInfo } from './peakInfo';

export interface PeakPhoto {
  url: string;
  sourceUrl: string;
  credit: string;
  caption?: string;
}

interface WikiPage {
  thumbnail?: { source?: string; width?: number; height?: number };
  pageimage?: string;
}

interface WikiResponse {
  query?: { pages?: Record<string, WikiPage> };
}

interface WikidataClaim {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
}

interface WikidataResponse {
  claims?: { P18?: WikidataClaim[] };
}

interface ImageInfo {
  thumburl?: string;
  url?: string;
  descriptionurl?: string;
  extmetadata?: Record<string, { value?: string }>;
}

interface CommonsResponse {
  query?: { pages?: Record<string, { title?: string; index?: number; imageinfo?: ImageInfo[] }> };
}

function parseWikiTag(tag: string): { lang: string; title: string } {
  const match = tag.match(/^([a-z-]{2,12}):(.+)$/i);
  return match
    ? { lang: match[1].toLowerCase(), title: match[2].trim() }
    : { lang: 'en', title: tag.trim() };
}

function cleanUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return raw;
  }
}

function plainText(value: string | undefined): string | null {
  if (!value) return null;
  const text = value
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .trim();
  return text || null;
}

function isNonPhoto(fileName: string | undefined): boolean {
  if (!fileName) return false;
  return /\.svg$/i.test(fileName) || /(?:map|locator|flag|coat[ _]of[ _]arms|emblem|seal|logo)/i.test(fileName);
}

const GENERIC_NAME_WORDS = new Set([
  'mount',
  'mt',
  'mountain',
  'peak',
  'peaks',
  'summit',
  'range',
  'massif',
  'the',
  'of',
  'in',
  'and',
  'la',
  'le',
  'les',
  'du',
  'des',
]);

/** Keep photos whose file name clearly refers to this summit. */
function fileNameMatchesPeak(fileName: string, peakName: string): boolean {
  const haystack = foldText(fileName).replace(/[^a-z0-9]+/g, '');
  const words = foldText(peakName.replace(/\([^)]*\)/g, ' '))
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !GENERIC_NAME_WORDS.has(word));
  if (!words.length) return false;
  const hits = words.filter((word) => haystack.includes(word)).length;
  return hits / words.length >= 0.6;
}

async function fetchWikipediaPhoto(tag: string, peakName: string): Promise<PeakPhoto | null> {
  const { lang, title } = parseWikiTag(tag);
  if (!title) return null;
  const params = new URLSearchParams({
    action: 'query',
    titles: title.replace(/ /g, '_'),
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: '960',
    redirects: '1',
    format: 'json',
    origin: '*',
  });
  const response = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`);
  if (!response.ok) return null;
  const data = (await response.json()) as WikiResponse;
  const pages = Object.values(data.query?.pages ?? {});
  // The lead image of the summit's own Wikipedia article is reliable even when
  // its file name does not repeat the summit name.
  const page = pages.find(
    (entry) => entry.thumbnail?.source && entry.pageimage && !isNonPhoto(entry.pageimage),
  );
  if (!page?.thumbnail?.source || !page.pageimage) return null;

  const sourceUrl =
    page.pageimage
      ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage)}`
      : (wikipediaUrl(tag) ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`);

  return {
    url: cleanUrl(page.thumbnail.source),
    sourceUrl,
    credit: 'Wikimedia Commons',
  };
}

async function fetchWikidataPhoto(qid: string, peakName: string): Promise<PeakPhoto | null> {
  if (!/^Q\d+$/i.test(qid)) return null;
  const claimParams = new URLSearchParams({
    action: 'wbgetclaims',
    entity: qid,
    property: 'P18',
    format: 'json',
    origin: '*',
  });
  const claimResponse = await fetch(`https://www.wikidata.org/w/api.php?${claimParams.toString()}`);
  if (!claimResponse.ok) return null;
  const claimData = (await claimResponse.json()) as WikidataResponse;
  const claims = claimData.claims?.P18 ?? [];
  const claim =
    claims.find((entry) => entry.rank === 'preferred') ??
    claims.find((entry) => entry.rank === 'normal') ??
    claims[0];
  const fileName = claim?.mainsnak?.datavalue?.value;
  if (typeof fileName !== 'string' || !fileName || isNonPhoto(fileName)) return null;

  const infoParams = new URLSearchParams({
    action: 'query',
    titles: `File:${fileName}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '960',
    format: 'json',
    origin: '*',
  });
  const infoResponse = await fetch(`https://commons.wikimedia.org/w/api.php?${infoParams.toString()}`);
  if (!infoResponse.ok) return null;
  const infoData = (await infoResponse.json()) as CommonsResponse;
  const pages = Object.values(infoData.query?.pages ?? {});
  const info = pages[0]?.imageinfo?.[0];
  const rawUrl = info?.thumburl ?? info?.url;
  if (!info || !rawUrl) return null;

  const license = plainText(info.extmetadata?.LicenseShortName?.value);
  const credit = license ? `Wikimedia Commons · ${license}` : 'Wikimedia Commons';
  return {
    url: cleanUrl(rawUrl),
    sourceUrl:
      info.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName)}`,
    credit,
  };
}

async function fetchCommonsGeosearchPhoto(lat: number, lon: number, peakName: string): Promise<PeakPhoto | null> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggscoord: `${lat}|${lon}`,
    ggsradius: '3000',
    ggslimit: '12',
    ggsnamespace: '6',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '960',
    format: 'json',
    origin: '*',
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  if (!response.ok) return null;
  const data = (await response.json()) as CommonsResponse;
  const pages = Object.values(data.query?.pages ?? {})
    .filter((page) => page.title && !isNonPhoto(page.title) && fileNameMatchesPeak(page.title, peakName))
    .sort((a, b) => (a.index ?? 999) - (b.index ?? 999));
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const rawUrl = info?.thumburl ?? info?.url;
    if (!info || !rawUrl) continue;
    const license = plainText(info.extmetadata?.LicenseShortName?.value);
    return {
      url: cleanUrl(rawUrl),
      sourceUrl:
        info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title ?? '')}`,
      credit: license ? `Wikimedia Commons · ${license}` : 'Wikimedia Commons',
    };
  }
  return null;
}

async function fetchPeakPhoto(peak: Summit): Promise<PeakPhoto | null> {
  const precomputed = await loadPeakInfo(peak);
  if (precomputed?.photo) return precomputed.photo;
  if (peak.wikipedia) {
    try {
      const photo = await fetchWikipediaPhoto(peak.wikipedia, peak.name);
      if (photo) return photo;
    } catch {
      // Fall through to Wikidata when Wikipedia cannot be reached.
    }
  }
  if (peak.wikidata) {
    try {
      const photo = await fetchWikidataPhoto(peak.wikidata, peak.name);
      if (photo) return photo;
    } catch {
      // Fall through to Wikimedia Commons geosearch.
    }
  }
  try {
    return await fetchCommonsGeosearchPhoto(peak.lat, peak.lon, peak.name);
  } catch {
    return null;
  }
}

const photoCache = new Map<string, Promise<PeakPhoto | null>>();
const routePhotoCache = new Map<string, Promise<PeakPhoto | null>>();

/** Load a mountain photo for a summit when Wikipedia or Wikidata has one. */
export function loadPeakPhoto(peak: Summit): Promise<PeakPhoto | null> {
  const cached = photoCache.get(peak.id);
  if (cached) return cached;
  const request = fetchPeakPhoto(peak).catch(() => {
    photoCache.delete(peak.id);
    return null;
  });
  photoCache.set(peak.id, request);
  return request;
}

/** Load a photo for a route: source media first, then the summit photo or a nearby Commons photo. */
export function loadRoutePhoto(trail: NearbyTrail, peak: Summit): Promise<PeakPhoto | null> {
  const key = `route:${peak.id}:${trail.id}`;
  const cached = routePhotoCache.get(key);
  if (cached) return cached;
  const request = (async () => {
    if (trail.imageUrl) {
      return {
        url: trail.imageUrl,
        sourceUrl: trail.imageSourceUrl ?? trail.url ?? '',
        credit: trail.imageCredit ?? 'OpenBeta',
      };
    }
    const peakPhoto = await loadPeakPhoto(peak);
    if (peakPhoto) return { ...peakPhoto, caption: `Near ${peak.name}` };
    const point = trail.nearest ?? trail.point;
    if (point) {
      const photo = await fetchCommonsGeosearchPhoto(point[1], point[0], peak.name);
      if (photo) return { ...photo, caption: `Near ${peak.name}` };
    }
    return null;
  })().catch(() => {
    routePhotoCache.delete(key);
    return null;
  });
  routePhotoCache.set(key, request);
  return request;
}
