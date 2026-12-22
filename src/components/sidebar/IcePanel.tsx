import { useEffect, useMemo, useState } from 'react';
import { Info, SearchX, Snowflake } from 'lucide-react';
import type { TrailStatus } from '../../types';
import type { IndexedRoute } from '../../lib/routesIndex';
import { fmtInt } from '../../lib/format';
import { loadIceConditionIndex, type IceCondition } from '../../lib/ice';
import { climbingGradeLabel, useI18n } from '../../lib/i18n';
import { SelectMenu, type SelectMenuOption } from '../SelectMenu';

const PAGE_SIZE = 40;

interface IcePanelProps {
  routeIndex: IndexedRoute[] | null;
  routeStatus: TrailStatus;
  selectedRouteId: string | null;
  onSelectRoute: (route: IndexedRoute) => void;
}

interface IceRow {
  route: IndexedRoute;
  condition: IceCondition;
}

export function IcePanel({ routeIndex, routeStatus, selectedRouteId, onSelectRoute }: IcePanelProps) {
  const { t, lang } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [conditions, setConditions] = useState<Map<string, IceCondition>>(new Map());
  const [missing, setMissing] = useState(0);
  const [region, setRegion] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const iceRoutes = useMemo(
    () => (routeIndex ? routeIndex.filter((route) => route.activity === 'ice' || route.activity === 'mixed') : []),
    [routeIndex],
  );

  const regions = useMemo(() => {
    const names = new Set<string>();
    for (const route of iceRoutes) if (route.region) names.add(route.region);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [iceRoutes]);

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
    loadIceConditionIndex(iceRoutes)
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
  }, [attempt, iceRoutes, routeIndex, routeStatus]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [region]);

  const ranked = useMemo<IceRow[]>(() => {
    const rows: IceRow[] = [];
    for (const route of iceRoutes) {
      const condition = conditions.get(route.id);
      if (!condition) continue;
      if (region !== 'all' && (route.region ?? '') !== region) continue;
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
  }, [conditions, iceRoutes, region]);

  const shown = ranked.slice(0, visibleCount);
  const remaining = ranked.length - shown.length;
  const regionOptions: SelectMenuOption[] = [
    { value: 'all', label: t('filter.allRegions') },
    ...regions.map((name) => ({ value: name, label: name })),
  ];

  return (
    <>
      <section className="sidebar-kicker ice-kicker" aria-label={t('coverage.ice')}>
        <p className="eyebrow">
          <span className="eyebrow-mark" />
          {t('coverage.ice')}
        </p>
      </section>

      <header className="ice-head">
        <h2 className="ice-title">
          <Snowflake size={17} aria-hidden="true" />
          <span>{t('ice.panel.title')}</span>
        </h2>
        <p className="ice-intro">{t('ice.panel.intro')}</p>
      </header>

      {regions.length > 1 && (
        <div className="filters filters-routes ice-filters">
          <SelectMenu
            variant="sidebar"
            className="country-select"
            value={region}
            options={regionOptions}
            onChange={setRegion}
            ariaLabel={t('ice.panel.region')}
            title={t('ice.panel.region')}
          />
        </div>
      )}

      <div className="list-toolbar ice-toolbar">
        <span className="results-count" aria-live="polite">
          <strong>{fmtInt(ranked.length)}</strong> {t('ice.panel.routesRanked')}
        </span>
      </div>

      <p className="ice-disclaimer ice-disclaimer-panel">
        <Info size={12} aria-hidden="true" />
        <span>{t('ice.panel.disclaimer')}</span>
      </p>

      <div className="peak-list ice-list" role="list" aria-label={t('ice.panel.title')}>
        {(status === 'loading' || routeStatus === 'loading') && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ice.panel.loading')}</strong>
            <p>{t('ice.panel.loadingBody')}</p>
          </div>
        )}
        {status === 'error' && (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ice.panel.error')}</strong>
            <p>{t('ice.panel.errorBody')}</p>
            <button type="button" className="empty-action" onClick={() => setAttempt((value) => value + 1)}>
              {t('ice.panel.retry')}
            </button>
          </div>
        )}
        {status === 'ready' && ranked.length === 0 && (
          <div className="list-empty">
            <span className="empty-icon">
              <Snowflake size={20} strokeWidth={1.6} />
            </span>
            <strong>{t('ice.panel.empty')}</strong>
            <p>{t('ice.panel.emptyBody')}</p>
          </div>
        )}
        {status === 'ready' && ranked.length > 0 && (
          <>
            {shown.map(({ route, condition }, index) => {
              const meta = [
                route.region,
                route.grade ? climbingGradeLabel(route.grade, route.activity, lang) : null,
                route.activity === 'mixed' ? t('ice.panel.mixed') : null,
              ]
                .filter(Boolean)
                .join(' · ');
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
                      {t(`ice.trend.${condition.trend}`)} · {t('ice.detail.avg7', { temp: Math.round(condition.pastMeanC) })}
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
              <p className="ice-missing">{t('ice.panel.missing', { count: fmtInt(missing) })}</p>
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
      </div>
    </>
  );
}
