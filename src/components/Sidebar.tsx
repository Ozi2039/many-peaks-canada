import { memo } from 'react';
import { useI18n } from '../lib/i18n';
import { useSheetDrag } from '../lib/useSheetDrag';
import type { RegionCount, RouteGradeOption, SidebarProps } from './sidebar/types';
import { SidebarHeader } from './sidebar/SidebarHeader';
import { SidebarTabs } from './sidebar/SidebarTabs';
import { SummitPanel } from './sidebar/SummitPanel';
import { RoutesPanel } from './sidebar/RoutesPanel';
import { IcePanel } from './sidebar/IcePanel';
import { SkiPanel } from './sidebar/SkiPanel';
import { SidebarFooter } from './sidebar/SidebarFooter';

export type { RegionCount, RouteGradeOption };

function SidebarComponent({
  theme,
  onToggleTheme,
  tab,
  onTabChange,
  routeQuery,
  onRouteQueryChange,
  routeActivity,
  onRouteActivityChange,
  routeStyle,
  onRouteStyleChange,
  routeStyleOptions,
  routeRegion,
  onRouteRegionChange,
  routeRegions,
  routeGrade,
  onRouteGradeChange,
  routeGradeOptions,
  routeRoadAccess,
  onRouteRoadAccessChange,
  routeRoadCount,
  routeSavedOnly,
  onRouteSavedOnlyChange,
  routeSavedCount,
  savedRouteIds,
  routeNearMe,
  routeNearMeStatus,
  routeNearMeError,
  onRouteNearMeToggle,
  routeUserLocation,
  routeIndex,
  routeList,
  routeStatus,
  selectedRouteId,
  routeVisibleCount,
  onShowMoreRoutes,
  onSelectRoute,
  routeCounts,
  totalCount,
  namedCount,
  unnamedCount,
  highest,
  regions,
  query,
  onQueryChange,
  onSearchSubmit,
  region,
  onRegionChange,
  band,
  onBandChange,
  sort,
  onSortChange,
  includeUnnamed,
  onIncludeUnnamedChange,
  savedIds,
  savedCount,
  savedOnly,
  onSavedOnlyToggle,
  nearMe,
  nearMeStatus,
  nearMeError,
  onNearMeToggle,
  userLocation,
  filteredAllCount,
  filteredNamedCount,
  listPeaks,
  visibleCount,
  selectedId,
  onSelect,
  onFitMap,
  onResetFilters,
  open,
  onCloseMobile,
  searchInputRef,
  listRef,
  onShowMore,
  stations,
  skiStatus,
  selectedStationId,
  onSelectStation,
}: SidebarProps) {
  const { t } = useI18n();
  const sheetDrag = useSheetDrag(onCloseMobile);

  return (
    <aside
      className={`sidebar${open ? ' is-open' : ''}`}
      aria-label={t('sidebar.aria')}
      style={sheetDrag.style}
    >
      <div className="sheet-grabber" {...sheetDrag.handleProps} aria-hidden="true">
        <span />
      </div>
      <SidebarHeader theme={theme} onToggleTheme={onToggleTheme} onCloseMobile={onCloseMobile} />
      <SidebarTabs tab={tab} onTabChange={onTabChange} />

      {tab === 'summits' ? (
        <SummitPanel
          totalCount={totalCount}
          namedCount={namedCount}
          unnamedCount={unnamedCount}
          highest={highest}
          regions={regions}
          query={query}
          onQueryChange={onQueryChange}
          onSearchSubmit={onSearchSubmit}
          region={region}
          onRegionChange={onRegionChange}
          band={band}
          onBandChange={onBandChange}
          sort={sort}
          onSortChange={onSortChange}
          includeUnnamed={includeUnnamed}
          onIncludeUnnamedChange={onIncludeUnnamedChange}
          savedIds={savedIds}
          savedCount={savedCount}
          savedOnly={savedOnly}
          onSavedOnlyToggle={onSavedOnlyToggle}
          nearMe={nearMe}
          nearMeStatus={nearMeStatus}
          nearMeError={nearMeError}
          onNearMeToggle={onNearMeToggle}
          userLocation={userLocation}
          filteredAllCount={filteredAllCount}
          filteredNamedCount={filteredNamedCount}
          listPeaks={listPeaks}
          visibleCount={visibleCount}
          selectedId={selectedId}
          onSelect={onSelect}
          onFitMap={onFitMap}
          onResetFilters={onResetFilters}
          searchInputRef={searchInputRef}
          listRef={listRef}
          onShowMore={onShowMore}
        />
      ) : tab === 'routes' ? (
        <RoutesPanel
          routeQuery={routeQuery}
          onRouteQueryChange={onRouteQueryChange}
          routeActivity={routeActivity}
          onRouteActivityChange={onRouteActivityChange}
          routeStyle={routeStyle}
          onRouteStyleChange={onRouteStyleChange}
          routeStyleOptions={routeStyleOptions}
          routeRegion={routeRegion}
          onRouteRegionChange={onRouteRegionChange}
          routeRegions={routeRegions}
          routeGrade={routeGrade}
          onRouteGradeChange={onRouteGradeChange}
          routeGradeOptions={routeGradeOptions}
          routeRoadAccess={routeRoadAccess}
          onRouteRoadAccessChange={onRouteRoadAccessChange}
          routeRoadCount={routeRoadCount}
          routeSavedOnly={routeSavedOnly}
          onRouteSavedOnlyChange={onRouteSavedOnlyChange}
          routeSavedCount={routeSavedCount}
          savedRouteIds={savedRouteIds}
          routeNearMe={routeNearMe}
          routeNearMeStatus={routeNearMeStatus}
          routeNearMeError={routeNearMeError}
          onRouteNearMeToggle={onRouteNearMeToggle}
          routeUserLocation={routeUserLocation}
          routeList={routeList}
          routeStatus={routeStatus}
          routeVisibleCount={routeVisibleCount}
          onShowMoreRoutes={onShowMoreRoutes}
          onSelectRoute={onSelectRoute}
          routeCounts={routeCounts}
          searchInputRef={searchInputRef}
          listRef={listRef}
        />
      ) : tab === 'ice' ? (
        <IcePanel
          routeIndex={routeIndex}
          routeStatus={routeStatus}
          selectedRouteId={selectedRouteId}
          onSelectRoute={onSelectRoute}
        />
      ) : (
        <SkiPanel
          routeIndex={routeIndex}
          routeStatus={routeStatus}
          selectedRouteId={selectedRouteId}
          onSelectRoute={onSelectRoute}
          stations={stations}
          skiStatus={skiStatus}
          selectedStationId={selectedStationId}
          onSelectStation={onSelectStation}
          searchInputRef={searchInputRef}
        />
      )}

      <SidebarFooter />
    </aside>
  );
}

export const Sidebar = memo(SidebarComponent);
