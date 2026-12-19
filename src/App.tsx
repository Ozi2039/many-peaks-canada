import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import type { ElevationBand, NearbyTrail, RouteActivity, SortMode, Summit, TrailStatus } from './types';
import { Sidebar, type RegionCount, type RouteGradeOption } from './components/Sidebar';
import { MapView, type FlyRequest } from './components/MapView';
import { DetailCard, type NearbySummit } from './components/DetailCard';
import { TrailCard } from './components/TrailCard';
import { BrandMark } from './components/BrandMark';
import { loadAtlas, loadLowAtlas } from './lib/atlas';
import { indexedRouteToTrail, loadRouteIndex, type IndexedRoute } from './lib/routesIndex';
import { enrichTrailWithRouteImage, loadRouteImageIndex, type RouteImageEntry } from './lib/routeImages';
import { loadRouteDetail, type RouteDetail } from './lib/routeDetail';
import { routeFieldsFromTags } from './lib/routeInfo';
import { buildRouteStyleOptions, routeHasStyle } from './lib/routeStyles';
import { foldText, haversineKm, isUnnamedPeak } from './lib/format';
import {
  readSavedIds,
  readSavedTrails,
  saveSavedIds,
  saveSavedTrails,
  trailSaveKey,
  type SavedTrailEntry,
} from './lib/saved';
import { applyTheme, readTheme, saveTheme, type Theme } from './lib/theme';
import { useI18n } from './lib/i18n';

const PAGE_SIZE = 60;
const ROUTE_GRADE_GROUP: Record<string, string> = {
  rock: 'Rock',
  ice: 'Ice',
  mixed: 'Mixed',
  ski: 'Ski',
  mountaineering: 'Alpine',
  mtb: 'MTB',
};
const ROUTE_GRADE_ORDER: Record<string, number> = { rock: 0, ice: 1, mixed: 2, ski: 3, mountaineering: 4, mtb: 5 };
const SKI_GRADE_ORDER = ['Novice', 'Easy', 'Intermediate', 'Advanced', 'Expert', 'Freeride'];
const MTB_GRADE_ORDER = ['White', 'Green', 'Blue', 'Black', 'Double black'];

function gradeLabel(grade: string): string {
  const first = grade.split(';').map((part) => part.trim()).filter(Boolean)[0] ?? grade;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function gradeSort(activity: string, a: string, b: string): number {
  if (a === b) return 0;
  if (a === '__none__') return 1;
  if (b === '__none__') return -1;
  if (activity === 'ski') {
    return SKI_GRADE_ORDER.indexOf(a) - SKI_GRADE_ORDER.indexOf(b) || a.localeCompare(b);
  }
  if (activity === 'mtb') {
    return MTB_GRADE_ORDER.indexOf(a) - MTB_GRADE_ORDER.indexOf(b) || a.localeCompare(b);
  }
  if (activity === 'rock') {
    const num = (grade: string) => {
      const match = /^5\.(\d+)/.exec(grade);
      return match ? Number(match[1]) : 99;
    };
    return num(a) - num(b) || a.localeCompare(b, undefined, { numeric: true });
  }
  return a.localeCompare(b, undefined, { numeric: true });
}

interface Atlas {
  peaks: Summit[];
  byId: Map<string, Summit>;
  searchIndex: string[];
  foldedNames: string[];
  namedCount: number;
  unnamedCount: number;
  highest: Summit;
  regions: RegionCount[];
  namedPeaks: Summit[];
}

/* Pre-computed lookups and indices over the full atlas. */
function buildAtlas(peaks: Summit[]): Atlas {
  const byId = new Map<string, Summit>();
  const searchIndex = new Array<string>(peaks.length);
  const foldedNames = new Array<string>(peaks.length);
  const counts = new Map<string, number>();
  let namedCount = 0;

  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    byId.set(p.id, p);
    foldedNames[i] = foldText(p.name);
    searchIndex[i] = foldText(
      [p.name, p.region ?? '', p.country, p.range ?? '', isUnnamedPeak(p.name) ? 'unnamed' : ''].join(' '),
    );
    if (!isUnnamedPeak(p.name)) namedCount++;
    if (p.region) counts.set(p.region, (counts.get(p.region) ?? 0) + 1);
  }

  const regions: RegionCount[] = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    peaks,
    byId,
    searchIndex,
    foldedNames,
    namedCount,
    unnamedCount: peaks.length - namedCount,
    highest: peaks[0],
    regions,
    namedPeaks: peaks.filter((p) => !isUnnamedPeak(p.name)),
  };
}

function elevationMatches(ele: number, band: ElevationBand): boolean {
  if (band === 'under1000') return ele < 1000;
  if (band === '1000') return ele < 2000;
  if (band === '2000') return ele >= 2000 && ele < 3000;
  if (band === '3000') return ele >= 3000 && ele < 4000;
  if (band === '4000') return ele >= 4000 && ele < 5000;
  if (band === '5000') return ele >= 5000;
  return true;
}

/** Higher score = the summit name matches the search text more closely. */
function nameRelevance(foldedName: string, needle: string, tokens: string[]): number {
  if (!tokens.length) return 0;
  if (foldedName === needle) return 4;
  if (foldedName.includes(needle)) return 2;
  if (tokens.every((t) => foldedName.includes(t))) return 1;
  return 0;
}

