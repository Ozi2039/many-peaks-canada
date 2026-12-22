import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Map as MaplibreMap,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapMouseEvent,
} from 'maplibre-gl';
import {
  Check,
  ChevronsDown,
  ChevronsUp,
  Gauge,
  Info,
  Maximize2,
  Menu,
  Minus,
  Plus,
  Route as RouteIcon,
  Satellite,
} from 'lucide-react';
import type { NearbyTrail, RouteActivity, Summit, TrailStatus } from '../types';
import { buildTrailPath, fetchNearbyTrails, type TrailLookup } from '../lib/trails';
import { buildFocusRouteCollection, type RouteDetail } from '../lib/routeDetail';
import type { IndexedRoute } from '../lib/routesIndex';
import type { SkiStation, SkiTrail } from '../lib/skiAreas';
import type { Theme } from '../lib/theme';
import { qualityLabel, useI18n } from '../lib/i18n';
import type { RouteGradeOption } from './Sidebar';
import {
  ALL_ROUTE_LAYER_IDS,
  applyMapTheme,
  buildMapStyle,
  DEFAULT_EXAGGERATION,
  DOT_TIER_MINZOOM,
  FOCUS_ROUTE_LAYER_IDS,
  FOCUS_TRAIL_LAYER_IDS,
  HILLSHADE_LAYER_ID,
  LOW_LABEL_LAYER_ID,
  ROUTE_COLORS,
  SATELLITE_HD_LAYER_ID,
  SATELLITE_LAYER_ID,
  SELECTED_TRAIL_LAYER_IDS,
  SKI_STATUS_COLORS,
  SKY_OFF,
  STATION_FOCUS_LAYER_IDS,
  STATION_RUN_LAYER_IDS,
  skyStyleFor,
  summitLabelFilter,
  type SummitLabelTier,
} from '../map/mapStyle';
import {
  RENDER_MODE_OPTIONS,
  RENDER_PROFILES,
  detectRenderProfile,
  readRenderMode,
  saveRenderMode,
  type RenderMode,
  type RenderProfileId,
} from '../map/renderMode';
import { MapCredit, MapLegend, MapTopActions } from './map/MapOverlays';
import { pickPeakNear, pickRouteNear, pickStationTrailNear, pickTrailNear } from './map/picking';
import {
  bearingDegrees,
  boundsOf,
  buildTrailFocus,
  CANADA_BOUNDS,
  collectionFor,
  distanceKm,
  DOT_LAYERS,
  elevationColor,
  EMPTY_FC,
  EMPTY_PEAKS,
  EMPTY_ROUTES,
  EMPTY_TRAILS,
  filterMapRoutes,
  FOCUS_MIN_ZOOM,
  isCoarsePointer,
  isSmallScreen,
  mobileDetailBottomPad,
  PEAK_MARKER_LAYER_IDS,
  routeCollectionFor,
  selectVisiblePeaks,
  toCollection,
  trailCollection,
  viewportFromMap,
  type Viewport,
} from './map/mapModel';

export interface FlyRequest {
  peak: Summit;
  nonce: number;
  zoom?: number;
}

interface MapViewProps {
  theme: Theme;
  /** Summits that pass the active filters. */
  peaks: Summit[];
  selected: Summit | null;
  /** Route selected from the Routes browser, if any. */
  selectedRoute: IndexedRoute | null;
  /** All indexed routes, shown as coloured points on the map. */
  indexedRoutes: IndexedRoute[] | null;
  /** Activity shown for route layers on the map; all shows every type. */
  routeActivity: RouteActivity | 'all';
  onRouteActivityChange: (value: RouteActivity | 'all') => void;
  /** Grade shown for route layers on the map; all shows every grade. */
  routeGrade: string;
  onRouteGradeChange: (value: string) => void;
  routeGradeOptions: RouteGradeOption[];
  onSelectIndexedRoute: (route: IndexedRoute) => void;
  routeDetail: RouteDetail | null;
  flyRequest: FlyRequest | null;
  fitNonce: number;
  overviewNonce: number;
  orbit: boolean;
  detailOpen: boolean;
  /** True when a search text or filter narrows the atlas. */
  isFiltered: boolean;
  /** True when no summit matches the active search or filters. */
  empty: boolean;
  peakById: Map<string, Summit>;
  canRandom: boolean;
  onSelect: (peak: Summit | null) => void;
  onRandom: () => void;
  onOrbitChange: (on: boolean) => void;
  onBrowse: () => void;
  onOverview: () => void;
  onResetFilters: () => void;
  trailsOn: boolean;
  summitTrailsOnly: boolean;
  selectedTrailId: string | null;
  onSelectTrail: (trailId: string) => void;
  onTrailsChange: (trails: NearbyTrail[], status: TrailStatus) => void;
  walkTrailId: string | null;
  onWalkFinish: () => void;
  navigationActive: boolean;
  navigationPosition: { lat: number; lon: number } | null;
  /** Alpine station selected from the Ski tab, if any. */
  selectedStation: SkiStation | null;
  stationTrails: SkiTrail[];
  selectedStationTrailId: string | null;
  onSelectStationTrail: (trailId: string | null) => void;
}

