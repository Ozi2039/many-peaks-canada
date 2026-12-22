import type { Summit } from '../../types';
import type { IndexedRoute } from '../../lib/routesIndex';
import { fmtDistance } from '../../lib/format';
import { routeStyleLead } from '../../lib/routeStyles';
import { climbingGradeLabel, kindLabel, styleLabel } from '../../lib/i18n';

export function rowLocation(peak: Summit): string {
  return peak.region ?? peak.country;
}

export function routeMeta(
  route: IndexedRoute,
  lang: 'en' | 'fr',
  t: (key: string, vars?: Record<string, string | number>) => string,
  distanceKm?: number | null,
): string {
  const parts: string[] = [];
  if (distanceKm != null) parts.push(`${fmtDistance(distanceKm)} ${t('common.away')}`);
  parts.push(kindLabel(route.kind, lang));
  const styleLead = routeStyleLead(route.style);
  if (styleLead) parts.push(styleLabel(styleLead, lang));
  if (route.grade) parts.push(climbingGradeLabel(route.grade, route.activity, lang));
  if (route.peakName) parts.push(t('routes.near', { name: route.peakName }));
  if (route.region) parts.push(route.region);
  return parts.join(' · ');
}