export default function App() {
  const { t, lang } = useI18n();
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.title = lang === 'fr' ? 'Many Peaks Canada — Explorateur de sommets canadiens' : 'Many Peaks Canada — Canadian summit explorer';
  }, [lang]);

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark';
      saveTheme(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const lowPromise = loadLowAtlas().catch((err: unknown) => {
      console.warn('Lower summit tier failed to load', err);
      return [] as Summit[];
    });
    loadAtlas()
      .then((high) => {
        if (!alive) return;
        // The main tier paints first. The lower tier arrives in the background,
        // unless the shared link already points to a lower-tier summit or region.
        const params = new URLSearchParams(window.location.search);
        const peakParam = params.get('peak');
        const regionParam = params.get('region');
        const highRegions = new Set(high.map((p) => p.region).filter(Boolean));
        const needsLow =
          params.get('band') === 'under1000' ||
          (!!regionParam && !highRegions.has(regionParam)) ||
          (!!peakParam && !high.some((p) => p.id === peakParam));
        if (!needsLow) setAtlas(buildAtlas(high));
        lowPromise.then((low) => {
          if (!alive) return;
          if (!low.length) {
            if (needsLow) setAtlas(buildAtlas(high));
            return;
          }
          const merged = [...high, ...low].sort((a, b) => b.ele - a.ele || a.name.localeCompare(b.name));
          setAtlas(buildAtlas(merged));
        });
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : t('boot.error'));
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!atlas) {
    return (
      <div className="boot" role="status" aria-live="polite">
        <div className="boot-inner">
          <BrandMark size={46} />
          <span className="boot-name">Many Peaks Canada</span>
          {error ? (
            <p className="boot-error">{error} {t('boot.reload')}</p>
          ) : (
            <>
              <span className="boot-sub">{t('boot.loading')}</span>
              <span className="boot-bar" aria-hidden="true">
                <i />
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  return <AtlasView atlas={atlas} theme={theme} onToggleTheme={toggleTheme} />;
}

function AtlasView({ atlas, theme, onToggleTheme }: { atlas: Atlas; theme: Theme; onToggleTheme: () => void }) {
  const { t } = useI18n();
  const {
    peaks: ALL_PEAKS,
    byId: PEAK_BY_ID,
    searchIndex: SEARCH_INDEX,
    foldedNames: FOLDED_NAMES,
    namedCount: NAMED_COUNT,
    unnamedCount: UNNAMED_COUNT,
    highest: HIGHEST,
    regions: REGION_COUNTS,
    namedPeaks: NAMED_PEAKS,
  } = atlas;

  const initial = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const peakId = params.get('peak');
    const peak = peakId ? (PEAK_BY_ID.get(peakId) ?? null) : null;
    const q = params.get('q') ?? '';
    const regionParam = params.get('region');
    const regionValue = regionParam && REGION_COUNTS.some((item) => item.name === regionParam) ? regionParam : 'all';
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
    const tabValue: 'summits' | 'routes' = params.get('tab') === 'routes' ? 'routes' : 'summits';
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
    };
  }, [PEAK_BY_ID, REGION_COUNTS]);

  const [tab, setTab] = useState<'summits' | 'routes'>(initial.tabValue);
  const [query, setQuery] = useState(initial.q);
  const [routeQuery, setRouteQuery] = useState(initial.routeQ);
  const [routeActivity, setRouteActivity] = useState<RouteActivity | 'all'>(initial.routeActivityValue);
  const [routeRegion, setRouteRegion] = useState(initial.routeRegionValue);
  const [routeStyle, setRouteStyle] = useState(initial.routeStyleValue);
  const [routeGrade, setRouteGrade] = useState(initial.routeGradeValue);
  const [routeRoadAccess, setRouteRoadAccess] = useState(initial.routeRoadAccessValue);
  const [routeIndex, setRouteIndex] = useState<IndexedRoute[] | null>(null);
  const [routeImageIndex, setRouteImageIndex] = useState<Record<string, RouteImageEntry> | null>(null);
  const [routeStatus, setRouteStatus] = useState<TrailStatus>('idle');
  const [routeVisibleCount, setRouteVisibleCount] = useState(PAGE_SIZE);
  const [selectedIndexedRoute, setSelectedIndexedRoute] = useState<IndexedRoute | null>(null);
  const [selectedRouteDetail, setSelectedRouteDetail] = useState<RouteDetail | null>(null);
  const [region, setRegion] = useState(initial.regionValue);
  const [band, setBand] = useState<ElevationBand>(initial.bandValue);
  const [sort, setSort] = useState<SortMode>(initial.sortValue);
  const [includeUnnamed, setIncludeUnnamed] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(initial.peak?.id ?? null);
  const [selectedTrailId, setSelectedTrailId] = useState<string | null>(null);
  const [walkTrailId, setWalkTrailId] = useState<string | null>(null);
  const [flyRequest, setFlyRequest] = useState<FlyRequest | null>(
    initial.peak ? { peak: initial.peak, nonce: 1, zoom: 11.5 } : null,
  );
  const [fitNonce, setFitNonce] = useState(0);
  const [overviewNonce, setOverviewNonce] = useState(0);
  const [orbit, setOrbit] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [panelHidden, setPanelHidden] = useState(false);
  const [trailsOn, setTrailsOn] = useState(true);
  const [summitTrailsOnly, setSummitTrailsOnly] = useState(false);
  const [trails, setTrails] = useState<NearbyTrail[]>([]);
  const [trailStatus, setTrailStatus] = useState<TrailStatus>('idle');
  const [savedIds, setSavedIds] = useState<string[]>(readSavedIds);
  const [savedTrails, setSavedTrails] = useState<Record<string, SavedTrailEntry>>(readSavedTrails);
  const [savedOnly, setSavedOnly] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [nearMeStatus, setNearMeStatus] = useState<'idle' | 'loading'>('idle');
  const [nearMeError, setNearMeError] = useState<string | null>(null);
  const [routeNearMe, setRouteNearMe] = useState(false);
  const [routeNearMeStatus, setRouteNearMeStatus] = useState<'idle' | 'loading'>('idle');
  const [routeNearMeError, setRouteNearMeError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const flyNonceRef = useRef(initial.peak ? 1 : 0);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const tokens = useMemo(() => foldText(query).split(/\s+/).filter(Boolean), [query]);
  const routeTokens = useMemo(() => foldText(routeQuery).split(/\s+/).filter(Boolean), [routeQuery]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const savedTrailKeys = useMemo(() => new Set(Object.keys(savedTrails)), [savedTrails]);
  const hasFilters = region !== 'all' || band !== 'all' || tokens.length > 0 || savedOnly;

  const countMatching = useCallback((searchText: string, regionValue: string, bandValue: ElevationBand): number => {
    const searchTokens = foldText(searchText).split(/\s+/).filter(Boolean);
    let count = 0;
    for (let i = 0; i < ALL_PEAKS.length; i++) {
      const p = ALL_PEAKS[i];
      if (savedOnly && !savedSet.has(p.id)) continue;
      if (regionValue !== 'all' && (p.region ?? '') !== regionValue) continue;
      if (!elevationMatches(p.ele, bandValue)) continue;
      if (searchTokens.length) {
        const hay = SEARCH_INDEX[i];
        let all = true;
        for (const token of searchTokens) {
          if (!hay.includes(token)) {
            all = false;
            break;
          }
        }
        if (!all) continue;
      }
      count++;
    }
    return count;
  }, [ALL_PEAKS, SEARCH_INDEX, savedOnly, savedSet]);

  const filteredSummits = useMemo(() => {
    // No search or filter: reuse the full atlas array so the map is not rebuilt.
    if (!hasFilters && sort === 'high') return ALL_PEAKS;
    const needle = tokens.join(' ');
    const out: Array<{ p: Summit; rel: number; dist: number }> = [];
    for (let i = 0; i < ALL_PEAKS.length; i++) {
      const p = ALL_PEAKS[i];
      if (savedOnly && !savedSet.has(p.id)) continue;
      if (region !== 'all' && (p.region ?? '') !== region) continue;
      if (!elevationMatches(p.ele, band)) continue;
      if (tokens.length) {
        const hay = SEARCH_INDEX[i];
        let all = true;
        for (const token of tokens) {
          if (!hay.includes(token)) {
            all = false;
            break;
          }
        }
        if (!all) continue;
      }
      const dist = sort === 'near' && userLocation ? haversineKm(userLocation.lat, userLocation.lon, p.lat, p.lon) : 0;
      out.push({ p, rel: nameRelevance(FOLDED_NAMES[i], needle, tokens), dist });
    }
    // Name matches first; the chosen sort order breaks ties.
    out.sort((a, b) => {
      if (sort === 'near' && userLocation) return a.dist - b.dist || a.p.name.localeCompare(b.p.name);
      if (b.rel !== a.rel) return b.rel - a.rel;
      if (sort === 'low') return a.p.ele - b.p.ele || a.p.name.localeCompare(b.p.name);
      if (sort === 'az') return a.p.name.localeCompare(b.p.name) || b.p.ele - a.p.ele;
      return 0;
    });
    return out.map((entry) => entry.p);
  }, [ALL_PEAKS, SEARCH_INDEX, FOLDED_NAMES, region, band, tokens, sort, hasFilters, savedOnly, savedSet, userLocation]);

  const filteredAllCount = filteredSummits.length;
  const filteredNamedCount = useMemo(() => {
    if (filteredSummits === ALL_PEAKS) return NAMED_COUNT;
    let count = 0;
    for (const p of filteredSummits) if (!isUnnamedPeak(p.name)) count++;
    return count;
  }, [filteredSummits, ALL_PEAKS, NAMED_COUNT]);

  const listPeaks = useMemo(() => {
    if (savedOnly || includeUnnamed) return filteredSummits;
    if (filteredSummits === ALL_PEAKS) return NAMED_PEAKS;
    return filteredSummits.filter((p) => !isUnnamedPeak(p.name));
  }, [filteredSummits, includeUnnamed, ALL_PEAKS, NAMED_PEAKS, savedOnly]);

  const selected = selectedId ? (PEAK_BY_ID.get(selectedId) ?? null) : null;
  const displayTrails = useMemo(
    () => (routeImageIndex ? trails.map((trail) => enrichTrailWithRouteImage(trail, routeImageIndex)) : trails),
    [trails, routeImageIndex],
  );
  const selectedTrail = selectedTrailId ? (displayTrails.find((trail) => trail.id === selectedTrailId) ?? null) : null;
  const selectedIndexedTrail = useMemo(() => {
    if (!selectedIndexedRoute) return null;
    const base = indexedRouteToTrail(selectedIndexedRoute);
    if (!selectedRouteDetail) return base;
    const tagFields = routeFieldsFromTags(selectedRouteDetail.tags, selectedIndexedRoute.activity);
    return {
      ...base,
      lengthKm: selectedRouteDetail.lengthKm || base.lengthKm || tagFields.lengthKm || 0,
      surface: base.surface ?? tagFields.surface,
      description: base.description ?? tagFields.description,
      access: base.access ?? tagFields.access,
      oneway: base.oneway || tagFields.oneway,
      style: base.style ?? tagFields.style,
      pitches: base.pitches ?? tagFields.pitches,
      mountainProjectUrl: base.mountainProjectUrl ?? tagFields.mountainProjectUrl,
      lines: selectedRouteDetail.lines,
    };
  }, [selectedIndexedRoute, selectedRouteDetail]);

  useEffect(() => {
    let alive = true;
    if (!selectedIndexedRoute) {
      setSelectedRouteDetail(null);
      return;
    }
    setSelectedRouteDetail(null);
    loadRouteDetail(selectedIndexedRoute).then((detail) => {
      if (alive) setSelectedRouteDetail(detail);
    });
    return () => {
      alive = false;
    };
  }, [selectedIndexedRoute]);

  useEffect(() => {
    if (!selectedId || selectedIndexedRoute || routeImageIndex) return;
    let alive = true;
    loadRouteImageIndex()
      .then((images) => {
        if (alive) setRouteImageIndex(images);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selectedId, selectedIndexedRoute, routeImageIndex]);

  const savedTrailIdsForPeak = useMemo(
    () =>
      new Set(
        Object.values(savedTrails)
          .filter((entry) => entry.peakId === selected?.id)
          .map((entry) => entry.trail.id),
      ),
    [savedTrails, selected],
  );

  const routeRegions = useMemo(() => {
    if (!routeIndex) return [];
    const names = new Set<string>();
    for (const route of routeIndex) if (route.region) names.add(route.region);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [routeIndex]);

  const routeSearchIndex = useMemo(
    () =>
      routeIndex
        ? routeIndex.map((route) =>
            foldText(
              [
                route.name,
                route.kind,
                route.grade ?? '',
                route.peakName ?? '',
                route.region ?? '',
                route.activity,
                route.style ?? '',
                route.roadAccessKm != null ? 'road access accès routier' : '',
              ].join(' '),
            ),
          )
        : [],
    [routeIndex],
  );

  const routeBase = useMemo(() => {
    if (!routeIndex) return [];
    if (!routeTokens.length && routeRegion === 'all') return routeIndex;
    return routeIndex.filter((route, index) => {
      if (routeRegion !== 'all' && (route.region ?? '') !== routeRegion) return false;
      if (!routeTokens.length) return true;
      const hay = routeSearchIndex[index] ?? '';
      return routeTokens.every((token) => hay.includes(token));
    });
  }, [routeIndex, routeSearchIndex, routeRegion, routeTokens]);

  const routeRoadCount = useMemo(
    () => routeBase.reduce((count, route) => count + (route.roadAccessKm != null ? 1 : 0), 0),
    [routeBase],
  );

  const routeScoped = useMemo(
    () => (routeRoadAccess ? routeBase.filter((route) => route.roadAccessKm != null) : routeBase),
    [routeBase, routeRoadAccess],
  );

  const routeCounts = useMemo(() => {
    const counts: Record<RouteActivity | 'all', number> = {
      all: routeScoped.length,
      hike: 0,
      rock: 0,
      ice: 0,
      mixed: 0,
      ski: 0,
      mountaineering: 0,
      mtb: 0,
    };
    for (const route of routeScoped) counts[route.activity]++;
    return counts;
  }, [routeScoped]);

  const routeActivityScoped = useMemo(
    () => (routeActivity === 'all' ? routeScoped : routeScoped.filter((route) => route.activity === routeActivity)),
    [routeScoped, routeActivity],
  );

  const routeStyleOptions = useMemo(() => buildRouteStyleOptions(routeActivityScoped), [routeActivityScoped]);

  const routeStyleScoped = useMemo(
    () => (routeStyle === 'all' ? routeActivityScoped : routeActivityScoped.filter((route) => routeHasStyle(route.style, routeStyle))),
    [routeActivityScoped, routeStyle],
  );

  const routeGradeOptions = useMemo<RouteGradeOption[]>(() => {
    const counts = new Map<string, number>();
    for (const route of routeStyleScoped) {
      const key = route.grade ?? '__none__';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const groups = new Map<string, string[]>();
    for (const grade of counts.keys()) {
      const activity =
        grade === '__none__'
          ? routeActivity === 'all'
            ? 'ski'
            : routeActivity
          : routeStyleScoped.find((route) => (route.grade ?? '__none__') === grade)?.activity ?? 'ski';
      const list = groups.get(activity) ?? [];
      list.push(grade);
      groups.set(activity, list);
    }
    const options: RouteGradeOption[] = [];
    const activities = [...groups.keys()].sort(
      (a, b) => (ROUTE_GRADE_ORDER[a] ?? 99) - (ROUTE_GRADE_ORDER[b] ?? 99),
    );
    for (const activity of activities) {
      const list = groups.get(activity)!.sort((a, b) => gradeSort(activity, a, b));
      for (const grade of list) {
        options.push({
          value: grade,
          label: grade === '__none__' ? 'No grade listed' : gradeLabel(grade),
          count: counts.get(grade) ?? 0,
          group: ROUTE_GRADE_GROUP[activity] ?? activity,
        });
      }
    }
    return options;
  }, [routeStyleScoped, routeActivity]);

  const filteredRoutes = useMemo(() => {
    const base =
      routeGrade === 'all'
        ? routeStyleScoped
        : routeGrade === '__none__'
          ? routeStyleScoped.filter((route) => !route.grade)
          : routeStyleScoped.filter((route) => route.grade === routeGrade);
    if (!routeNearMe || !userLocation) return base;
    return [...base]
      .map((route) => ({
        route,
        distance: haversineKm(userLocation.lat, userLocation.lon, route.lat, route.lon),
      }))
      .sort((a, b) => a.distance - b.distance || a.route.name.localeCompare(b.route.name))
      .map((entry) => entry.route);
  }, [routeStyleScoped, routeGrade, routeNearMe, userLocation]);

  useEffect(() => {
    if (routeIndex) return;
    let alive = true;
    setRouteStatus('loading');
    loadRouteIndex()
      .then((routes) => {
        if (!alive) return;
        setRouteIndex(routes);
        setRouteStatus('ready');
      })
      .catch(() => {
        if (alive) setRouteStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [routeIndex]);

  useEffect(() => {
    if (routeIndex && routeRegion !== 'all' && !routeRegions.includes(routeRegion)) setRouteRegion('all');
  }, [routeIndex, routeRegion, routeRegions]);

  useEffect(() => {
    if (routeStyle === 'all' || !routeIndex) return;
    const exists = routeStyleOptions.some((option) => option.value === routeStyle);
    if (!exists) setRouteStyle('all');
  }, [routeIndex, routeStyle, routeStyleOptions]);

  useEffect(() => {
    if (routeGrade === 'all' || !routeIndex) return;
    const exists = routeGradeOptions.some((option) => option.value === routeGrade);
    if (!exists) setRouteGrade('all');
  }, [routeIndex, routeGrade, routeGradeOptions]);

  useEffect(() => {
    setRouteVisibleCount(PAGE_SIZE);
    if (tab === 'routes') listRef.current?.scrollTo({ top: 0 });
  }, [routeQuery, routeActivity, routeStyle, routeRegion, routeGrade, routeRoadAccess, routeNearMe, tab]);

  /* Keep the address bar in step so any view can be shared as a link. */
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedId) params.set('peak', selectedId);
    if (query.trim()) params.set('q', query.trim());
    if (region !== 'all') params.set('region', region);
    if (band !== 'all') params.set('band', band);
    if (sort !== 'high' && sort !== 'near') params.set('sort', sort);
    if (routeActivity !== 'all') params.set('ract', routeActivity);
    if (routeGrade !== 'all') params.set('rgrade', routeGrade);
    if (tab === 'routes') {
      params.set('tab', 'routes');
      if (routeQuery.trim()) params.set('rq', routeQuery.trim());
      if (routeRegion !== 'all') params.set('rregion', routeRegion);
      if (routeStyle !== 'all') params.set('rstyle', routeStyle);
      if (routeRoadAccess) params.set('rroad', '1');
    }
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', next);
  }, [selectedId, query, region, band, sort, tab, routeQuery, routeActivity, routeRegion, routeStyle, routeGrade, routeRoadAccess]);

  const handleToggleSaved = useCallback((id: string) => {
    setSavedIds((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      saveSavedIds(next);
      return next;
    });
  }, []);

  const handleToggleTrailSaved = useCallback((trail: NearbyTrail, peak: Summit) => {
    const key = trailSaveKey(peak.id, trail.id);
    setSavedTrails((current) => {
      const next = { ...current };
      if (next[key]) delete next[key];
      else {
        // Keep saved trails small: route line geometry is only needed while a route is open.
        const savedTrail = { ...trail };
        delete savedTrail.lines;
        next[key] = { trail: savedTrail, peakId: peak.id, peakName: peak.name };
      }
      saveSavedTrails(next);
      return next;
    });
  }, []);

  const handleNearMeToggle = useCallback(() => {
    if (nearMe) {
      setNearMe(false);
      setNearMeError(null);
      if (sort === 'near') setSort('high');
      return;
    }
    if (!('geolocation' in navigator)) {
      setNearMeError(t('near.error.unavailable'));
      return;
    }
    setNearMeStatus('loading');
    setNearMeError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({ lat: position.coords.latitude, lon: position.coords.longitude });
        setNearMe(true);
        setNearMeStatus('idle');
        setSort('near');
      },
      (error) => {
        setNearMeStatus('idle');
        setNearMeError(error.code === 1 ? t('near.error.denied') : t('near.error.failed'));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }, [nearMe, sort, t]);

  const handleRouteNearMeToggle = useCallback(() => {
    if (routeNearMe) {
      setRouteNearMe(false);
      setRouteNearMeError(null);
      return;
    }
    if (!('geolocation' in navigator)) {
      setRouteNearMeError(t('near.error.unavailable'));
      return;
    }
    setRouteNearMeStatus('loading');
    setRouteNearMeError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({ lat: position.coords.latitude, lon: position.coords.longitude });
        setRouteNearMe(true);
        setRouteNearMeStatus('idle');
      },
      (error) => {
        setRouteNearMeStatus('idle');
        setRouteNearMeError(error.code === 1 ? t('near.error.denied') : t('near.error.failed'));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }, [routeNearMe, t]);

  const handleSortChange = useCallback((value: SortMode) => {
    setSort(value);
    if (value !== 'near') setNearMe(false);
  }, []);

  const handleSavedOnlyToggle = useCallback(() => {
    const next = !savedOnly;
    setSavedOnly(next);
    setSelectedId(null);
    setOrbit(false);
    if (next ? savedIds.length > 0 : true) setFitNonce((n) => n + 1);
  }, [savedOnly, savedIds.length]);

  /* Each summit starts with its trails shown and a fresh trail lookup. */
  useEffect(() => {
    setSelectedTrailId(null);
    setWalkTrailId(null);
    setTrails([]);
    setTrailStatus(selectedId ? 'loading' : 'idle');
    setTrailsOn(true);
  }, [selectedId]);

  useEffect(() => {
    setWalkTrailId(null);
  }, [selectedTrailId]);

  useEffect(() => {
    if (!trailsOn) setWalkTrailId(null);
  }, [trailsOn]);

  const handleTrailsChange = useCallback((next: NearbyTrail[], status: TrailStatus) => {
    setTrails(next);
    setTrailStatus(status);
  }, []);

  const handleTrailsToggle = useCallback(() => setTrailsOn((on) => !on), []);

  const handleSummitTrailsToggle = useCallback(() => {
    const next = !summitTrailsOnly;
    setSummitTrailsOnly(next);
    if (next && selectedTrailId) {
      const trail = trails.find((item) => item.id === selectedTrailId);
      if (trail && !trail.reachesSummit) {
        setSelectedTrailId(null);
        setWalkTrailId(null);
      }
    }
  }, [summitTrailsOnly, selectedTrailId, trails]);

  const handleWalkToggle = useCallback((trailId: string) => {
    setWalkTrailId((current) => (current === trailId ? null : trailId));
  }, []);

  const handleWalkFinish = useCallback(() => setWalkTrailId(null), []);

  /* Reset pagination and scroll position when the result set changes. */
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    listRef.current?.scrollTo({ top: 0 });
  }, [query, region, band, sort, includeUnnamed]);

  /* After typing a search, bring the matching summits into view. */
  useEffect(() => {
    if (!query.trim() || countMatching(query, region, band) === 0) return;
    const timer = window.setTimeout(() => {
      if (selectedIdRef.current) return;
      setOrbit(false);
      setFitNonce((n) => n + 1);
    }, 650);
    return () => window.clearTimeout(timer);
    // Only react to the search text; country and band changes fit on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const closeDetail = useCallback(() => {
    setSelectedId(null);
    setSelectedTrailId(null);
    setWalkTrailId(null);
    setSelectedIndexedRoute(null);
    setOrbit(false);
    setPanelHidden(false);
  }, []);

  const choosePeak = useCallback((peak: Summit, zoom?: number) => {
    const nonce = ++flyNonceRef.current;
    setSelectedId(peak.id);
    setSelectedTrailId(null);
    setWalkTrailId(null);
    setSelectedIndexedRoute(null);
    setOrbit(false);
    setPanelHidden(false);
    setFlyRequest({ peak, nonce, zoom });
    setBrowseOpen(false);
  }, []);

  const handleSelectTrail = useCallback((trailId: string) => {
    setSelectedTrailId(trailId);
    setWalkTrailId(null);
    setSelectedIndexedRoute(null);
    setOrbit(false);
    setPanelHidden(false);
  }, []);

  const handleSelectIndexedRoute = useCallback(
    (route: IndexedRoute) => {
      const peak = route.peakId ? (PEAK_BY_ID.get(route.peakId) ?? null) : null;
      setSelectedId(peak?.id ?? null);
      setSelectedTrailId(null);
      setWalkTrailId(null);
      setSelectedIndexedRoute(route);
      setOrbit(false);
      setPanelHidden(false);
      setFlyRequest(null);
      setBrowseOpen(false);
    },
    [PEAK_BY_ID],
  );

  const handleHidePanel = useCallback(() => setPanelHidden(true), []);

  const handleBackToSummit = useCallback(() => {
    if (!selected) return;
    setSelectedTrailId(null);
    setWalkTrailId(null);
    setSelectedIndexedRoute(null);
    choosePeak(selected);
  }, [selected, choosePeak]);

  /* Keep the selected row in view, loading more pages if needed. */
  useEffect(() => {
    if (!selectedId) return;
    const index = listPeaks.findIndex((p) => p.id === selectedId);
    if (index === -1) return;
    if (index >= visibleCount) {
      // Do not render thousands of rows just to reach one selected summit.
      // Deep links and map picks still open the detail card; the list keeps
      // its small first pages so the DOM stays light.
      const next = Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE;
      if (next <= PAGE_SIZE * 4) setVisibleCount(next);
      return;
    }
    const timer = window.setTimeout(() => {
      const root = listRef.current;
      if (!root) return;
      const row = root.querySelector<HTMLElement>(`[data-peak-id="${CSS.escape(selectedId)}"]`);
      row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [selectedId, visibleCount, listPeaks]);

  const nearby = useMemo<NearbySummit[]>(() => {
    if (!selected) return [];
    const found: NearbySummit[] = [];
    for (const p of ALL_PEAKS) {
      if (p.id === selected.id || isUnnamedPeak(p.name)) continue;
      if (Math.abs(p.lat - selected.lat) > 3.4) continue;
      if (Math.abs(p.lon - selected.lon) > 9) continue;
      const distance = haversineKm(selected.lat, selected.lon, p.lat, p.lon);
      if (distance <= 350) found.push({ peak: p, distance });
    }
    found.sort((a, b) => a.distance - b.distance);
    return found.slice(0, 3);
  }, [selected, ALL_PEAKS]);

  /* ------------------------------------------------------------------ */
  /* Handlers                                                            */
  /* ------------------------------------------------------------------ */
  const handleRegionChange = useCallback((value: string) => {
    setRegion(value);
    setSelectedId(null);
    setOrbit(false);
    if (countMatching(query, value, band) > 0) setFitNonce((n) => n + 1);
  }, [countMatching, query, band]);

  const handleBandChange = useCallback((value: ElevationBand) => {
    setBand(value);
    setSelectedId(null);
    setOrbit(false);
    if (countMatching(query, region, value) > 0) setFitNonce((n) => n + 1);
  }, [countMatching, query, region]);

  const handleFitMap = useCallback(() => {
    if (!filteredAllCount) return;
    setSelectedId(null);
    setOrbit(false);
    setFitNonce((n) => n + 1);
  }, [filteredAllCount]);

  const handleSearchSubmit = useCallback(() => {
    if (!filteredAllCount) return;
    if (filteredAllCount === 1) {
      choosePeak(filteredSummits[0]);
      return;
    }
    setSelectedId(null);
    setOrbit(false);
    setFitNonce((n) => n + 1);
  }, [filteredAllCount, filteredSummits, choosePeak]);

  const handleShowMoreRoutes = useCallback(() => setRouteVisibleCount((n) => n + PAGE_SIZE), []);
  const handleShowMorePeaks = useCallback(() => setVisibleCount((n) => n + PAGE_SIZE), []);
  const handleCloseMobile = useCallback(() => setBrowseOpen(false), []);

  const handleResetFilters = useCallback(() => {
    setQuery('');
    setRegion('all');
    setBand('all');
    setSavedOnly(false);
    setNearMe(false);
    setNearMeError(null);
    setSort((current) => (current === 'near' ? 'high' : current));
    setSelectedId(null);
    setOrbit(false);
    setFitNonce((n) => n + 1);
  }, []);

  const handleRandom = useCallback(() => {
    if (!filteredAllCount) return;
    const named = filteredSummits.filter((p) => !isUnnamedPeak(p.name));
    const pool = named.length ? named : filteredSummits;
    if (!pool.length) return;
    let pick = pool[Math.floor(Math.random() * pool.length)];
    for (let attempt = 0; attempt < 4 && pick.id === selectedId && pool.length > 1; attempt++) {
      pick = pool[Math.floor(Math.random() * pool.length)];
    }
    choosePeak(pick);
  }, [filteredAllCount, filteredSummits, selectedId, choosePeak]);

  const handleOrbitToggle = () => {
    if (!selected) return;
    setOrbit((on) => !on);
  };

  const handleChooseNearby = (peak: Summit) => {
    const inCurrentResults = filteredSummits.some((p) => p.id === peak.id);
    if (!inCurrentResults) {
      setQuery('');
      setRegion('all');
      setBand('all');
      setSavedOnly(false);
    }
    choosePeak(peak);
  };

  const handleOverview = useCallback(() => {
    setSelectedId(null);
    setOrbit(false);
    setOverviewNonce((n) => n + 1);
  }, []);

  const handleBrowse = useCallback(() => setBrowseOpen(true), []);

  const handleSelectFromMap = useCallback(
    (peak: Summit | null) => {
      if (!peak) {
        closeDetail();
        return;
      }
      choosePeak(peak);
    },
    [choosePeak, closeDetail],
  );

  /* Keyboard shortcuts: "/" focuses search, Escape closes overlays. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        if (window.innerWidth <= 820) {
          setBrowseOpen(true);
          window.setTimeout(() => searchInputRef.current?.focus(), 240);
        } else {
          searchInputRef.current?.focus();
        }
        return;
      }
      if (event.key === 'Escape') {
        if (window.innerWidth <= 820 && browseOpen) {
          setBrowseOpen(false);
        } else if (selectedId || selectedIndexedRoute) {
          closeDetail();
        } else if (tab === 'routes' && routeQuery) {
          setRouteQuery('');
          searchInputRef.current?.blur();
        } else if (query) {
          setQuery('');
          searchInputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [browseOpen, selectedId, selectedIndexedRoute, query, tab, routeQuery, closeDetail]);

  return (
    <div className="app">
      <Sidebar
        theme={theme}
        onToggleTheme={onToggleTheme}
        tab={tab}
        onTabChange={setTab}
        routeQuery={routeQuery}
        onRouteQueryChange={setRouteQuery}
        routeActivity={routeActivity}
        onRouteActivityChange={setRouteActivity}
        routeStyle={routeStyle}
        onRouteStyleChange={setRouteStyle}
        routeStyleOptions={routeStyleOptions}
        routeRegion={routeRegion}
        onRouteRegionChange={setRouteRegion}
        routeRegions={routeRegions}
        routeGrade={routeGrade}
        onRouteGradeChange={setRouteGrade}
        routeGradeOptions={routeGradeOptions}
        routeRoadAccess={routeRoadAccess}
        onRouteRoadAccessChange={setRouteRoadAccess}
        routeRoadCount={routeRoadCount}
        routeNearMe={routeNearMe}
        routeNearMeStatus={routeNearMeStatus}
        routeNearMeError={routeNearMeError}
        onRouteNearMeToggle={handleRouteNearMeToggle}
        routeUserLocation={routeNearMe ? userLocation : null}
        routeList={filteredRoutes}
        routeStatus={routeStatus}
        routeVisibleCount={routeVisibleCount}
        onShowMoreRoutes={handleShowMoreRoutes}
        onSelectRoute={handleSelectIndexedRoute}
        routeCounts={routeCounts}
        totalCount={ALL_PEAKS.length}
        namedCount={NAMED_COUNT}
        unnamedCount={UNNAMED_COUNT}
        highest={HIGHEST}
        regions={REGION_COUNTS}
        query={query}
        onQueryChange={setQuery}
        onSearchSubmit={handleSearchSubmit}
        region={region}
        onRegionChange={handleRegionChange}
        band={band}
        onBandChange={handleBandChange}
        sort={sort}
        onSortChange={handleSortChange}
        includeUnnamed={includeUnnamed}
        onIncludeUnnamedChange={setIncludeUnnamed}
        savedIds={savedSet}
        savedCount={savedIds.length}
        savedOnly={savedOnly}
        onSavedOnlyToggle={handleSavedOnlyToggle}
        nearMe={nearMe}
        nearMeStatus={nearMeStatus}
        nearMeError={nearMeError}
        onNearMeToggle={handleNearMeToggle}
        userLocation={nearMe ? userLocation : null}
        filteredAllCount={filteredAllCount}
        filteredNamedCount={filteredNamedCount}
        listPeaks={listPeaks}
        visibleCount={visibleCount}
        selectedId={selectedId}
        onSelect={choosePeak}
        onFitMap={handleFitMap}
        onResetFilters={handleResetFilters}
        open={browseOpen}
        onCloseMobile={handleCloseMobile}
        searchInputRef={searchInputRef}
        listRef={listRef}
        onShowMore={handleShowMorePeaks}
      />

      <main className="stage">
        <MapView
          theme={theme}
          peaks={filteredSummits}
          selected={selected}
          selectedRoute={selectedIndexedRoute}
          indexedRoutes={routeIndex}
          routeActivity={routeActivity}
          onRouteActivityChange={setRouteActivity}
          routeGrade={routeGrade}
          onRouteGradeChange={setRouteGrade}
          routeGradeOptions={routeGradeOptions}
          onSelectIndexedRoute={handleSelectIndexedRoute}
          routeDetail={selectedRouteDetail}
          flyRequest={flyRequest}
          fitNonce={fitNonce}
          overviewNonce={overviewNonce}
          orbit={orbit}
          detailOpen={(selected !== null || selectedIndexedRoute !== null) && !panelHidden}
          isFiltered={hasFilters}
          empty={filteredAllCount === 0}
          peakById={PEAK_BY_ID}
          canRandom={filteredAllCount > 0}
          onSelect={handleSelectFromMap}
          onRandom={handleRandom}
          onOrbitChange={setOrbit}
          onBrowse={handleBrowse}
          onOverview={handleOverview}
          onResetFilters={handleResetFilters}
          trailsOn={trailsOn}
          summitTrailsOnly={summitTrailsOnly}
          selectedTrailId={selectedTrailId}
          onSelectTrail={handleSelectTrail}
          onTrailsChange={handleTrailsChange}
          walkTrailId={walkTrailId}
          onWalkFinish={handleWalkFinish}
        />

        {(selected || selectedIndexedRoute) && panelHidden && (
          <button
            type="button"
            className="mobile-detail-reopen"
            onClick={() => setPanelHidden(false)}
            aria-label={t('detail.showPanelFor', {
              name: selectedIndexedTrail?.name ?? selectedTrail?.name ?? selected?.name ?? selectedIndexedRoute?.name ?? '',
            })}
            title={t('detail.showPanel')}
          >
            <ChevronUp size={15} />
            <span>{selectedIndexedTrail?.name ?? selectedTrail?.name ?? selected?.name ?? selectedIndexedRoute?.name}</span>
          </button>
        )}

        {!panelHidden && selectedIndexedTrail && (
          <TrailCard
            key={selectedIndexedTrail.id}
            trail={selectedIndexedTrail}
            peak={selected}
            routeDetail={selectedRouteDetail}
            walking={false}
            saved={selected ? savedTrailKeys.has(trailSaveKey(selected.id, selectedIndexedTrail.id)) : false}
            onToggleSaved={selected ? () => handleToggleTrailSaved(selectedIndexedTrail, selected) : undefined}
            onWalkToggle={() => {}}
            onBack={selected ? handleBackToSummit : undefined}
            onClose={closeDetail}
            onHide={handleHidePanel}
          />
        )}

        {selected && !panelHidden && !selectedIndexedTrail && selectedTrail && (
          <TrailCard
            key={selectedTrail.id}
            trail={selectedTrail}
            peak={selected}
            walking={walkTrailId === selectedTrail.id}
            saved={savedTrailKeys.has(trailSaveKey(selected.id, selectedTrail.id))}
            onToggleSaved={() => handleToggleTrailSaved(selectedTrail, selected)}
            onWalkToggle={() => handleWalkToggle(selectedTrail.id)}
            onBack={handleBackToSummit}
            onClose={closeDetail}
            onHide={handleHidePanel}
          />
        )}

        {selected && !panelHidden && !selectedIndexedTrail && !selectedTrail && (
          <DetailCard
            key={selected.id}
            theme={theme}
            peak={selected}
            nearby={nearby}
            orbit={orbit}
            trails={displayTrails}
            trailStatus={trailStatus}
            trailsOn={trailsOn}
            summitTrailsOnly={summitTrailsOnly}
            savedTrailIds={savedTrailIdsForPeak}
            onTrailsToggle={handleTrailsToggle}
            onSummitTrailsToggle={handleSummitTrailsToggle}
            saved={savedSet.has(selected.id)}
            onToggleSaved={() => handleToggleSaved(selected.id)}
            onClose={closeDetail}
            onHide={handleHidePanel}
            onOrbitToggle={handleOrbitToggle}
            onZoomCloser={() => choosePeak(selected, 14.2)}
            onChooseNearby={handleChooseNearby}
            onChooseTrail={(trail) => handleSelectTrail(trail.id)}
          />
        )}
      </main>
    </div>
  );
}
