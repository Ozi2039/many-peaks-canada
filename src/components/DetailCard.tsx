import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Link2,
  MapPin,
  Mountain,
  Navigation,
  Route,
  Share2,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import { loadPeakPhoto, type PeakPhoto } from '../lib/photo';
import { loadPeakInfo, type PeakInfo } from '../lib/peakInfo';
import { fmtDaylight, fmtSunTime, getSunTimes } from '../lib/sun';
import { estimateTrailMinutes, fmtTrailTime, trailLevel } from '../lib/trailInfo';
import type { NearbyTrail, RouteActivity, Summit, TrailStatus } from '../types';
import {
  fmtCoord,
  fmtDistance,
  fmtInt,
  fmtTrailDistance,
  metersToFeet,
  wikipediaUrl,
} from '../lib/format';
import { peakColors } from '../map/mapStyle';
import type { Theme } from '../lib/theme';
import { buildRouteStyleOptions, routeHasStyle, routeStyleLead } from '../lib/routeStyles';
import { climbingGradeLabel, kindLabel, levelLabel, styleLabel, useI18n } from '../lib/i18n';
import { useSheetDrag } from '../lib/useSheetDrag';

export interface NearbySummit {
  peak: Summit;
  distance: number;
}

const ACTIVITY_OPTIONS: Array<{ value: RouteActivity | 'all'; key: string }> = [
  { value: 'all', key: 'all' },
  { value: 'hike', key: 'hike' },
  { value: 'rock', key: 'rock' },
  { value: 'ice', key: 'ice' },
  { value: 'mixed', key: 'mixed' },
  { value: 'ski', key: 'ski' },
  { value: 'mtb', key: 'mtb' },
  { value: 'mountaineering', key: 'mountaineering' },
];

function routeRowMeta(
  trail: NearbyTrail,
  lang: 'en' | 'fr',
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (
    trail.activity === 'rock' ||
    trail.activity === 'ice' ||
    trail.activity === 'mixed' ||
    trail.activity === 'ski' ||
    trail.activity === 'mtb'
  ) {
    const parts = [kindLabel(trail.kind, lang)];
    const styleLead = routeStyleLead(trail.style);
    if (styleLead) parts.push(styleLabel(styleLead, lang));
    if (trail.grade) parts.push(climbingGradeLabel(trail.grade, trail.activity, lang));
    parts.push(`${fmtTrailDistance(trail.distanceKm)} ${t('detail.away')}`);
    if (trail.lengthKm > 0) parts.push(fmtTrailDistance(trail.lengthKm));
    return parts.join(' · ');
  }
  const level = levelLabel(trailLevel(trail), lang);
  const time = fmtTrailTime(estimateTrailMinutes(trail));
  if (trail.unnamed) {
    return `${trail.count} ${trail.count === 1 ? t('common.way') : t('common.ways')} · ${level} · ${time} · ${t('detail.nearest')} ${fmtTrailDistance(trail.distanceKm)}`;
  }
  return `${kindLabel(trail.kind, lang)} · ${level} · ${time} · ${fmtTrailDistance(trail.distanceKm)} ${t('detail.away')} · ${fmtTrailDistance(trail.lengthKm)}`;
}

interface DetailCardProps {
  theme: Theme;
  peak: Summit;
  nearby: NearbySummit[];
  trails: NearbyTrail[];
  trailStatus: TrailStatus;
  trailsOn: boolean;
  summitTrailsOnly: boolean;
  savedTrailIds: Set<string>;
  saved: boolean;
  onToggleSaved: () => void;
  onTrailsToggle: () => void;
  onSummitTrailsToggle: () => void;
  onClose: () => void;
  onHide: () => void;
  onChooseNearby: (peak: Summit) => void;
  onChooseTrail: (trail: NearbyTrail) => void;
}

function colorFor(ele: number, theme: Theme): string {
  const colors = peakColors(theme);
  if (ele >= 5000) return colors.elite;
  if (ele >= 4000) return colors.high;
  if (ele >= 3000) return colors.mid;
  if (ele >= 2000) return colors.low;
  if (ele >= 1000) return colors.foothill;
  return colors.lowland;
}

