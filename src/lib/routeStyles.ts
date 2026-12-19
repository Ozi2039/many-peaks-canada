export interface RouteStyleFilterOption {
  value: string;
  key: string;
  count: number;
}

export const ROUTE_STYLE_DEFINITIONS = [
  { value: 'sport', key: 'sport', token: 'Sport' },
  { value: 'trad', key: 'trad', token: 'Trad' },
  { value: 'bouldering', key: 'bouldering', token: 'Bouldering' },
  { value: 'top-rope', key: 'topRope', token: 'Top rope' },
  { value: 'multi-pitch', key: 'multiPitch', token: 'Multi-pitch' },
  { value: 'aid', key: 'aid', token: 'Aid' },
  { value: 'alpine', key: 'alpine', token: 'Alpine' },
  { value: 'snow', key: 'snow', token: 'Snow' },
  { value: 'ice', key: 'ice', token: 'Ice' },
  { value: 'mixed', key: 'mixed', token: 'Mixed' },
  { value: 'cross-country', key: 'crossCountry', token: 'Cross-country' },
  { value: 'all-mountain', key: 'allMountain', token: 'All-mountain' },
  { value: 'enduro', key: 'enduro', token: 'Enduro' },
  { value: 'downhill', key: 'downhill', token: 'Downhill' },
  { value: 'freeride', key: 'freeride', token: 'Freeride' },
  { value: 'northshore', key: 'northshore', token: 'Northshore' },
  { value: 'trail', key: 'trail', token: 'Trail' },
  { value: 'uphill', key: 'uphill', token: 'Uphill' },
  { value: 'dirt-jump', key: 'dirtJump', token: 'Dirt jump' },
  { value: 'trials', key: 'trials', token: 'Trials' },
] as const;

const TOKEN_VALUES: Record<string, string[]> = {};
for (const definition of ROUTE_STYLE_DEFINITIONS) {
  TOKEN_VALUES[definition.token] = [definition.value];
}
TOKEN_VALUES['Sport and trad'] = ['sport', 'trad'];

/** Return the style filter values present in a route style string. */
export function routeStyleValues(style: string | null | undefined): string[] {
  if (!style) return [];
  const values = new Set<string>();
  for (const part of style.split(' · ')) {
    for (const value of TOKEN_VALUES[part.trim()] ?? []) values.add(value);
  }
  return [...values];
}

export function routeHasStyle(style: string | null | undefined, value: string): boolean {
  if (value === 'all') return true;
  return routeStyleValues(style).includes(value);
}

/** First meaningful style word, used in compact route rows. */
export function routeStyleLead(style: string | null | undefined): string | null {
  if (!style) return null;
  const parts = style
    .split(' · ')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.find((part) => !/^Grade\b/.test(part) && part !== 'Bolted') ?? parts[0] ?? null;
}

export function buildRouteStyleOptions(items: Array<{ style?: string | null }>): RouteStyleFilterOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const value of routeStyleValues(item.style)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  const options: RouteStyleFilterOption[] = [];
  for (const definition of ROUTE_STYLE_DEFINITIONS) {
    const count = counts.get(definition.value) ?? 0;
    if (count > 0) options.push({ value: definition.value, key: definition.key, count });
  }
  return options;
}
