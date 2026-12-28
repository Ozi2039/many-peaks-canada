import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import type { ElevationBand, NearbyTrail, SortMode, Summit, TrailStatus } from './types';
import { Sidebar } from './components/Sidebar';
import { MapView, type FlyRequest } from './components/MapView';
import { DetailCard, type NearbySummit } from './components/DetailCard';
import { TrailCard } from './components/TrailCard';
import { StationCard } from './components/StationCard';
import { BrandMark } from './components/BrandMark';
import { buildAtlas, countMatchingSummits, findNearbySummits, selectSummits, type Atlas } from './app/atlasModel';
import { buildViewSearch, readInitialViewState, type BrowserTab } from './app/urlState';
import { useAtlasData } from './app/useAtlasData';
import { useRouteBrowser } from './app/useRouteBrowser';
import { indexedRouteToTrail, type IndexedRoute } from './lib/routesIndex';
import { enrichTrailWithRouteImage, loadRouteImageIndex, type RouteImageEntry } from './lib/routeImages';
import { loadRouteDetail, type RouteDetail } from './lib/routeDetail';
import { routeFieldsFromTags } from './lib/routeInfo';
import { foldText, isUnnamedPeak } from './lib/format';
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
import { useAppUpdate } from './lib/useAppUpdate';
import { UpdatePrompt } from './components/UpdatePrompt';
import {
  loadSkiAreas,
  loadSkiRuns,
  loadSkiStatus,
  findStationForPeak,
  mergeStationTrails,
  type SkiRunsFile,
  type SkiStation,
  type SkiStatusFile,
} from './lib/skiAreas';

const PAGE_SIZE = 60;

