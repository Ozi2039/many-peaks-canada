import type { NearbyTrail } from '../types';
import { accessValueLabel, climbingGradeLabel, kindLabel, styleLabel, surfaceLabel } from './i18n';

export interface RouteTagFields {
  description: string | null;
  surface: string | null;
  access: string | null;
  oneway: boolean;
  style: string | null;
  pitches: number | null;
  lengthKm: number | null;
  mountainProjectUrl: string | null;
}

function clean(value: string | undefined): string | null {
  if (!value) return null;
  const text = value
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function normalizeWord(value: string | undefined): string | null {
  return clean(value)?.replace(/_/g, ' ').replace(/;/g, ' and ').toLowerCase() ?? null;
}

function climbingStyle(tags: Record<string, string>): string | null {
  const parts: string[] = [];
  if (tags['climbing:boulder'] === 'yes') parts.push('Bouldering');
  if (tags['climbing:ice'] && tags['climbing:ice'] !== 'no') parts.push('Ice');
  if (tags['climbing:mixed'] && tags['climbing:mixed'] !== 'no') parts.push('Mixed');
  if (tags['climbing:sport'] === 'yes' && tags['climbing:trad'] === 'yes') parts.push('Sport and trad');
  else if (tags['climbing:sport'] === 'yes') parts.push('Sport');
  else if (tags['climbing:trad'] === 'yes') parts.push('Trad');
  if (tags['climbing:toprope'] === 'yes' && !parts.includes('Bouldering')) parts.push('Top rope');
  if (tags['climbing:multipitch'] === 'yes') parts.push('Multi-pitch');
  else if (
    tags['climbing:bolted'] === 'yes' &&
    !parts.includes('Sport') &&
    !parts.includes('Sport and trad')
  ) {
    parts.push('Bolted');
  }
  return parts.length ? parts.join(' · ') : null;
}

function skiStyle(tags: Record<string, string>): string | null {
  const parts: string[] = [];
  const grooming = normalizeWord(tags['piste:grooming']);
  if (grooming === 'backcountry') parts.push('Backcountry');
  else if (grooming) parts.push(grooming.charAt(0).toUpperCase() + grooming.slice(1));
  if (tags.patrolled === 'yes') parts.push('Patrolled');
  if (tags['piste:type'] === 'skitour' && !parts.length) parts.push('Ski tour');
  return parts.length ? parts.join(' · ') : null;
}

/** Read useful route facts from OpenStreetMap tags. */
export function routeFieldsFromTags(tags: Record<string, string>, activity?: NearbyTrail['activity']): RouteTagFields {
  const rawLength = tags['climbing:length'];
  const parsedLength = rawLength ? Number.parseFloat(rawLength.replace(',', '.')) : NaN;
  const lengthKm = Number.isFinite(parsedLength) && parsedLength > 0 ? Math.round((parsedLength / 1000) * 1000) / 1000 : null;
  const pitches = Number.parseInt(tags['climbing:pitches'] ?? '', 10);
  const description = clean(tags.description) ?? clean(tags.note);
  const isSki = activity === 'ski' || tags['piste:type'] !== undefined;
  const mpTag = clean(tags['climbing:url:mountainproject']) ?? clean(tags.url);
  const mountainProjectUrl = mpTag && /^https?:\/\/(www\.)?mountainproject\.com\//i.test(mpTag) ? mpTag : null;
  return {
    description: description && description.length >= 8 && description.toLowerCase() !== 'editathon' ? description : null,
    surface: normalizeWord(tags.surface),
    access: normalizeWord(tags.access),
    oneway: tags.oneway === 'yes' || tags['piste:oneway'] === 'yes',
    style: isSki ? skiStyle(tags) : climbingStyle(tags),
    pitches: Number.isFinite(pitches) && pitches > 0 ? pitches : null,
    lengthKm,
    mountainProjectUrl,
  };
}

/** Short, factual route description used when the source has no description. */
export function describeRoute(trail: NearbyTrail, peakName: string, region: string | null, lang: 'en' | 'fr' = 'en'): string {
  const place = region ? `${peakName}, ${region}` : peakName;
  const lengthText = trail.lengthKm > 0
    ? trail.lengthKm < 1
      ? `${Math.max(10, Math.round((trail.lengthKm * 1000) / 10) * 10)} m`
      : `${trail.lengthKm.toFixed(1)} km`
    : null;
  if (lang === 'fr') {
    const activity = trail.activity === 'hike' ? 'Sentier' : kindLabel(trail.kind, 'fr');
    const sentences: string[] = [];
    const first: string[] = [`${activity} près de ${place}.`];
    if (trail.grade) first.push(`Cotation ${climbingGradeLabel(trail.grade, trail.activity, 'fr')}.`);
    if (trail.style) first.push(`${styleLabel(trail.style, 'fr')}.`);
    if (lengthText) first.push(`${lengthText} de long.`);
    if (trail.pitches) first.push(`${trail.pitches} longueur${trail.pitches === 1 ? '' : 's'}.`);
    sentences.push(first.join(' '));
    const extra: string[] = [];
    if (trail.oneway) extra.push('Itinéraire à sens unique.');
    if (trail.access) extra.push(`Accès : ${accessValueLabel(trail.access, 'fr')}.`);
    if (trail.surface) extra.push(`Surface : ${surfaceLabel(trail.surface, 'fr')}.`);
    if (trail.roadAccessKm != null) {
      extra.push(
        trail.roadAccessKm < 0.05
          ? 'Commence au bord d’une route.'
          : `La route la plus proche est à ${Math.round((trail.roadAccessKm * 1000) / 50) * 50} m.`,
      );
    }
    if (extra.length) sentences.push(extra.join(' '));
    return sentences.join(' ');
  }
  const activity = trail.activity === 'hike' ? 'Trail' : trail.kind;
  const sentences: string[] = [];
  const first: string[] = [`${activity} near ${place}.`];
  if (trail.grade) first.push(`Grade ${climbingGradeLabel(trail.grade, trail.activity, 'en')}.`);
  if (trail.style) first.push(`${trail.style}.`);
  if (lengthText) first.push(`${lengthText} long.`);
  if (trail.pitches) first.push(`${trail.pitches} ${trail.pitches === 1 ? 'pitch' : 'pitches'}.`);
  sentences.push(first.join(' '));
  const extra: string[] = [];
  if (trail.oneway) extra.push('One-way route.');
  if (trail.access) extra.push(`Access: ${trail.access}.`);
  if (trail.surface) extra.push(`Surface: ${trail.surface}.`);
  if (trail.roadAccessKm != null) {
    extra.push(trail.roadAccessKm < 0.05 ? 'Starts at a road.' : `Nearest road is ${Math.round((trail.roadAccessKm * 1000) / 50) * 50} m away.`);
  }
  if (extra.length) sentences.push(extra.join(' '));
  return sentences.join(' ');
}
