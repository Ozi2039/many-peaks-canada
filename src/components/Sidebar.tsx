import type { RefObject } from 'react';
import { Bookmark, ChevronDown, LocateFixed, Moon, Search, SearchX, Scan, Sun, X } from 'lucide-react';
import type { ElevationBand, SortMode, Summit } from '../types';
import { fmtDistance, fmtInt, haversineKm, isUnnamedPeak } from '../lib/format';
import type { Theme } from '../lib/theme';
import { BrandMark } from './BrandMark';

export interface RegionCount {
  name: string;
  count: number;
}

interface SidebarProps {
  theme: Theme;
  onToggleTheme: () => void;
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

export function Sidebar({
  theme,
  onToggleTheme,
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
  const filteredUnnamedCount = filteredAllCount - filteredNamedCount;
  const shown = listPeaks.slice(0, visibleCount);
  const remaining = listPeaks.length - shown.length;
  const hasUnnamed = unnamedCount > 0;
  const listCount = listPeaks.length;
  const resultsNoun = savedOnly
    ? listCount === 1
      ? 'saved peak'
      : 'saved peaks'
    : !includeUnnamed && filteredUnnamedCount > 0
      ? 'named peaks'
      : listCount === 1
        ? 'peak'
        : 'peaks';
  const filtersAreActive = query.trim() !== '' || region !== 'all' || band !== 'all' || savedOnly;
  const noNamedButUnnamed = filteredAllCount > 0 && filteredNamedCount === 0 && !includeUnnamed;
  const noSaved = savedOnly && savedCount === 0;
  const noSavedMatch = savedOnly && savedCount > 0 && listPeaks.length === 0;

  return (
    <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label="Summit browser">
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
            className="theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button type="button" className="icon-close sidebar-close" onClick={onCloseMobile} aria-label="Close summit browser">
            <X size={18} />
          </button>
        </div>
      </header>

      <section className="sidebar-kicker" aria-label="Coverage">
        <p className="eyebrow">
          <span className="eyebrow-mark" />
          Canada · 1,000 m and above
        </p>
      </section>

      <section className="stat-strip" aria-label="Canada summits at a glance">
        <div className="stat">
          <span className="stat-num">{fmtInt(totalCount)}</span>
          <span className="stat-label">Summits</span>
        </div>
        <div className="stat">
          <span className="stat-num">{fmtInt(namedCount)}</span>
          <span className="stat-label">Named</span>
        </div>
        <div className="stat">
          <span className="stat-num">
            {fmtInt(highest.ele)}
            <small>m</small>
          </span>
          <span className="stat-label">Highest · {highest.name}</span>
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
          placeholder="Search summits, ranges, regions…"
          aria-label="Search summits"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => onQueryChange('')} aria-label="Clear search">
            <X size={13} />
          </button>
        ) : (
          <kbd className="search-kbd" title="Press / to search">
            /
          </kbd>
        )}
      </form>

