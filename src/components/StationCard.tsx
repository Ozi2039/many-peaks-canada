import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  CircleCheck,
  ExternalLink,
  Info,
  MapPin,
  MountainSnow,
  X,
} from 'lucide-react';
import type { SkiDifficulty, SkiStation, SkiStatusArea, SkiTrail, SkiTrailStatus } from '../lib/skiAreas';
import { stationStatusCounts } from '../lib/skiAreas';
import { loadSkiConditionForPoint, type SkiCondition } from '../lib/ski';
import { useI18n } from '../lib/i18n';
import { useSheetDrag } from '../lib/useSheetDrag';

type StatusFilter = 'all' | 'groomed' | 'open' | 'closed';

const STATUS_ORDER: Record<SkiTrailStatus, number> = { groomed: 0, open: 1, closed: 2, unknown: 3 };
const DIFFICULTY_ORDER: Record<SkiDifficulty, number> = {
  easy: 0,
  intermediate: 1,
  advanced: 2,
  expert: 3,
  freeride: 4,
  unknown: 5,
};

function DifficultyMark({ difficulty, label }: { difficulty: SkiDifficulty; label: string }) {
  return (
    <svg
      className={`ski-diff ski-diff--${difficulty}`}
      viewBox="0 0 16 16"
      width="13"
      height="13"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      {difficulty === 'easy' && <circle cx="8" cy="8" r="5.2" fill="currentColor" />}
      {difficulty === 'intermediate' && <rect x="3" y="3" width="10" height="10" rx="1.6" fill="currentColor" />}
      {difficulty === 'advanced' && <path d="M8 1.6 14.4 8 8 14.4 1.6 8Z" fill="currentColor" />}
      {difficulty === 'expert' && (
        <>
          <path d="M5.2 1.8 9.8 6.4 5.2 11 0.6 6.4Z" fill="currentColor" />
          <path d="M10.8 5 15.4 9.6 10.8 14.2 6.2 9.6Z" fill="currentColor" />
        </>
      )}
      {difficulty === 'freeride' && (
        <path d="M8 2.2 13.8 8 8 13.8 2.2 8Z" fill="none" stroke="currentColor" strokeWidth="2.4" />
      )}
      {difficulty === 'unknown' && (
        <circle cx="8" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="2 2" />
      )}
    </svg>
  );
}

