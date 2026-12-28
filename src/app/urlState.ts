import type { ElevationBand, RouteActivity, SortMode, Summit } from '../types';

export type BrowserTab = 'summits' | 'routes' | 'ice' | 'ski';

export interface InitialViewState {
  peak: Summit | null;
  q: string;
  regionValue: string;
  bandValue: ElevationBand;
  sortValue: SortMode;
  tabValue: BrowserTab;
  routeQ: string;
  routeActivityValue: RouteActivity | 'all';
  routeRegionValue: string;
  routeStyleValue: string;
  routeGradeValue: string;
  routeRoadAccessValue: boolean;
  stationId: string | null;
  routeId: string | null;
  trailId: string | null;
}

/** Read the shareable view from the address bar. */
export function readInitialViewState(
  peakById: Map<string, Summit>,
  regionCounts: Array<{ name: string }>,
): InitialViewState {
  const params = new URLSearchParams(window.location.search);
  const peakId = params.get('peak');
  const peak = peakId ? (peakById.get(peakId) ?? null) : null;
  const q = params.get('q') ?? '';
  const regionParam = params.get('region');
  const regionValue = regionParam && regionCounts.some((item) => item.name === regionParam) ? regionParam : 'all';
  const bandParam = params.get('band');
  const bandValue: ElevationBand =
    bandParam === 'under1000' ||
    bandParam === '1000' ||
    bandParam === '2000' ||
    bandParam === '3000' ||
    bandParam === '4000' ||
    bandParam === '5000'
      ? bandParam
      : 'all';
  const sortParam = params.get('sort');
  const sortValue: SortMode = sortParam === 'low' || sortParam === 'az' ? sortParam : 'high';
  const stationId = params.get('station');
  const tabParam = params.get('tab');
  const tabValue: BrowserTab =
    tabParam === 'routes'
      ? 'routes'
      : tabParam === 'ice'
        ? 'ice'
        : tabParam === 'ski'
          ? 'ski'
          : stationId
            ? 'ski'
            : 'summits';
  const routeQ = params.get('rq') ?? '';
  const routeActivityParam = params.get('ract');
  const routeActivityValue: RouteActivity | 'all' =
    routeActivityParam === 'rock' ||
    routeActivityParam === 'ice' ||
    routeActivityParam === 'mixed' ||
    routeActivityParam === 'ski' ||
    routeActivityParam === 'mountaineering' ||
    routeActivityParam === 'mtb'
      ? routeActivityParam
      : 'all';
  const routeRegionValue = params.get('rregion') ?? 'all';
  const routeStyleValue = params.get('rstyle') ?? 'all';
  const routeGradeValue = params.get('rgrade') ?? 'all';
  const routeRoadAccessValue = params.get('rroad') === '1';
  const routeId = params.get('route') || null;
  const trailId = params.get('trail') || null;
  return {
    peak,
    q,
    regionValue,
    bandValue,
    sortValue,
    tabValue,
    routeQ,
    routeActivityValue,
    routeRegionValue,
    routeStyleValue,
    routeGradeValue,
    routeRoadAccessValue,
    stationId,
    routeId,
    trailId,
  };
}

export interface ViewState {
  selectedId: string | null;
  query: string;
  region: string;
  band: ElevationBand;
  sort: SortMode;
  tab: BrowserTab;
  routeQuery: string;
  routeActivity: RouteActivity | 'all';
  routeRegion: string;
  routeStyle: string;
  routeGrade: string;
  routeRoadAccess: boolean;
  stationId: string | null;
  routeId: string | null;
  trailId: string | null;
}

/** Build the query string for the current view so it can be shared. */
export function buildViewSearch(state: ViewState): string {
  const params = new URLSearchParams();
  if (state.selectedId) params.set('peak', state.selectedId);
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.region !== 'all') params.set('region', state.region);
  if (state.band !== 'all') params.set('band', state.band);
  if (state.sort !== 'high' && state.sort !== 'near') params.set('sort', state.sort);
  if (state.routeActivity !== 'all') params.set('ract', state.routeActivity);
  if (state.routeGrade !== 'all') params.set('rgrade', state.routeGrade);
  if (state.routeId) params.set('route', state.routeId);
  if (state.trailId) params.set('trail', state.trailId);
  if (state.tab === 'routes') {
    params.set('tab', 'routes');
    if (state.routeQuery.trim()) params.set('rq', state.routeQuery.trim());
    if (state.routeRegion !== 'all') params.set('rregion', state.routeRegion);
    if (state.routeStyle !== 'all') params.set('rstyle', state.routeStyle);
    if (state.routeRoadAccess) params.set('rroad', '1');
  } else if (state.tab === 'ice') {
    params.set('tab', 'ice');
  } else if (state.tab === 'ski') {
    params.set('tab', 'ski');
    if (state.stationId) params.set('station', state.stationId);
  }
  return params.toString();
}
