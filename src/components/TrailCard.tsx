import { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, ExternalLink, MapPin, Play, Square, X } from 'lucide-react';
import type { NearbyTrail, Summit } from '../types';
import { fmtCoord, fmtTrailDistance } from '../lib/format';
import { loadRoutePhoto, type PeakPhoto } from '../lib/photo';
import { estimateTrailMinutes, fmtTrailTime, trailLevel } from '../lib/trailInfo';
import { ROUTE_ACTIVITY_LABELS } from '../map/mapStyle';
import type { RouteDetail } from '../lib/routeDetail';
import { describeRoute } from '../lib/routeInfo';

interface TrailCardProps {
  trail: NearbyTrail;
  peak: Summit;
  routeDetail?: RouteDetail | null;
  walking: boolean;
  saved: boolean;
  onToggleSaved: () => void;
  onWalkToggle: () => void;
  onBack: () => void;
  onClose: () => void;
}

function sentence(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function networkLabel(value: string): string {
  const labels: Record<string, string> = {
    iwn: 'International route',
    nwn: 'National route',
    rwn: 'Regional route',
    lwn: 'Local route',
  };
  return labels[value] ?? sentence(value);
}

function roadAccessLabel(km: number | null): string {
  if (km === null) return 'No road within 1 km';
  if (km < 0.05) return 'Yes · at a road';
  const metres = Math.round((km * 1000) / 50) * 50;
  if (metres >= 1000) return 'Yes · within 1 km of a road';
  return `Yes · ${metres} m from a road`;
}

export function TrailCard({ trail, peak, routeDetail, walking, saved, onToggleSaved, onWalkToggle, onBack, onClose }: TrailCardProps) {
  const [photo, setPhoto] = useState<PeakPhoto | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadRoutePhoto(trail, peak).then((next) => {
      if (alive) setPhoto(next);
    });
    return () => {
      alive = false;
    };
  }, [trail, peak]);

  const place = `Near ${peak.name}, ${peak.region ?? peak.country}`;
  const sourceLabel = trail.source === 'openbeta' ? 'OpenBeta' : 'OpenStreetMap';
  const linkLabel = trail.source === 'openbeta' ? 'OpenBeta' : 'OpenStreetMap';
  const osmUrl = trail.url ?? (trail.wayIds[0] ? `https://www.openstreetmap.org/way/${trail.wayIds[0]}` : null);
  const surface = trail.surface ? sentence(trail.surface.replace(/;/g, ' / ').replace(/_/g, ' ')) : '—';
  const accessParts = [
    trail.access ? sentence(trail.access) : null,
    trail.foot ? `Foot: ${trail.foot}` : null,
    trail.bicycle ? `Bicycle: ${trail.bicycle}` : null,
    trail.horse ? `Horse: ${trail.horse}` : null,
  ].filter(Boolean);
  const access = accessParts.join(' · ');
  const about = trail.description?.trim() || describeRoute(trail, peak.name, peak.region ?? peak.country);
  const official = trail.official === null ? '—' : trail.official ? 'Yes' : 'No';
  const waysLabel = `${trail.count} mapped ${trail.count === 1 ? 'way' : 'ways'}`;
  const nearestLabel = trail.unnamed ? 'Nearest point' : 'From summit';
  const isHikeLike = trail.activity === 'hike' || trail.activity === 'mountaineering';
  const isSki = trail.activity === 'ski';
  const level = trailLevel(trail);
  const hasLength = trail.lengthKm > 0;
  const timeLabel = hasLength ? fmtTrailTime(estimateTrailMinutes(trail)) : '—';
  const activityLabel = ROUTE_ACTIVITY_LABELS[trail.activity] ?? 'Route';
  const eyebrow = trail.activity === 'hike' ? 'Trail profile' : 'Route profile';
  const lengthLabel = trail.unnamed ? 'Total length' : trail.activity === 'hike' ? 'Trail length' : 'Route length';
  const statGrade = trail.grade ?? (isSki && hasLength ? level : '—');
  const gradeIsWord = /[A-Za-z]/.test(statGrade);
  const statsLabel = isHikeLike
    ? hasLength
      ? `${fmtTrailDistance(trail.distanceKm)} from summit, ${fmtTrailDistance(trail.lengthKm)} long, about ${timeLabel} one way, ${level} difficulty`
      : `${fmtTrailDistance(trail.distanceKm)} from summit, length not listed, ${level} difficulty`
    : `${fmtTrailDistance(trail.distanceKm)} from summit, grade ${statGrade}, ${
        hasLength ? `${fmtTrailDistance(trail.lengthKm)} long` : 'length not listed'
      }`;

  return (
    <aside className="detail-card trail-card" aria-label={`${eyebrow}: ${trail.name}`}>
      <header className="detail-top">
        <span className="detail-eyebrow">{eyebrow}</span>
        <div className="detail-top-actions">
          <button
            type="button"
            className={`icon-action${saved ? ' is-saved' : ''}`}
            onClick={onToggleSaved}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${trail.name} from saved trails` : `Save ${trail.name}`}
            title={saved ? 'Remove from saved' : 'Save trail'}
          >
            <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Close route profile">
            <X size={16} />
          </button>
        </div>
      </header>

      {photo && !photoFailed && (
        <figure className="detail-photo">
          <a
            className="detail-photo-link"
            href={photo.sourceUrl || trail.url || '#'}
            target="_blank"
            rel="noreferrer"
            aria-label={`View the photo source for ${trail.name}`}
          >
            <img
              src={photo.url}
              alt={`${trail.name} near ${peak.name}`}
              loading="lazy"
              decoding="async"
              onError={() => setPhotoFailed(true)}
            />
            <figcaption className="detail-photo-credit">
              <span>{photo.caption ?? photo.credit}</span>
              <ExternalLink size={11} aria-hidden="true" />
            </figcaption>
          </a>
        </figure>
      )}

      <p className="detail-place">
        <MapPin size={12} strokeWidth={2} />
        <span>{place}</span>
      </p>

      <h2 className="detail-name">{trail.name}</h2>

      <p className="trail-kind">
        <span className="trail-kind-swatch" style={{ background: trail.color }} />
        <span>{trail.kind}</span>
        <span className="trail-kind-sep">·</span>
        <span>{sourceLabel}</span>
        {trail.source === 'osm' && trail.hasGeometry && (
          <>
            <span className="trail-kind-sep">·</span>
            <span>{waysLabel}</span>
          </>
        )}
        {trail.reachesSummit && (
          <>
            <span className="trail-kind-sep">·</span>
            <span>Reaches summit</span>
          </>
        )}
      </p>

      {isHikeLike ? (
        <div className="trail-stats" aria-label={statsLabel}>
          <div className="trail-stat">
            <span className="trail-stat-num">{fmtTrailDistance(trail.distanceKm)}</span>
            <span className="trail-stat-label">{nearestLabel}</span>
          </div>
          <div className="trail-stat">
            <span className="trail-stat-num">{hasLength ? fmtTrailDistance(trail.lengthKm) : '—'}</span>
            <span className="trail-stat-label">{lengthLabel}</span>
          </div>
          <div className="trail-stat">
            <span className="trail-stat-num">{timeLabel}</span>
            <span className="trail-stat-label">Est. time · one way</span>
          </div>
        </div>
      ) : (
        <div className="trail-stats" aria-label={statsLabel}>
          <div className="trail-stat">
            <span className="trail-stat-num">{fmtTrailDistance(trail.distanceKm)}</span>
            <span className="trail-stat-label">{nearestLabel}</span>
          </div>
          <div className="trail-stat">
            <span className={`trail-stat-num${gradeIsWord ? ' is-word' : ''}`}>{statGrade}</span>
            <span className="trail-stat-label">Grade</span>
          </div>
          <div className="trail-stat">
            <span className="trail-stat-num">
              {trail.lengthKm > 0 ? fmtTrailDistance(trail.lengthKm) : '—'}
            </span>
            <span className="trail-stat-label">{lengthLabel}</span>
          </div>
        </div>
      )}

      <dl className="detail-facts">
        <div>
          <dt>Type</dt>
          <dd>{trail.kind}</dd>
        </div>
        <div>
          <dt>Activity</dt>
          <dd>{activityLabel}</dd>
        </div>
        <div>
          <dt>Nearest summit</dt>
          <dd>{peak.name}</dd>
        </div>
        <div>
          <dt>Range</dt>
          <dd>{peak.range ?? '—'}</dd>
        </div>
        <div>
          <dt>Region</dt>
          <dd>{peak.region ?? peak.country}</dd>
        </div>
        {trail.source === 'osm' && (
          <>
            <div>
              <dt>Surface</dt>
              <dd>{surface}</dd>
            </div>
            <div>
              <dt>Official route</dt>
              <dd>{official}</dd>
            </div>
          </>
        )}
        {isHikeLike && (
          <div>
            <dt>Difficulty</dt>
            <dd>{level}</dd>
          </div>
        )}
        {trail.difficulty && (
          <div>
            <dt>Trail grade</dt>
            <dd>{trail.difficulty}</dd>
          </div>
        )}
        {trail.grade && (
          <div>
            <dt>Grade</dt>
            <dd>{trail.grade}</dd>
          </div>
        )}
        {trail.style && (
          <div>
            <dt>Style</dt>
            <dd>{trail.style}</dd>
          </div>
        )}
        {trail.pitches ? (
          <div>
            <dt>Pitches</dt>
            <dd>{trail.pitches}</dd>
          </div>
        ) : null}
        {trail.oneway && (
          <div>
            <dt>Direction</dt>
            <dd>One-way</dd>
          </div>
        )}
        {trail.lengthKm > 0 && (
          <div>
            <dt>Length</dt>
            <dd>{fmtTrailDistance(trail.lengthKm)}</dd>
          </div>
        )}
        {trail.ref && (
          <div>
            <dt>Route ref</dt>
            <dd>{trail.ref}</dd>
          </div>
        )}
        {trail.network && (
          <div>
            <dt>Route network</dt>
            <dd>{networkLabel(trail.network)}</dd>
          </div>
        )}
        {trail.roadAccessKm !== undefined && (
          <div className="fact-wide">
            <dt>Road access</dt>
            <dd className="fact-value-right">{roadAccessLabel(trail.roadAccessKm)}</dd>
          </div>
        )}
        {trail.source === 'osm' && access && (
          <div className="fact-wide">
            <dt>Access</dt>
            <dd className="fact-value-right">{access}</dd>
          </div>
        )}
        {trail.nearest && (
          <div className="fact-wide">
            <dt>Closest point</dt>
            <dd className="mono">{fmtCoord(trail.nearest[1], trail.nearest[0])}</dd>
          </div>
        )}
      </dl>

      <section className="route-about" aria-label="About this route">
        <h3>About this route</h3>
        <p>{about}</p>
        {trail.gradeSource && (
          <p className="route-about-source">
            Grade source:{' '}
            {trail.gradeSourceUrl ? (
              <a href={trail.gradeSourceUrl} target="_blank" rel="noreferrer">
                {trail.gradeSource} <ExternalLink size={10} />
              </a>
            ) : (
              trail.gradeSource
            )}
          </p>
        )}
      </section>

      {isSki && routeDetail?.areaKind && (
        <section className="ski-detail" aria-label="Ski terrain and descent sections">
          <div className="ski-detail-head">
            <h3>Ski terrain</h3>
            <span>{routeDetail.areaKind === 'ski-area' ? 'Ski area highlighted' : 'Bowl highlighted'}</span>
          </div>
          <p className="ski-detail-area">
            {routeDetail.areaName ?? 'A broad bowl area around the route is highlighted on the map.'}
          </p>
          {routeDetail.oneWayDescent && <p className="ski-detail-note">This route is marked as a one-way descent.</p>}
          <div className="ski-detail-head ski-detail-head-second">
            <h3>Descent sections</h3>
            <span>{routeDetail.descentSections.length > 0 ? `${routeDetail.descentSections.length} mapped` : 'None mapped'}</span>
          </div>
          {routeDetail.descentSections.length > 0 ? (
            <ul className="ski-descents">
              {routeDetail.descentSections.slice(0, 8).map((section) => (
                <li key={section.id}>
                  <span className="ski-descent-swatch" aria-hidden="true" />
                  <span className="ski-descent-name">{section.name}</span>
                  <span className="ski-descent-meta">
                    {[section.grade, section.lengthKm > 0 ? fmtTrailDistance(section.lengthKm) : null]
                      .filter(Boolean)
                      .join(' · ') || 'Descent run'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ski-detail-note">
              No separate downhill runs are mapped near this route. The highlighted bowl shows its terrain.
            </p>
          )}
        </section>
      )}

      <div className="detail-actions">
        {trail.hasGeometry && (
          <button
            type="button"
            className={`detail-btn primary${walking ? ' is-active' : ''}`}
            onClick={onWalkToggle}
            aria-pressed={walking}
            title={walking ? 'Stop walking this trail' : 'Walk along this trail from start to end in satellite view'}
          >
            {walking ? <Square size={14} /> : <Play size={15} />}
            <span>{walking ? 'Stop walk' : 'Walk in satellite'}</span>
          </button>
        )}
        <button type="button" className="detail-btn ghost" onClick={onBack}>
          <ArrowLeft size={15} />
          <span>Back to summit</span>
        </button>
      </div>

      {osmUrl && (
        <footer className="detail-links">
          <a href={osmUrl} target="_blank" rel="noreferrer">
            {linkLabel} <ExternalLink size={11} />
          </a>
        </footer>
      )}
    </aside>
  );
}
