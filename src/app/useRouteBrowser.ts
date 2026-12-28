import { useEffect, useMemo, useState } from 'react';
import type { RouteActivity, TrailStatus } from '../types';
import { loadRouteIndex, type IndexedRoute } from '../lib/routesIndex';
import { buildRouteStyleOptions, routeHasStyle } from '../lib/routeStyles';
import { foldText, haversineKm } from '../lib/format';
import {
  buildRouteGradeOptions,
  buildRouteSearchIndex,
  countRoutesByActivity,
  filterRoutesByGrade,
  type RouteCounts,
} from './routeModel';
import type { InitialViewState } from './urlState';

interface RouteBrowserOptions {
  initial: InitialViewState;
  userLocation: { lat: number; lon: number } | null;
  routeNearMe: boolean;
  savedRouteIds: Set<string>;
}

export interface RouteBrowser {
  routeIndex: IndexedRoute[] | null;
  routeStatus: TrailStatus;
  routeQuery: string;
  setRouteQuery: (value: string) => void;
  routeActivity: RouteActivity | 'all';
  setRouteActivity: (value: RouteActivity | 'all') => void;
  routeRegion: string;
  setRouteRegion: (value: string) => void;
  routeRegions: string[];
  routeStyle: string;
  setRouteStyle: (value: string) => void;
  routeStyleOptions: ReturnType<typeof buildRouteStyleOptions>;
  routeGrade: string;
  setRouteGrade: (value: string) => void;
  routeGradeOptions: ReturnType<typeof buildRouteGradeOptions>;
  routeRoadAccess: boolean;
  setRouteRoadAccess: (value: boolean) => void;
  routeRoadCount: number;
  routeSavedOnly: boolean;
  setRouteSavedOnly: (value: boolean) => void;
  routeSavedCount: number;
  routeCounts: RouteCounts;
  filteredRoutes: IndexedRoute[];
}

/** State and derived lists for the Routes tab and the map route filters. */
export function useRouteBrowser({ initial, userLocation, routeNearMe, savedRouteIds }: RouteBrowserOptions): RouteBrowser {
  const [routeQuery, setRouteQuery] = useState(initial.routeQ);
  const [routeActivity, setRouteActivity] = useState<RouteActivity | 'all'>(initial.routeActivityValue);
  const [routeRegion, setRouteRegion] = useState(initial.routeRegionValue);
  const [routeStyle, setRouteStyle] = useState(initial.routeStyleValue);
  const [routeGrade, setRouteGrade] = useState(initial.routeGradeValue);
  const [routeRoadAccess, setRouteRoadAccess] = useState(initial.routeRoadAccessValue);
  const [routeSavedOnly, setRouteSavedOnly] = useState(false);
  const [routeIndex, setRouteIndex] = useState<IndexedRoute[] | null>(null);
  const [routeStatus, setRouteStatus] = useState<TrailStatus>('idle');

  const routeTokens = useMemo(() => foldText(routeQuery).split(/\s+/).filter(Boolean), [routeQuery]);

  const routeRegions = useMemo(() => {
    if (!routeIndex) return [];
    const names = new Set<string>();
    for (const route of routeIndex) if (route.region) names.add(route.region);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [routeIndex]);

  const routeSearchIndex = useMemo(() => (routeIndex ? buildRouteSearchIndex(routeIndex) : []), [routeIndex]);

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

  const routeSavedCount = useMemo(
    () => routeBase.reduce((count, route) => count + (savedRouteIds.has(route.id) ? 1 : 0), 0),
    [routeBase, savedRouteIds],
  );

  const routeScoped = useMemo(() => {
    let list = routeRoadAccess ? routeBase.filter((route) => route.roadAccessKm != null) : routeBase;
    if (routeSavedOnly) list = list.filter((route) => savedRouteIds.has(route.id));
    return list;
  }, [routeBase, routeRoadAccess, routeSavedOnly, savedRouteIds]);

  const routeCounts = useMemo(() => countRoutesByActivity(routeScoped), [routeScoped]);

  const routeActivityScoped = useMemo(
    () => (routeActivity === 'all' ? routeScoped : routeScoped.filter((route) => route.activity === routeActivity)),
    [routeScoped, routeActivity],
  );

  const routeStyleOptions = useMemo(() => buildRouteStyleOptions(routeActivityScoped), [routeActivityScoped]);

  const routeStyleScoped = useMemo(
    () => (routeStyle === 'all' ? routeActivityScoped : routeActivityScoped.filter((route) => routeHasStyle(route.style, routeStyle))),
    [routeActivityScoped, routeStyle],
  );

  const routeGradeOptions = useMemo(
    () => buildRouteGradeOptions(routeStyleScoped, routeActivity),
    [routeStyleScoped, routeActivity],
  );

  const filteredRoutes = useMemo(() => {
    const base = filterRoutesByGrade(routeStyleScoped, routeGrade);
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

  return {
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
  };
}
