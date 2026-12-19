import { memo, type RefObject } from 'react';
import { Bookmark, Car, ChevronDown, ChevronRight, LocateFixed, Moon, Mountain, Route, Search, SearchX, Scan, Sun, X } from 'lucide-react';
import type { ElevationBand, RouteActivity, SortMode, Summit, TrailStatus } from '../types';
import type { IndexedRoute } from '../lib/routesIndex';
import { fmtDistance, fmtInt, haversineKm, isUnnamedPeak } from '../lib/format';
import { ROUTE_COLORS } from '../map/mapStyle';
import type { Theme } from '../lib/theme';
import { routeStyleLead, type RouteStyleFilterOption } from '../lib/routeStyles';
import { kindLabel, levelLabel, styleLabel, useI18n } from '../lib/i18n';
import { BrandMark } from './BrandMark';

export interface RegionCount {
  name: string;
  count: number;
}

export interface RouteGradeOption {
  value: string;
  label: string;
  count: number;
  group: string;
}

const ROUTE_OPTIONS: Array<{ value: RouteActivity | 'all'; key: string }> = [
  { value: 'all', key: 'all' },
  { value: 'rock', key: 'rock' },
  { value: 'ice', key: 'ice' },
  { value: 'mixed', key: 'mixed' },
  { value: 'ski', key: 'ski' },
  { value: 'mtb', key: 'mtb' },
  { value: 'mountaineering', key: 'mountaineering' },
];

const GRADE_GROUP_KEYS: Record<string, string> = {
  Rock: 'grade.group.rock',
  Ice: 'grade.group.ice',
  Mixed: 'grade.group.mixed',
  Ski: 'grade.group.ski',
  Alpine: 'grade.group.mountaineering',
  MTB: 'grade.group.mtb',
};

function routeMeta(
  route: IndexedRoute,
  lang: 'en' | 'fr',
  t: (key: string, vars?: Record<string, string | number>) => string,
  distanceKm?: number | null,
): string {
  const parts: string[] = [];
  if (distanceKm != null) parts.push(`${fmtDistance(distanceKm)} ${t('common.away')}`);
  parts.push(kindLabel(route.kind, lang));
  const styleLead = routeStyleLead(route.style);
  if (styleLead) parts.push(styleLabel(styleLead, lang));
  if (route.grade) parts.push(route.grade);
  if (route.peakName) parts.push(t('routes.near', { name: route.peakName }));
  if (route.region) parts.push(route.region);
  return parts.join(' · ');
}

interface SidebarProps {
  theme: Theme;
  onToggleTheme: () => void;
  tab: 'summits' | 'routes';
  onTabChange: (tab: 'summits' | 'routes') => void;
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
  routeNearMe: boolean;
  routeNearMeStatus: 'idle' | 'loading';
  routeNearMeError: string | null;
  onRouteNearMeToggle: () => void;
  routeUserLocation: { lat: number; lon: number } | null;
  routeList: IndexedRoute[];
  routeStatus: TrailStatus;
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
}

