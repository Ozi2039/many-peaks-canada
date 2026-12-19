/** Placeholder summit names such as "Unnamed peak 52" count as unnamed. */
export function isUnnamedPeak(name: string): boolean {
  return name === 'Unnamed summit' || /^Unnamed peak \d+$/.test(name);
}

let numberLocale = 'en-US';

/** Set number formatting for the active language. */
export function setNumberLocale(lang: 'en' | 'fr') {
  numberLocale = lang === 'fr' ? 'fr-CA' : 'en-US';
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString(numberLocale);
}

export function metersToFeet(m: number): number {
  return Math.round(m * 3.28084);
}

export function fmtCoord(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : numberLocale.startsWith('fr') ? 'O' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}

/** Accent-insensitive, lowercase text for search matching. */
export function foldText(input: string): string {
  return input
    .replace(/ø/gi, 'o')
    .replace(/ł/gi, 'l')
    .replace(/ß/g, 'ss')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/đ/gi, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dp = (lat2 - lat1) * toRad;
  const dl = (lon2 - lon1) * toRad;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function fmtDistance(km: number): string {
  if (km < 1) return '< 1 km';
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${fmtInt(km)} km`;
}

/** Distance or length for trails, with metres below one kilometre. */
export function fmtTrailDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${fmtInt(km)} km`;
}

export function wikipediaUrl(tag: string | null): string | null {
  if (!tag) return null;
  const match = tag.match(/^([a-z-]{2,12}):(.+)$/i);
  const lang = match ? match[1].toLowerCase() : 'en';
  const title = (match ? match[2] : tag).trim().replace(/ /g, '_');
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`;
}
