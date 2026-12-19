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
  Orbit,
  Route,
  Sun,
  Sunrise,
  Sunset,
  X,
  ZoomIn,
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
import { peakColors, ROUTE_ACTIVITY_LABELS } from '../map/mapStyle';
import type { Theme } from '../lib/theme';

export interface NearbySummit {
  peak: Summit;
  distance: number;
}

const ACTIVITY_OPTIONS: Array<{ value: RouteActivity | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'hike', label: 'Hike' },
  { value: 'rock', label: 'Rock' },
  { value: 'ice', label: 'Ice' },
  { value: 'mixed', label: 'Mixed' },
  { value: 'ski', label: 'Ski' },
  { value: 'mountaineering', label: 'Mountaineering' },
];

function routeRowMeta(trail: NearbyTrail): string {
  if (trail.activity === 'rock' || trail.activity === 'ice' || trail.activity === 'mixed' || trail.activity === 'ski') {
    const parts = [trail.kind];
    if (trail.grade) parts.push(trail.grade);
    parts.push(`${fmtTrailDistance(trail.distanceKm)} away`);
    if (trail.lengthKm > 0) parts.push(fmtTrailDistance(trail.lengthKm));
    return parts.join(' · ');
  }
  const level = trailLevel(trail);
  const time = fmtTrailTime(estimateTrailMinutes(trail));
  if (trail.unnamed) {
    return `${trail.count} ${trail.count === 1 ? 'way' : 'ways'} · ${level} · ${time} · nearest ${fmtTrailDistance(trail.distanceKm)}`;
  }
  return `${trail.kind} · ${level} · ${time} · ${fmtTrailDistance(trail.distanceKm)} away · ${fmtTrailDistance(trail.lengthKm)}`;
}