// Vite's dev server wraps source files with HMR imports, which breaks module
// workers. Point MapLibre at the untouched copy synced to /public instead.
setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-gl-worker.mjs`);

function MapViewComponent({
  theme,
  peaks,
  selected,
  selectedRoute,
  indexedRoutes,
  routeActivity,
  onRouteActivityChange,
  routeGrade,
  onRouteGradeChange,
  routeGradeOptions,
  onSelectIndexedRoute,
  routeDetail,
  flyRequest,
  fitNonce,
  overviewNonce,
  orbit,
  detailOpen,
  isFiltered,
  empty,
  peakById,
  canRandom,
  onSelect,
  onRandom,
  onOrbitChange,
  onBrowse,
  onOverview,
  onResetFilters,
  trailsOn,
  summitTrailsOnly,
  selectedTrailId,
  onSelectTrail,
  onTrailsChange,
  walkTrailId,
  onWalkFinish,
  navigationActive,
  navigationPosition,
  selectedStation,
  stationTrails,
  selectedStationTrailId,
  onSelectStationTrail,
}: MapViewProps) {
  const { t, lang } = useI18n();
  const langRef = useRef(lang);
  langRef.current = lang;
  const tRef = useRef(t);
  tRef.current = t;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [renderMode, setRenderMode] = useState<RenderMode>(readRenderMode);
  const [autoProfile] = useState<RenderProfileId>(detectRenderProfile);
  const activeProfile: RenderProfileId = renderMode === 'auto' ? autoProfile : renderMode;
  const profile = RENDER_PROFILES[activeProfile];
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [is3D, setIs3D] = useState(() => profileRef.current.terrain);
  const [satellite, setSatellite] = useState(false);
  const satelliteRef = useRef(satellite);
  satelliteRef.current = satellite;
  const [routesOn, setRoutesOn] = useState(true);
  const routesOnRef = useRef(routesOn);
  routesOnRef.current = routesOn;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const summitTrailsOnlyRef = useRef(summitTrailsOnly);
  summitTrailsOnlyRef.current = summitTrailsOnly;
  const [qualityOpen, setQualityOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const qualityPopRef = useRef<HTMLDivElement | null>(null);
  const qualityBtnRef = useRef<HTMLButtonElement | null>(null);
  const needleRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipDotRef = useRef<HTMLSpanElement | null>(null);
  const tooltipNameRef = useRef<HTMLElement | null>(null);
  const tooltipMetaRef = useRef<HTMLSpanElement | null>(null);
  const hoverIdRef = useRef<string | null>(null);
  const hoverPosRef = useRef({ x: 0, y: 0 });
  const [hintVisible, setHintVisible] = useState(true);
  const [focusLocal, setFocusLocal] = useState(false);
  const focusLocalRef = useRef(false);
  const routeFocusRef = useRef<{ id: string; floorZoom: number } | null>(null);
  const trailFocusRef = useRef<{ id: string; floorZoom: number } | null>(null);
  const stationFocusRef = useRef<{ id: string; floorZoom: number } | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);

  // Latest values available to map event handlers and async effects.
  const peaksRef = useRef(peaks);
  peaksRef.current = peaks;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const selectedRouteRef = useRef(selectedRoute);
  selectedRouteRef.current = selectedRoute;
  const selectedStationRef = useRef(selectedStation);
  selectedStationRef.current = selectedStation;
  const selectedTrailIdRef = useRef(selectedTrailId);
  selectedTrailIdRef.current = selectedTrailId;
  /* A selected route or trail must not highlight its nearest summit. Keep the
     summit in the detail card, but draw it as an ordinary map dot. */
  const mapSelected = selectedRoute || selectedTrailId ? null : selected;
  const mapSelectedRef = useRef(mapSelected);
  mapSelectedRef.current = mapSelected;
  const detailOpenRef = useRef(detailOpen);
  detailOpenRef.current = detailOpen;
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;
  const orbitRef = useRef(orbit);
  orbitRef.current = orbit;
  const peakByIdRef = useRef(peakById);
  peakByIdRef.current = peakById;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onOrbitChangeRef = useRef(onOrbitChange);
  onOrbitChangeRef.current = onOrbitChange;
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const onTrailsChangeRef = useRef(onTrailsChange);
  onTrailsChangeRef.current = onTrailsChange;
  const onSelectTrailRef = useRef(onSelectTrail);
  onSelectTrailRef.current = onSelectTrail;
  const onWalkFinishRef = useRef(onWalkFinish);
  onWalkFinishRef.current = onWalkFinish;
  const trailDataRef = useRef<TrailLookup | null>(null);
  const [trailDataVersion, setTrailDataVersion] = useState(0);
  const lastPeaksRef = useRef<Summit[] | null>(null);
  const routesList = indexedRoutes ?? EMPTY_ROUTES;
  const mapRouteActivityRef = useRef(routeActivity);
  mapRouteActivityRef.current = routeActivity;
  const mapRouteGradeRef = useRef(routeGrade);
  mapRouteGradeRef.current = routeGrade;
  const mapRoutes = useMemo(
    () => filterMapRoutes(routesList, routeActivity, routeGrade),
    [routesList, routeActivity, routeGrade],
  );
  const routeById = useMemo(() => new Map(routesList.map((route) => [route.id, route])), [routesList]);
  const routeByIdRef = useRef(routeById);
  routeByIdRef.current = routeById;
  const stationTrailById = useMemo(
    () => new Map(stationTrails.map((trail) => [trail.id, trail])),
    [stationTrails],
  );
  const stationTrailByIdRef = useRef(stationTrailById);
  stationTrailByIdRef.current = stationTrailById;
  const onSelectStationTrailRef = useRef(onSelectStationTrail);
  onSelectStationTrailRef.current = onSelectStationTrail;
  const stationCollection = useMemo(() => {
    const features: Array<{
      type: 'Feature';
      properties: Record<string, unknown>;
      geometry: { type: 'LineString'; coordinates: Array<[number, number]> };
    }> = [];
    for (const trail of stationTrails) {
      for (const line of trail.lines) {
        if (line.length < 2) continue;
        features.push({
          type: 'Feature',
          properties: {
            trailId: trail.id,
            name: trail.name,
            status: trail.status,
            difficulty: trail.difficulty,
          },
          geometry: { type: 'LineString', coordinates: line },
        });
      }
    }
    return { type: 'FeatureCollection', features };
  }, [stationTrails]);
  const stationFocusCollection = useMemo(() => {
    const features = selectedStationTrailId
      ? stationCollection.features.filter((feature) => feature.properties.trailId === selectedStationTrailId)
      : [];
    return { type: 'FeatureCollection', features };
  }, [stationCollection, selectedStationTrailId]);
  const onSelectIndexedRouteRef = useRef(onSelectIndexedRoute);
  onSelectIndexedRouteRef.current = onSelectIndexedRoute;

  /* A ski route with a bowl, ski area or mapped lines gets a clean map:
     nearby trails and summit markers move out of the way. */
  const skiTerrainFocus =
    selectedRoute?.activity === 'ski' &&
    !!routeDetail &&
    (routeDetail.areaKind !== null ||
      routeDetail.lines.length > 0 ||
      routeDetail.descentSections.length > 0);

  // Layers below the satellite image, and their normal visibility.
  const baseLayerIdsRef = useRef<string[]>([]);
  const baseVisibilityRef = useRef<Map<string, string>>(new Map());
  const satAnimRef = useRef({ raf: 0, timer: 0, token: 0 });

  /* Resolution is fixed per render preset. Changing the canvas resolution
     during a gesture makes MapLibre restart its render pipeline and interrupts
     drags, so navigation no longer resizes the canvas at all. */
  const applyPixelRatio = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const native = window.devicePixelRatio || 1;
    const target = Math.min(native, profileRef.current.maxPixelRatio);
    if (Math.abs(map.getPixelRatio() - target) > 0.001) map.setPixelRatio(target);
  }, []);

  /* Hide the hover tooltip without re-rendering the map shell. */
  const clearHover = useCallback(() => {
    hoverIdRef.current = null;
    tooltipRef.current?.classList.remove('is-visible');
    const canvas = mapRef.current?.getCanvas();
    if (canvas) canvas.style.cursor = '';
  }, []);

  const setBaseLayersVisible = useCallback((visible: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    for (const id of baseLayerIdsRef.current) {
      if (!map.getLayer(id)) continue;
      let next: 'visible' | 'none';
      if (!visible) next = 'none';
      else if (id === HILLSHADE_LAYER_ID) next = profileRef.current.hillshade ? 'visible' : 'none';
      else next = baseVisibilityRef.current.get(id) === 'none' ? 'none' : 'visible';
      const current = (map.getLayoutProperty(id, 'visibility') as string | undefined) ?? 'visible';
      if (current !== next) map.setLayoutProperty(id, 'visibility', next);
    }
  }, []);

  const getSatelliteLayerId = useCallback(() => {
    const map = mapRef.current;
    const native = window.devicePixelRatio || 1;
    const idleRatio = Math.min(native, profileRef.current.maxPixelRatio);
    return idleRatio > 1.2 && map?.getLayer(SATELLITE_HD_LAYER_ID) ? SATELLITE_HD_LAYER_ID : SATELLITE_LAYER_ID;
  }, []);

  const fadeSatellite = useCallback(
    (layerId: string, from: number, to: number, duration: number, onDone?: () => void) => {
      const map = mapRef.current;
      if (!map) return;
      const state = satAnimRef.current;
      cancelAnimationFrame(state.raf);
      window.clearTimeout(state.timer);
      const start = performance.now();
      const step = (now: number) => {
        if (!map.getLayer(layerId)) return;
        const t = Math.min(1, (now - start) / duration);
        const eased = t * t * (3 - 2 * t);
        map.setPaintProperty(layerId, 'raster-opacity', from + (to - from) * eased);
        if (t < 1) state.raf = requestAnimationFrame(step);
        else onDone?.();
      };
      state.raf = requestAnimationFrame(step);
    },
    [],
  );

  /* ------------------------------------------------------------------ */
  /* Create the map once                                                */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: MapLibreMap;
    const startProfile = profileRef.current;
    try {
      const small = container.clientWidth < 700;
      map = new MaplibreMap({
        container,
        style: buildMapStyle(themeRef.current),
        center: small ? [-107, 55.5] : [-110, 56.5],
        zoom: small ? 3.4 : 4.2,
        pitch: startProfile.terrain ? (small ? 46 : 58) : 0,
        bearing: startProfile.terrain ? (small ? -12 : -17) : 0,
        minZoom: small ? 0.5 : 1.5,
        maxZoom: 16.2,
        maxPitch: 78,
        fadeDuration: startProfile.fadeDuration,
        // Lite cancels pending tiles to save work. Other presets keep the
        // previous zoom level visible so detail arrives gradually.
        cancelPendingTileRequestsWhileZooming: startProfile.id === 'lite',
        attributionControl: false,
        renderWorldCopies: false,
        canvasContextAttributes: { antialias: false, powerPreference: 'high-performance' },
      });
    } catch (err) {
      console.error('Map failed to start', err);
      setMapError(true);
      return;
    }
    mapRef.current = map;
    applyPixelRatio();
    map.on('movestart', clearHover);

    // The compass needle follows the bearing without a React render per frame.
    const syncNeedle = () => {
      const needle = needleRef.current;
      if (needle) needle.style.transform = `rotate(${-map.getBearing()}deg)`;
    };
    syncNeedle();

    const hideHint = () => setHintVisible(false);

    map.on('load', () => {
      if (profileRef.current.terrain && is3DRef.current) {
        try {
          map.setTerrain({ source: 'terrain', exaggeration: DEFAULT_EXAGGERATION });
        } catch (err) {
          console.warn('Terrain is not available', err);
        }
      }

      const summitsSource = map.getSource('summits') as GeoJSONSource | undefined;
      summitsSource?.setData(EMPTY_FC);
      lastPeaksRef.current = EMPTY_PEAKS;
      const selectedSource = map.getSource('selected-summit') as GeoJSONSource | undefined;
      selectedSource?.setData(
        selectedRouteRef.current || selectedTrailIdRef.current
          ? EMPTY_FC
          : selectedRef.current
            ? toCollection([selectedRef.current])
            : EMPTY_FC,
      );

      // Remember the layers under the satellite image so they can be hidden
      // while imagery is on. They are fully covered then, so hiding them saves
      // GPU work without changing the picture.
      const styleLayers = map.getStyle().layers ?? [];
      const satIndex = styleLayers.findIndex((layer) => layer.id === SATELLITE_LAYER_ID);
      const baseIds = (satIndex >= 0 ? styleLayers.slice(0, satIndex) : [])
        .map((layer) => layer.id)
        .filter((id) => id !== 'background');
      baseLayerIdsRef.current = baseIds;
      baseVisibilityRef.current = new Map(
        baseIds.map((id) => [id, (map.getLayoutProperty(id, 'visibility') as string | undefined) ?? 'visible']),
      );

      setLoaded(true);

      // Click or tap near a dot -> pick the closest summit within a forgiving
      // pixel radius. If no dot is near, pick a nearby trail line.
      map.on('click', (event: MapMouseEvent) => {
        const radius = isCoarsePointer() ? 24 : 14;
        if (selectedStationRef.current) {
          const stationTrailId = pickStationTrailNear(
            map,
            STATION_RUN_LAYER_IDS,
            event.point.x,
            event.point.y,
            isCoarsePointer() ? 24 : 14,
          );
          onSelectStationTrailRef.current(stationTrailId);
          return;
        }
        const peak = pickPeakNear(map, peakByIdRef.current, event.point.x, event.point.y, radius);
        if (peak) {
          onSelectRef.current(peak);
          return;
        }
        const trailId = trailDataRef.current?.trails.length
          ? pickTrailNear(map, event.point.x, event.point.y, isCoarsePointer() ? 18 : 10)
          : null;
        if (trailId) {
          onSelectTrailRef.current(trailId);
          return;
        }
        const routeId = routesOnRef.current
          ? pickRouteNear(map, event.point.x, event.point.y, isCoarsePointer() ? 18 : 10)
          : null;
        const route = routeId ? routeByIdRef.current.get(routeId) : null;
        if (route) {
          onSelectIndexedRouteRef.current(route);
          return;
        }
        if (selectedRef.current || selectedRouteRef.current) onSelectRef.current(null);
      });

      // Hover lookup runs at most once per frame. It stops during drags and
      // camera motion, and only touches the DOM when the summit changes.
      let hoverFrame = 0;
      let hoverPoint: [number, number] | null = null;
      const cancelHoverFrame = () => {
        if (hoverFrame) {
          cancelAnimationFrame(hoverFrame);
          hoverFrame = 0;
        }
        hoverPoint = null;
      };
      const runHover = () => {
        hoverFrame = 0;
        const point = hoverPoint;
        hoverPoint = null;
        if (!point || map.isMoving() || mapRef.current !== map) return;
        if (selectedStationRef.current) {
          const stationTrailId = pickStationTrailNear(
            map,
            STATION_RUN_LAYER_IDS,
            point[0],
            point[1],
            isCoarsePointer() ? 18 : 10,
            false,
          );
          const trail = stationTrailId ? stationTrailByIdRef.current.get(stationTrailId) : null;
          if (trail) {
            map.getCanvas().style.cursor = 'pointer';
            const cw = map.getContainer().clientWidth;
            const x = Math.min(Math.max(point[0] + 16, 12), Math.max(12, cw - 248));
            const y = Math.max(point[1] - 10, 92);
            hoverPosRef.current = { x, y };
            const tip = tooltipRef.current;
            if (tip) {
              tip.style.left = `${x}px`;
              tip.style.top = `${y}px`;
              const hoverKey = `station:${trail.id}`;
              if (hoverIdRef.current !== hoverKey) {
                hoverIdRef.current = hoverKey;
                if (tooltipDotRef.current) {
                  tooltipDotRef.current.style.background = SKI_STATUS_COLORS[trail.status];
                }
                if (tooltipNameRef.current) {
                  tooltipNameRef.current.textContent = trail.name || tRef.current('station.unnamedRun');
                }
                if (tooltipMetaRef.current) {
                  tooltipMetaRef.current.textContent = [
                    tRef.current(`ski.diff.${trail.difficulty}`),
                    tRef.current(`ski.status.${trail.status}`),
                  ].join(' · ');
                }
                tip.classList.remove('is-visible');
                void tip.offsetWidth;
              }
              tip.classList.add('is-visible');
            }
            return;
          }
          map.getCanvas().style.cursor = '';
          if (hoverIdRef.current !== null) {
            hoverIdRef.current = null;
            tooltipRef.current?.classList.remove('is-visible');
          }
          return;
        }
        const peak = pickPeakNear(map, peakByIdRef.current, point[0], point[1], 14);
        if (!peak) {
          const hasTrails = !!trailDataRef.current?.trails.length;
          const trailId = hasTrails ? pickTrailNear(map, point[0], point[1], isCoarsePointer() ? 14 : 8, false) : null;
          if (trailId) {
            map.getCanvas().style.cursor = 'pointer';
            if (hoverIdRef.current !== null) {
              hoverIdRef.current = null;
              tooltipRef.current?.classList.remove('is-visible');
            }
            return;
          }
          const routeId = routesOnRef.current
            ? pickRouteNear(map, point[0], point[1], isCoarsePointer() ? 14 : 8)
            : null;
          const route = routeId ? routeByIdRef.current.get(routeId) : null;
          if (!route) {
            map.getCanvas().style.cursor = '';
            if (hoverIdRef.current !== null) {
              hoverIdRef.current = null;
              tooltipRef.current?.classList.remove('is-visible');
            }
            return;
          }
          map.getCanvas().style.cursor = 'pointer';
          const cw = map.getContainer().clientWidth;
          const x = Math.min(Math.max(point[0] + 16, 12), Math.max(12, cw - 248));
          const y = Math.max(point[1] - 10, 92);
          hoverPosRef.current = { x, y };
          const tip = tooltipRef.current;
          if (tip) {
            tip.style.left = `${x}px`;
            tip.style.top = `${y}px`;
            const hoverKey = `route:${route.id}`;
            if (hoverIdRef.current !== hoverKey) {
              hoverIdRef.current = hoverKey;
              if (tooltipDotRef.current) {
                tooltipDotRef.current.style.background = ROUTE_COLORS[route.activity] ?? '#6b7280';
              }
              if (tooltipNameRef.current) tooltipNameRef.current.textContent = route.name;
              if (tooltipMetaRef.current) {
                const parts = [
                  tRef.current(`routes.option.${route.activity}`),
                  route.grade,
                  route.region,
                ].filter(Boolean);
                tooltipMetaRef.current.textContent = parts.join(' · ');
              }
              tip.classList.remove('is-visible');
              void tip.offsetWidth;
            }
            tip.classList.add('is-visible');
          }
          return;
        }
        map.getCanvas().style.cursor = 'pointer';
        const cw = map.getContainer().clientWidth;
        const x = Math.min(Math.max(point[0] + 16, 12), Math.max(12, cw - 248));
        const y = Math.max(point[1] - 10, 92);
        hoverPosRef.current = { x, y };
        const tip = tooltipRef.current;
        if (tip) {
          tip.style.left = `${x}px`;
          tip.style.top = `${y}px`;
          if (hoverIdRef.current !== peak.id) {
            hoverIdRef.current = peak.id;
            if (tooltipDotRef.current) tooltipDotRef.current.style.background = elevationColor(peak.ele, themeRef.current);
            if (tooltipNameRef.current) tooltipNameRef.current.textContent = peak.name;
            if (tooltipMetaRef.current) {
              const place = [peak.region, peak.country].filter(Boolean).join(', ');
              tooltipMetaRef.current.textContent = `${peak.ele.toLocaleString(langRef.current === 'fr' ? 'fr-CA' : 'en-US')} m${place ? ` · ${place}` : ''}`;
            }
            tip.classList.remove('is-visible');
            void tip.offsetWidth;
          }
          tip.classList.add('is-visible');
        }
      };
      map.on('mousemove', (event: MapMouseEvent) => {
        const buttons = (event.originalEvent as MouseEvent | undefined)?.buttons;
        if (buttons || map.isMoving()) {
          hoverPoint = null;
          return;
        }
        hoverPoint = [event.point.x, event.point.y];
        if (!hoverFrame) hoverFrame = requestAnimationFrame(runHover);
      });

      map.on('mouseout', () => {
        cancelHoverFrame();
        clearHover();
      });

      map.on('dragstart', () => {
        hideHint();
        cancelHoverFrame();
        clearHover();
        if (orbitRef.current) onOrbitChangeRef.current(false);
      });
      map.on('zoomstart', () => {
        cancelHoverFrame();
        clearHover();
      });
    });

    map.on('rotate', syncNeedle);
    map.on('error', (event) => {
      // Tile hiccups are non-fatal; log them for debugging only.
      console.warn('[map]', event.error?.message ?? event);
    });

    const hintTimer = window.setTimeout(() => setHintVisible(false), 11000);

    return () => {
      window.clearTimeout(hintTimer);
      cancelAnimationFrame(satAnimRef.current.raf);
      window.clearTimeout(satAnimRef.current.timer);
      satAnimRef.current.token++;
      map.off('movestart', clearHover);
      map.remove();
      mapRef.current = null;
    };
  }, [applyPixelRatio, clearHover]);

  /* ------------------------------------------------------------------ */
  /* Sync data and selection into the map sources                       */
  /* ------------------------------------------------------------------ */
  /* Keep only the summits that can appear in the current view and zoom tier.
     This is the main defence against a large atlas slowing the map down: the
     GeoJSON source holds a few thousand points at most instead of every peak. */
  const visiblePeaks = useMemo(
    () => selectVisiblePeaks(peaks, mapSelected, focusLocal, viewport, isFiltered),
    [peaks, mapSelected, focusLocal, viewport, isFiltered],
  );

  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    let raf = 0;
    const sync = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setViewport(viewportFromMap(map));
      });
    };
    sync();
    map.on('moveend', sync);
    map.on('resize', sync);
    return () => {
      cancelAnimationFrame(raf);
      map.off('moveend', sync);
      map.off('resize', sync);
    };
  }, [loaded]);

  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const syncFocus = () => {
      const next = !!mapSelectedRef.current && map.getZoom() >= FOCUS_MIN_ZOOM;
      if (next === focusLocalRef.current) return;
      focusLocalRef.current = next;
      setFocusLocal(next);
    };
    syncFocus();
    map.on('zoom', syncFocus);
    return () => {
      map.off('zoom', syncFocus);
    };
  }, [mapSelected, loaded]);

  useEffect(() => {
    if (!loaded || !viewport) return;
    const source = mapRef.current?.getSource('summits') as GeoJSONSource | undefined;
    if (!source) return;
    if (lastPeaksRef.current === visiblePeaks) return;
    // Coalesce quick filter and pan changes into one update. The first paint
    // after load goes in straight away so the map does not look empty.
    if (!lastPeaksRef.current?.length) {
      lastPeaksRef.current = visiblePeaks;
      source.setData(collectionFor(visiblePeaks));
      return;
    }
    const timer = window.setTimeout(() => {
      lastPeaksRef.current = visiblePeaks;
      source.setData(collectionFor(visiblePeaks));
    }, 140);
    return () => window.clearTimeout(timer);
  }, [visiblePeaks, loaded, viewport]);

  useEffect(() => {
    if (!loaded) return;
    const source = mapRef.current?.getSource('selected-summit') as GeoJSONSource | undefined;
    source?.setData(mapSelected ? toCollection([mapSelected]) : EMPTY_FC);
  }, [mapSelected, loaded]);

  /* Draw the active route type as coloured points, independent of selection. */
  useEffect(() => {
    if (!loaded) return;
    const source = mapRef.current?.getSource('all-routes') as GeoJSONSource | undefined;
    source?.setData(routeCollectionFor(mapRoutes) as any);
  }, [mapRoutes, loaded]);

  /* Draw the selected station's mapped runs, coloured by trail status. */
  useEffect(() => {
    if (!loaded) return;
    const source = mapRef.current?.getSource('station-runs') as GeoJSONSource | undefined;
    source?.setData(stationCollection as any);
  }, [stationCollection, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const source = mapRef.current?.getSource('station-run-focus') as GeoJSONSource | undefined;
    source?.setData(stationFocusCollection as any);
  }, [stationFocusCollection, loaded]);

  /* When a search or filter narrows the atlas, show every remaining summit at
     any zoom level. The unfiltered map keeps its clean zoom tiers. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    for (const id of DOT_LAYERS) {
      if (!map.getLayer(id)) continue;
      const minzoom = isFiltered ? 0 : (DOT_TIER_MINZOOM[id] ?? 0);
      map.setLayerZoomRange(id, minzoom, 24);
    }
  }, [isFiltered, loaded]);

  /* Keep the regular labels from doubling the bold label of the selected summit. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const tiers: SummitLabelTier[] = ['elite', 'major', 'minor', 'low'];
    for (const tier of tiers) {
      const layerId = `summit-labels-${tier}`;
      if (map.getLayer(layerId)) {
        map.setFilter(layerId, summitLabelFilter(tier, mapSelected) as any);
      }
    }
  }, [mapSelected, loaded]);

  /* Apply the render quality when the map is ready or the choice changes. */
  const prevProfileRef = useRef(activeProfile);
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const p = profile;

    // Canvas resolution.
    applyPixelRatio();

    // Relief shading. It stays hidden under satellite imagery.
    if (map.getLayer(HILLSHADE_LAYER_ID)) {
      map.setLayoutProperty(HILLSHADE_LAYER_ID, 'visibility', p.hillshade && !satelliteRef.current ? 'visible' : 'none');
    }

    // Sky and horizon haze.
    try {
      map.setSky((p.sky ? skyStyleFor(themeRef.current) : { ...SKY_OFF }) as any);
    } catch (err) {
      console.warn('Sky could not change', err);
    }

    // Extra labels for the lowest tier.
    if (map.getLayer(LOW_LABEL_LAYER_ID)) {
      map.setLayerZoomRange(LOW_LABEL_LAYER_ID, p.lowLabelMinzoom, 24);
    }

    const prev = prevProfileRef.current;
    prevProfileRef.current = activeProfile;
    if (!p.terrain) {
      // Lite: flat map, no terrain.
      if (orbitRef.current) onOrbitChangeRef.current(false);
      if (is3DRef.current) {
        is3DRef.current = false;
        setIs3D(false);
      }
      map.setTerrain(null);
      if (prev !== activeProfile) map.easeTo({ pitch: 0, bearing: 0, duration: 450, essential: true });
    } else if (prev !== activeProfile && !RENDER_PROFILES[prev].terrain) {
      // Coming back from Lite: bring the 3D view back.
      is3DRef.current = true;
      setIs3D(true);
      map.setTerrain({ source: 'terrain', exaggeration: DEFAULT_EXAGGERATION });
      map.easeTo({
        pitch: 52,
        bearing: Math.abs(map.getBearing()) < 0.5 ? -14 : map.getBearing(),
        duration: 600,
        essential: true,
      });
    }
  }, [activeProfile, profile, loaded, applyPixelRatio]);

  /* Recolour the map when the user switches between light and dark. Defer
     the map work one frame so the page theme changes without a pause. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const raf = requestAnimationFrame(() => {
      applyMapTheme(map, theme);
      try {
        map.setSky((profileRef.current.sky ? skyStyleFor(theme) : { ...SKY_OFF }) as any);
      } catch (err) {
        console.warn('Sky could not change', err);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [theme, loaded]);

  /* Switch the base map between the paper atlas and aerial imagery. Keep the
     paper map visible until the imagery is ready, then cross-fade. Once the
     imagery covers the view, hide the covered vector layers to save GPU work. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map || !map.getLayer(SATELLITE_LAYER_ID)) return;
    const state = satAnimRef.current;
    cancelAnimationFrame(state.raf);
    window.clearTimeout(state.timer);
    const token = ++state.token;
    let idleHandler: (() => void) | null = null;
    const baseId = SATELLITE_LAYER_ID;
    const hdId = SATELLITE_HD_LAYER_ID;
    const hdVisible = !!map.getLayer(hdId) && map.getLayoutProperty(hdId, 'visibility') === 'visible';
    const baseVisible = !!map.getLayer(baseId) && map.getLayoutProperty(baseId, 'visibility') === 'visible';

    if (!satellite) {
      setBaseLayersVisible(true);
      if (!baseVisible && !hdVisible) return;
      const activeId = hdVisible ? hdId : baseId;
      const raw = map.getPaintProperty(activeId, 'raster-opacity');
      const from = typeof raw === 'number' ? raw : 1;
      fadeSatellite(activeId, from, 0, 140, () => {
        if (token !== state.token) return;
        if (map.getLayer(baseId)) map.setLayoutProperty(baseId, 'visibility', 'none');
        if (map.getLayer(hdId)) map.setLayoutProperty(hdId, 'visibility', 'none');
        if (map.getLayer(activeId)) map.setPaintProperty(activeId, 'raster-opacity', 1);
      });
      return () => {
        if (idleHandler) map.off('idle', idleHandler);
        cancelAnimationFrame(state.raf);
        window.clearTimeout(state.timer);
        state.token++;
      };
    }

    const activeId = getSatelliteLayerId();
    const otherId = activeId === baseId ? hdId : baseId;
    setBaseLayersVisible(true);
    // Relief shading is covered by the imagery, so hide it during the fade.
    if (map.getLayer(HILLSHADE_LAYER_ID)) map.setLayoutProperty(HILLSHADE_LAYER_ID, 'visibility', 'none');
    if (map.getLayer(otherId)) map.setLayoutProperty(otherId, 'visibility', 'none');
    map.setLayoutProperty(activeId, 'visibility', 'visible');
    map.setPaintProperty(activeId, 'raster-opacity', 0);

    let revealed = false;
    const reveal = () => {
      if (revealed || token !== state.token) return;
      revealed = true;
      if (idleHandler) {
        map.off('idle', idleHandler);
        idleHandler = null;
      }
      window.clearTimeout(state.timer);
      state.timer = 0;
      fadeSatellite(activeId, 0, 1, 180, () => {
        if (token !== state.token) return;
        setBaseLayersVisible(false);
      });
    };
    idleHandler = reveal;
    map.on('idle', reveal);
    state.timer = window.setTimeout(reveal, 650);

    return () => {
      if (idleHandler) map.off('idle', idleHandler);
      cancelAnimationFrame(state.raf);
      window.clearTimeout(state.timer);
      state.token++;
    };
  }, [satellite, activeProfile, loaded, fadeSatellite, getSatelliteLayerId, setBaseLayersVisible]);

  /* Close the render quality menu on an outside click or Escape. */
  useEffect(() => {
    if (!qualityOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (qualityPopRef.current?.contains(target) || qualityBtnRef.current?.contains(target))) return;
      setQualityOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQualityOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [qualityOpen]);

  /* ------------------------------------------------------------------ */
  /* Camera requests                                                     */
  /* ------------------------------------------------------------------ */
  const flyToPeak = useCallback((peak: Summit, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    const small = isSmallScreen();
    // The detail card sits on the left, so reserve left padding to keep the summit visible.
    const leftPad = !small && detailOpenRef.current ? 396 : 26;
    const bottomPad = small ? (detailOpenRef.current ? mobileDetailBottomPad() : 26) : 26;
    map.stop();
    map.easeTo({
      center: [peak.lon, peak.lat],
      zoom: zoom ?? (small ? 11.0 : 12.0),
      pitch: is3DRef.current ? 62 : 0,
      bearing: is3DRef.current ? -16 : 0,
      padding: { top: 26, bottom: bottomPad, left: leftPad, right: 26 },
      duration: 650,
      essential: true,
    });
  }, []);

  /* Show coloured trails for the selected summit and load its nearby list. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('selected-trails') as GeoJSONSource | undefined;
    const focusSource = map.getSource('focus-trail') as GeoJSONSource | undefined;
    if (!selected) {
      source?.setData(EMPTY_TRAILS as any);
      focusSource?.setData(EMPTY_TRAILS as any);
      trailDataRef.current = null;
      onTrailsChangeRef.current([], 'idle');
      return;
    }
    if (!trailsOn) {
      focusSource?.setData(EMPTY_TRAILS as any);
      return;
    }

    let cancelled = false;
    source?.setData(EMPTY_TRAILS as any);
    focusSource?.setData(EMPTY_TRAILS as any);
    trailDataRef.current = null;
    onTrailsChangeRef.current([], 'loading');
    const applyLookup = (result: TrailLookup) => {
      if (cancelled) return;
      trailDataRef.current = result;
      const current = mapRef.current?.getSource('selected-trails') as GeoJSONSource | undefined;
      current?.setData(
        trailCollection(
          result,
          summitTrailsOnlyRef.current,
          mapRouteActivityRef.current,
          mapRouteGradeRef.current,
        ) as any,
      );
      setTrailDataVersion((version) => version + 1);
      onTrailsChangeRef.current(result.trails, 'ready');
    };
    fetchNearbyTrails(selected, applyLookup)
      .then(applyLookup)
      .catch((err) => {
        if (cancelled) return;
        console.warn('Trails could not load', err);
        onTrailsChangeRef.current([], 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [selected, trailsOn, loaded]);

  /* Route focus draws the selected indexed route. When a ski route has a
     ski area, bowl or mapped lines, nearby trails and summit markers hide. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const stationActive = !!selectedStation;
    const showNearbyTrails = !!selected && trailsOn && !skiTerrainFocus && !stationActive;
    for (const id of [...SELECTED_TRAIL_LAYER_IDS, ...FOCUS_TRAIL_LAYER_IDS]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showNearbyTrails ? 'visible' : 'none');
    }
    for (const id of FOCUS_ROUTE_LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', selectedRoute ? 'visible' : 'none');
    }
    const showAllRoutes = routesOn && !skiTerrainFocus && !stationActive;
    for (const id of ALL_ROUTE_LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showAllRoutes ? 'visible' : 'none');
    }
    for (const id of PEAK_MARKER_LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', skiTerrainFocus || stationActive ? 'none' : 'visible');
    }
    for (const id of STATION_RUN_LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', stationActive ? 'visible' : 'none');
    }
    const focusTrail = stationActive && !!selectedStationTrailId;
    for (const id of STATION_FOCUS_LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', focusTrail ? 'visible' : 'none');
    }
  }, [selected, selectedRoute, trailsOn, routesOn, skiTerrainFocus, loaded, selectedStation, selectedStationTrailId]);

  /* Show or hide non-summit trails on the map when the filter changes. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const lookup = trailDataRef.current;
    if (!lookup) return;
    const source = map.getSource('selected-trails') as GeoJSONSource | undefined;
    source?.setData(trailCollection(lookup, summitTrailsOnly, routeActivity, routeGrade) as any);
  }, [summitTrailsOnly, routeActivity, routeGrade, loaded, trailDataVersion]);

  /* Highlight the selected trail and fit it in the visible part of the map. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const focus = map.getSource('focus-trail') as GeoJSONSource | undefined;
    const hasFocus = !!selectedTrailId && trailsOn;
    if (map.getLayer('selected-trails-casing')) {
      map.setPaintProperty('selected-trails-casing', 'line-opacity', hasFocus ? 0.42 : 0.94);
    }
    if (map.getLayer('selected-trails-line')) {
      map.setPaintProperty('selected-trails-line', 'line-opacity', hasFocus ? 0.34 : 0.96);
    }
    if (!hasFocus) {
      trailFocusRef.current = null;
      focus?.setData(EMPTY_TRAILS as any);
      return;
    }
    const focusData = buildTrailFocus(trailDataRef.current, selectedTrailId);
    if (!focusData) {
      focus?.setData(EMPTY_TRAILS as any);
      return;
    }
    const { focusFeatures, selectedTrail, point, w, s, e, n } = focusData;
    focus?.setData({ type: 'FeatureCollection', features: focusFeatures } as any);

    const small = isSmallScreen();
    const padding = small
      ? { top: 40, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 24, right: 24 }
      : { top: 60, bottom: 60, left: 410, right: 48 };
    const pitch = is3DRef.current ? 48 : 0;
    const bearing = is3DRef.current ? -12 : 0;
    if (!trailFocusRef.current || trailFocusRef.current.id !== selectedTrailId) {
      trailFocusRef.current = { id: selectedTrailId, floorZoom: map.getZoom() };
    }
    const floorZoom = trailFocusRef.current.floorZoom;
    const focusPoint: [number, number] | null =
      selectedTrail?.point ?? selectedTrail?.nearest ?? point ?? (w < e && s < n ? [(w + e) / 2, (s + n) / 2] : null);
    // Let the trail card paint first, then focus the map without zooming out.
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.stop();
      if (w < e && s < n) {
        const camera = map.cameraForBounds(
          [
            [w, s],
            [e, n],
          ],
          { padding, absolutePadding: true, maxZoom: 13.8, bearing, pitch },
        );
        const fitZoom = camera?.zoom ?? floorZoom;
        if (fitZoom > floorZoom + 0.05) {
          map.fitBounds(
            [
              [w, s],
              [e, n],
            ],
            { padding, maxZoom: 13.8, pitch, bearing, duration: 600, essential: true },
          );
        } else if (focusPoint) {
          map.easeTo({
            center: focusPoint,
            zoom: floorZoom,
            padding,
            pitch,
            bearing,
            duration: 600,
            essential: true,
          });
        }
      } else if (focusPoint) {
        map.easeTo({
          center: focusPoint,
          zoom: Math.max(floorZoom, 13.5),
          padding,
          pitch,
          bearing,
          duration: 600,
          essential: true,
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedTrailId, trailsOn, loaded, trailDataVersion, detailOpen]);

  /* Fit the whole station on the map and highlight a selected run. */
  useEffect(() => {
    if (!loaded || !selectedStation) return;
    const map = mapRef.current;
    if (!map) return;
    clearHover();
    const [w0, s0, e0, n0] = selectedStation.bbox;
    if (!(w0 < e0 && s0 < n0)) return;
    const small = isSmallScreen();
    const padding = small
      ? { top: 40, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 24, right: 24 }
      : { top: 60, bottom: 60, left: detailOpenRef.current ? 410 : 48, right: 48 };
    const pitch = is3DRef.current ? 48 : 0;
    const bearing = is3DRef.current ? -12 : 0;
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.stop();
      map.fitBounds(
        [
          [w0, s0],
          [e0, n0],
        ],
        { padding, maxZoom: 14.2, pitch, bearing, duration: 650, essential: true },
      );
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedStation, loaded, detailOpen, clearHover]);

  useEffect(() => {
    if (!loaded || !selectedStation) return;
    const map = mapRef.current;
    if (!map) return;
    if (!selectedStationTrailId) {
      stationFocusRef.current = null;
      return;
    }
    const trail = stationTrailByIdRef.current.get(selectedStationTrailId);
    if (!trail || trail.lines.length === 0) {
      stationFocusRef.current = null;
      return;
    }
    let w = 180;
    let s = 90;
    let e = -180;
    let n = -90;
    for (const line of trail.lines) {
      for (const [lon, lat] of line) {
        if (lon < w) w = lon;
        if (lon > e) e = lon;
        if (lat < s) s = lat;
        if (lat > n) n = lat;
      }
    }
    if (!(w < e && s < n)) return;
    const small = isSmallScreen();
    const padding = small
      ? { top: 40, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 24, right: 24 }
      : { top: 60, bottom: 60, left: detailOpenRef.current ? 410 : 48, right: 48 };
    const pitch = is3DRef.current ? 48 : 0;
    const bearing = is3DRef.current ? -12 : 0;
    const bounds: [[number, number], [number, number]] = [
      [w, s],
      [e, n],
    ];
    if (!stationFocusRef.current || stationFocusRef.current.id !== selectedStationTrailId) {
      stationFocusRef.current = { id: selectedStationTrailId, floorZoom: map.getZoom() };
    }
    const floorZoom = stationFocusRef.current.floorZoom;
    const center: [number, number] = [(w + e) / 2, (s + n) / 2];
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.stop();
      const camera = map.cameraForBounds(bounds, { padding, absolutePadding: true, maxZoom: 15.2, bearing, pitch });
      const fitZoom = camera?.zoom ?? floorZoom;
      if (fitZoom > floorZoom + 0.05) {
        map.fitBounds(bounds, { padding, maxZoom: 15.2, pitch, bearing, duration: 550, essential: true });
      } else {
        map.easeTo({ center, zoom: floorZoom, padding, pitch, bearing, duration: 550, essential: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedStationTrailId, selectedStation, loaded, detailOpen]);

  /* Show the indexed route from the Routes browser. The point marker is set at
     once so the route never disappears while its OSM line, ski bowl and
     descent runs load. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('focus-route') as GeoJSONSource | undefined;
    const collection = buildFocusRouteCollection(selectedRoute, routeDetail);
    source?.setData(collection as any);
    if (!selectedRoute) {
      routeFocusRef.current = null;
      return;
    }

    let w = 180;
    let s = 90;
    let e = -180;
    let n = -90;
    let points = 0;
    const extend = (lon: number, lat: number) => {
      if (lon < w) w = lon;
      if (lon > e) e = lon;
      if (lat < s) s = lat;
      if (lat > n) n = lat;
      points++;
    };
    for (const feature of collection.features) {
      const geo = feature.geometry;
      if (geo.type === 'Point') {
        extend(geo.coordinates[0], geo.coordinates[1]);
      } else if (geo.type === 'LineString') {
        for (const [lon, lat] of geo.coordinates) extend(lon, lat);
      } else if (geo.type === 'MultiLineString') {
        for (const line of geo.coordinates) for (const [lon, lat] of line) extend(lon, lat);
      } else if (geo.type === 'Polygon') {
        for (const ring of geo.coordinates) for (const [lon, lat] of ring) extend(lon, lat);
      }
    }
    const hasLine = points > 1;
    const small = isSmallScreen();
    const padding = small
      ? { top: 40, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 24, right: 24 }
      : { top: 60, bottom: 60, left: 410, right: 48 };
    const pitch = is3DRef.current ? 48 : 0;
    const bearing = is3DRef.current ? -12 : 0;
    if (!routeFocusRef.current || routeFocusRef.current.id !== selectedRoute.id) {
      routeFocusRef.current = { id: selectedRoute.id, floorZoom: map.getZoom() };
    }
    const floorZoom = routeFocusRef.current.floorZoom;
    const routePoint: [number, number] = [selectedRoute.lon, selectedRoute.lat];
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.stop();
      if (hasLine && w < e && s < n) {
        const camera = map.cameraForBounds(
          [
            [w, s],
            [e, n],
          ],
          { padding, absolutePadding: true, maxZoom: 14.2, bearing, pitch },
        );
        const fitZoom = camera?.zoom ?? floorZoom;
        if (fitZoom > floorZoom + 0.05) {
          map.fitBounds(
            [
              [w, s],
              [e, n],
            ],
            { padding, maxZoom: 14.2, pitch, bearing, duration: 600, essential: true },
          );
        } else {
          map.easeTo({
            center: routePoint,
            zoom: floorZoom,
            padding,
            pitch,
            bearing,
            duration: 600,
            essential: true,
          });
        }
      } else {
        map.easeTo({
          center: routePoint,
          zoom: Math.max(floorZoom, 13.2),
          padding,
          pitch,
          bearing,
          duration: 600,
          essential: true,
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedRoute, routeDetail, loaded, detailOpen]);

  /* Walk the selected trail from start to end in satellite view. The path is
     joined into one continuous line, then a marker and the walked part of the
     line are updated together once per animation frame. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('trail-walk') as GeoJSONSource | undefined;
    const active = !!walkTrailId && trailsOn && selectedTrailId === walkTrailId;
    if (!active) {
      source?.setData(EMPTY_TRAILS as any);
      return;
    }
    const lookup = trailDataRef.current;
    if (!lookup) return;
    const path = buildTrailPath(lookup, walkTrailId, selected ? { lat: selected.lat, lon: selected.lon } : undefined);
    if (!path) {
      onWalkFinishRef.current();
      return;
    }

    if (!satelliteRef.current) {
      setSatellite(true);
      setHintVisible(false);
      clearHover();
    }

    const setFocusOpacity = (walking: boolean) => {
      if (map.getLayer('focus-trail-glow')) {
        map.setPaintProperty('focus-trail-glow', 'line-opacity', walking ? 0.14 : 0.32);
      }
      if (map.getLayer('focus-trail-casing')) {
        map.setPaintProperty('focus-trail-casing', 'line-opacity', walking ? 0.34 : 0.98);
      }
      if (map.getLayer('focus-trail-line')) {
        map.setPaintProperty('focus-trail-line', 'line-opacity', walking ? 0.22 : 1);
      }
    };
    setFocusOpacity(true);

    const color =
      lookup.geojson.features.find((feature) => feature.properties?.trailId === walkTrailId)?.properties?.color ??
      '#ff5e1f';
    const { coordinates, cumulativeKm, lengthKm } = path;
    const lastIndex = coordinates.length - 1;

    const pointAt = (km: number): [number, number] => {
      if (km <= 0) return coordinates[0];
      if (km >= lengthKm) return coordinates[lastIndex];
      let lo = 0;
      let hi = lastIndex;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulativeKm[mid] <= km) lo = mid;
        else hi = mid;
      }
      const span = cumulativeKm[hi] - cumulativeKm[lo];
      const t = span > 0 ? (km - cumulativeKm[lo]) / span : 0;
      const [lon1, lat1] = coordinates[lo];
      const [lon2, lat2] = coordinates[hi];
      return [lon1 + (lon2 - lon1) * t, lat1 + (lat2 - lat1) * t];
    };

    // Follow the walker with the camera. The map turns so the trail ahead
    // points up, and the walker stays in the part of the map not covered by
    // the trail card.
    const small = isSmallScreen();
    const walkZoom = Math.max(small ? 13.2 : 13.7, Math.min(map.getZoom(), 14.6));
    const walkPadding = small
      ? { top: 26, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 26, right: 26 }
      : { top: 26, bottom: 26, left: detailOpenRef.current ? 396 : 26, right: 26 };
    const prevPadding = map.getPadding();
    const lookAheadKm = Math.min(0.12, Math.max(0.04, lengthKm * 0.04));
    let currentBearing = map.getBearing();
    let lastHeading: number | null = null;
    map.stop();

    const followCamera = (point: [number, number], km: number, dt: number, snap: boolean) => {
      const ahead = pointAt(Math.min(lengthKm, km + lookAheadKm));
      if (distanceKm(point[1], point[0], ahead[1], ahead[0]) > 0.004) {
        lastHeading = bearingDegrees(point[1], point[0], ahead[1], ahead[0]);
      }
      const target = lastHeading ?? currentBearing;
      if (snap) {
        currentBearing = target;
      } else {
        const delta = ((target - currentBearing + 540) % 360) - 180;
        const k = 1 - Math.exp(-Math.max(dt, 0.001) * 4.5);
        currentBearing = (((currentBearing + delta * k) % 360) + 360) % 360;
      }
      map.jumpTo({
        center: point,
        bearing: currentBearing,
        pitch: is3DRef.current ? 62 : 0,
        zoom: walkZoom,
        padding: walkPadding,
      });
    };

    const render = (km: number, dt = 0, snap = false) => {
      const point = pointAt(km);
      const line: Array<[number, number]> = [];
      let i = 0;
      while (i < lastIndex && cumulativeKm[i + 1] <= km) {
        line.push(coordinates[i]);
        i++;
      }
      if (i < lastIndex) {
        if (!line.length) line.push(coordinates[0]);
        line.push(point);
      } else {
        line.push(coordinates[lastIndex]);
      }
      if (line.length === 1) line.push(point);
      source?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { color },
            geometry: { type: 'LineString', coordinates: line },
          },
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: point },
          },
        ],
      } as any);
      followCamera(point, km, dt, snap);
    };

    const duration = Math.min(24000, Math.max(4800, lengthKm * 1300));
    let raf = 0;
    let startedAt = 0;
    let lastFrame = 0;
    let finishTimer = 0;
    let cancelled = false;
    const step = (now: number) => {
      if (cancelled) return;
      if (!startedAt) startedAt = now;
      const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0.016;
      lastFrame = now;
      const t = Math.min(1, (now - startedAt) / duration);
      render(lengthKm * t, dt);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        finishTimer = window.setTimeout(() => {
          if (!cancelled) onWalkFinishRef.current();
        }, 800);
      }
    };
    render(0, 0, true);
    raf = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      source?.setData(EMPTY_TRAILS as any);
      setFocusOpacity(false);
      if (mapRef.current === map) map.setPadding(prevPadding);
    };
  }, [walkTrailId, trailsOn, selectedTrailId, selected, loaded, trailDataVersion, clearHover]);

  /* Navigation mode shows the live GPS dot and follows it. It does not record
     distance or time. */
  useEffect(() => {
    if (!loaded) return;
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource('user-location') as GeoJSONSource | undefined;
    if (!navigationActive || !navigationPosition) {
      source?.setData(EMPTY_FC as any);
      return;
    }
    clearHover();
    setHintVisible(false);
    if (orbitRef.current) onOrbitChangeRef.current(false);
    const point: [number, number] = [navigationPosition.lon, navigationPosition.lat];
    source?.setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: point } }],
    } as any);
    const small = isSmallScreen();
    const padding = small
      ? { top: 40, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 26, right: 26 }
      : { top: 40, bottom: 26, left: detailOpenRef.current ? 396 : 26, right: 26 };
    map.stop();
    map.easeTo({
      center: point,
      zoom: Math.max(map.getZoom(), small ? 13.5 : 14),
      pitch: is3DRef.current ? 42 : 0,
      bearing: 0,
      padding,
      duration: 550,
      essential: true,
    });
  }, [navigationActive, navigationPosition, loaded, clearHover]);

  useEffect(() => {
    if (!loaded || !flyRequest) return;
    clearHover();
    // Let the card paint first, then move the map.
    const raf = requestAnimationFrame(() => flyToPeak(flyRequest.peak, flyRequest.zoom));
    return () => cancelAnimationFrame(raf);
  }, [flyRequest, loaded, flyToPeak, clearHover]);

  useEffect(() => {
    if (!loaded || !fitNonce) return;
    const map = mapRef.current;
    const pts = peaksRef.current;
    if (!map || !pts.length) return;
    clearHover();
    const small = isSmallScreen();
    const bounds = boundsOf(pts);
    // Country-scale result sets (for example the full atlas) would need a zoom
    // below the minimum at 42° pitch and clamp into the Arctic. Fit the Canada
    // frame instead so the whole atlas stays centred and legible.
    const continental = bounds[1][0] - bounds[0][0] > 75 || bounds[1][1] - bounds[0][1] > 38;
    const target = continental ? CANADA_BOUNDS : bounds;
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.fitBounds(target, {
        padding: small
          ? continental
            ? { top: 74, bottom: 96, left: 16, right: 16 }
            : { top: 76, bottom: 150, left: 28, right: 28 }
          : { top: 56, bottom: 62, left: detailOpenRef.current ? 408 : 48, right: 48 },
        pitch: is3DRef.current ? (continental ? 38 : 42) : 0,
        bearing: is3DRef.current ? (continental ? -10 : -8) : 0,
        maxZoom: 11.2,
        duration: 750,
        essential: true,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [fitNonce, loaded, clearHover]);

  useEffect(() => {
    if (!loaded || !overviewNonce) return;
    const map = mapRef.current;
    if (!map) return;
    clearHover();
    const small = isSmallScreen();
    const raf = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      map.fitBounds(CANADA_BOUNDS, {
        padding: small ? 18 : 36,
        pitch: is3DRef.current ? 46 : 0,
        bearing: is3DRef.current ? -12 : 0,
        duration: 800,
        essential: true,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [overviewNonce, loaded, clearHover]);

  /* ------------------------------------------------------------------ */
  /* 3D toggle                                                          */
  /* ------------------------------------------------------------------ */
  const set3D = useCallback(
    (on: boolean) => {
      const map = mapRef.current;
      if (!map || !loadedRef.current) return;
      if (on && !profileRef.current.terrain) return;
      is3DRef.current = on;
      setIs3D(on);
      setHintVisible(false);
      if (!on && orbitRef.current) onOrbitChangeRef.current(false);
      requestAnimationFrame(() => {
        if (mapRef.current !== map) return;
        if (on) {
          map.setTerrain({ source: 'terrain', exaggeration: DEFAULT_EXAGGERATION });
        } else {
          map.setTerrain(null);
        }
        map.easeTo({
          pitch: on ? 54 : 0,
          bearing: on ? (Math.abs(map.getBearing()) < 0.5 ? -14 : map.getBearing()) : 0,
          duration: 600,
          essential: true,
        });
      });
    },
    [],
  );

  /* ------------------------------------------------------------------ */
  /* Orbit around the selected summit                                   */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!loaded || !orbit || !selected) return;
    const map = mapRef.current;
    if (!map) return;

    if (!is3DRef.current && profileRef.current.terrain) {
      is3DRef.current = true;
      setIs3D(true);
      map.setTerrain({ source: 'terrain', exaggeration: DEFAULT_EXAGGERATION });
    }

    const small = isSmallScreen();
    const padding = small
      ? { top: 26, bottom: detailOpenRef.current ? mobileDetailBottomPad() : 26, left: 26, right: 26 }
      : { top: 26, bottom: 26, left: detailOpenRef.current ? 396 : 26, right: 26 };

    // MapLibre wraps bearings to [-180, 180], so a single easeTo to +360deg is a
    // no-op. Rotate the camera step by step instead for a slow, steady orbit.
    let raf = 0;
    let last = 0;
    let started = false;
    const spin = (now: number) => {
      if (!last) last = now;
      const dt = Math.min((now - last) / 1000, 0.08);
      last = now;
      map.setBearing(map.getBearing() - 6 * dt);
      raf = requestAnimationFrame(spin);
    };
    const startSpin = () => {
      if (started) return;
      started = true;
      map.off('moveend', startSpin);
      raf = requestAnimationFrame(spin);
    };
    const fallback = window.setTimeout(startSpin, 1000);
    map.on('moveend', startSpin);
    map.easeTo({
      center: [selected.lon, selected.lat],
      zoom: Math.max(map.getZoom(), small ? 10.0 : 10.7),
      pitch: is3DRef.current ? 64 : 0,
      padding,
      duration: 500,
      essential: true,
    });

    const stopOrbit = () => onOrbitChangeRef.current(false);
    map.on('mousedown', stopOrbit);
    map.on('touchstart', stopOrbit);
    map.on('wheel', stopOrbit);
    setHintVisible(false);

    return () => {
      window.clearTimeout(fallback);
      map.off('moveend', startSpin);
      cancelAnimationFrame(raf);
      map.off('mousedown', stopOrbit);
      map.off('touchstart', stopOrbit);
      map.off('wheel', stopOrbit);
      map.stop();
    };
  }, [orbit, selected, loaded]);

  /* Touch screens get double-arrow buttons for tilt. Two-finger gestures stay
     on, but they are hard to start on a phone. */
  const tiltHoldRef = useRef<{ delay: number; repeat: number } | null>(null);
  const stopTiltHold = useCallback(() => {
    if (!tiltHoldRef.current) return;
    window.clearTimeout(tiltHoldRef.current.delay);
    window.clearInterval(tiltHoldRef.current.repeat);
    tiltHoldRef.current = null;
  }, []);
  useEffect(() => stopTiltHold, [stopTiltHold]);

  const tiltBy = useCallback(
    (delta: number) => {
      const map = mapRef.current;
      if (!map) return;
      if (orbitRef.current) onOrbitChangeRef.current(false);
      setHintVisible(false);
      clearHover();
      map.easeTo({
        pitch: Math.max(0, Math.min(78, map.getPitch() + delta)),
        duration: 180,
        essential: true,
      });
    },
    [clearHover],
  );

  const startTiltHold = (delta: number) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; the tap still works without it.
    }
    stopTiltHold();
    tiltBy(delta);
    const delay = window.setTimeout(() => {
      const repeat = window.setInterval(() => tiltBy(delta), 160);
      if (tiltHoldRef.current) tiltHoldRef.current.repeat = repeat;
    }, 320);
    tiltHoldRef.current = { delay, repeat: 0 };
  };

  const resetNorth = () => {
    if (orbit) onOrbitChange(false);
    const map = mapRef.current;
    if (map) {
      requestAnimationFrame(() => {
        if (mapRef.current === map) map.easeTo({ bearing: 0, pitch: is3DRef.current ? 52 : 0, duration: 450, essential: true });
      });
    }
    setHintVisible(false);
  };
  const chooseRenderMode = (mode: RenderMode) => {
    setRenderMode(mode);
    saveRenderMode(mode);
    setQualityOpen(false);
    setHintVisible(false);
  };
  const qualityTitle =
    renderMode === 'auto'
      ? t('map.autoOn', { label: qualityLabel(autoProfile, lang).label })
      : qualityLabel(activeProfile, lang).label;
  const zoomBy = (delta: number) => {
    const map = mapRef.current;
    if (map) {
      requestAnimationFrame(() => {
        if (mapRef.current === map) map.zoomTo(map.getZoom() + delta, { duration: 220 });
      });
    }
    setHintVisible(false);
  };
  const showOverview = () => {
    setHintVisible(false);
    clearHover();
    onOverview();
  };
  const toggleSatellite = () => {
    setSatellite((on) => !on);
    setHintVisible(false);
    clearHover();
  };

  return (
    <section className={`map-panel${detailOpen ? ' has-detail' : ''}`} aria-label={t('map.aria')}>
      <div ref={containerRef} className="map-canvas" />

      {/* Loading veil */}
      <div className={`map-loader${loaded ? ' is-done' : ''}`} aria-live="polite">
        <div className="loader-card">
          <span className="loader-kicker">Many Peaks Canada</span>
          <span className="loader-title">{mapError ? t('map.error') : t('map.loading')}</span>
          {!mapError && (
            <span className="loader-bar">
              <i />
            </span>
          )}
        </div>
      </div>

      {!mapError && (
        <>
          {empty && (
            <div className="map-empty" role="status">
              <strong>{t('map.noMatch')}</strong>
              <span>{t('map.noMatchBody')}</span>
              <button type="button" onClick={onResetFilters}>
                {t('map.reset')}
              </button>
            </div>
          )}

          <button type="button" className="mobile-browse-btn" onClick={onBrowse}>
            <Menu size={16} />
            <span>{t('map.explore')}</span>
          </button>

          <MapTopActions
            routeActivity={routeActivity}
            onRouteActivityChange={onRouteActivityChange}
            routeGrade={routeGrade}
            onRouteGradeChange={onRouteGradeChange}
            routeGradeOptions={routeGradeOptions}
            routesOn={routesOn}
            satellite={satellite}
            onToggleSatellite={toggleSatellite}
            canRandom={canRandom}
            onRandom={() => {
              setHintVisible(false);
              onRandom();
            }}
          />

          {/* Hover tooltip: content and position update directly on the DOM node. */}
          <div ref={tooltipRef} className="map-tooltip" role="status" aria-hidden="true">
            <span ref={tooltipDotRef} className="tooltip-dot" />
            <span className="tooltip-copy">
              <strong ref={tooltipNameRef} />
              <span ref={tooltipMetaRef} />
            </span>
          </div>

          {hintVisible && !detailOpen && (
            <div className="map-hint" aria-hidden="true">
              {t('map.hint')}
            </div>
          )}

          <button
            type="button"
            className={`map-legend-toggle${legendOpen ? ' is-open' : ''}`}
            onClick={() => setLegendOpen((open) => !open)}
            aria-expanded={legendOpen}
            aria-controls="map-legend"
            title={t('map.legendAria')}
          >
            <Info size={15} aria-hidden="true" />
            <span>{t('map.legendToggle')}</span>
          </button>

          <MapLegend
            theme={theme}
            routesOn={routesOn}
            routeActivity={routeActivity}
            mobileOpen={legendOpen}
            stationActive={!!selectedStation}
          />

          <MapCredit satellite={satellite} />

          <div className="map-controls" role="group" aria-label={t('map.controls')}>
            <button type="button" onClick={showOverview} title={t('map.overview')} aria-label={t('map.overviewAria')}>
              <Maximize2 size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                setRoutesOn((on) => !on);
                setHintVisible(false);
                clearHover();
              }}
              className={routesOn ? 'is-active' : ''}
              title={routesOn ? t('map.routeToggleOn') : t('map.routeToggleOff')}
              aria-label={t('map.routeToggleAria')}
              aria-pressed={routesOn}
            >
              <RouteIcon size={16} />
            </button>
            <button
              type="button"
              onClick={() => set3D(!is3D)}
              className={is3D ? 'is-active' : ''}
              title={
                !profile.terrain
                  ? t('map.3dOff')
                  : is3D
                    ? t('map.flat')
                    : t('map.3d')
              }
              aria-label={
                !profile.terrain
                  ? t('map.3dOff')
                  : is3D
                    ? t('map.flat')
                    : t('map.3d')
              }
              aria-pressed={is3D}
              disabled={!profile.terrain}
            >
              <span className="toggle-3d">{is3D ? '3D' : '2D'}</span>
            </button>
            <button
              type="button"
              className={`map-layer-control${satellite ? ' is-active' : ''}`}
              onClick={toggleSatellite}
              aria-pressed={satellite}
              title={satellite ? t('map.toMap') : t('map.toSatellite')}
              aria-label={satellite ? t('map.toMap') : t('map.toSatellite')}
            >
              <Satellite size={16} />
            </button>
            <button
              type="button"
              onClick={resetNorth}
              title={t('map.resetNorth')}
              aria-label={t('map.resetNorth')}
              className="compass-btn"
            >
              <span className="compass-needle" ref={needleRef}>
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                  <path d="M10 2.2 14.1 14.6 10 12.2 5.9 14.6 10 2.2Z" fill="currentColor" />
                </svg>
              </span>
            </button>
            <button
              type="button"
              ref={qualityBtnRef}
              onClick={() => setQualityOpen((open) => !open)}
              className={qualityOpen ? 'is-active' : ''}
              title={t('map.qualityTitle', { title: qualityTitle })}
              aria-label={t('map.qualityTitle', { title: qualityTitle })}
              aria-expanded={qualityOpen}
              aria-haspopup="menu"
            >
              <Gauge size={16} />
            </button>
            <span className="controls-divider" />
            <button
              type="button"
              className="map-zoom-control"
              onClick={() => zoomBy(1)}
              title={t('map.zoomIn')}
              aria-label={t('map.zoomIn')}
            >
              <Plus size={17} />
            </button>
            <button
              type="button"
              className="map-zoom-control"
              onClick={() => zoomBy(-1)}
              title={t('map.zoomOut')}
              aria-label={t('map.zoomOut')}
            >
              <Minus size={17} />
            </button>
            {is3D && profile.terrain && (
              <>
                <button
                  type="button"
                  className="map-camera-control"
                  onPointerDown={startTiltHold(9)}
                  onPointerUp={stopTiltHold}
                  onPointerCancel={stopTiltHold}
                  onLostPointerCapture={stopTiltHold}
                  onContextMenu={(event) => event.preventDefault()}
                  title={t('map.tiltUp')}
                  aria-label={t('map.tiltUp')}
                >
                  <ChevronsUp size={16} />
                </button>
                <button
                  type="button"
                  className="map-camera-control"
                  onPointerDown={startTiltHold(-9)}
                  onPointerUp={stopTiltHold}
                  onPointerCancel={stopTiltHold}
                  onLostPointerCapture={stopTiltHold}
                  onContextMenu={(event) => event.preventDefault()}
                  title={t('map.tiltDown')}
                  aria-label={t('map.tiltDown')}
                >
                  <ChevronsDown size={16} />
                </button>
              </>
            )}
            {qualityOpen && (
              <div className="quality-pop" role="menu" aria-label={t('map.quality')} ref={qualityPopRef}>
                <span className="quality-title">{t('map.quality')}</span>
                {RENDER_MODE_OPTIONS.map((mode) => {
                  const option = mode === 'auto' ? RENDER_PROFILES[autoProfile] : RENDER_PROFILES[mode];
                  const q = qualityLabel(option.id, lang);
                  const active = renderMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`quality-option${active ? ' is-active' : ''}`}
                      onClick={() => chooseRenderMode(mode)}
                    >
                      <span className="quality-copy">
                        <strong>{mode === 'auto' ? t('map.autoOption', { label: q.label }) : q.label}</strong>
                        <span>{mode === 'auto' ? t('map.forDevice', { hint: q.hint }) : q.hint}</span>
                      </span>
                      <span className="quality-check">{active && <Check size={13} strokeWidth={2.6} />}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export const MapView = memo(MapViewComponent);
