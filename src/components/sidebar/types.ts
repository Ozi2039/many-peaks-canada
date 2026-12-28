import type { RefObject } from 'react';
import type {
  ElevationBand,
  RegionCount,
  RouteActivity,
  RouteGradeOption,
  SortMode,
  Summit,
  TrailStatus,
} from '../../types';
import type { BrowserTab } from '../../app/urlState';
import type { IndexedRoute } from '../../lib/routesIndex';
import type { RouteStyleFilterOption } from '../../lib/routeStyles';
import type { SkiStation, SkiStatusFile } from '../../lib/skiAreas';
import type { Theme } from '../../lib/theme';

export type { RegionCount, RouteGradeOption };

export interface SidebarProps {
  theme: Theme;
  onToggleTheme: () => void;
  tab: BrowserTab;
  onTabChange: (tab: BrowserTab) => void;
  routeQuery: string;
  onRouteQueryChange: (value: string) => void;
  routeActivity: RouteActivity | 'all';
  onRouteActivityChange: (value: RouteActivity | 'all') => void;
  routeStyle: string;
  onRouteStyleChange: (value: string) => void;
  routeStyleOptions: RouteStyleFilterOption[];
  routeRegion: string;
  onRouteRegionChange: (value: string) => void;
  routeRegions: string[];
  routeGrade: string;
  onRouteGradeChange: (value: string) => void;
  routeGradeOptions: RouteGradeOption[];
  routeRoadAccess: boolean;
  onRouteRoadAccessChange: (value: boolean) => void;
  routeRoadCount: number;
  routeSavedOnly: boolean;
  onRouteSavedOnlyChange: (value: boolean) => void;
  routeSavedCount: number;
  savedRouteIds: Set<string>;
  routeNearMe: boolean;
  routeNearMeStatus: 'idle' | 'loading';
  routeNearMeError: string | null;
  onRouteNearMeToggle: () => void;
  routeUserLocation: { lat: number; lon: number } | null;
  routeIndex: IndexedRoute[] | null;
  routeList: IndexedRoute[];
  routeStatus: TrailStatus;
  selectedRouteId: string | null;
  routeVisibleCount: number;
  onShowMoreRoutes: () => void;
  onSelectRoute: (route: IndexedRoute) => void;
  routeCounts: Record<RouteActivity | 'all', number>;
  totalCount: number;
  namedCount: number;
  unnamedCount: number;
  highest: Summit;
  regions: RegionCount[];
  query: string;
  onQueryChange: (value: string) => void;
  onSearchSubmit: () => void;
  region: string;
  onRegionChange: (value: string) => void;
  band: ElevationBand;
  onBandChange: (value: ElevationBand) => void;
  sort: SortMode;
  onSortChange: (value: SortMode) => void;
  includeUnnamed: boolean;
  onIncludeUnnamedChange: (value: boolean) => void;
  savedIds: Set<string>;
  savedCount: number;
  savedOnly: boolean;
  onSavedOnlyToggle: () => void;
  nearMe: boolean;
  nearMeStatus: 'idle' | 'loading';
  nearMeError: string | null;
  onNearMeToggle: () => void;
  userLocation: { lat: number; lon: number } | null;
  filteredAllCount: number;
  filteredNamedCount: number;
  listPeaks: Summit[];
  visibleCount: number;
  selectedId: string | null;
  onSelect: (peak: Summit) => void;
  onFitMap: () => void;
  onResetFilters: () => void;
  open: boolean;
  onCloseMobile: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
  onShowMore: () => void;
  stations: SkiStation[] | null;
  skiStatus: SkiStatusFile | null;
  selectedStationId: string | null;
  onSelectStation: (station: SkiStation) => void;
}
