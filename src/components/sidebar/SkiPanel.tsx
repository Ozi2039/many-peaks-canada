import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Info, MountainSnow, Search, SearchX, X } from 'lucide-react';
import type { TrailStatus } from '../../types';
import type { IndexedRoute } from '../../lib/routesIndex';
import { fmtInt, foldText } from '../../lib/format';
import { loadSkiConditionIndex, type SkiCondition } from '../../lib/ski';
import { useI18n } from '../../lib/i18n';
import { SelectMenu, type SelectMenuOption } from '../SelectMenu';
import {
  stationStatusCounts,
  type SkiStation,
  type SkiStatusFile,
} from '../../lib/skiAreas';

const PAGE_SIZE = 40;

interface SkiPanelProps {
  routeIndex: IndexedRoute[] | null;
  routeStatus: TrailStatus;
  selectedRouteId: string | null;
  onSelectRoute: (route: IndexedRoute) => void;
  stations: SkiStation[] | null;
  skiStatus: SkiStatusFile | null;
  selectedStationId: string | null;
  onSelectStation: (station: SkiStation) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
}

interface SkiRow {
  route: IndexedRoute;
  condition: SkiCondition;
}

interface StationRow {
  station: SkiStation;
  condition: SkiCondition;
}

export function SkiPanel({
  routeIndex,
  routeStatus,
  selectedRouteId,
  onSelectRoute,
  stations,
  skiStatus,
  selectedStationId,
  onSelectStation,
  searchInputRef,
}: SkiPanelProps) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [conditions, setConditions] = useState<Map<string, SkiCondition>>(new Map());
  const [missing, setMissing] = useState(0);
  const [region, setRegion] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [view, setView] = useState<'touring' | 'stations'>(() => (selectedStationId ? 'stations' : 'touring'));
  const [stationStatus, setStationStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [stationConditions, setStationConditions] = useState<Map<string, SkiCondition>>(new Map());

  const tokens = useMemo(() => foldText(query).split(/\s+/).filter(Boolean), [query]);

  useEffect(() => {
    if (selectedStationId) setView('stations');
  }, [selectedStationId]);

  const skiRoutes = useMemo(
    () => (routeIndex ? routeIndex.filter((route) => route.activity === 'ski') : []),
    [routeIndex],
  );

  const regions = useMemo(() => {
    const names = new Set<string>();
    for (const route of skiRoutes) if (route.region) names.add(route.region);
    for (const station of stations ?? []) if (station.region) names.add(station.region);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [skiRoutes, stations]);

  useEffect(() => {
    if (routeStatus === 'error') {
      setStatus('error');
      return;
    }
    if (!routeIndex || routeStatus !== 'ready') {
      setStatus('loading');
      return;
    }
    let alive = true;
    setStatus('loading');
    setConditions(new Map());
    setMissing(0);
    loadSkiConditionIndex(skiRoutes)
      .then((result) => {
        if (!alive) return;
        setConditions(result.conditions);
        setMissing(result.missing);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [attempt, skiRoutes, routeIndex, routeStatus]);

  useEffect(() => {
    if (!stations) {
      setStationStatus('loading');
      return;
    }
    if (stations.length === 0) {
      setStationConditions(new Map());
      setStationStatus('ready');
      return;
    }
    let alive = true;
    setStationStatus('loading');
    loadSkiConditionIndex(stations)
      .then((result) => {
        if (!alive) return;
        setStationConditions(result.conditions);
        setStationStatus('ready');
      })
      .catch(() => {
        if (alive) setStationStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [stations, attempt]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [region, view, query]);

  const ranked = useMemo<SkiRow[]>(() => {
    const rows: SkiRow[] = [];
    for (const route of skiRoutes) {
      const condition = conditions.get(route.id);
      if (!condition) continue;
      if (region !== 'all' && (route.region ?? '') !== region) continue;
      if (tokens.length) {
        const hay = foldText([route.name, route.region ?? '', route.grade ?? '', route.kind, route.peakName ?? ''].join(' '));
        if (!tokens.every((token) => hay.includes(token))) continue;
      }
      rows.push({ route, condition });
    }
    rows.sort(
      (a, b) =>
        b.condition.score - a.condition.score ||
        a.condition.pastMeanC - b.condition.pastMeanC ||
        a.route.name.localeCompare(b.route.name) ||
        a.route.id.localeCompare(b.route.id),
    );
    return rows;
  }, [conditions, skiRoutes, region, tokens]);

  const rankedStations = useMemo<StationRow[]>(() => {
    const rows: StationRow[] = [];
    for (const station of stations ?? []) {
      const condition = stationConditions.get(station.id);
      if (!condition) continue;
      if (region !== 'all' && (station.region ?? '') !== region) continue;
      if (tokens.length) {
        const hay = foldText([station.name, station.locality ?? '', station.region ?? ''].join(' '));
        if (!tokens.every((token) => hay.includes(token))) continue;
      }
      rows.push({ station, condition });
    }
    rows.sort(
      (a, b) =>
        b.condition.score - a.condition.score ||
        a.condition.pastMeanC - b.condition.pastMeanC ||
        a.station.name.localeCompare(b.station.name),
    );
    return rows;
  }, [stationConditions, stations, region, tokens]);

  const shown = ranked.slice(0, visibleCount);
  const remaining = ranked.length - shown.length;
  const shownStations = rankedStations.slice(0, visibleCount);
  const remainingStations = rankedStations.length - shownStations.length;
  const regionOptions: SelectMenuOption[] = [
    { value: 'all', label: t('filter.allRegions') },
    ...regions.map((name) => ({ value: name, label: name })),
  ];
  const isTouring = view === 'touring';
  const loadingTouring = status === 'loading' || routeStatus === 'loading';
  const loadingStations = stationStatus === 'loading' || stationStatus === 'idle';
  const errorTouring = status === 'error';
  const errorStations = stationStatus === 'error';

  return (
    <>
      <section className="sidebar-kicker ice-kicker" aria-label={t('coverage.ski')}>
        <p className="eyebrow">
          <span className="eyebrow-mark" />
          {t('coverage.ski')}
        </p>
      </section>

      <header className="ice-head">
        <h2 className="ice-title">
          <MountainSnow size={17} aria-hidden="true" />
          <span>{t('ski.panel.title')}</span>
        </h2>
        <p className="ice-intro">{t(isTouring ? 'ski.panel.intro' : 'ski.panel.introStations')}</p>
      </header>

      <div className="ski-view-switch" role="tablist" aria-label={t('ski.panel.viewAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={isTouring}
          className={`ski-view-btn${isTouring ? ' is-active' : ''}`}
          onClick={() => setView('touring')}
        >
          {t('ski.view.touring')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isTouring}
          className={`ski-view-btn${!isTouring ? ' is-active' : ''}`}
          onClick={() => setView('stations')}
        >
          {t('ski.view.stations')}
        </button>
      </div>

      <form className="search-box" role="search" onSubmit={(event) => event.preventDefault()}>
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('search.ski.placeholder')}
          aria-label={t('search.ski.aria')}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label={t('search.clearSki')}>
            <X size={13} />
          </button>
        ) : (
          <kbd className="search-kbd" title={t('search.kbd')}>
            /
          </kbd>
        )}
      </form>

      {regions.length > 1 && (
        <div className="filters filters-routes ice-filters">
          <SelectMenu
            variant="sidebar"
            className="country-select"
            value={region}
            options={regionOptions}
            onChange={setRegion}
            ariaLabel={t('ski.panel.region')}
            title={t('ski.panel.region')}
          />
        </div>
      )}

      <div className="list-toolbar ice-toolbar">
        <span className="results-count" aria-live="polite">
          {isTouring ? (
            <>
              <strong>{fmtInt(ranked.length)}</strong> {t('ski.panel.routesRanked')}
            </>
          ) : (
            <>
              <strong>{fmtInt(rankedStations.length)}</strong> {t('ski.panel.stationsRanked')}
            </>
          )}
        </span>
      </div>

      <p className="ice-disclaimer ice-disclaimer-panel">
        <Info size={12} aria-hidden="true" />
        <span>{t('ski.panel.disclaimer')}</span>
      </p>

      <div className="peak-list ice-list" role="list" aria-label={t('ski.panel.title')}>
        {isTouring && loadingTouring && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.loading')}</strong>
            <p>{t('ski.panel.loadingBody')}</p>
          </div>
        )}
        {isTouring && errorTouring && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.error')}</strong>
            <p>{t('ski.panel.errorBody')}</p>
            <button type="button" className="empty-action" onClick={() => setAttempt((value) => value + 1)}>
              {t('ski.panel.retry')}
            </button>
          </div>
        )}
        {isTouring && status === 'ready' && ranked.length === 0 && (
          <div className="list-empty">
            <span className="empty-icon">
              <MountainSnow size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.empty')}</strong>
            <p>{t('ski.panel.emptyBody')}</p>
          </div>
        )}
        {isTouring && status === 'ready' && ranked.length > 0 && (
          <>
            {shown.map(({ route, condition }, index) => {
              const meta = [route.region, route.grade].filter(Boolean).join(' · ');
              return (
                <button
                  type="button"
                  key={route.id}
                  role="listitem"
                  className={`route-row ice-row${route.id === selectedRouteId ? ' is-selected' : ''}`}
                  onClick={() => onSelectRoute(route)}
                  title={`${route.name} · ${t(`ice.level.${condition.level}`)} ${condition.score}/100`}
                >
                  <span className={`ice-rank${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
                  <span className="route-row-main">
                    <span className="route-row-name">{route.name}</span>
                    <span className="route-row-meta">{meta}</span>
                    <span className="ice-row-note">
                      {t(`ski.trend.${condition.trend}`)} · {t('ice.detail.avg7', { temp: Math.round(condition.pastMeanC) })}
                    </span>
                  </span>
                  <span className={`ice-score ice-level-${condition.level}`}>
                    <strong>{condition.score}</strong>
                    <small>{t(`ice.level.${condition.level}`)}</small>
                  </span>
                </button>
              );
            })}
            {missing > 0 && (
              <p className="ice-missing">{t('ski.panel.missing', { count: fmtInt(missing) })}</p>
            )}
            {remaining > 0 ? (
              <div className="list-more">
                <button type="button" className="show-more" onClick={() => setVisibleCount((value) => value + PAGE_SIZE)}>
                  <span>{t('list.showMore')}</span>
                  <small>{t('list.remaining', { count: fmtInt(remaining) })}</small>
                </button>
              </div>
            ) : (
              <div className="list-end">
                {t('list.end', {
                  count: fmtInt(ranked.length),
                  noun: ranked.length === 1 ? t('common.route') : t('common.routes'),
                })}
              </div>
            )}
          </>
        )}

        {!isTouring && loadingStations && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.stationsLoading')}</strong>
            <p>{t('ski.panel.stationsLoadingBody')}</p>
          </div>
        )}
        {!isTouring && errorStations && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.error')}</strong>
            <p>{t('ski.panel.errorBody')}</p>
            <button type="button" className="empty-action" onClick={() => setAttempt((value) => value + 1)}>
              {t('ski.panel.retry')}
            </button>
          </div>
        )}
        {!isTouring && stationStatus === 'ready' && rankedStations.length === 0 && (
          <div className="list-empty">
            <span className="empty-icon">
              <MountainSnow size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ski.panel.stationsEmpty')}</strong>
            <p>{t('ski.panel.emptyBody')}</p>
          </div>
        )}
        {!isTouring && stationStatus === 'ready' && rankedStations.length > 0 && (
          <>
            {shownStations.map(({ station, condition }, index) => {
              const statusArea = station.statusKey ? skiStatus?.areas[station.statusKey] ?? null : null;
              const counts = stationStatusCounts(statusArea);
              const meta = [station.locality, station.region].filter(Boolean).join(' · ');
              const note = statusArea
                ? t('ski.station.rowStatus', {
                    open: counts.open,
                    closed: counts.closed,
                  })
                : t('ski.station.noStatusRow');
              return (
                <button
                  type="button"
                  key={station.id}
                  role="listitem"
                  className={`route-row ice-row station-row${station.id === selectedStationId ? ' is-selected' : ''}`}
                  onClick={() => onSelectStation(station)}
                  title={`${station.name} · ${t(`ice.level.${condition.level}`)} ${condition.score}/100`}
                >
                  <span className={`ice-rank${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
                  <span className="route-row-main">
                    <span className="route-row-name">{station.name}</span>
                    <span className="route-row-meta">{meta}</span>
                    <span className={`ice-row-note${statusArea ? ' has-status' : ''}`}>{note}</span>
                  </span>
                  <span className={`ice-score ice-level-${condition.level}`}>
                    <strong>{condition.score}</strong>
                    <small>{t(`ice.level.${condition.level}`)}</small>
                  </span>
                </button>
              );
            })}
            {remainingStations > 0 ? (
              <div className="list-more">
                <button type="button" className="show-more" onClick={() => setVisibleCount((value) => value + PAGE_SIZE)}>
                  <span>{t('list.showMore')}</span>
                  <small>{t('list.remaining', { count: fmtInt(remainingStations) })}</small>
                </button>
              </div>
            ) : (
              <div className="list-end">
                {t('list.end', {
                  count: fmtInt(rankedStations.length),
                  noun: rankedStations.length === 1 ? t('common.station') : t('common.stations'),
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
