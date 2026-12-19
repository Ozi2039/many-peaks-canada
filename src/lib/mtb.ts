/**
 * OpenStreetMap tags that identify mountain-bike trails.
 *
 * Named trails in dedicated bike networks are included even when individual
 * ways lack mtb:scale / mtb:type tags. Shared hiking, snowshoe, ski and
 * multi-use networks are deliberately not in this list.
 */
const MTB_NETWORKS = new Set([
  'empire 47',
  'sentiersdumoulin',
  'hiawathafatbike',
  'hartland mountain bike park',
  'whistler mountain bike park',
  'sun peaks bike park',
  'grouse mountain bike park',
  'kamloops bike ranch',
  'langford gravity zone',
  'mount washington bike park',
]);

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function mtbGrade(tags: Record<string, string>): string | null {
  if (tags['mtb:scale'] !== undefined) return normalizeMtbGradeValue(tags['mtb:scale']);
  if (tags['mtb:scale:imba'] !== undefined) return normalizeMtbGradeValue(tags['mtb:scale:imba']);
  return null;
}

function normalizeMtbGradeValue(raw: string): string | null {
  const first = raw.split(/[;,]/, 1)[0]?.trim().toLowerCase();
  if (!first) return null;
  const words: Record<string, string> = {
    white: 'White',
    green: 'Green',
    easy: 'Green',
    blue: 'Blue',
    'more difficult': 'Blue',
    intermediate: 'Blue',
    black: 'Black',
    difficult: 'Black',
    'very difficult': 'Black',
    'double black': 'Double black',
    'extremely difficult': 'Double black',
    expert: 'Double black',
  };
  if (words[first]) return words[first];
  const numeric = Number.parseFloat(first);
  if (!Number.isFinite(numeric)) return null;
  if (numeric < 0.5) return 'White';
  if (numeric < 1.5) return 'Green';
  if (numeric < 2.5) return 'Blue';
  if (numeric < 3.5) return 'Black';
  return 'Double black';
}

export function mtbStyle(tags: Record<string, string>): string | null {
  const raw = (tags['mtb:type'] ?? '').trim();
  if (!raw) return null;
  const first = raw
    .split(/[;,]/)
    .map((part) => part.trim().toLowerCase())
    .find(Boolean);
  if (!first) return null;
  const labels: Record<string, string> = {
    crosscountry: 'Cross-country',
    xc: 'Cross-country',
    'cross country': 'Cross-country',
    allmountain: 'All-mountain',
    am: 'All-mountain',
    'all mountain': 'All-mountain',
    'all mountain/enduro': 'Enduro',
    enduro: 'Enduro',
    downhill: 'Downhill',
    dh: 'Downhill',
    freeride: 'Freeride',
    northshore: 'Northshore',
    trail: 'Trail',
    singletrack: 'Trail',
    uphill: 'Uphill',
    climb: 'Uphill',
    dj: 'Dirt jump',
    'dirt jump': 'Dirt jump',
    trial: 'Trials',
    trials: 'Trials',
  };
  if (labels[first]) return labels[first];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** True when OSM tags identify a way as a mountain-bike or fatbike trail. */
export function isMtbWay(tags: Record<string, string>): boolean {
  const bicycle = norm(tags.bicycle);
  if (bicycle === 'no' || bicycle === 'private') return false;

  if (
    tags.route === 'mtb' ||
    tags['mtb:scale'] !== undefined ||
    tags['mtb:scale:imba'] !== undefined ||
    tags['mtb:type'] !== undefined ||
    norm(tags.path) === 'mtb' ||
    norm(tags.sport) === 'mtb' ||
    norm(tags.mtb) === 'designated'
  ) {
    return true;
  }

  const foot = norm(tags.foot);
  const horse = norm(tags.horse);
  const sharedUse = foot === 'yes' || foot === 'designated' || horse === 'yes' || horse === 'designated';
  const highway = norm(tags.highway);
  const pisteType = norm(tags['piste:type']);
  if (pisteType === 'mtb') return true;
  if (pisteType === 'fatbike') {
    if (sharedUse) return false;
    if (!/^(path|track|cycleway)$/.test(highway)) return false;
    if (/raquette|snowshoe/i.test(tags.name ?? '')) return false;
    return true;
  }
  if (norm(tags['oneway:mtb']) === 'yes' || norm(tags['mtb:oneway']) === 'yes') return true;

  // Bike-only trail tags without an explicit mtb:scale, used by some bike
  // networks (e.g. one-way bike trails mapped with piste:difficulty).
  if (
    tags['piste:difficulty'] !== undefined &&
    (pisteType === '' || pisteType === 'mtb') &&
    tags.sac_scale === undefined &&
    !sharedUse
  ) {
    return true;
  }

  return MTB_NETWORKS.has(norm(tags.network));
}