      <div className="filters">
        <label className="select-wrap country-select" title="Filter by province or territory">
          <select value={region} onChange={(event) => onRegionChange(event.target.value)} aria-label="Filter by province or territory">
            <option value="all">All provinces &amp; territories</option>
            {regions.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
        </label>

        <label className="select-wrap height-select" title="Filter by elevation band">
          <select
            value={band}
            onChange={(event) => onBandChange(event.target.value as ElevationBand)}
            aria-label="Filter by elevation band"
          >
            <option value="all">All heights</option>
            <option value="1000">1,000–1,999 m</option>
            <option value="2000">2,000–2,999 m</option>
            <option value="3000">3,000–3,999 m</option>
            <option value="4000">4,000–4,999 m</option>
            <option value="5000">5,000 m +</option>
          </select>
          <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
        </label>

        <label className="select-wrap sort-select" title="Sort summits">
          <select value={sort} onChange={(event) => onSortChange(event.target.value as SortMode)} aria-label="Sort summits">
            {nearMe && <option value="near">Nearest</option>}
            <option value="high">Highest</option>
            <option value="low">Lowest</option>
            <option value="az">A–Z</option>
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
          title={nearMe ? 'Stop sorting by distance' : 'Sort summits by distance from your location'}
        >
          <LocateFixed size={13} />
          <span>{nearMeStatus === 'loading' ? 'Locating…' : nearMe ? 'Nearest to you' : 'Near me'}</span>
        </button>
        <button
          type="button"
          className={`quick-btn${savedOnly ? ' is-active' : ''}`}
          onClick={onSavedOnlyToggle}
          aria-pressed={savedOnly}
          title={savedOnly ? 'Show all summits' : 'Show only saved summits'}
        >
          <Bookmark size={13} fill={savedOnly ? 'currentColor' : 'none'} />
          <span>Saved</span>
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
          {filtersAreActive && filteredAllCount > 0 && <span className="results-tag">found</span>}
        </span>
        <div className="toolbar-actions">
          {hasUnnamed && (
            <button
              type="button"
              role="switch"
              aria-checked={includeUnnamed}
              className={`unnamed-toggle${includeUnnamed ? ' is-on' : ''}`}
              onClick={() => onIncludeUnnamedChange(!includeUnnamed)}
              title="Show unnamed summits in the list. They always appear on the map."
            >
              <span className="switch" aria-hidden="true">
                <i />
              </span>
              <span>Unnamed</span>
              {filteredUnnamedCount > 0 && <span className="toggle-count">{fmtInt(filteredUnnamedCount)}</span>}
            </button>
          )}
          <button
            type="button"
            className="fit-btn"
            onClick={onFitMap}
            disabled={filteredAllCount === 0}
            title="Fit the map to these results"
          >
            <Scan size={14} />
            <span>Fit results</span>
          </button>
        </div>
      </div>

      <div className="peak-list" ref={listRef} role="list" aria-label="Summits">
        {listPeaks.length === 0 ? (
          <div className="list-empty">
            <span className="empty-icon">
              <SearchX size={20} strokeWidth={1.6} />
            </span>
            <strong>
              {noSaved
                ? 'No saved summits yet'
                : noSavedMatch
                  ? 'No saved summits match'
                  : noNamedButUnnamed
                    ? 'No named summits here'
                    : 'No summits match'}
            </strong>
            <p>
              {noSaved
                ? 'Open a summit and press the bookmark button to save it here.'
                : noSavedMatch
                  ? 'Try a different name, region, or elevation band.'
                  : noNamedButUnnamed
                    ? `${fmtInt(filteredUnnamedCount)} unnamed summits match these filters. They are on the map, or you can add them to the list.`
                    : 'Try a different name, region, or elevation band.'}
            </p>
            {noSaved ? (
              <button type="button" className="empty-action" onClick={onSavedOnlyToggle}>
                Show all summits
              </button>
            ) : noNamedButUnnamed ? (
              <button type="button" className="empty-action" onClick={() => onIncludeUnnamedChange(true)}>
                Show unnamed summits
              </button>
            ) : (
              <button type="button" className="empty-action" onClick={onResetFilters}>
                Reset filters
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
                  title={`${peak.name} · ${fmtInt(peak.ele)} m · ${rowLocation(peak)}${distance != null ? ` · ${fmtDistance(distance)} away` : ''}`}
                >
                  <span className="peak-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="peak-main">
                    <span className="peak-name-line">
                      <span className="peak-name">{peak.name}</span>
                      {saved && <Bookmark size={11} className="peak-saved" fill="currentColor" aria-label="Saved" />}
                    </span>
                    <span className="peak-meta">
                      {distance != null ? `${fmtDistance(distance)} away · ` : ''}
                      {rowLocation(peak)}
                      {peak.volcano && <span className="peak-volcano">Volcano</span>}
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
                  <span>Show more</span>
                  <small>{fmtInt(remaining)} remaining</small>
                  <ChevronDown size={14} />
                </button>
              </div>
            ) : (
              <div className="list-end">
                End of results · {fmtInt(listPeaks.length)} {listPeaks.length === 1 ? 'summit' : 'summits'}
              </div>
            )}
          </>
        )}
      </div>

      <footer className="sidebar-foot">
        <span>Data</span>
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