export function DetailCard({
  theme,
  peak,
  nearby,
  trails,
  trailStatus,
  trailsOn,
  summitTrailsOnly,
  savedTrailIds,
  saved,
  onToggleSaved,
  onTrailsToggle,
  onSummitTrailsToggle,
  onClose,
  onHide,
  onChooseNearby,
  onChooseTrail,
}: DetailCardProps) {
  const { t, lang } = useI18n();
  const sheetDrag = useSheetDrag(onClose);
  const [photo, setPhoto] = useState<PeakPhoto | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [info, setInfo] = useState<PeakInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [activityFilter, setActivityFilter] = useState<RouteActivity | 'all'>('all');
  const [styleFilter, setStyleFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const handleCopyLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const field = document.createElement('textarea');
      field.value = url;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setCopied(true);
    if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${peak.name} — Many Peaks Canada`,
          text: `${peak.name} · ${fmtInt(peak.ele)} m`,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    await handleCopyLink();
  };

  useEffect(() => {
    let alive = true;
    loadPeakInfo(peak).then((next) => {
      if (alive) setInfo(next);
    });
    if (peak.wikipedia || peak.wikidata) {
      loadPeakPhoto(peak).then((next) => {
        if (alive) setPhoto(next);
      });
    }
    return () => {
      alive = false;
    };
  }, [peak]);

  const savedNearby = trails.filter((trail) => savedTrailIds.has(trail.id));
  const scopedTrails = savedOnly ? savedNearby : trails;
  const activityTrails = activityFilter === 'all' ? scopedTrails : scopedTrails.filter((trail) => trail.activity === activityFilter);
  const styleOptions = buildRouteStyleOptions(activityTrails);
  const styleScopedTrails =
    styleFilter === 'all' ? activityTrails : activityTrails.filter((trail) => routeHasStyle(trail.style, styleFilter));
  const gradeActivities = new Map<string, string>();
  for (const trail of styleScopedTrails) {
    if (trail.grade && !gradeActivities.has(trail.grade)) gradeActivities.set(trail.grade, trail.activity);
  }
  const gradeOptions = [...gradeActivities.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const hasUngraded = styleScopedTrails.some((trail) => !trail.grade);
  const gradeScopedTrails =
    gradeFilter === 'all'
      ? styleScopedTrails
      : gradeFilter === '__none__'
        ? styleScopedTrails.filter((trail) => !trail.grade)
        : styleScopedTrails.filter((trail) => trail.grade === gradeFilter);
  const directTrails = gradeScopedTrails.filter((trail) => trail.reachesSummit);
  const shownTrails = summitTrailsOnly ? directTrails : gradeScopedTrails;
  const listedTrails = shownTrails.slice(0, 8);
  const moreTrails = shownTrails.length - listedTrails.length;
  const activityCounts = new Map<RouteActivity | 'all', number>();
  activityCounts.set('all', scopedTrails.length);
  for (const trail of scopedTrails) {
    activityCounts.set(trail.activity, (activityCounts.get(trail.activity) ?? 0) + 1);
  }
  const activityCount = (value: RouteActivity | 'all') => activityCounts.get(value) ?? 0;
  const place = peak.region ? `${peak.region}, ${peak.country}` : peak.country;
  const wiki = wikipediaUrl(peak.wikipedia);
  const osm = peak.osmId ? `https://www.openstreetmap.org/node/${peak.osmId}` : null;
  const wikidata = peak.wikidata ? `https://www.wikidata.org/wiki/${encodeURIComponent(peak.wikidata)}` : null;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${peak.lat},${peak.lon}`)}`;
  const feet = metersToFeet(peak.ele);
  const typeLabel = peak.volcano ? t('detail.volcano') : t('detail.summit');
  const sun = getSunTimes(peak.lat, peak.lon);
  const daylight = sun.polar === 'day' ? '24h' : sun.polar === 'night' ? '0h' : fmtDaylight(sun.daylightMinutes);

  return (
    <aside className="detail-card" aria-label={`${t('detail.summitProfile')}: ${peak.name}`} style={sheetDrag.style}>
      <div className="sheet-grabber" {...sheetDrag.handleProps} aria-hidden="true">
        <span />
      </div>
      <header className="detail-top">
        <span className="detail-eyebrow">{t('detail.summitProfile')}</span>
        <div className="detail-top-actions">
          <button
            type="button"
            className={`icon-action${saved ? ' is-saved' : ''}`}
            onClick={onToggleSaved}
            aria-pressed={saved}
            aria-label={saved ? t('detail.removeSavedAria', { name: peak.name }) : t('detail.saveAria', { name: peak.name })}
            title={saved ? t('detail.removeSaved') : t('detail.saveSummit')}
          >
            <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={`icon-action${copied ? ' is-copied' : ''}`}
            onClick={handleCopyLink}
            aria-label={copied ? t('detail.copied') : t('detail.copyAria', { name: peak.name })}
            title={copied ? t('detail.copied') : t('detail.copy')}
          >
            {copied ? <Check size={15} /> : <Link2 size={15} />}
          </button>
          <button
            type="button"
            className="icon-action detail-hide-mobile"
            onClick={onHide}
            aria-label={t('detail.hidePanel')}
            title={t('detail.hidePanelTitle')}
          >
            <ChevronDown size={16} />
          </button>
          <button type="button" className="icon-close" onClick={onClose} aria-label={t('detail.closeSummit')}>
            <X size={16} />
          </button>
        </div>
      </header>

      {photo && !photoFailed && (
        <figure className="detail-photo">
          <a
            className="detail-photo-link"
            href={photo.sourceUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={t('detail.photoSourcePeak', { name: peak.name })}
          >
            <img
              src={photo.url}
              alt={`${peak.name}${peak.range ? ` in the ${peak.range}` : ''}`}
              loading="lazy"
              decoding="async"
              onError={() => setPhotoFailed(true)}
            />
            <figcaption className="detail-photo-credit">
              <span>{photo.credit}</span>
              <ExternalLink size={11} aria-hidden="true" />
            </figcaption>
          </a>
        </figure>
      )}

      <p className="detail-place">
        <MapPin size={12} strokeWidth={2} />
        <span>{place}</span>
      </p>

      <h2 className="detail-name">{peak.name}</h2>

      <div className="detail-height" aria-label={t('detail.altAria', { m: fmtInt(peak.ele), ft: fmtInt(feet) })}>
        <span className="detail-elev-num">{fmtInt(peak.ele)}</span>
        <span className="detail-elev-unit">m</span>
        <span className="detail-elev-feet">{fmtInt(feet)} ft</span>
      </div>

      <div className="sun-strip" aria-label={t('detail.sunAria')} title={t('detail.sunAria')}>
        <div className="sun-item">
          <span>
            <Sunrise size={12} /> {t('detail.sunrise')}
          </span>
          <strong>{sun.polar === 'day' ? t('detail.polarDay') : sun.polar === 'night' ? t('detail.polarNight') : fmtSunTime(sun.sunrise)}</strong>
        </div>
        <div className="sun-item">
          <span>
            <Sunset size={12} /> {t('detail.sunset')}
          </span>
          <strong>{sun.polar ? '—' : fmtSunTime(sun.sunset)}</strong>
        </div>
        <div className="sun-item">
          <span>
            <Sun size={12} /> {t('detail.daylight')}
          </span>
          <strong>{daylight}</strong>
        </div>
      </div>

      <dl className="detail-facts">
        <div>
          <dt>{t('detail.prominence')}</dt>
          <dd>{peak.prominence ? `${fmtInt(peak.prominence)} m` : '—'}</dd>
        </div>
        <div>
          <dt>{t('detail.range')}</dt>
          <dd>{peak.range ?? '—'}</dd>
        </div>
        <div>
          <dt>{t('detail.region')}</dt>
          <dd>{peak.region ?? peak.country}</dd>
        </div>
        <div>
          <dt>{t('detail.type')}</dt>
          <dd>{typeLabel}</dd>
        </div>
        <div className="fact-wide">
          <dt>{t('detail.coordinates')}</dt>
          <dd className="mono">{fmtCoord(peak.lat, peak.lon)}</dd>
        </div>
      </dl>

      {info?.description && (
        <section className="peak-about" aria-label={t('detail.about', { name: peak.name })}>
          <h3>{t('detail.about', { name: peak.name })}</h3>
          <p>{info.description}</p>
          {info.wikiUrl && (
            <a href={info.wikiUrl} target="_blank" rel="noreferrer">
              {t('detail.readWiki')} <ExternalLink size={11} />
            </a>
          )}
        </section>
      )}

      <div className="detail-actions">
        <a
          className="detail-btn primary"
          href={directionsUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={t('detail.directionsAria', { name: peak.name })}
          title={t('detail.directionsTitle')}
        >
          <Navigation size={15} aria-hidden="true" />
          <span>{t('detail.directions')}</span>
        </a>
        <button
          type="button"
          className="detail-btn ghost"
          onClick={() => void handleShare()}
          aria-label={t('detail.shareAria', { name: peak.name })}
          title={t('detail.shareTitle')}
        >
          <Share2 size={15} aria-hidden="true" />
          <span>{t('detail.share')}</span>
        </button>
      </div>

      <section className="trails" aria-label={t('detail.routesNearby')}>
        <div className="trails-head">
          <h3>{t('detail.routesNearby')}</h3>
        </div>
        {trailStatus === 'loading' && <p className="trails-note">{t('detail.finding')}</p>}
        {trailStatus === 'error' && <p className="trails-note">{t('detail.trailsError')}</p>}
        {trailStatus === 'ready' && trails.length === 0 && (
          <p className="trails-note">{t('detail.noTrails')}</p>
        )}
        {trailStatus === 'ready' && trails.length > 0 && (
          <>
            <div className="route-filter-grid" role="group" aria-label={t('routes.activity.aria')}>
              {ACTIVITY_OPTIONS.map((option) => {
                const count = activityCount(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={`route-filter-btn${activityFilter === option.value ? ' is-active' : ''}`}
                    onClick={() => {
                      setActivityFilter(option.value);
                      setStyleFilter('all');
                      setGradeFilter('all');
                    }}
                    aria-pressed={activityFilter === option.value}
                    title={
                      option.value === 'all'
                        ? t('detail.showAllRoutes')
                        : t('detail.showActivity', { activity: t(`detail.activity.${option.key}`).toLowerCase() })
                    }
                  >
                    <span className="route-filter-label">{t(`detail.activity.${option.key}`)}</span>
                    <span className="route-filter-count">{count}</span>
                  </button>
                );
              })}
            </div>
            {styleOptions.length > 0 && (
              <label className="nearby-grade" title={t('routes.style.title')}>
                <span>{t('detail.style')}</span>
                <span className="select-wrap nearby-grade-select">
                  <select
                    value={styleFilter}
                    onChange={(event) => {
                      setStyleFilter(event.target.value);
                      setGradeFilter('all');
                    }}
                    aria-label={t('routes.style.title')}
                  >
                    <option value="all">{t('detail.allStyles')}</option>
                    {styleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(`routes.style.${option.key}`)} ({option.count})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={11} className="select-chevron" aria-hidden="true" />
                </span>
              </label>
            )}
            {(gradeOptions.length > 0 || hasUngraded) && (
              <label className="nearby-grade" title={t('routes.grade.title')}>
                <span>{t('detail.grade')}</span>
                <span className="select-wrap nearby-grade-select">
                  <select
                    value={gradeFilter}
                    onChange={(event) => setGradeFilter(event.target.value)}
                    aria-label={t('routes.grade.title')}
                  >
                    <option value="all">{t('detail.allGrades')}</option>
                    {gradeOptions.map((grade) => (
                      <option key={grade} value={grade}>
                        {climbingGradeLabel(grade, gradeActivities.get(grade) ?? 'rock', lang)}
                      </option>
                    ))}
                    {hasUngraded && <option value="__none__">{t('detail.noGrade')}</option>}
                  </select>
                  <ChevronDown size={11} className="select-chevron" aria-hidden="true" />
                </span>
              </label>
            )}
            <div className="trails-tools" role="group" aria-label={t('detail.routesNearby')}>
              <button
                type="button"
                className={`trails-tool${summitTrailsOnly ? ' is-active' : ''}`}
                onClick={onSummitTrailsToggle}
                aria-pressed={summitTrailsOnly}
                title={summitTrailsOnly ? t('detail.summitOnlyTitleOn') : t('detail.summitOnlyTitleOff')}
              >
                <Mountain size={11} />
                <span>{t('detail.summitOnly')}</span>
              </button>
              <button
                type="button"
                className={`trails-tool${savedOnly ? ' is-active' : ''}`}
                onClick={() => setSavedOnly((value) => !value)}
                aria-pressed={savedOnly}
                title={savedOnly ? t('detail.savedTitleOn') : t('detail.savedTitleOff')}
              >
                <Bookmark size={11} fill={savedOnly ? 'currentColor' : 'none'} />
                <span>{t('detail.saved')}</span>
                {savedNearby.length > 0 && <span className="trails-tool-count">{savedNearby.length}</span>}
              </button>
              <button
                type="button"
                className={`trails-tool${trailsOn ? ' is-active' : ''}`}
                onClick={onTrailsToggle}
                aria-pressed={trailsOn}
                title={trailsOn ? t('detail.trailsOnTitleOn') : t('detail.trailsOnTitleOff')}
              >
                <Route size={12} />
                <span>{trailsOn ? t('detail.onMap') : t('detail.showMap')}</span>
              </button>
            </div>
          </>
        )}
        {trailStatus === 'ready' && trails.length > 0 && savedOnly && savedNearby.length === 0 && (
          <p className="trails-note">{t('detail.noSavedNearby')}</p>
        )}
        {trailStatus === 'ready' &&
          trails.length > 0 &&
          activityFilter !== 'all' &&
          activityTrails.length === 0 &&
          !(savedOnly && savedNearby.length === 0) && (
            <p className="trails-note">
              {t('detail.noActivity', { saved: savedOnly ? (lang === 'fr' ? 'enregistré ' : 'saved ') : '' })}
            </p>
          )}
        {trailStatus === 'ready' && trails.length > 0 && styleFilter !== 'all' && styleScopedTrails.length === 0 && !(savedOnly && savedNearby.length === 0) && (
          <p className="trails-note">
            {t('detail.noStyleMatch', { saved: savedOnly ? (lang === 'fr' ? 'enregistré ' : 'saved ') : '' })}
          </p>
        )}
        {trailStatus === 'ready' && trails.length > 0 && gradeFilter !== 'all' && gradeScopedTrails.length === 0 && (
          <p className="trails-note">
            {t('detail.noGradeMatch', { saved: savedOnly ? (lang === 'fr' ? 'enregistré ' : 'saved ') : '' })}
          </p>
        )}
        {trailStatus === 'ready' && activityTrails.length > 0 && summitTrailsOnly && directTrails.length === 0 && (
          <p className="trails-note">{t('detail.noReach')}</p>
        )}
        {trailStatus === 'ready' && summitTrailsOnly && directTrails.length > 0 && (
          <p className="trails-note">{t('detail.showingReach')}</p>
        )}
        {listedTrails.length > 0 && (
          <>
            <ul className="trail-list">
              {listedTrails.map((trail) => {
                const isSaved = savedTrailIds.has(trail.id);
                return (
                  <li key={trail.id}>
                    <button type="button" className="trail-row" onClick={() => onChooseTrail(trail)}>
                      <span className="trail-swatch" style={{ background: trail.color }} />
                      <span className="trail-copy">
                        <span className="trail-name-row">
                          <strong>{trail.name}</strong>
                          {trail.reachesSummit && <span className="trail-summit-tag">{t('detail.summitTag')}</span>}
                          {isSaved && (
                            <Bookmark size={10} className="trail-saved" fill="currentColor" aria-label={t('detail.savedRouteAria')} />
                          )}
                        </span>
                        <span>{routeRowMeta(trail, lang, t)}</span>
                      </span>
                      <ChevronRight size={14} className="trail-row-chevron" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {moreTrails > 0 && (
              <p className="trails-note">
                {t('detail.more', { count: moreTrails })}
              </p>
            )}
            <p className="trails-source">{t('detail.source')}</p>
          </>
        )}
      </section>

      {nearby.length > 0 && (
        <section className="nearby" aria-label={t('detail.nearbySummits')}>
          <h3>{t('detail.nearbySummits')}</h3>
          <ul>
            {nearby.map(({ peak: other, distance }) => (
              <li key={other.id}>
                <button type="button" className="nearby-row" onClick={() => onChooseNearby(other)}>
                  <span className="nearby-dot" style={{ background: colorFor(other.ele, theme) }} />
                  <span className="nearby-copy">
                    <strong>{other.name}</strong>
                    <span>
                      {fmtDistance(distance)} {t('detail.away')}
                      {other.region ? ` · ${other.region}` : ''}
                    </span>
                  </span>
                  <span className="nearby-ele">{fmtInt(other.ele)} m</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(osm || wiki || wikidata) && (
        <footer className="detail-links">
          {osm && (
            <a href={osm} target="_blank" rel="noreferrer">
              OpenStreetMap <ExternalLink size={11} />
            </a>
          )}
          {wiki && (
            <a href={wiki} target="_blank" rel="noreferrer">
              Wikipedia <ExternalLink size={11} />
            </a>
          )}
          {!wiki && wikidata && (
            <a href={wikidata} target="_blank" rel="noreferrer">
              Wikidata <ExternalLink size={11} />
            </a>
          )}
        </footer>
      )}
    </aside>
  );
}