function rowLocation(peak: Summit): string {
  return peak.region ?? peak.country;
}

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
  routeNearMe,
  routeNearMeStatus,
  routeNearMeError,
  onRouteNearMeToggle,
  routeUserLocation,
  routeList,
  routeStatus,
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
}: SidebarProps) {
  const { t, lang, toggleLang } = useI18n();
  const filteredUnnamedCount = filteredAllCount - filteredNamedCount;
  const shown = listPeaks.slice(0, visibleCount);
  const remaining = listPeaks.length - shown.length;
  const hasUnnamed = unnamedCount > 0;
  const listCount = listPeaks.length;
  const resultsNoun = savedOnly
    ? listCount === 1
      ? t('common.savedPeak')
      : t('common.savedPeaks')
    : !includeUnnamed && filteredUnnamedCount > 0
      ? t('common.namedPeaks')
      : listCount === 1
        ? t('common.peak')
        : t('common.peaks');
  const filtersAreActive = query.trim() !== '' || region !== 'all' || band !== 'all' || savedOnly;
  const noNamedButUnnamed = filteredAllCount > 0 && filteredNamedCount === 0 && !includeUnnamed;
  const noSaved = savedOnly && savedCount === 0;
  const noSavedMatch = savedOnly && savedCount > 0 && listPeaks.length === 0;
  const shownRoutes = routeList.slice(0, routeVisibleCount);
  const remainingRoutes = routeList.length - shownRoutes.length;
  const routeFiltersActive =
    routeQuery.trim() !== '' ||
    routeActivity !== 'all' ||
    routeStyle !== 'all' ||
    routeRegion !== 'all' ||
    routeGrade !== 'all' ||
    routeRoadAccess;
  const gradeGroups: Array<{ label: string; options: RouteGradeOption[] }> = [];
  for (const option of routeGradeOptions) {
    const last = gradeGroups[gradeGroups.length - 1];
    if (last && last.label === option.group) last.options.push(option);
    else gradeGroups.push({ label: option.group, options: [option] });
  }

  return (
    <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label={t('sidebar.aria')}>
      <header className="brand-row">
        <div className="brand-id">
          <BrandMark size={32} />
          <div className="brand-copy">
            <span className="brand-name">Many Peaks</span>
            <span className="brand-sub">Canada</span>
          </div>
        </div>
        <div className="brand-actions">
          <button
            type="button"
            className="lang-toggle"
            onClick={toggleLang}
            aria-label={t('lang.switchTitle')}
            title={t('lang.switchTitle')}
          >
            {lang === 'en' ? 'FR' : 'EN'}
          </button>
          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
            title={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" className="icon-close sidebar-close" onClick={onCloseMobile} aria-label={t('sidebar.close')}>
            <X size={18} />
          </button>
        </div>
      </header>

      <nav className="mode-tabs" aria-label={t('tab.summits') + ' / ' + t('tab.routes')}>
        <button
          type="button"
          className={`mode-tab${tab === 'summits' ? ' is-active' : ''}`}
          onClick={() => onTabChange('summits')}
          aria-pressed={tab === 'summits'}
        >
          <Mountain size={13} />
          <span>{t('tab.summits')}</span>
        </button>
        <button
          type="button"
          className={`mode-tab${tab === 'routes' ? ' is-active' : ''}`}
          onClick={() => onTabChange('routes')}
          aria-pressed={tab === 'routes'}
        >
          <Route size={13} />
          <span>{t('tab.routes')}</span>
        </button>
      </nav>

      {tab === 'summits' ? (
        <>
      <section className="sidebar-kicker" aria-label={t('coverage.summits')}>
        <p className="eyebrow">
          <span className="eyebrow-mark" />
          {t('coverage.summits')}
        </p>
      </section>

      <section className="stat-strip" aria-label={t('stats.aria')}>
        <div className="stat">
          <span className="stat-num">{fmtInt(totalCount)}</span>
          <span className="stat-label">{t('stats.summits')}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{fmtInt(namedCount)}</span>
          <span className="stat-label">{t('stats.named')}</span>
        </div>
        <div className="stat">
          <span className="stat-num">
            {fmtInt(highest.ele)}
            <small>m</small>
          </span>
          <span className="stat-label">{t('stats.highest', { name: highest.name })}</span>
        </div>
      </section>

      <form
        className="search-box"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onSearchSubmit();
        }}
      >
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t('search.summits.placeholder')}
          aria-label={t('search.summits.aria')}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => onQueryChange('')} aria-label={t('search.clear')}>
            <X size={13} />
          </button>
        ) : (
          <kbd className="search-kbd" title={t('search.kbd')}>
            /
          </kbd>
        )}
      </form>

      <div className="filters filters-summit">
        <label className="select-wrap country-select" title={t('filter.region.title')}>
          <select value={region} onChange={(event) => onRegionChange(event.target.value)} aria-label={t('filter.region.title')}>
            <option value="all">{t('filter.allRegions')}</option>
            {regions.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
        </label>

        <label className="select-wrap height-select" title={t('filter.band.title')}>
          <select
            value={band}
            onChange={(event) => onBandChange(event.target.value as ElevationBand)}
            aria-label={t('filter.band.title')}
          >
            <option value="all">{t('filter.allHeights')}</option>
            <option value="under1000">{t('band.under1000')}</option>
            <option value="1000">{t('band.1000')}</option>
            <option value="2000">{t('band.2000')}</option>
            <option value="3000">{t('band.3000')}</option>
            <option value="4000">{t('band.4000')}</option>
            <option value="5000">{t('band.5000')}</option>
          </select>
          <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
        </label>

        <label className="select-wrap sort-select" title={t('sort.title')}>
          <select value={sort} onChange={(event) => onSortChange(event.target.value as SortMode)} aria-label={t('sort.title')}>
            {nearMe && <option value="near">{t('sort.nearest')}</option>}
            <option value="high">{t('sort.high')}</option>
            <option value="low">{t('sort.low')}</option>
            <option value="az">{t('sort.az')}</option>
          </select>
          <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
        </label>
      </div>

      <div className="quick-row">
        <button
          type="button"
          className={`quick-btn${nearMe ? ' is-active' : ''}`}
          onClick={onNearMeToggle}
          disabled={nearMeStatus === 'loading'}
          aria-pressed={nearMe}
          title={nearMe ? t('near.title.on') : t('near.title.off')}
        >
          <LocateFixed size={13} />
          <span>{nearMeStatus === 'loading' ? t('near.loading') : nearMe ? t('near.active') : t('near.idle')}</span>
        </button>
        <button
          type="button"
          className={`quick-btn${savedOnly ? ' is-active' : ''}`}
          onClick={onSavedOnlyToggle}
          aria-pressed={savedOnly}
          title={savedOnly ? t('saved.title.on') : t('saved.title.off')}
        >
          <Bookmark size={13} fill={savedOnly ? 'currentColor' : 'none'} />
          <span>{t('saved.label')}</span>
          {savedCount > 0 && <span className="quick-count">{fmtInt(savedCount)}</span>}
        </button>
        {nearMeError && (
          <span className="quick-note is-error" role="status">
            {nearMeError}
          </span>
        )}
      </div>

      <div className="list-toolbar">
        <span className="results-count" aria-live="polite">
          <strong>{fmtInt(listCount)}</strong> {resultsNoun}
          {filtersAreActive && filteredAllCount > 0 && <span className="results-tag">{t('common.found')}</span>}
        </span>
        <div className="toolbar-actions">
          {hasUnnamed && (
            <button
              type="button"
              role="switch"
              aria-checked={includeUnnamed}
              className={`unnamed-toggle${includeUnnamed ? ' is-on' : ''}`}
              onClick={() => onIncludeUnnamedChange(!includeUnnamed)}
              title={t('unnamed.title')}
            >
              <span className="switch" aria-hidden="true">
                <i />
              </span>
              <span>{t('unnamed.label')}</span>
              {filteredUnnamedCount > 0 && <span className="toggle-count">{fmtInt(filteredUnnamedCount)}</span>}
            </button>
          )}
          <button
            type="button"
            className="fit-btn"
            onClick={onFitMap}
            disabled={filteredAllCount === 0}
            title={t('fit.title')}
          >
            <Scan size={14} />
            <span>{t('fit.label')}</span>
          </button>
        </div>
      </div>

      <div className="peak-list" ref={listRef} role="list" aria-label={t('list.summits.aria')}>
        {listPeaks.length === 0 ? (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>
              {noSaved
                ? t('empty.noSaved')
                : noSavedMatch
                  ? t('empty.noSavedMatch')
                  : noNamedButUnnamed
                    ? t('empty.noNamed')
                    : t('empty.noSummits')}
            </strong>
            <p>
              {noSaved
                ? t('empty.noSavedBody')
                : noSavedMatch
                  ? t('empty.tryDifferent')
                  : noNamedButUnnamed
                    ? t('empty.unnamedBody', { count: fmtInt(filteredUnnamedCount) })
                    : t('empty.tryDifferent')}
            </p>
            {noSaved ? (
              <button type="button" className="empty-action" onClick={onSavedOnlyToggle}>
                {t('empty.showAll')}
              </button>
            ) : noNamedButUnnamed ? (
              <button type="button" className="empty-action" onClick={() => onIncludeUnnamedChange(true)}>
                {t('empty.showUnnamed')}
              </button>
            ) : (
              <button type="button" className="empty-action" onClick={onResetFilters}>
                {t('empty.reset')}
              </button>
            )}
          </div>
        ) : (
          <>
            {shown.map((peak, index) => {
              const selected = peak.id === selectedId;
              const saved = savedIds.has(peak.id);
              const distance = userLocation ? haversineKm(userLocation.lat, userLocation.lon, peak.lat, peak.lon) : null;
              return (
                <button
                  type="button"
                  key={peak.id}
                  role="listitem"
                  data-peak-id={peak.id}
                  className={`peak-row${selected ? ' is-selected' : ''}${isUnnamedPeak(peak.name) ? ' is-unnamed' : ''}`}
                  onClick={() => onSelect(peak)}
                  aria-current={selected ? 'true' : undefined}
                  title={`${peak.name} · ${fmtInt(peak.ele)} m · ${rowLocation(peak)}${distance != null ? ` · ${fmtDistance(distance)} ${t('common.away')}` : ''}`}
                >
                  <span className="peak-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="peak-main">
                    <span className="peak-name-line">
                      <span className="peak-name">{peak.name}</span>
                      {saved && <Bookmark size={11} className="peak-saved" fill="currentColor" aria-label={t('saved.label')} />}
                    </span>
                    <span className="peak-meta">
                      {distance != null ? `${fmtDistance(distance)} ${t('common.away')} · ` : ''}
                      {rowLocation(peak)}
                      {peak.volcano && <span className="peak-volcano">{t('peak.volcano')}</span>}
                    </span>
                  </span>
                  <span className="peak-ele">
                    <strong>{fmtInt(peak.ele)}</strong>
                    <span>m</span>
                  </span>
                </button>
              );
            })}
            {remaining > 0 ? (
              <div className="list-more">
                <button type="button" className="show-more" onClick={onShowMore}>
                  <span>{t('list.showMore')}</span>
                  <small>{t('list.remaining', { count: fmtInt(remaining) })}</small>
                  <ChevronDown size={14} />
                </button>
              </div>
            ) : (
              <div className="list-end">
                {t('list.end', { count: fmtInt(listPeaks.length), noun: listPeaks.length === 1 ? t('common.summit') : t('common.summits') })}
              </div>
            )}
          </>
        )}
      </div>
        </>
      ) : (
        <>
          <section className="sidebar-kicker" aria-label={t('coverage.routes')}>
            <p className="eyebrow">
              <span className="eyebrow-mark" />
              {t('coverage.routes')}
            </p>
          </section>

          <form className="search-box" role="search" onSubmit={(event) => event.preventDefault()}>
            <Search size={16} className="search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={routeQuery}
              onChange={(event) => onRouteQueryChange(event.target.value)}
              placeholder={t('search.routes.placeholder')}
              aria-label={t('search.routes.aria')}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            {routeQuery ? (
              <button type="button" className="search-clear" onClick={() => onRouteQueryChange('')} aria-label={t('search.clearRoutes')}>
                <X size={13} />
              </button>
            ) : (
              <kbd className="search-kbd" title={t('search.kbd')}>
                /
              </kbd>
            )}
          </form>

          <div className="route-activity-grid" role="group" aria-label={t('routes.activity.aria')}>
            {ROUTE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`route-activity-btn${option.value === 'all' ? ' is-all' : ''}${routeActivity === option.value ? ' is-active' : ''}`}
                onClick={() => onRouteActivityChange(option.value)}
                aria-pressed={routeActivity === option.value}
                title={t(`routes.option.title.${option.key}`)}
              >
                {option.value !== 'all' && (
                  <span className="route-activity-dot" style={{ background: ROUTE_COLORS[option.value] }} />
                )}
                <span>{t(`routes.option.${option.key}`)}</span>
                <span className="route-activity-count">{fmtInt(routeCounts[option.value] ?? 0)}</span>
              </button>
            ))}
          </div>

          {(routeRegions.length > 0 || routeGradeOptions.length > 0 || routeStyleOptions.length > 0) && (
            <div className="filters filters-routes">
              {routeRegions.length > 0 && (
                <label className="select-wrap country-select" title={t('routes.region.title')}>
                  <select
                    value={routeRegion}
                    onChange={(event) => onRouteRegionChange(event.target.value)}
                    aria-label={t('routes.region.title')}
                  >
                    <option value="all">{t('filter.allRegions')}</option>
                    {routeRegions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
                </label>
              )}
              {routeGradeOptions.length > 0 && (
                <label className="select-wrap country-select" title={t('routes.grade.title')}>
                  <select
                    value={routeGrade}
                    onChange={(event) => onRouteGradeChange(event.target.value)}
                    aria-label={t('routes.grade.title')}
                  >
                    <option value="all">{t('routes.grade.all')}</option>
                    {gradeGroups.map((group) =>
                      routeActivity === 'all' ? (
                        <optgroup key={group.label} label={t(GRADE_GROUP_KEYS[group.label] ?? group.label)}>
                          {group.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label === 'No grade listed'
                                ? t('grade.noGrade')
                                : option.group === 'Ski'
                                  ? levelLabel(option.label, lang)
                                  : option.label}{' '}
                              ({option.count})
                            </option>
                          ))}
                        </optgroup>
                      ) : (
                        group.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label === 'No grade listed' ? t('grade.noGrade') : option.label} ({option.count})
                          </option>
                        ))
                      ),
                    )}
                  </select>
                  <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
                </label>
              )}
              {routeStyleOptions.length > 0 && (
                <label className="select-wrap style-select" title={t('routes.style.title')}>
                  <select
                    value={routeStyle}
                    onChange={(event) => onRouteStyleChange(event.target.value)}
                    aria-label={t('routes.style.title')}
                  >
                    <option value="all">{t('routes.style.all')}</option>
                    {routeStyleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(`routes.style.${option.key}`)} ({fmtInt(option.count)})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
                </label>
              )}
            </div>
          )}

          <div className="quick-row">
            <button
              type="button"
              className={`quick-btn${routeNearMe ? ' is-active' : ''}`}
              onClick={onRouteNearMeToggle}
              disabled={routeNearMeStatus === 'loading'}
              aria-pressed={routeNearMe}
              title={
                routeNearMe
                  ? t('routes.nearMe.title.on')
                  : t('routes.nearMe.title.off')
              }
            >
              <LocateFixed size={13} />
              <span>
                {routeNearMeStatus === 'loading'
                  ? t('near.loading')
                  : routeNearMe
                    ? t('near.active')
                    : t('near.idle')}
              </span>
            </button>
            <button
              type="button"
              className={`quick-btn${routeRoadAccess ? ' is-active' : ''}`}
              onClick={() => onRouteRoadAccessChange(!routeRoadAccess)}
              aria-pressed={routeRoadAccess}
              title={
                routeRoadAccess
                  ? t('routes.road.title.on')
                  : t('routes.road.title.off')
              }
            >
              <Car size={13} />
              <span>{t('routes.road.label')}</span>
              <span className="quick-count">{fmtInt(routeRoadCount)}</span>
            </button>
            {routeNearMeError && (
              <span className="quick-note is-error" role="status">
                {routeNearMeError}
              </span>
            )}
          </div>

          <div className="list-toolbar">
            <span className="results-count" aria-live="polite">
              <strong>{fmtInt(routeList.length)}</strong> {routeList.length === 1 ? t('common.route') : t('common.routes')}
              {routeFiltersActive && routeList.length > 0 && <span className="results-tag">{t('common.found')}</span>}
            </span>
          </div>

          <div className="peak-list" ref={listRef} role="list" aria-label={t('list.routes.aria')}>
            {routeStatus === 'loading' && (
              <div className="list-empty">
                <span className="empty-icon">
                  <SearchX size={20} strokeWidth={1.6} />
                </span>
                <strong>{t('routes.loading')}</strong>
                <p>{t('routes.loadingBody')}</p>
              </div>
            )}
            {routeStatus === 'error' && (
              <div className="list-empty">
                <span className="empty-icon">
                  <SearchX size={20} strokeWidth={1.6} />
                </span>
                <strong>{t('routes.error')}</strong>
                <p>{t('routes.errorBody')}</p>
              </div>
            )}
            {routeStatus === 'ready' && routeList.length === 0 && (
              <div className="list-empty">
                <span className="empty-icon">
                  <SearchX size={20} strokeWidth={1.6} />
                </span>
                <strong>{t('routes.empty')}</strong>
                <p>{t('routes.emptyBody')}</p>
                <button
                  type="button"
                  className="empty-action"
                  onClick={() => {
                    onRouteQueryChange('');
                    onRouteActivityChange('all');
                    onRouteRegionChange('all');
                    onRouteStyleChange('all');
                    onRouteGradeChange('all');
                    onRouteRoadAccessChange(false);
                    if (routeNearMe) onRouteNearMeToggle();
                  }}
                >
                  {t('routes.reset')}
                </button>
              </div>
            )}
            {routeStatus === 'ready' && routeList.length > 0 && (
              <>
                {shownRoutes.map((route) => {
                  const distance = routeUserLocation
                    ? haversineKm(routeUserLocation.lat, routeUserLocation.lon, route.lat, route.lon)
                    : null;
                  const meta = routeMeta(route, lang, t, distance);
                  return (
                    <button
                      type="button"
                      key={route.id}
                      role="listitem"
                      className="route-row"
                      onClick={() => onSelectRoute(route)}
                      title={`${route.name} · ${meta}`}
                    >
                      <span className="route-row-swatch" style={{ background: ROUTE_COLORS[route.activity] ?? '#d4572b' }} />
                      <span className="route-row-main">
                        <span className="route-row-name">{route.name}</span>
                        <span className="route-row-meta">{meta}</span>
                      </span>
                      <ChevronRight size={14} className="route-row-chevron" aria-hidden="true" />
                    </button>
                  );
                })}
                {remainingRoutes > 0 ? (
                  <div className="list-more">
                    <button type="button" className="show-more" onClick={onShowMoreRoutes}>
                      <span>{t('list.showMore')}</span>
                      <small>{t('list.remaining', { count: fmtInt(remainingRoutes) })}</small>
                      <ChevronDown size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="list-end">
                    {t('list.end', { count: fmtInt(routeList.length), noun: routeList.length === 1 ? t('common.route') : t('common.routes') })}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      <footer className="sidebar-foot">
        <span>{t('footer.data')}</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>
        <i>·</i>
        <a href="https://github.com/open-peaks/data" target="_blank" rel="noreferrer">
          Open Peaks
        </a>
        <i>·</i>
        <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
          Natural Earth
        </a>
        <i>·</i>
        <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">
          Wikidata
        </a>
        <i>·</i>
        <a href="https://www.andrewkirmse.com/prominence-update-2023" target="_blank" rel="noreferrer">
          Kirmse
        </a>
      </footer>
    </aside>
  );
}

export const Sidebar = memo(SidebarComponent);