interface DetailCardProps {
  theme: Theme;
  peak: Summit;
  nearby: NearbySummit[];
  orbit: boolean;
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
  onOrbitToggle: () => void;
  onZoomCloser: () => void;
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
  orbit,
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
  onOrbitToggle,
  onZoomCloser,
  onChooseNearby,
  onChooseTrail,
}: DetailCardProps) {
  const [photo, setPhoto] = useState<PeakPhoto | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [info, setInfo] = useState<PeakInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [activityFilter, setActivityFilter] = useState<RouteActivity | 'all'>('all');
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
  const gradeOptions = [
    ...new Set(
      activityTrails
        .map((trail) => trail.grade)
        .filter((grade): grade is string => !!grade),
    ),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const hasUngraded = activityTrails.some((trail) => !trail.grade);
  const gradeScopedTrails =
    gradeFilter === 'all'
      ? activityTrails
      : gradeFilter === '__none__'
        ? activityTrails.filter((trail) => !trail.grade)
        : activityTrails.filter((trail) => trail.grade === gradeFilter);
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
  const feet = metersToFeet(peak.ele);
  const typeLabel = peak.volcano ? 'Volcano' : 'Summit';
  const sun = getSunTimes(peak.lat, peak.lon);
  const daylight = sun.polar === 'day' ? '24h' : sun.polar === 'night' ? '0h' : fmtDaylight(sun.daylightMinutes);

  return (
    <aside className="detail-card" aria-label={`Summit profile: ${peak.name}`}>
      <header className="detail-top">
        <span className="detail-eyebrow">Summit profile</span>
        <div className="detail-top-actions">
          <button
            type="button"
            className={`icon-action${saved ? ' is-saved' : ''}`}
            onClick={onToggleSaved}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${peak.name} from saved summits` : `Save ${peak.name}`}
            title={saved ? 'Remove from saved' : 'Save summit'}
          >
            <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={`icon-action${copied ? ' is-copied' : ''}`}
            onClick={handleCopyLink}
            aria-label={copied ? 'Link copied' : `Copy link to ${peak.name}`}
            title={copied ? 'Link copied' : 'Copy link to this summit'}
          >
            {copied ? <Check size={15} /> : <Link2 size={15} />}
          </button>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Close summit profile">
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
            aria-label={`View the ${peak.name} photo source`}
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

      <div className="detail-height" aria-label={`Elevation ${fmtInt(peak.ele)} metres, ${fmtInt(feet)} feet`}>
        <span className="detail-elev-num">{fmtInt(peak.ele)}</span>
        <span className="detail-elev-unit">m</span>
        <span className="detail-elev-feet">{fmtInt(feet)} ft</span>
      </div>

      <div className="sun-strip" aria-label="Sunrise and sunset today in your local time" title="Sunrise and sunset today in your local time">
        <div className="sun-item">
          <span>
            <Sunrise size={12} /> Sunrise
          </span>
          <strong>{sun.polar === 'day' ? 'Polar day' : sun.polar === 'night' ? 'Polar night' : fmtSunTime(sun.sunrise)}</strong>
        </div>
        <div className="sun-item">
          <span>
            <Sunset size={12} /> Sunset
          </span>
          <strong>{sun.polar ? '—' : fmtSunTime(sun.sunset)}</strong>
        </div>
        <div className="sun-item">
          <span>
            <Sun size={12} /> Daylight
          </span>
          <strong>{daylight}</strong>
        </div>
      </div>

      <dl className="detail-facts">
        <div>
          <dt>Prominence</dt>
          <dd>{peak.prominence ? `${fmtInt(peak.prominence)} m` : '—'}</dd>
        </div>
        <div>
          <dt>Range</dt>
          <dd>{peak.range ?? '—'}</dd>
        </div>
        <div>
          <dt>Region</dt>
          <dd>{peak.region ?? peak.country}</dd>
        </div>
        <div>
          <dt>Type</dt>
          <dd>{typeLabel}</dd>
        </div>
        <div className="fact-wide">
          <dt>Coordinates</dt>
          <dd className="mono">{fmtCoord(peak.lat, peak.lon)}</dd>
        </div>
      </dl>

      {info?.description && (
        <section className="peak-about" aria-label={`About ${peak.name}`}>
          <h3>About {peak.name}</h3>
          <p>{info.description}</p>
          {info.wikiUrl && (
            <a href={info.wikiUrl} target="_blank" rel="noreferrer">
              Read on Wikipedia <ExternalLink size={11} />
            </a>
          )}
        </section>
      )}

      <div className="detail-actions">
        <button
          type="button"
          className={`detail-btn primary${orbit ? ' is-active' : ''}`}
          onClick={onOrbitToggle}
          aria-pressed={orbit}
        >
          <Orbit size={15} />
          <span>{orbit ? 'Stop orbit' : 'Orbit summit'}</span>
        </button>
        <button type="button" className="detail-btn ghost" onClick={onZoomCloser}>
          <ZoomIn size={15} />
          <span>Zoom closer</span>
        </button>
      </div>

      <section className="trails" aria-label="Routes nearby">
        <div className="trails-head">
          <h3>Routes nearby</h3>
        </div>
        {trailStatus === 'loading' && <p className="trails-note">Finding trails and routes near this summit…</p>}
        {trailStatus === 'error' && <p className="trails-note">Trails and routes could not load. Try again.</p>}
        {trailStatus === 'ready' && trails.length === 0 && (
          <p className="trails-note">No mapped trails or routes within 15 km.</p>
        )}
        {trailStatus === 'ready' && trails.length > 0 && (
          <>
            <div className="route-filter-grid" role="group" aria-label="Filter routes by activity">
              {ACTIVITY_OPTIONS.map((option) => {
                const count = activityCount(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={`route-filter-btn${activityFilter === option.value ? ' is-active' : ''}`}
                    onClick={() => {
                      setActivityFilter(option.value);
                      setGradeFilter('all');
                    }}
                    aria-pressed={activityFilter === option.value}
                    title={
                      option.value === 'all'
                        ? 'Show all routes'
                        : `Show ${ROUTE_ACTIVITY_LABELS[option.value].toLowerCase()} routes`
                    }
                  >
                    <span className="route-filter-label">{option.label}</span>
                    <span className="route-filter-count">{count}</span>
                  </button>
                );
              })}
            </div>
            {(gradeOptions.length > 0 || hasUngraded) && (
              <label className="nearby-grade" title="Filter nearby routes by grade">
                <span>Grade</span>
                <span className="select-wrap nearby-grade-select">
                  <select
                    value={gradeFilter}
                    onChange={(event) => setGradeFilter(event.target.value)}
                    aria-label="Filter nearby routes by grade"
                  >
                    <option value="all">All grades</option>
                    {gradeOptions.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                    {hasUngraded && <option value="__none__">No grade listed</option>}
                  </select>
                  <ChevronDown size={11} className="select-chevron" aria-hidden="true" />
                </span>
              </label>
            )}
            <div className="trails-tools" role="group" aria-label="Route display options">
              <button
                type="button"
                className={`trails-tool${summitTrailsOnly ? ' is-active' : ''}`}
                onClick={onSummitTrailsToggle}
                aria-pressed={summitTrailsOnly}
                title={summitTrailsOnly ? 'Show all nearby trails' : 'Show only trails that reach the summit'}
              >
                <Mountain size={11} />
                <span>Summit only</span>
              </button>
              <button
                type="button"
                className={`trails-tool${savedOnly ? ' is-active' : ''}`}
                onClick={() => setSavedOnly((value) => !value)}
                aria-pressed={savedOnly}
                title={savedOnly ? 'Show all nearby routes' : 'Show only saved routes'}
              >
                <Bookmark size={11} fill={savedOnly ? 'currentColor' : 'none'} />
                <span>Saved</span>
                {savedNearby.length > 0 && <span className="trails-tool-count">{savedNearby.length}</span>}
              </button>
              <button
                type="button"
                className={`trails-tool${trailsOn ? ' is-active' : ''}`}
                onClick={onTrailsToggle}
                aria-pressed={trailsOn}
                title={trailsOn ? 'Hide trails on the map' : 'Show trails on the map'}
              >
                <Route size={12} />
                <span>{trailsOn ? 'On map' : 'Show map'}</span>
              </button>
            </div>
          </>
        )}
        {trailStatus === 'ready' && trails.length > 0 && savedOnly && savedNearby.length === 0 && (
          <p className="trails-note">No saved routes within 15 km. Tap the bookmark on a route to save it.</p>
        )}
        {trailStatus === 'ready' &&
          trails.length > 0 &&
          activityFilter !== 'all' &&
          activityTrails.length === 0 &&
          !(savedOnly && savedNearby.length === 0) && (
            <p className="trails-note">
              No {savedOnly ? 'saved ' : ''}
              {ROUTE_ACTIVITY_LABELS[activityFilter].toLowerCase()} routes within 15 km.
            </p>
          )}
        {trailStatus === 'ready' && trails.length > 0 && gradeFilter !== 'all' && gradeScopedTrails.length === 0 && (
          <p className="trails-note">No {savedOnly ? 'saved ' : ''}routes match this grade near this summit.</p>
        )}
        {trailStatus === 'ready' && activityTrails.length > 0 && summitTrailsOnly && directTrails.length === 0 && (
          <p className="trails-note">No mapped trail or route reaches this summit. Turn off Summit only to see nearby routes.</p>
        )}
        {trailStatus === 'ready' && summitTrailsOnly && directTrails.length > 0 && (
          <p className="trails-note">Showing trails and routes that reach the summit (within 250 m).</p>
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
                          {trail.reachesSummit && <span className="trail-summit-tag">Summit</span>}
                          {isSaved && (
                            <Bookmark size={10} className="trail-saved" fill="currentColor" aria-label="Saved route" />
                          )}
                        </span>
                        <span>{routeRowMeta(trail)}</span>
                      </span>
                      <ChevronRight size={14} className="trail-row-chevron" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {moreTrails > 0 && (
              <p className="trails-note">
                +{moreTrails} more on the map. Select a trail line or route point to open it.
              </p>
            )}
            <p className="trails-source">Trails & routes from OpenStreetMap and OpenBeta · routes within 15 km</p>
          </>
        )}
      </section>

      {nearby.length > 0 && (
        <section className="nearby" aria-label="Nearby summits">
          <h3>Nearby summits</h3>
          <ul>
            {nearby.map(({ peak: other, distance }) => (
              <li key={other.id}>
                <button type="button" className="nearby-row" onClick={() => onChooseNearby(other)}>
                  <span className="nearby-dot" style={{ background: colorFor(other.ele, theme) }} />
                  <span className="nearby-copy">
                    <strong>{other.name}</strong>
                    <span>
                      {fmtDistance(distance)} away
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
