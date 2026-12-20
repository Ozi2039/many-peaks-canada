import type { RefObject } from 'react';
import { Bookmark, ChevronDown, LocateFixed, Scan, Search, SearchX, X } from 'lucide-react';
import type { ElevationBand, SortMode, Summit } from '../../types';
import { fmtDistance, fmtInt, haversineKm, isUnnamedPeak } from '../../lib/format';
import { useI18n } from '../../lib/i18n';
import type { RegionCount } from './types';
import { rowLocation } from './sidebarMeta';

interface SummitPanelProps {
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
  searchInputRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
  onShowMore: () => void;
}

export function SummitPanel({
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
  searchInputRef,
  listRef,
  onShowMore,
}: SummitPanelProps) {
  const { t } = useI18n();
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

  return (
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
            aria-label={t('fit.title')}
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
  );
}
