import type { Language } from './types';
import { DICTIONARIES } from './dictionaries';
import { EN } from './en';
import { FR } from './fr';

const KIND_FR: Record<string, string> = {
  'Rock route': 'Voie rocheuse',
  'Ice route': 'Voie de glace',
  'Mixed route': 'Voie mixte',
  'Ski tour': 'Randonnée à ski',
  'Ski run': 'Piste de ski',
  'Mountaineering route': 'Itinéraire d’alpinisme',
  'Mountain bike route': 'Itinéraire de vélo de montagne',
  Path: 'Sentier',
  Track: 'Piste',
  Footpath: 'Sentier piéton',
  Steps: 'Escaliers',
  Bridleway: 'Sentier équestre',
  Trail: 'Sentier',
  Route: 'Itinéraire',
};

const ACTIVITY_EN: Record<string, string> = {
  hike: 'Hiking',
  rock: 'Rock climbing',
  ice: 'Ice climbing',
  mixed: 'Mixed climbing',
  ski: 'Backcountry skiing',
  mountaineering: 'Mountaineering',
  mtb: 'Mountain biking',
  Hiking: 'Hiking',
  'Rock climbing': 'Rock climbing',
  'Ice climbing': 'Ice climbing',
  'Mixed climbing': 'Mixed climbing',
  'Backcountry skiing': 'Backcountry skiing',
  Mountaineering: 'Mountaineering',
  'Mountain biking': 'Mountain biking',
};

const ACTIVITY_FR: Record<string, string> = {
  hike: 'Randonnée',
  rock: 'Escalade rocheuse',
  ice: 'Escalade sur glace',
  mixed: 'Escalade mixte',
  ski: 'Ski hors-piste',
  mountaineering: 'Alpinisme',
  mtb: 'Vélo de montagne',
  Hiking: 'Randonnée',
  'Rock climbing': 'Escalade rocheuse',
  'Ice climbing': 'Escalade sur glace',
  'Mixed climbing': 'Escalade mixte',
  'Backcountry skiing': 'Ski hors-piste',
  Mountaineering: 'Alpinisme',
  'Vélo de montagne': 'Vélo de montagne',
};

const LEVEL_FR: Record<string, string> = {
  Novice: 'Novice',
  Easy: 'Facile',
  Intermediate: 'Intermédiaire',
  Moderate: 'Modérée',
  Advanced: 'Avancé',
  Hard: 'Difficile',
  Expert: 'Expert',
  Freeride: 'Freeride',
  'Very hard': 'Très difficile',
};

const DIFFICULTY_FR: Record<string, string> = {
  Hiking: 'Randonnée',
  'Mountain hike': 'Randonnée en montagne',
  'Demanding mountain hike': 'Randonnée exigeante en montagne',
  'Alpine hike': 'Randonnée alpine',
  'Demanding alpine hike': 'Randonnée alpine exigeante',
  'Difficult alpine hike': 'Randonnée alpine difficile',
};

const STYLE_FR: Record<string, string> = {
  Sport: 'Sport',
  Trad: 'Trad',
  Aid: 'Aide',
  Alpine: 'Alpin',
  Snow: 'Neige',
  Ice: 'Glace',
  Mixed: 'Mixte',
  Bouldering: 'Bloc',
  'Top rope': 'Moulinette',
  'Multi-pitch': 'Grande voie',
  Bolted: 'Équipé',
  'Sport and trad': 'Sport et trad',
  Backcountry: 'Hors-piste',
  Patrolled: 'Surveillé',
  'Ski tour': 'Randonnée à ski',
  Groomed: 'Damé',
  Classic: 'Classique',
  Skating: 'Pas de patin',
  Snowshoe: 'Raquette',
  'Cross-country': 'Cross-country',
  'All-mountain': 'Tout-terrain',
  Enduro: 'Enduro',
  Downhill: 'Descente',
  Freeride: 'Freeride',
  Northshore: 'Northshore',
  Trail: 'Sentier',
  Uphill: 'Montée',
  'Dirt jump': 'Saut',
  Trials: 'Trial',
};

const SURFACE_FR: Record<string, string> = {
  ground: 'Sol',
  gravel: 'Gravier',
  'fine gravel': 'Gravier fin',
  paved: 'Pavé',
  asphalt: 'Asphalte',
  dirt: 'Terre',
  rock: 'Roche',
  grass: 'Herbe',
  sand: 'Sable',
  wood: 'Bois',
  concrete: 'Béton',
  unpaved: 'Non pavé',
  compacted: 'Compacté',
  cobblestone: 'Pavés',
  snow: 'Neige',
  ice: 'Glace',
  earth: 'Terre',
  mud: 'Boue',
  stone: 'Pierre',
};

const ACCESS_FR: Record<string, string> = {
  private: 'Privé',
  permit: 'Permis',
  no: 'Interdit',
  yes: 'Autorisé',
  destination: 'Accès riverain',
  customers: 'Clients seulement',
  permissive: 'Toléré',
  designated: 'Désigné',
  dismount: 'Descendre',
  unknown: 'Inconnu',
};

export function kindLabel(kind: string, lang: Language): string {
  return lang === 'fr' ? (KIND_FR[kind] ?? kind) : kind;
}

export function activityLabel(activity: string, lang: Language): string {
  if (lang === 'fr') return ACTIVITY_FR[activity] ?? activity;
  return ACTIVITY_EN[activity] ?? activity;
}

export function levelLabel(level: string, lang: Language): string {
  return lang === 'fr' ? (LEVEL_FR[level] ?? level) : level;
}

/** Show climbing grades in the active language. French ice grades use G for Glace. */
export function climbingGradeLabel(grade: string, activity: string, lang: Language): string {
  if (lang !== 'fr' || activity !== 'ice') return grade;
  return grade.replace(/^WI(?=\d)/, 'G');
}

export function difficultyLabel(value: string, lang: Language): string {
  return lang === 'fr' ? (DIFFICULTY_FR[value] ?? value) : value;
}

export function styleLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  return value
    .split(' · ')
    .map((part) => STYLE_FR[part] ?? part)
    .join(' · ');
}

export function surfaceLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  return value
    .split(';')
    .map((part) => {
      const clean = part.trim().replace(/_/g, ' ');
      return SURFACE_FR[clean.toLowerCase()] ?? clean;
    })
    .join(' / ');
}

export function accessValueLabel(value: string, lang: Language): string {
  if (lang !== 'fr') return value;
  const clean = value.trim().replace(/_/g, ' ');
  return ACCESS_FR[clean.toLowerCase()] ?? clean;
}

export function networkLabel(value: string, lang: Language): string {
  const key = `trail.network.${value}`;
  if (lang === 'fr') return FR[key] ?? value.charAt(0).toUpperCase() + value.slice(1);
  return EN[key] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function qualityLabel(profile: 'high' | 'balanced' | 'lite', lang: Language): { label: string; hint: string } {
  const dict = DICTIONARIES[lang];
  return { label: dict[`quality.${profile}`] ?? profile, hint: dict[`quality.${profile}.hint`] ?? '' };
}