export default function App() {
  const { t, lang } = useI18n();
  const { atlas, error } = useAtlasData(t('boot.error'));
  const update = useAppUpdate();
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

  return (
    <>
      <AtlasView atlas={atlas} theme={theme} onToggleTheme={toggleTheme} />
      {update.updateAvailable && (
        <UpdatePrompt
          applying={update.applying}
          onUpdate={() => void update.applyUpdate()}
          onDismiss={update.dismiss}
        />
      )}
    </>
  );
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

  const initial = useMemo(() => readInitialViewState(PEAK_BY_ID, REGION_COUNTS), [PEAK_BY_ID, REGION_COUNTS]);

  const [tab, setTab] = useState<BrowserTab>(initial.tabValue);
  const [query, setQuery] = useState(initial.q);
  const [routeImageIndex, setRouteImageIndex] = useState<Record<string, RouteImageEntry> | null>(null);
  const [routeVisibleCount, setRouteVisibleCount] = useState(PAGE_SIZE);
  const [selectedIndexedRoute, setSelectedIndexedRoute] = useState<IndexedRoute | null>(null);
  const [selectedRouteDetail, setSelectedRouteDetail] = useState<RouteDetail | null>(null);
  const [stations, setStations] = useState<SkiStation[] | null>(null);
  const [skiStatus, setSkiStatus] = useState<SkiStatusFile | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(initial.stationId);
  const [selectedStationTrailId, setSelectedStationTrailId] = useState<string | null>(null);
  const [stationRuns, setStationRuns] = useState<{ id: string; file: SkiRunsFile | null } | null>(null);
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
  const [pendingRouteId, setPendingRouteId] = useState<string | null>(initial.routeId);
  const [pendingTrailId, setPendingTrailId] = useState<string | null>(initial.trailId);
  const [savedOnly, setSavedOnly] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [nearMeStatus, setNearMeStatus] = useState<'idle' | 'loading'>('idle');
  const [nearMeError, setNearMeError] = useState<string | null>(null);
  const [routeNearMe, setRouteNearMe] = useState(false);
  const [routeNearMeStatus, setRouteNearMeStatus] = useState<'idle' | 'loading'>('idle');
  const [routeNearMeError, setRouteNearMeError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [navigating, setNavigating] = useState(false);
  const [navigationPosition, setNavigationPosition] = useState<{ lat: number; lon: number } | null>(null);
  const [navigationError, setNavigationError] = useState<string | null>(null);
  const navigationWatchRef = useRef<number | null>(null);
  const navigationTokenRef = useRef(0);

  const stopNavigation = useCallback(() => {
    navigationTokenRef.current++;
    if (navigationWatchRef.current !== null) {
      if ('geolocation' in navigator) navigator.geolocation.clearWatch(navigationWatchRef.current);
      navigationWatchRef.current = null;
    }
    setNavigating(false);
    setNavigationPosition(null);
    setNavigationError(null);
  }, []);

  useEffect(
    () => () => {
      navigationTokenRef.current++;
      if (navigationWatchRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(navigationWatchRef.current);
        navigationWatchRef.current = null;
      }
    },
    [],
  );

  const savedRouteIds = useMemo(
    () => new Set(Object.values(savedTrails).map((entry) => entry.trail.id)),
    [savedTrails],
  );

  const {
    routeIndex,
    routeStatus,
    routeQuery,
    setRouteQuery,
    routeActivity,
    setRouteActivity,
    routeRegion,
    setRouteRegion,
    routeRegions,
    routeStyle,
    setRouteStyle,
    routeStyleOptions,
    routeGrade,
    setRouteGrade,
    routeGradeOptions,
    routeRoadAccess,
    setRouteRoadAccess,
    routeRoadCount,
    routeSavedOnly,
    setRouteSavedOnly,
    routeSavedCount,
    routeCounts,
    filteredRoutes,
  } = useRouteBrowser({ initial, userLocation, routeNearMe, savedRouteIds });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const flyNonceRef = useRef(initial.peak ? 1 : 0);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const tokens = useMemo(() => foldText(query).split(/\s+/).filter(Boolean), [query]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const savedTrailKeys = useMemo(() => new Set(Object.keys(savedTrails)), [savedTrails]);
  const hasFilters = region !== 'all' || band !== 'all' || tokens.length > 0 || savedOnly;

  const countMatching = useCallback(
    (searchText: string, regionValue: string, bandValue: ElevationBand): number =>
      countMatchingSummits(ALL_PEAKS, SEARCH_INDEX, savedSet, savedOnly, searchText, regionValue, bandValue),
    [ALL_PEAKS, SEARCH_INDEX, savedOnly, savedSet],
  );

  const filteredSummits = useMemo(
    () =>
      selectSummits({
        peaks: ALL_PEAKS,
        searchIndex: SEARCH_INDEX,
        foldedNames: FOLDED_NAMES,
        region,
        band,
        tokens,
        sort,
        hasFilters,
        savedOnly,
        savedSet,
        userLocation,
      }),
    [ALL_PEAKS, SEARCH_INDEX, FOLDED_NAMES, region, band, tokens, sort, hasFilters, savedOnly, savedSet, userLocation],
  );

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
  const selectedStation = useMemo(
    () => (selectedStationId && stations ? (stations.find((station) => station.id === selectedStationId) ?? null) : null),
    [selectedStationId, stations],
  );
  const stationData = useMemo(() => {
    if (!selectedStation) return null;
    const statusArea = selectedStation.statusKey ? (skiStatus?.areas[selectedStation.statusKey] ?? null) : null;
    const runsFile = stationRuns && stationRuns.id === selectedStation.id ? stationRuns.file : null;
    return mergeStationTrails(selectedStation, runsFile, statusArea);
  }, [selectedStation, stationRuns, skiStatus]);

  useEffect(() => {
    let alive = true;
    loadSkiAreas()
      .then((list) => {
        if (alive) setStations(list);
      })
      .catch(() => {
        if (alive) setStations([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'ski') return;
    let alive = true;
    const load = () => {
      loadSkiStatus().then((file) => {
        if (alive && file) setSkiStatus(file);
      });
    };
    load();
    const timer = window.setInterval(load, 10 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [tab]);

  useEffect(() => {
    if (!selectedStationId) {
      setStationRuns(null);
      return;
    }
    let alive = true;
    setStationRuns(null);
    loadSkiRuns(selectedStationId)
      .then((file) => {
        if (alive) setStationRuns({ id: selectedStationId, file });
      })
      .catch(() => {
        if (alive) setStationRuns({ id: selectedStationId, file: null });
      });
    return () => {
      alive = false;
    };
  }, [selectedStationId]);

  useEffect(() => {
    if (tab !== 'ski' && (selectedStationId || selectedStationTrailId)) {
      setSelectedStationId(null);
      setSelectedStationTrailId(null);
    }
  }, [tab, selectedStationId, selectedStationTrailId]);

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

  useEffect(() => {
    setRouteVisibleCount(PAGE_SIZE);
    if (tab === 'routes') listRef.current?.scrollTo({ top: 0 });
  }, [routeQuery, routeActivity, routeStyle, routeRegion, routeGrade, routeRoadAccess, routeSavedOnly, routeNearMe, tab]);

  /* Keep the address bar in step so any view can be shared as a link. */
  useEffect(() => {
    const search = buildViewSearch({
      selectedId,
      query,
      region,
      band,
      sort,
      tab,
      routeQuery,
      routeActivity,
      routeRegion,
      routeStyle,
      routeGrade,
      routeRoadAccess,
      routeId: selectedIndexedRoute?.id ?? pendingRouteId,
      trailId: selectedTrailId ?? pendingTrailId,
      stationId: selectedStationId,
    });
    const next = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', next);
  }, [selectedId, query, region, band, sort, tab, routeQuery, routeActivity, routeRegion, routeStyle, routeGrade, routeRoadAccess, selectedIndexedRoute, selectedTrailId, pendingRouteId, pendingTrailId, selectedStationId]);

  const handleToggleSaved = useCallback((id: string) => {
    setSavedIds((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      saveSavedIds(next);
      return next;
    });
  }, []);

  const toggleSavedTrail = useCallback((key: string, trail: NearbyTrail, peakId: string, peakName: string) => {
    setSavedTrails((current) => {
      const next = { ...current };
      if (next[key]) delete next[key];
      else {
        // Keep saved trails small: route line geometry is only needed while a route is open.
        const savedTrail = { ...trail };
        delete savedTrail.lines;
        next[key] = { trail: savedTrail, peakId, peakName };
      }
      saveSavedTrails(next);
      return next;
    });
  }, []);

  const handleToggleTrailSaved = useCallback(
    (trail: NearbyTrail, peak: Summit) => {
      toggleSavedTrail(trailSaveKey(peak.id, trail.id), trail, peak.id, peak.name);
    },
    [toggleSavedTrail],
  );

  const handleToggleRouteSaved = useCallback(
    (route: IndexedRoute, trail: NearbyTrail) => {
      const peakId = route.peakId ?? '';
      toggleSavedTrail(trailSaveKey(peakId, route.id), trail, peakId, route.peakName ?? '');
    },
    [toggleSavedTrail],
  );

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
    stopNavigation();
    setTrails([]);
    setTrailStatus(selectedId ? 'loading' : 'idle');
    setTrailsOn(true);
  }, [selectedId, stopNavigation]);

  useEffect(() => {
    setWalkTrailId(null);
    stopNavigation();
  }, [selectedTrailId, stopNavigation]);

  useEffect(() => {
    if (!trailsOn) {
      setWalkTrailId(null);
      stopNavigation();
    }
  }, [trailsOn, stopNavigation]);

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

  const handleWalkToggle = useCallback(
    (trailId: string) => {
      if (walkTrailId === trailId) {
        setWalkTrailId(null);
        return;
      }
      stopNavigation();
      setWalkTrailId(trailId);
    },
    [walkTrailId, stopNavigation],
  );

  const handleWalkFinish = useCallback(() => setWalkTrailId(null), []);

  const handleNavigateToggle = useCallback(() => {
    if (navigating) {
      stopNavigation();
      return;
    }
    if (!('geolocation' in navigator)) {
      setNavigationError(t('near.error.unavailable'));
      return;
    }
    if (navigationWatchRef.current !== null) {
      navigator.geolocation.clearWatch(navigationWatchRef.current);
      navigationWatchRef.current = null;
    }
    setWalkTrailId(null);
    setNavigationError(null);
    setNavigating(true);
    const token = ++navigationTokenRef.current;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (navigationTokenRef.current !== token) return;
        const next = { lat: position.coords.latitude, lon: position.coords.longitude };
        setUserLocation(next);
        setNavigationPosition(next);
      },
      (error) => {
        if (navigationTokenRef.current !== token) return;
        navigationTokenRef.current++;
        if (navigationWatchRef.current !== null) {
          navigator.geolocation.clearWatch(navigationWatchRef.current);
          navigationWatchRef.current = null;
        }
        setNavigating(false);
        setNavigationPosition(null);
        setNavigationError(error.code === 1 ? t('near.error.denied') : t('near.error.failed'));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 2000 },
    );
    if (navigationTokenRef.current === token) navigationWatchRef.current = watchId;
    else navigator.geolocation.clearWatch(watchId);
  }, [navigating, stopNavigation, t]);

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
    stopNavigation();
    setSelectedIndexedRoute(null);
    setSelectedStationId(null);
    setSelectedStationTrailId(null);
    setPendingRouteId(null);
    setPendingTrailId(null);
    setOrbit(false);
    setPanelHidden(false);
  }, [stopNavigation]);

  const choosePeak = useCallback((peak: Summit, zoom?: number) => {
    const nonce = ++flyNonceRef.current;
    setPendingRouteId(null);
    setPendingTrailId(null);
    setSelectedId(peak.id);
    setSelectedTrailId(null);
    setWalkTrailId(null);
    stopNavigation();
    setSelectedIndexedRoute(null);
    setSelectedStationId(null);
    setSelectedStationTrailId(null);
    setOrbit(false);
    setPanelHidden(false);
    setFlyRequest({ peak, nonce, zoom });
    setBrowseOpen(false);
  }, [stopNavigation]);

  const handleSelectTrail = useCallback((trailId: string) => {
    setSelectedTrailId(trailId);
    setWalkTrailId(null);
    stopNavigation();
    setSelectedIndexedRoute(null);
    setSelectedStationId(null);
    setSelectedStationTrailId(null);
    setPendingRouteId(null);
    setPendingTrailId(null);
    setOrbit(false);
    setPanelHidden(false);
  }, [stopNavigation]);

  const handleSelectStation = useCallback((station: SkiStation) => {
    setPendingRouteId(null);
    setPendingTrailId(null);
    setSelectedId(null);
    setSelectedTrailId(null);
    setWalkTrailId(null);
    stopNavigation();
    setSelectedIndexedRoute(null);
    setSelectedStationTrailId(null);
    setSelectedStationId(station.id);
    setOrbit(false);
    setPanelHidden(false);
    setFlyRequest(null);
    setBrowseOpen(false);
  }, [stopNavigation]);

  const handleSelectStationTrail = useCallback((trailId: string | null) => {
    setSelectedStationTrailId(trailId);
  }, []);

  const handleSelectIndexedRoute = useCallback(
    (route: IndexedRoute) => {
      const peak = route.peakId ? (PEAK_BY_ID.get(route.peakId) ?? null) : null;
      setPendingRouteId(null);
      setPendingTrailId(null);
      setSelectedId(peak?.id ?? null);
      setSelectedTrailId(null);
      setWalkTrailId(null);
      stopNavigation();
      setSelectedIndexedRoute(route);
      setSelectedStationId(null);
      setSelectedStationTrailId(null);
      setOrbit(false);
      setPanelHidden(false);
      setFlyRequest(null);
      setBrowseOpen(false);
    },
    [PEAK_BY_ID, stopNavigation],
  );

  /* Open a shared route link once the route index is ready. */
  useEffect(() => {
    if (!pendingRouteId || !routeIndex) return;
    const route = routeIndex.find((item) => item.id === pendingRouteId);
    setPendingRouteId(null);
    if (route) handleSelectIndexedRoute(route);
  }, [pendingRouteId, routeIndex, handleSelectIndexedRoute]);

  /* Open a shared summit trail link once its nearby list is ready. */
  useEffect(() => {
    if (!pendingTrailId) return;
    if (trails.some((trail) => trail.id === pendingTrailId)) {
      setPendingTrailId(null);
      handleSelectTrail(pendingTrailId);
      return;
    }
    if (trailStatus === 'error') setPendingTrailId(null);
  }, [pendingTrailId, trails, trailStatus, handleSelectTrail]);

  const handleHidePanel = useCallback(() => setPanelHidden(true), []);

  const handleBackToSummit = useCallback(() => {
    if (!selected) return;
    setSelectedTrailId(null);
    setWalkTrailId(null);
    stopNavigation();
    setSelectedIndexedRoute(null);
    choosePeak(selected);
  }, [selected, choosePeak, stopNavigation]);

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

  const nearby = useMemo<NearbySummit[]>(() => (selected ? findNearbySummits(selected, ALL_PEAKS) : []), [selected, ALL_PEAKS]);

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
      if (tab === 'ski' && stations) {
        const station = findStationForPeak(peak, stations);
        if (station) {
          handleSelectStation(station);
          return;
        }
      }
      choosePeak(peak);
    },
    [tab, stations, choosePeak, closeDetail, handleSelectStation],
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
        } else if (selectedId || selectedIndexedRoute || selectedStationId) {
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
  }, [browseOpen, selectedId, selectedIndexedRoute, selectedStationId, query, tab, routeQuery, closeDetail]);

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
        routeSavedOnly={routeSavedOnly}
        onRouteSavedOnlyChange={setRouteSavedOnly}
        routeSavedCount={routeSavedCount}
        savedRouteIds={savedRouteIds}
        routeNearMe={routeNearMe}
        routeNearMeStatus={routeNearMeStatus}
        routeNearMeError={routeNearMeError}
        onRouteNearMeToggle={handleRouteNearMeToggle}
        routeUserLocation={routeNearMe ? userLocation : null}
        routeIndex={routeIndex}
        routeList={filteredRoutes}
        routeStatus={routeStatus}
        selectedRouteId={selectedIndexedRoute?.id ?? null}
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
        stations={stations}
        skiStatus={skiStatus}
        selectedStationId={selectedStationId}
        onSelectStation={handleSelectStation}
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
          detailOpen={(selected !== null || selectedIndexedRoute !== null || selectedStation !== null) && !panelHidden}
          isFiltered={hasFilters}
          empty={filteredAllCount === 0}
          peakById={PEAK_BY_ID}
          onSelect={handleSelectFromMap}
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
          navigationActive={navigating}
          navigationPosition={navigationPosition}
          selectedStation={selectedStation}
          stationTrails={stationData?.trails ?? []}
          selectedStationTrailId={selectedStationTrailId}
          onSelectStationTrail={handleSelectStationTrail}
        />

        {(selected || selectedIndexedRoute || selectedStation) && panelHidden && (
          <button
            type="button"
            className="mobile-detail-reopen"
            onClick={() => setPanelHidden(false)}
            aria-label={t('detail.showPanelFor', {
              name:
                selectedIndexedTrail?.name ??
                selectedTrail?.name ??
                selected?.name ??
                selectedIndexedRoute?.name ??
                selectedStation?.name ??
                '',
            })}
            title={t('detail.showPanel')}
          >
            <ChevronUp size={15} />
            <span>
              {selectedIndexedTrail?.name ??
                selectedTrail?.name ??
                selected?.name ??
                selectedIndexedRoute?.name ??
                selectedStation?.name}
            </span>
          </button>
        )}

        {selectedStation && !panelHidden && stationData && (
          <StationCard
            key={selectedStation.id}
            station={selectedStation}
            trails={stationData.trails}
            statusArea={stationData.statusArea}
            loading={!stationRuns || stationRuns.id !== selectedStation.id}
            selectedTrailId={selectedStationTrailId}
            onSelectTrail={handleSelectStationTrail}
            onClose={closeDetail}
            onHide={handleHidePanel}
          />
        )}

        {!panelHidden && selectedIndexedTrail && selectedIndexedRoute && (
          <TrailCard
            key={selectedIndexedTrail.id}
            trail={selectedIndexedTrail}
            peak={selected}
            routeDetail={selectedRouteDetail}
            walking={false}
            navigating={navigating}
            navigationError={navigationError}
            saved={savedTrailKeys.has(trailSaveKey(selectedIndexedRoute.peakId ?? '', selectedIndexedRoute.id))}
            onToggleSaved={() => handleToggleRouteSaved(selectedIndexedRoute, selectedIndexedTrail)}
            onNavigateToggle={handleNavigateToggle}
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
            navigating={navigating}
            navigationError={navigationError}
            saved={savedTrailKeys.has(trailSaveKey(selected.id, selectedTrail.id))}
            onToggleSaved={() => handleToggleTrailSaved(selectedTrail, selected)}
            onNavigateToggle={handleNavigateToggle}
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
            onChooseNearby={handleChooseNearby}
            onChooseTrail={(trail) => handleSelectTrail(trail.id)}
          />
        )}
      </main>
    </div>
  );
}
