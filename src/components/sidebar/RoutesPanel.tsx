import type { RefObject } from 'react';
import { Car, ChevronDown, ChevronRight, LocateFixed, Search, SearchX, X } from 'lucide-react';
import type { RouteActivity, TrailStatus } from '../../types';
import type { IndexedRoute } from '../../lib/routesIndex';
import type { RouteStyleFilterOption } from '../../lib/routeStyles';
import { fmtInt, haversineKm } from '../../lib/format';
import { ROUTE_COLORS } from '../../map/mapStyle';
import { levelLabel, useI18n } from '../../lib/i18n';
import type { RouteGradeOption } from './types';
import { routeMeta } from './sidebarMeta';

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

interface RoutesPanelProps {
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
  searchInputRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
}

export function RoutesPanel({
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
  searchInputRef,
  listRef,
}: RoutesPanelProps) {
  const { t, lang } = useI18n();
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
  );
}