function formatUpdated(iso: string, lang: 'en' | 'fr'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

interface StationCardProps {
  station: SkiStation;
  trails: SkiTrail[];
  statusArea: SkiStatusArea | null;
  loading: boolean;
  selectedTrailId: string | null;
  onSelectTrail: (trailId: string | null) => void;
  onClose: () => void;
  onHide: () => void;
}

export function StationCard({
  station,
  trails,
  statusArea,
  loading,
  selectedTrailId,
  onSelectTrail,
  onClose,
  onHide,
}: StationCardProps) {
  const { t, lang } = useI18n();
  const sheetDrag = useSheetDrag(onClose);
  const [condition, setCondition] = useState<SkiCondition | null | undefined>(undefined);
  const [conditionAttempt, setConditionAttempt] = useState(0);
  const [filter, setFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    let alive = true;
    setCondition(undefined);
    loadSkiConditionForPoint(station.lat, station.lon)
      .then((next) => {
        if (alive) setCondition(next);
      })
      .catch(() => {
        if (alive) setCondition(null);
      });
    return () => {
      alive = false;
    };
  }, [station.lat, station.lon, conditionAttempt]);

  const listed = useMemo(() => trails.filter((trail) => trail.listed), [trails]);
  const mappedCount = useMemo(() => trails.filter((trail) => trail.lines.length > 0).length, [trails]);
  const mappedLines = useMemo(() => trails.reduce((sum, trail) => sum + trail.lines.length, 0), [trails]);
  const sortedListed = useMemo(() => {
    return [...listed].sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] ||
        a.name.localeCompare(b.name),
    );
  }, [listed]);
  const counts = stationStatusCounts(statusArea);
  const listedUnknown = listed.filter((trail) => trail.status === 'unknown').length;
  const isOpenTrail = (trail: SkiTrail) => trail.status === 'open' || trail.status === 'groomed';
  const filterCounts: Record<StatusFilter, number> = {
    all: listed.length,
    groomed: listed.filter((trail) => trail.status === 'groomed').length,
    open: listed.filter(isOpenTrail).length,
    closed: listed.filter((trail) => trail.status === 'closed').length,
  };
  const shownTrails =
    filter === 'all'
      ? sortedListed
      : sortedListed.filter((trail) => (filter === 'open' ? isOpenTrail(trail) : trail.status === filter));
  const place = [station.locality, station.region].filter(Boolean).join(', ');
  const trailTotal = statusArea ? statusArea.trails.length : station.trailCount;
  const website = station.website;
  const statusUrl = statusArea?.sourceUrl ?? station.statusUrl ?? null;
  const showWebsite = !!website && website !== statusUrl;
  const filters: Array<{ value: StatusFilter; label: string }> = [
    { value: 'all', label: t('station.filter.all') },
    { value: 'open', label: t('ski.status.open') },
    { value: 'groomed', label: t('ski.status.groomed') },
    { value: 'closed', label: t('ski.status.closed') },
  ];
  const showFilters = !!statusArea;

  return (
    <aside
      className="detail-card trail-card station-card"
      aria-label={`${t('station.eyebrow')}: ${station.name}`}
      style={sheetDrag.style}
    >
      <div className="sheet-grabber" {...sheetDrag.handleProps} aria-hidden="true">
        <span />
      </div>
      <header className="detail-top">
        <span className="detail-eyebrow">{t('station.eyebrow')}</span>
        <div className="detail-top-actions">
          <button
            type="button"
            className="icon-action detail-hide-mobile"
            onClick={onHide}
            aria-label={t('detail.hidePanel')}
            title={t('detail.hidePanelTitle')}
          >
            <ChevronDown size={16} />
          </button>
          <button type="button" className="icon-close" onClick={onClose} aria-label={t('detail.closeRoute')}>
            <X size={16} />
          </button>
        </div>
      </header>

      {place && (
        <p className="detail-place station-place">
          <MapPin size={12} strokeWidth={2} />
          <span>{t('station.place', { locality: station.locality ?? '', region: station.region ?? '' }).replace(/^, |, $/g, '')}</span>
        </p>
      )}

      <h2 className="detail-name">{station.name}</h2>

      <p className="station-stats">
        {t('station.stats', { trails: trailTotal, runs: mappedLines })}
      </p>

      {statusArea ? (
        <section className="station-status" aria-label={t('station.official')}>
          <div className="station-status-head">
            <h3>
              <CircleCheck size={12} aria-hidden="true" />
              <span>{t('station.official')}</span>
            </h3>
            <span className="station-updated">{t('station.updated', { time: formatUpdated(statusArea.updatedAt, lang) })}</span>
          </div>
          <div className="station-counts" title={t('station.countsNote')}>
            <span className="station-count station-count--open">
              <i aria-hidden="true" />
              <span>{t('ski.status.open')}</span>
              <strong>{counts.open}</strong>
            </span>
            <span className="station-count station-count--groomed">
              <i aria-hidden="true" />
              <span>{t('ski.status.groomed')}</span>
              <strong>{counts.groomed}</strong>
            </span>
            <span className="station-count station-count--closed">
              <i aria-hidden="true" />
              <span>{t('ski.status.closed')}</span>
              <strong>{counts.closed}</strong>
            </span>
          </div>
          <div className="station-links">
            {statusUrl && (
              <a className="mp-pill" href={statusUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={13} />
                <span>{t('station.officialLink')}</span>
              </a>
            )}
            {showWebsite && website && (
              <a className="mp-pill source-pill-secondary" href={website} target="_blank" rel="noreferrer">
                <ExternalLink size={13} />
                <span>{t('station.website')}</span>
              </a>
            )}
          </div>
        </section>
      ) : (
        <section className="station-status station-status--empty">
          <p className="ice-detail-note">{t('station.noStatus')}</p>
          {showWebsite && website && (
            <div className="station-links">
              <a className="mp-pill" href={website} target="_blank" rel="noreferrer">
                <ExternalLink size={13} />
                <span>{t('station.website')}</span>
              </a>
            </div>
          )}
        </section>
      )}

      <section className={`ice-detail${condition ? ` ice-level-${condition.level}` : ''}`} aria-label={t('ski.detail.title')}>
        <div className="ice-detail-head">
          <h3>
            <MountainSnow size={12} aria-hidden="true" />
            <span>{t('ski.detail.title')}</span>
          </h3>
          {condition && <span className="ice-badge">{t(`ice.level.${condition.level}`)}</span>}
        </div>
        {condition === undefined && <p className="ice-detail-note">{t('ski.detail.loading')}</p>}
        {condition === null && (
          <p className="ice-detail-note">
            {t('ski.detail.unavailable')}{' '}
            <button
              type="button"
              className="ice-retry"
              onClick={() => setConditionAttempt((value) => value + 1)}
            >
              {t('ski.detail.retry')}
            </button>
          </p>
        )}
        {condition && (
          <>
            <div className="ice-meter-row">
              <strong className="ice-meter-score">
                {condition.score}
                <small>/100</small>
              </strong>
              <div
                className="ice-meter"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={condition.score}
                aria-label={t('ski.detail.scoreLabel', { score: condition.score })}
              >
                <span style={{ width: `${condition.score}%` }} />
              </div>
            </div>
            <p className="ice-trend">
              {t(`ski.trend.${condition.trend}`)} · {t('ice.detail.avg7', { temp: Math.round(condition.pastMeanC) })}
            </p>
            <ul className="ice-factors">
              <li>
                <span>{t('ski.factor.snow')}</span>
                <strong>{Math.round(condition.snow7Cm + condition.snow3Cm)} cm</strong>
              </li>
              <li>
                <span>{t('ski.factor.rain')}</span>
                <strong>{Math.round(condition.rain7Mm + condition.rain3Mm)} mm</strong>
              </li>
              <li>
                <span>{t('ski.factor.coldNights')}</span>
                <strong>{condition.coldNights}</strong>
              </li>
              <li>
                <span>{t('ski.factor.next')}</span>
                <strong>{Math.round(condition.nextMaxC)}°C</strong>
              </li>
            </ul>
            <p className="ice-disclaimer">
              <Info size={12} aria-hidden="true" />
              <span>{t('ski.panel.disclaimer')}</span>
            </p>
          </>
        )}
      </section>

      <section className="station-trails" aria-label={t('station.trailList')}>
        <div className="station-trails-head">
          <h3>{t('station.trailsTitle')}</h3>
          <span>{t('station.mappedCount', { count: mappedCount })}</span>
        </div>

        {listed.length === 0 && loading && <p className="ice-detail-note">{t('station.loadingRuns')}</p>}

        {listed.length > 0 && (
          <>
            {showFilters && (
              <div className="station-filters" role="group" aria-label={t('station.filterAria')}>
                {filters.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`station-filter-btn${filter === item.value ? ' is-active' : ''}`}
                    aria-pressed={filter === item.value}
                    onClick={() => setFilter(item.value)}
                  >
                    <span>{item.label}</span>
                    <small>{filterCounts[item.value]}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="station-trail-list" role="list">
              {shownTrails.map((trail) => {
                const difficultyLabel = t(`ski.diff.${trail.difficulty}`);
                const statusLabel = t(`ski.status.${trail.status}`);
                const hasLine = trail.lines.length > 0;
                return (
                  <button
                    key={trail.id}
                    type="button"
                    role="listitem"
                    className={`station-trail${hasLine ? ' has-line' : ''}${trail.id === selectedTrailId ? ' is-selected' : ''}`}
                    disabled={!hasLine}
                    aria-pressed={hasLine ? trail.id === selectedTrailId : undefined}
                    onClick={() => {
                      if (!hasLine) return;
                      onSelectTrail(trail.id === selectedTrailId ? null : trail.id);
                    }}
                    title={
                      hasLine
                        ? `${trail.name || t('station.unnamedRun')} · ${difficultyLabel} · ${statusLabel}`
                        : `${trail.name || t('station.unnamedRun')} · ${t('station.noLine')}`
                    }
                  >
                    <DifficultyMark difficulty={trail.difficulty} label={difficultyLabel} />
                    <span className="station-trail-name">{trail.name || t('station.unnamedRun')}</span>
                    {trail.glade && <span className="station-tag">{t('station.glade')}</span>}
                    <span className={`station-badge station-badge--${trail.status}`}>{statusLabel}</span>
                  </button>
                );
              })}
            </div>
            {shownTrails.length === 0 && <p className="ice-detail-note">{t('station.filterEmpty')}</p>}
            {filter === 'all' && listedUnknown > 0 && statusArea && (
              <p className="ice-detail-note station-unmapped-note">
                {t('station.unmappedNote', { count: listedUnknown })}
              </p>
            )}
          </>
        )}
      </section>

      {statusArea && (
        <p className="ice-disclaimer station-disclaimer">
          <Info size={12} aria-hidden="true" />
          <span>{t('station.statusNote')}</span>
        </p>
      )}
    </aside>
  );
}
